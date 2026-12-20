import os
import uuid

from datetime import datetime, timezone
from pathlib import Path

from bson import ObjectId
from pymongo.errors import PyMongoError

from django.conf import settings
from django.http import FileResponse
from django.contrib.auth import get_user_model
from django.db.models import Q

from rest_framework.decorators import (
    api_view,
    permission_classes,
    parser_classes,
)
from rest_framework.permissions import IsAuthenticated
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.response import Response
from rest_framework import status

from config.mongodb import db, client
from notifications.views import create_notification
from .serializers import MonitoringSerializer

from carbon_calculations.review_services import (
    is_monitoring_record_locked,
    is_evidence_locked,
)


User = get_user_model()


# =====================================================
# CUSTOM OPERATION ERROR
# =====================================================

class MonitoringOperationError(Exception):
    """Controlled error raised during atomic monitoring operations."""

    def __init__(self, message, status_code=status.HTTP_400_BAD_REQUEST):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


# =====================================================
# EVIDENCE CONFIGURATION
# =====================================================

MAX_EVIDENCE_SIZE = 10 * 1024 * 1024

ALLOWED_EVIDENCE_TYPES = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".pdf": "application/pdf",
}

EVIDENCE_DIRECTORY = "monitoring_evidence"


# =====================================================
# NOTIFICATION HELPERS
# =====================================================

def notify_user(user_id, title, message, related_id=None):
    """Create a notification without interrupting the main operation."""

    if user_id is None:
        return

    try:
        create_notification(
            user_id=user_id,
            title=title,
            message=message,
            notification_type="monitoring",
            related_id=related_id,
        )
    except Exception:
        pass


def notify_admins(title, message, actor_id=None, related_id=None):
    """Notify active administrators, excluding the acting user."""

    try:
        admins = User.objects.filter(
            Q(is_staff=True) | Q(is_superuser=True),
            is_active=True,
        )

        if actor_id is not None:
            admins = admins.exclude(id=actor_id)

        for admin in admins.only("id").iterator():
            notify_user(
                user_id=admin.id,
                title=title,
                message=message,
                related_id=related_id,
            )

    except Exception:
        pass


# =====================================================
# HELPER FUNCTIONS
# =====================================================

def safe_isoformat(value):
    """Convert date/datetime values into JSON-safe strings."""

    if value is None:
        return None

    if hasattr(value, "isoformat"):
        return value.isoformat()

    return str(value)


def is_admin(user):
    """Check whether the authenticated user is an administrator."""

    return (
        user.is_authenticated
        and (user.is_staff or user.is_superuser)
    )


def can_manage_project(project, user):
    """
    Only the project owner or an administrator can manage
    monitoring records and evidence belonging to a project.

    Legacy projects without ownership information are
    manageable by administrators only.
    """

    if not project or not user.is_authenticated:
        return False

    if is_admin(user):
        return True

    return project.get("created_by") == user.id


def get_monitoring_project(record):
    """Retrieve the project associated with a monitoring record."""

    if not record:
        return None

    project_id = str(record.get("project_id", ""))

    return validate_project(project_id)


def can_manage_monitoring_record(record, user):
    """Check management permission using project ownership."""

    project = get_monitoring_project(record)

    return can_manage_project(project, user)


def serialize_monitoring_record(record):
    """Convert MongoDB monitoring document into JSON-safe data."""

    return {
        "monitoring_id": str(record["_id"]),
        "project_id": str(record.get("project_id", "")),
        "monitoring_date": safe_isoformat(
            record.get("monitoring_date")
        ),
        "parameter": record.get("parameter", ""),
        "value": record.get("value", 0),
        "unit": record.get("unit", ""),
        "method": record.get("method", ""),
        "notes": record.get("notes", ""),
        "created_by": record.get("created_by"),
        "created_at": safe_isoformat(record.get("created_at")),
        "updated_at": safe_isoformat(record.get("updated_at")),
    }


def validate_project(project_id):
    """Check whether the referenced project exists."""

    if not ObjectId.is_valid(project_id):
        return None

    return db.projects.find_one({
        "_id": ObjectId(project_id)
    })


def serialize_evidence(record):
    """Convert evidence metadata into JSON-safe data."""

    return {
        "evidence_id": str(record["_id"]),
        "monitoring_id": str(record.get("monitoring_id", "")),
        "original_filename": record.get("original_filename", ""),
        "file_type": record.get("file_type", ""),
        "file_size": record.get("file_size", 0),
        "description": record.get("description", ""),
        "uploaded_by": record.get("uploaded_by"),
        "uploaded_at": safe_isoformat(record.get("uploaded_at")),
    }


def get_evidence_path(relative_path):
    """
    Resolve evidence paths safely inside MEDIA_ROOT.
    Prevent paths from escaping the media directory.
    """

    media_root = Path(settings.MEDIA_ROOT).resolve()
    file_path = (media_root / relative_path).resolve()

    if not file_path.is_relative_to(media_root):
        raise ValueError("Invalid evidence file path.")

    return file_path


def validate_file_signature(uploaded_file, extension):
    """Check file signatures rather than trusting the filename alone."""

    uploaded_file.seek(0)
    header = uploaded_file.read(16)
    uploaded_file.seek(0)

    if extension in (".jpg", ".jpeg"):
        return header.startswith(b"\xff\xd8\xff")

    if extension == ".png":
        return header.startswith(b"\x89PNG\r\n\x1a\n")

    if extension == ".webp":
        return (
            len(header) >= 12
            and header[:4] == b"RIFF"
            and header[8:12] == b"WEBP"
        )

    if extension == ".pdf":
        return header.startswith(b"%PDF-")

    return False


def delete_evidence_file(relative_path):
    """Delete a stored evidence file safely."""

    if not relative_path:
        return

    try:
        file_path = get_evidence_path(relative_path)

        if file_path.is_file():
            file_path.unlink()

    except (OSError, ValueError):
        pass


# =====================================================
# MONITORING LIST API
# GET: Retrieve all monitoring records
# POST: Create a new monitoring record
# =====================================================

@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def monitoring_list(request):

    if request.method == "GET":

        try:
            records = db.monitoring_records.find().sort(
                "created_at", -1
            )

            serialized_records = [
                serialize_monitoring_record(record)
                for record in records
            ]

            return Response(
                serialized_records,
                status=status.HTTP_200_OK
            )

        except PyMongoError:
            return Response(
                {"error": "Database error while retrieving monitoring records."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    serializer = MonitoringSerializer(data=request.data)

    if not serializer.is_valid():
        return Response(
            serializer.errors,
            status=status.HTTP_400_BAD_REQUEST
        )

    try:
        data = dict(serializer.validated_data)
        project_id = str(data["project_id"])

        project = validate_project(project_id)

        if not project:
            return Response(
                {"error": "Invalid or non-existent project ID."},
                status=status.HTTP_404_NOT_FOUND
            )

        if not can_manage_project(project, request.user):
            return Response(
                {
                    "error": (
                        "You do not have permission to add monitoring "
                        "records to this project. Only the project owner "
                        "or an administrator can perform this action."
                    )
                },
                status=status.HTTP_403_FORBIDDEN
            )

        now = datetime.now(timezone.utc)

        record = {
            "project_id": project_id,
            "monitoring_date": data["monitoring_date"].isoformat(),
            "parameter": data["parameter"],
            "value": data["value"],
            "unit": data["unit"],
            "method": data["method"],
            "notes": data.get("notes", ""),
            "created_by": request.user.id,
            "created_at": now,
            "updated_at": now,
        }

        result = db.monitoring_records.insert_one(record)
        record["_id"] = result.inserted_id

        notify_admins(
            title="New Monitoring Record",
            message=(
                f"A new monitoring record has been submitted "
                f"for project {project_id}."
            ),
            actor_id=request.user.id,
            related_id=result.inserted_id,
        )

        return Response(
            serialize_monitoring_record(record),
            status=status.HTTP_201_CREATED
        )

    except PyMongoError:
        return Response(
            {"error": "Database error while creating monitoring record."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )


# =====================================================
# MONITORING DETAIL API
# GET: Retrieve individual record
# PUT: Update individual record
# DELETE: Delete record and associated evidence
# =====================================================

@api_view(["GET", "PUT", "DELETE"])
@permission_classes([IsAuthenticated])
def monitoring_detail(request, monitoring_id):

    if not ObjectId.is_valid(monitoring_id):
        return Response(
            {"error": "Invalid monitoring record ID."},
            status=status.HTTP_400_BAD_REQUEST
        )

    object_id = ObjectId(monitoring_id)

    try:
        record = db.monitoring_records.find_one({
            "_id": object_id
        })

        if not record:
            return Response(
                {"error": "Monitoring record not found."},
                status=status.HTTP_404_NOT_FOUND
            )

        if request.method == "GET":
            return Response(
                serialize_monitoring_record(record),
                status=status.HTTP_200_OK
            )

        if not can_manage_monitoring_record(record, request.user):
            return Response(
                {
                    "error": (
                        "You do not have permission to modify or delete "
                        "this monitoring record."
                    )
                },
                status=status.HTTP_403_FORBIDDEN
            )

        # Fast precheck. Database conditions below remain authoritative.
        if request.method in ("PUT", "DELETE"):
            if is_monitoring_record_locked(str(object_id)):
                return Response(
                    {
                        "error": (
                            "This monitoring record is locked because its "
                            "evidence belongs to a submitted carbon review. "
                            "It cannot be modified or deleted."
                        )
                    },
                    status=status.HTTP_409_CONFLICT
                )

        # -------------------------------------------------
        # UPDATE MONITORING RECORD
        # -------------------------------------------------

        if request.method == "PUT":

            serializer = MonitoringSerializer(data=request.data)

            if not serializer.is_valid():
                return Response(
                    serializer.errors,
                    status=status.HTTP_400_BAD_REQUEST
                )

            data = dict(serializer.validated_data)
            project_id = str(data["project_id"])

            project = validate_project(project_id)

            if not project:
                return Response(
                    {"error": "Invalid or non-existent project ID."},
                    status=status.HTTP_404_NOT_FOUND
                )

            if not can_manage_project(project, request.user):
                return Response(
                    {
                        "error": (
                            "You do not have permission to move this "
                            "monitoring record to the selected project."
                        )
                    },
                    status=status.HTTP_403_FORBIDDEN
                )

            updated_data = {
                "project_id": project_id,
                "monitoring_date": data["monitoring_date"].isoformat(),
                "parameter": data["parameter"],
                "value": data["value"],
                "unit": data["unit"],
                "method": data["method"],
                "notes": data.get("notes", ""),
                "updated_at": datetime.now(timezone.utc),
            }

            update_result = db.monitoring_records.update_one(
                {
                    "_id": object_id,
                    "review_locked": {"$ne": True},
                },
                {
                    "$set": updated_data
                }
            )

            if update_result.matched_count != 1:

                current_record = db.monitoring_records.find_one({
                    "_id": object_id
                })

                if not current_record:
                    return Response(
                        {"error": "Monitoring record not found."},
                        status=status.HTTP_404_NOT_FOUND
                    )

                return Response(
                    {
                        "error": (
                            "This monitoring record is locked because "
                            "it belongs to a submitted carbon review. "
                            "It cannot be modified."
                        )
                    },
                    status=status.HTTP_409_CONFLICT
                )

            updated_record = db.monitoring_records.find_one({
                "_id": object_id
            })

            if not updated_record:
                return Response(
                    {"error": "Monitoring record not found after update."},
                    status=status.HTTP_404_NOT_FOUND
                )

            if is_admin(request.user):
                owner_id = project.get("created_by")

                if owner_id is not None and owner_id != request.user.id:
                    notify_user(
                        user_id=owner_id,
                        title="Monitoring Record Updated",
                        message=(
                            "An administrator updated a monitoring "
                            "record belonging to your project."
                        ),
                        related_id=object_id,
                    )

            return Response(
                serialize_monitoring_record(updated_record),
                status=status.HTTP_200_OK
            )

        # -------------------------------------------------
        # DELETE MONITORING RECORD AND ITS EVIDENCE
        # -------------------------------------------------

        if request.method == "DELETE":

            def delete_monitoring_transaction(session):

                delete_result = db.monitoring_records.delete_one(
                    {
                        "_id": object_id,
                        "review_locked": {"$ne": True},
                    },
                    session=session,
                )

                if delete_result.deleted_count != 1:

                    current_record = db.monitoring_records.find_one(
                        {"_id": object_id},
                        session=session,
                    )

                    if not current_record:
                        raise MonitoringOperationError(
                            "Monitoring record not found.",
                            status.HTTP_404_NOT_FOUND,
                        )

                    raise MonitoringOperationError(
                        (
                            "This monitoring record is locked because "
                            "it belongs to a submitted carbon review. "
                            "It cannot be deleted."
                        ),
                        status.HTTP_409_CONFLICT,
                    )

                evidence_records = list(
                    db.monitoring_evidence.find(
                        {
                            "monitoring_id": str(object_id)
                        },
                        session=session,
                    )
                )

                db.monitoring_evidence.delete_many(
                    {
                        "monitoring_id": str(object_id)
                    },
                    session=session,
                )

                return [
                    evidence.get("file_path")
                    for evidence in evidence_records
                    if evidence.get("file_path")
                ]

            with client.start_session() as session:
                file_paths = session.with_transaction(
                    delete_monitoring_transaction
                )

            # Filesystem deletion happens only after the DB transaction
            # has successfully committed.
            for file_path in file_paths:
                delete_evidence_file(file_path)

            return Response(
                {
                    "message": (
                        "Monitoring record and associated evidence "
                        "deleted successfully."
                    )
                },
                status=status.HTTP_200_OK
            )

    except MonitoringOperationError as exc:
        return Response(
            {"error": exc.message},
            status=exc.status_code
        )

    except PyMongoError:
        return Response(
            {"error": "Database error while processing monitoring record."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )


# =====================================================
# EVIDENCE LIST AND UPLOAD API
# GET: List evidence
# POST: Upload evidence
# =====================================================

@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
@parser_classes([MultiPartParser, FormParser])
def monitoring_evidence_list(request, monitoring_id):

    if not ObjectId.is_valid(monitoring_id):
        return Response(
            {"error": "Invalid monitoring record ID."},
            status=status.HTTP_400_BAD_REQUEST
        )

    try:
        monitoring_record = db.monitoring_records.find_one({
            "_id": ObjectId(monitoring_id)
        })

        if not monitoring_record:
            return Response(
                {"error": "Monitoring record not found."},
                status=status.HTTP_404_NOT_FOUND
            )

        if request.method == "GET":

            evidence_records = db.monitoring_evidence.find({
                "monitoring_id": monitoring_id
            }).sort("uploaded_at", -1)

            return Response(
                [serialize_evidence(item) for item in evidence_records],
                status=status.HTTP_200_OK
            )

        if not can_manage_monitoring_record(
            monitoring_record,
            request.user
        ):
            return Response(
                {
                    "error": (
                        "You do not have permission to upload evidence "
                        "to this project's monitoring record."
                    )
                },
                status=status.HTTP_403_FORBIDDEN
            )

        # Reject uploads to records already included in a carbon review.
        # The transactional update below remains the authoritative check
        # against a lock applied concurrently with this request.
        if is_monitoring_record_locked(monitoring_id):
            return Response(
                {
                    "error": (
                        "Evidence cannot be uploaded because this "
                        "monitoring record is locked for carbon review."
                    )
                },
                status=status.HTTP_409_CONFLICT
            )

        uploaded_file = request.FILES.get("file")

        if not uploaded_file:
            return Response(
                {"error": "Please select a file to upload."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if uploaded_file.size <= 0:
            return Response(
                {"error": "Empty files cannot be uploaded."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if uploaded_file.size > MAX_EVIDENCE_SIZE:
            return Response(
                {"error": "File size cannot exceed 10 MB."},
                status=status.HTTP_400_BAD_REQUEST
            )

        original_filename = os.path.basename(
            uploaded_file.name.replace("\\", "/")
        )

        extension = Path(original_filename).suffix.lower()

        if extension not in ALLOWED_EVIDENCE_TYPES:
            return Response(
                {
                    "error": (
                        "Unsupported file type. Allowed: JPG, JPEG, "
                        "PNG, WebP and PDF."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        if not validate_file_signature(uploaded_file, extension):
            return Response(
                {
                    "error": (
                        "The uploaded file content does not match "
                        "its extension."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        description = str(
            request.data.get("description", "")
        ).strip()

        if len(description) > 500:
            return Response(
                {"error": "Description cannot exceed 500 characters."},
                status=status.HTTP_400_BAD_REQUEST
            )

        evidence_id = ObjectId()
        stored_filename = f"{uuid.uuid4().hex}{extension}"

        relative_path = (
            Path(EVIDENCE_DIRECTORY)
            / monitoring_id
            / stored_filename
        )

        relative_path_string = relative_path.as_posix()
        absolute_path = get_evidence_path(relative_path_string)

        absolute_path.parent.mkdir(
            parents=True,
            exist_ok=True
        )

        try:
            with absolute_path.open("wb") as destination:
                for chunk in uploaded_file.chunks():
                    destination.write(chunk)

            now = datetime.now(timezone.utc)

            evidence_document = {
                "_id": evidence_id,
                "monitoring_id": monitoring_id,
                "original_filename": original_filename,
                "stored_filename": stored_filename,
                "file_path": relative_path_string,
                "file_type": ALLOWED_EVIDENCE_TYPES[extension],
                "file_size": uploaded_file.size,
                "description": description,
                "uploaded_by": request.user.id,
                "uploaded_at": now,
            }

            def upload_evidence_transaction(session):

                # Touch the parent record inside the same transaction.
                # This coordinates evidence uploads with concurrent
                # monitoring deletion and carbon-review submission.
                parent_result = db.monitoring_records.update_one(
                    {
                        "_id": ObjectId(monitoring_id),
                        "review_locked": {"$ne": True},
                    },
                    {
                        "$inc": {
                            "evidence_upload_version": 1
                        }
                    },
                    session=session,
                )

                if parent_result.matched_count != 1:
                    current_parent = db.monitoring_records.find_one(
                        {
                            "_id": ObjectId(monitoring_id)
                        },
                        session=session,
                    )

                    if (
                        current_parent
                        and current_parent.get("review_locked") is True
                    ):
                        raise MonitoringOperationError(
                            (
                                "Evidence cannot be uploaded because this "
                                "monitoring record is locked for carbon review."
                            ),
                            status.HTTP_409_CONFLICT,
                        )

                    raise MonitoringOperationError(
                        "Monitoring record no longer exists.",
                        status.HTTP_404_NOT_FOUND,
                    )

                db.monitoring_evidence.insert_one(
                    evidence_document,
                    session=session,
                )

                return True

            with client.start_session() as session:
                session.with_transaction(
                    upload_evidence_transaction
                )

        except Exception:
            # MongoDB transaction failures must not leave an orphan file.
            delete_evidence_file(relative_path_string)
            raise

        notify_admins(
            title="New Monitoring Evidence",
            message=(
                f"New evidence ({original_filename}) has been uploaded "
                f"for monitoring record {monitoring_id}."
            ),
            actor_id=request.user.id,
            related_id=monitoring_id,
        )

        return Response(
            serialize_evidence(evidence_document),
            status=status.HTTP_201_CREATED
        )

    except MonitoringOperationError as exc:
        return Response(
            {"error": exc.message},
            status=exc.status_code
        )

    except PyMongoError:
        return Response(
            {
                "error": (
                    "Database error while processing monitoring evidence."
                )
            },
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )

    except OSError:
        return Response(
            {"error": "Unable to save the uploaded evidence file."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )


# =====================================================
# EVIDENCE DETAIL API
# GET: View or download evidence
# DELETE: Delete evidence
# =====================================================

@api_view(["GET", "DELETE"])
@permission_classes([IsAuthenticated])
def monitoring_evidence_detail(request, evidence_id):

    if not ObjectId.is_valid(evidence_id):
        return Response(
            {"error": "Invalid evidence ID."},
            status=status.HTTP_400_BAD_REQUEST
        )

    try:
        evidence_object_id = ObjectId(evidence_id)

        evidence = db.monitoring_evidence.find_one({
            "_id": evidence_object_id
        })

        if not evidence:
            return Response(
                {"error": "Evidence not found."},
                status=status.HTTP_404_NOT_FOUND
            )

        monitoring_id = str(
            evidence.get("monitoring_id", "")
        )

        if not ObjectId.is_valid(monitoring_id):
            return Response(
                {"error": "Associated monitoring record is invalid."},
                status=status.HTTP_404_NOT_FOUND
            )

        monitoring_record = db.monitoring_records.find_one({
            "_id": ObjectId(monitoring_id)
        })

        if not monitoring_record:
            return Response(
                {"error": "Associated monitoring record not found."},
                status=status.HTTP_404_NOT_FOUND
            )

        if request.method == "DELETE":

            if not can_manage_monitoring_record(
                monitoring_record,
                request.user
            ):
                return Response(
                    {
                        "error": (
                            "You do not have permission to delete "
                            "evidence from this project."
                        )
                    },
                    status=status.HTTP_403_FORBIDDEN
                )

            # Fast precheck. The conditional delete below is authoritative.
            if is_evidence_locked(str(evidence_object_id)):
                return Response(
                    {
                        "error": (
                            "This evidence is locked because it belongs "
                            "to a submitted carbon review. It cannot "
                            "be deleted."
                        )
                    },
                    status=status.HTTP_409_CONFLICT
                )

            delete_result = db.monitoring_evidence.delete_one(
                {
                    "_id": evidence_object_id,
                    "review_locked": {"$ne": True},
                }
            )

            if delete_result.deleted_count != 1:

                current_evidence = db.monitoring_evidence.find_one({
                    "_id": evidence_object_id
                })

                if not current_evidence:
                    return Response(
                        {"error": "Evidence not found."},
                        status=status.HTTP_404_NOT_FOUND
                    )

                return Response(
                    {
                        "error": (
                            "This evidence is locked because it belongs "
                            "to a submitted carbon review. It cannot "
                            "be deleted."
                        )
                    },
                    status=status.HTTP_409_CONFLICT
                )

            delete_evidence_file(evidence.get("file_path"))

            return Response(
                {"message": "Evidence deleted successfully."},
                status=status.HTTP_200_OK
            )

        file_path = get_evidence_path(
            evidence.get("file_path", "")
        )

        if not file_path.is_file():
            return Response(
                {"error": "Evidence file is missing from storage."},
                status=status.HTTP_404_NOT_FOUND
            )

        content_type = evidence.get(
            "file_type",
            "application/octet-stream"
        )

        download = request.query_params.get(
            "download", ""
        ).lower() in ("1", "true", "yes")

        response = FileResponse(
            file_path.open("rb"),
            content_type=content_type,
            as_attachment=download,
            filename=evidence.get(
                "original_filename",
                "evidence"
            )
        )

        response["X-Content-Type-Options"] = "nosniff"
        response["Cache-Control"] = "private, no-store"

        return response

    except MonitoringOperationError as exc:
        return Response(
            {"error": exc.message},
            status=exc.status_code
        )

    except PyMongoError:
        return Response(
            {"error": "Database error while retrieving evidence."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )

    except (OSError, ValueError):
        return Response(
            {"error": "Unable to access the evidence file."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )
