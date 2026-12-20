
from datetime import datetime, timezone

from bson import ObjectId
from pymongo.errors import PyMongoError

from django.contrib.auth import get_user_model
from django.db.models import Q

from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework import status

from config.mongodb import db, client
from notifications.views import create_notification

from .serializers import (
    VerificationRequestSerializer,
    VerificationDecisionSerializer,
)


# =========================================================
# CONSTANTS
# =========================================================

ACTIVE_STATUSES = ["Pending", "Under Review"]
ALLOWED_PROJECT_STATUSES = ["Planning", "Ongoing"]

User = get_user_model()


# =========================================================
# CUSTOM EXCEPTIONS
# =========================================================

class VerificationError(Exception):

    def __init__(
        self,
        message,
        status_code=status.HTTP_400_BAD_REQUEST,
    ):
        self.message = message
        self.status_code = status_code
        super().__init__(message)


# =========================================================
# COMMON HELPERS
# =========================================================

def current_time():
    return datetime.now(timezone.utc)


def json_safe(value):

    if isinstance(value, ObjectId):
        return str(value)

    if isinstance(value, datetime):
        return value.isoformat()

    if isinstance(value, dict):
        return {
            key: json_safe(item)
            for key, item in value.items()
            if key != "_id"
        }

    if isinstance(value, list):
        return [json_safe(item) for item in value]

    return value


def serialize_request(document):

    if not document:
        return None

    result = json_safe(document)
    result["verification_id"] = str(document["_id"])

    return result


def is_reviewer(user):

    return user.is_authenticated and (
        user.is_staff or user.is_superuser
    )


def can_access_request(document, user):

    return (
        is_reviewer(user)
        or document.get("requested_by") == user.id
    )


# =========================================================
# NOTIFICATION HELPERS
# =========================================================

def notify_verification_admins(
    verification,
    actor,
    is_resubmission=False,
):
    """
    Notify active administrators when a verification
    request is submitted or resubmitted.
    """

    try:
        administrators = User.objects.filter(
            Q(is_staff=True) | Q(is_superuser=True),
            is_active=True,
        )

        project_name = (
            verification.get("project_name")
            or "Untitled Project"
        )

        if is_resubmission:
            title = "Project Verification Resubmitted"
            message = (
                f"{actor.username} resubmitted "
                f"'{project_name}' for verification."
            )
        else:
            title = "New Verification Request"
            message = (
                f"{actor.username} submitted "
                f"'{project_name}' for verification."
            )

        for administrator in administrators:

            if administrator.id == actor.id:
                continue

            create_notification(
                user_id=administrator.id,
                title=title,
                message=message,
                notification_type="verification",
                related_id=verification.get("_id"),
            )

    except Exception:
        # Notifications must not interrupt verification operations.
        pass


def notify_verification_owner(
    verification,
    title,
    message,
):
    """
    Notify the original verification requester.

    Uses requested_by from the verification document.
    """

    try:
        owner_id = verification.get("requested_by")

        if owner_id is None:
            return

        create_notification(
            user_id=owner_id,
            title=title,
            message=message,
            notification_type="verification",
            related_id=verification.get("_id"),
        )

    except Exception:
        # Notification failures must not affect the main workflow.
        pass


# =========================================================
# AUDIT LOG
# =========================================================

def write_audit_log(
    session,
    verification_id,
    project_id,
    action,
    actor_id,
    from_status=None,
    to_status=None,
    comments="",
):

    db.verification_audit_logs.insert_one(
        {
            "verification_id": str(verification_id),
            "project_id": str(project_id),
            "action": action,
            "actor_id": actor_id,
            "from_status": from_status,
            "to_status": to_status,
            "comments": comments,
            "created_at": current_time(),
        },
        session=session,
    )


# =========================================================
# VERIFICATION LIST / SUBMISSION
# =========================================================

@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def verification_list(request):

    # -----------------------------------------------------
    # GET: LIST REQUESTS
    # -----------------------------------------------------

    if request.method == "GET":

        try:
            query = {}

            if not is_reviewer(request.user):
                query["requested_by"] = request.user.id

            documents = list(
                db.verification_requests.find(query).sort(
                    "requested_at", -1
                )
            )

            return Response(
                [
                    serialize_request(item)
                    for item in documents
                ],
                status=status.HTTP_200_OK,
            )

        except PyMongoError:
            return Response(
                {"error": "Unable to retrieve verification requests."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    # -----------------------------------------------------
    # POST: SUBMIT OR RESUBMIT
    # -----------------------------------------------------

    serializer = VerificationRequestSerializer(
        data=request.data
    )

    if not serializer.is_valid():
        return Response(
            serializer.errors,
            status=status.HTTP_400_BAD_REQUEST,
        )

    project_id = serializer.validated_data["project_id"]
    reason = serializer.validated_data["reason"]

    project_object_id = ObjectId(project_id)
    created_at = current_time()

    request_document = {
        "project_id": project_id,
        "project_name": "",
        "requested_by": request.user.id,
        "requested_by_username": request.user.username,
        "reason": reason,
        "status": "Pending",
        "comments": "",
        "requested_at": created_at,
        "reviewed_by": None,
        "reviewed_by_username": None,
        "reviewed_at": None,
        "updated_at": created_at,
        "project_status_before": None,
    }

    try:

        def submit_transaction(session):

            project = db.projects.find_one(
                {"_id": project_object_id},
                session=session,
            )

            if not project:
                raise VerificationError(
                    "Project not found.",
                    status.HTTP_404_NOT_FOUND,
                )

            # ---------------------------------------------
            # CHECK PROJECT OWNERSHIP
            # ---------------------------------------------

            project_owner = project.get("created_by")

            if project_owner is not None:
                if (
                    project_owner != request.user.id
                    and not is_reviewer(request.user)
                ):
                    raise VerificationError(
                        "You can only submit your own projects "
                        "for verification.",
                        status.HTTP_403_FORBIDDEN,
                    )

            # ---------------------------------------------
            # CHECK PREVIOUS VERIFICATION HISTORY
            # ---------------------------------------------

            latest_request = db.verification_requests.find_one(
                {"project_id": project_id},
                sort=[("requested_at", -1)],
                session=session,
            )

            if latest_request:

                previous_status = latest_request.get("status")
                previous_requester = latest_request.get("requested_by")

                if previous_status in ACTIVE_STATUSES:
                    raise VerificationError(
                        (
                            "An active verification request already "
                            "exists for this project. Verification ID: "
                            f"{latest_request['_id']}"
                        ),
                        status.HTTP_409_CONFLICT,
                    )

                if previous_status == "Rejected":
                    raise VerificationError(
                        (
                            "This project was permanently rejected. "
                            "A new verification request cannot be submitted."
                        ),
                        status.HTTP_403_FORBIDDEN,
                    )

                if previous_status == "Changes Requested":

                    if (
                        previous_requester != request.user.id
                        and not is_reviewer(request.user)
                    ):
                        raise VerificationError(
                            (
                                "Only the original requester can "
                                "resubmit this project after corrections."
                            ),
                            status.HTTP_403_FORBIDDEN,
                        )

                elif previous_status not in [
                    "Approved",
                    "Changes Requested",
                ]:
                    raise VerificationError(
                        "The previous verification request has an "
                        "unsupported status.",
                        status.HTTP_409_CONFLICT,
                    )

                if previous_status == "Approved":
                    raise VerificationError(
                        "This project has already been approved.",
                        status.HTTP_409_CONFLICT,
                    )

            elif project_owner is None and not is_reviewer(request.user):
                # Legacy project with no owner information:
                # its first authenticated requester claims ownership
                # when the verification request is submitted.
                pass

            # ---------------------------------------------
            # CHECK PROJECT STATUS
            # ---------------------------------------------

            project_status = project.get("status")

            if project_status not in ALLOWED_PROJECT_STATUSES:
                raise VerificationError(
                    (
                        "Only projects with Planning or Ongoing "
                        "status can be submitted for verification."
                    ),
                    status.HTTP_400_BAD_REQUEST,
                )

            # ---------------------------------------------
            # UPDATE PROJECT AND CLAIM LEGACY OWNERSHIP
            # ---------------------------------------------

            project_filter = {
                "_id": project_object_id,
                "status": project_status,
            }

            project_changes = {
                "status": "Under Verification",
                "updated_at": created_at,
            }

            if project_owner is None and not is_reviewer(request.user):
                project_filter["created_by"] = {"$exists": False}
                project_changes["created_by"] = request.user.id
                project_changes["created_by_username"] = request.user.username

            project_update = db.projects.update_one(
                project_filter,
                {"$set": project_changes},
                session=session,
            )

            if project_update.modified_count != 1:
                raise VerificationError(
                    (
                        "Project status or ownership changed during "
                        "submission. Refresh and try again."
                    ),
                    status.HTTP_409_CONFLICT,
                )

            # ---------------------------------------------
            # CREATE NEW VERIFICATION REQUEST
            # ---------------------------------------------

            request_document["project_name"] = project.get(
                "name",
                project.get("project_name", ""),
            )

            request_document["project_status_before"] = project_status

            result = db.verification_requests.insert_one(
                request_document.copy(),
                session=session,
            )

            verification_id = result.inserted_id

            # ---------------------------------------------
            # AUDIT LOG
            # ---------------------------------------------

            write_audit_log(
                session=session,
                verification_id=verification_id,
                project_id=project_id,
                action="Resubmitted" if latest_request else "Submitted",
                actor_id=request.user.id,
                from_status=(
                    latest_request.get("status")
                    if latest_request else None
                ),
                to_status="Pending",
                comments=reason,
            )

            return {
                "verification_id": verification_id,
                "is_resubmission": latest_request is not None,
            }

        # ---------------------------------------------
        # COMMIT TRANSACTION
        # ---------------------------------------------

        with client.start_session() as session:
            transaction_result = session.with_transaction(
                submit_transaction
            )

        verification_id = transaction_result["verification_id"]

        saved_request = db.verification_requests.find_one(
            {"_id": verification_id}
        )

        # ---------------------------------------------
        # NOTIFY ADMINISTRATORS AFTER COMMIT
        # ---------------------------------------------

        if saved_request:
            notify_verification_admins(
                verification=saved_request,
                actor=request.user,
                is_resubmission=transaction_result["is_resubmission"],
            )

        return Response(
            {
                "message": "Verification request submitted successfully.",
                "verification": serialize_request(saved_request),
            },
            status=status.HTTP_201_CREATED,
        )

    except VerificationError as error:
        return Response(
            {"error": error.message},
            status=error.status_code,
        )

    except PyMongoError:
        return Response(
            {
                "error": (
                    "Database transaction failed while submitting "
                    "the verification request."
                )
            },
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )


# =========================================================
# VERIFICATION DETAIL / REVIEW
# =========================================================

@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def verification_detail(request, verification_id):

    if not ObjectId.is_valid(verification_id):
        return Response(
            {"error": "Invalid verification request ID."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    object_id = ObjectId(verification_id)

    # -----------------------------------------------------
    # GET: REQUEST DETAILS AND AUDIT HISTORY
    # -----------------------------------------------------

    if request.method == "GET":

        try:
            document = db.verification_requests.find_one(
                {"_id": object_id}
            )

            if not document:
                return Response(
                    {"error": "Verification request not found."},
                    status=status.HTTP_404_NOT_FOUND,
                )

            if not can_access_request(document, request.user):
                return Response(
                    {
                        "error": (
                            "You do not have permission to view "
                            "this verification request."
                        )
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )

            audit_logs = list(
                db.verification_audit_logs.find(
                    {"verification_id": verification_id}
                ).sort("created_at", 1)
            )

            return Response(
                {
                    "verification": serialize_request(document),
                    "history": json_safe(audit_logs),
                },
                status=status.HTTP_200_OK,
            )

        except PyMongoError:
            return Response(
                {"error": "Unable to retrieve verification details."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    # -----------------------------------------------------
    # POST: ADMIN REVIEW
    # -----------------------------------------------------

    if not is_reviewer(request.user):
        return Response(
            {
                "error": (
                    "Only staff members or administrators can "
                    "review verification requests."
                )
            },
            status=status.HTTP_403_FORBIDDEN,
        )

    decision_serializer = VerificationDecisionSerializer(
        data=request.data
    )

    if not decision_serializer.is_valid():
        return Response(
            decision_serializer.errors,
            status=status.HTTP_400_BAD_REQUEST,
        )

    action = decision_serializer.validated_data["action"]
    comments = decision_serializer.validated_data["comments"]
    timestamp = current_time()

    try:

        def review_transaction(session):

            document = db.verification_requests.find_one(
                {"_id": object_id},
                session=session,
            )

            if not document:
                raise VerificationError(
                    "Verification request not found.",
                    status.HTTP_404_NOT_FOUND,
                )

            current_status = document.get("status")

            if current_status not in ACTIVE_STATUSES:
                raise VerificationError(
                    "This verification request has already been processed.",
                    status.HTTP_409_CONFLICT,
                )

            # ---------------------------------------------
            # DETERMINE NEXT STATUS
            # ---------------------------------------------

            if action == "start_review":

                if current_status != "Pending":
                    raise VerificationError(
                        "Only Pending requests can start review."
                    )

                new_status = "Under Review"

            elif action == "approve":

                if current_status != "Under Review":
                    raise VerificationError(
                        "Start the review before approving this request."
                    )

                new_status = "Approved"

            elif action == "reject":

                if current_status != "Under Review":
                    raise VerificationError(
                        "Start the review before rejecting this request."
                    )

                new_status = "Rejected"

            elif action == "request_changes":

                if current_status != "Under Review":
                    raise VerificationError(
                        "Start the review before requesting corrections."
                    )

                new_status = "Changes Requested"

            else:
                raise VerificationError("Invalid verification action.")

            # ---------------------------------------------
            # FIND LINKED PROJECT
            # ---------------------------------------------

            project_id = document.get("project_id")

            if not project_id or not ObjectId.is_valid(project_id):
                raise VerificationError(
                    "The linked project ID is invalid."
                )

            project_object_id = ObjectId(project_id)

            project = db.projects.find_one(
                {"_id": project_object_id},
                session=session,
            )

            if not project:
                raise VerificationError(
                    "The linked project no longer exists.",
                    status.HTTP_404_NOT_FOUND,
                )

            # ---------------------------------------------
            # UPDATE REQUEST
            # ---------------------------------------------

            update_fields = {
                "status": new_status,
                "reviewed_by": request.user.id,
                "reviewed_by_username": request.user.username,
                "reviewed_at": timestamp,
                "updated_at": timestamp,
            }

            if comments:
                update_fields["comments"] = comments

            request_update = db.verification_requests.update_one(
                {
                    "_id": object_id,
                    "status": current_status,
                },
                {"$set": update_fields},
                session=session,
            )

            if request_update.modified_count != 1:
                raise VerificationError(
                    "Another reviewer updated this request. Refresh and retry.",
                    status.HTTP_409_CONFLICT,
                )

            # ---------------------------------------------
            # APPROVAL
            # ---------------------------------------------

            if new_status == "Approved":

                current_project_status = project.get("status")

                if current_project_status == "Under Verification":

                    project_update = db.projects.update_one(
                        {
                            "_id": project_object_id,
                            "status": "Under Verification",
                        },
                        {
                            "$set": {
                                "status": "Verified",
                                "updated_at": timestamp,
                            }
                        },
                        session=session,
                    )

                    if project_update.modified_count != 1:
                        raise VerificationError(
                            "Project status changed during approval. "
                            "The decision was not committed.",
                            status.HTTP_409_CONFLICT,
                        )

                elif current_project_status != "Verified":
                    raise VerificationError(
                        (
                            "The project cannot be approved because "
                            f"its current status is '{current_project_status}'."
                        ),
                        status.HTTP_409_CONFLICT,
                    )

            # ---------------------------------------------
            # TEMPORARY / PERMANENT REJECTION
            # RESTORE PREVIOUS PROJECT STATUS
            # ---------------------------------------------

            elif new_status in ["Rejected", "Changes Requested"]:

                previous_status = document.get(
                    "project_status_before",
                    "Ongoing",
                )

                if previous_status not in ALLOWED_PROJECT_STATUSES:
                    previous_status = "Ongoing"

                current_project_status = project.get("status")

                if current_project_status == "Under Verification":

                    project_update = db.projects.update_one(
                        {
                            "_id": project_object_id,
                            "status": "Under Verification",
                        },
                        {
                            "$set": {
                                "status": previous_status,
                                "updated_at": timestamp,
                            }
                        },
                        session=session,
                    )

                    if project_update.modified_count != 1:
                        raise VerificationError(
                            "Project status changed during restoration. "
                            "Please refresh and retry.",
                            status.HTTP_409_CONFLICT,
                        )

                elif current_project_status == previous_status:
                    # Already restored; keep it unchanged.
                    pass

                else:
                    raise VerificationError(
                        (
                            "Cannot reject this request because the "
                            f"project currently has status "
                            f"'{current_project_status}'."
                        ),
                        status.HTTP_409_CONFLICT,
                    )

            # ---------------------------------------------
            # WRITE AUDIT LOG
            # ---------------------------------------------

            write_audit_log(
                session=session,
                verification_id=object_id,
                project_id=project_id,
                action=action.replace("_", " ").title(),
                actor_id=request.user.id,
                from_status=current_status,
                to_status=new_status,
                comments=comments,
            )

            return new_status

        # ---------------------------------------------
        # COMMIT TRANSACTION
        # ---------------------------------------------

        with client.start_session() as session:
            new_status = session.with_transaction(
                review_transaction
            )

        updated_document = db.verification_requests.find_one(
            {"_id": object_id}
        )

        # ---------------------------------------------
        # NOTIFY PROJECT OWNER AFTER COMMIT
        # ---------------------------------------------

        if updated_document:

            project_name = (
                updated_document.get("project_name")
                or "Your project"
            )

            if new_status == "Under Review":

                notify_verification_owner(
                    updated_document,
                    "Verification Review Started",
                    (
                        f"The verification review for "
                        f"'{project_name}' has started."
                    ),
                )

            elif new_status == "Approved":

                notify_verification_owner(
                    updated_document,
                    "Project Approved",
                    (
                        f"Your project '{project_name}' has been "
                        "approved and marked as Verified."
                    ),
                )

            elif new_status == "Rejected":

                decision_message = (
                    f"Your project '{project_name}' was rejected."
                )

                if comments:
                    decision_message += f" Reviewer comments: {comments}"

                notify_verification_owner(
                    updated_document,
                    "Project Rejected",
                    decision_message,
                )

            elif new_status == "Changes Requested":

                decision_message = (
                    f"Changes have been requested for "
                    f"'{project_name}'. Please review the feedback."
                )

                if comments:
                    decision_message += f" Reviewer comments: {comments}"

                notify_verification_owner(
                    updated_document,
                    "Project Changes Requested",
                    decision_message,
                )

        return Response(
            {
                "message": "Verification request updated successfully.",
                "verification": serialize_request(updated_document),
            },
            status=status.HTTP_200_OK,
        )

    except VerificationError as error:
        return Response(
            {"error": error.message},
            status=error.status_code,
        )

    except PyMongoError:
        return Response(
            {
                "error": (
                    "Database transaction failed while processing "
                    "the verification decision."
                )
            },
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )
