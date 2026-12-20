
import logging
from datetime import datetime, timezone

from bson import ObjectId
from pymongo.errors import PyMongoError

from django.contrib.auth import get_user_model
from django.db.models import Q

from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework import status

from config.mongodb import db
from notifications.views import create_notification

from .serializers import ProjectSerializer


logger = logging.getLogger(__name__)
User = get_user_model()


# =========================================================
# CONSTANTS
# =========================================================

EDITABLE_PROJECT_STATUSES = ["Planning", "Ongoing"]


# =========================================================
# COMMON HELPERS
# =========================================================

def make_json_safe(value):
    """Convert MongoDB and Python values into JSON-safe values."""

    if isinstance(value, ObjectId):
        return str(value)

    if isinstance(value, datetime):
        return value.isoformat()

    if isinstance(value, dict):
        return {
            key: make_json_safe(item)
            for key, item in value.items()
            if key != "_id"
        }

    if isinstance(value, list):
        return [make_json_safe(item) for item in value]

    return value


def serialize_project(project):
    """Convert MongoDB project document into frontend format."""

    if not project:
        return None

    project_data = make_json_safe(project)

    project_data["project_id"] = str(project["_id"])
    project_data["state"] = project.get("state", "")
    project_data["latitude"] = project.get("latitude")
    project_data["longitude"] = project.get("longitude")
    project_data["boundary"] = make_json_safe(
        project.get("boundary")
    )

    # Preserve project ownership information.
    # Required by frontend monitoring permissions.
    project_data["created_by"] = project.get("created_by")
    project_data["created_by_username"] = project.get(
        "created_by_username", ""
    )

    return project_data


def is_admin(user):
    """Check whether the authenticated user is an administrator."""

    return user.is_authenticated and (
        user.is_staff or user.is_superuser
    )


def can_edit_project(project, user, project_id):
    """
    Check project editing permission.

    New projects:
        Owner or admin can edit.

    Legacy projects without created_by:
        The user who owns a Changes Requested verification
        request can edit the project.

    Admin:
        Can edit project information regardless of ownership.
    """

    if is_admin(user):
        return True

    if project.get("created_by") == user.id:
        return True

    # Legacy project ownership recovery.
    correction_request = db.verification_requests.find_one(
        {
            "project_id": str(project_id),
            "requested_by": user.id,
            "status": "Changes Requested",
        },
        sort=[("requested_at", -1)],
    )

    return correction_request is not None


def serialize_error(message):
    return {"error": message}


# =========================================================
# PROJECT NOTIFICATIONS
# =========================================================

def notify_project_created(project, creator):
    """
    Notify active administrators when a new project is created.

    Notification failures must not interrupt project creation.
    """

    try:
        administrators = User.objects.filter(
            Q(is_staff=True) | Q(is_superuser=True),
            is_active=True,
        )

        for administrator in administrators:
            # Do not notify the creator about their own action.
            if administrator.id == creator.id:
                continue

            create_notification(
                user_id=administrator.id,
                title="New Project Submitted",
                message=(
                    f"{creator.username} created a new project: "
                    f"{project.get('name', 'Untitled Project')}."
                ),
                notification_type="project",
                related_id=project.get("_id"),
            )

    except Exception:
        # Notification failures must not affect the main operation.
        pass


# =========================================================
# PROJECT LIST / CREATE
# =========================================================

@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def project_list(request):

    # -----------------------------------------------------
    # GET: RETRIEVE PROJECTS
    # -----------------------------------------------------

    if request.method == "GET":

        try:
            projects = list(
                db.projects.find().sort("created_at", -1)
            )

            return Response(
                [
                    serialize_project(project)
                    for project in projects
                ],
                status=status.HTTP_200_OK,
            )

        except PyMongoError:
            logger.exception("Failed to retrieve projects from MongoDB.")
            return Response(
                serialize_error("Unable to retrieve projects."),
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    # -----------------------------------------------------
    # POST: CREATE PROJECT
    # -----------------------------------------------------

    serializer = ProjectSerializer(data=request.data)

    if not serializer.is_valid():
        return Response(
            serializer.errors,
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        project_data = dict(serializer.validated_data)

        project_status = project_data.get("status")

        if project_status not in EDITABLE_PROJECT_STATUSES:
            return Response(
                serialize_error(
                    "New projects can only be created with Planning "
                    "or Ongoing status."
                ),
                status=status.HTTP_400_BAD_REQUEST,
            )

        if project_data.get("start_date"):
            project_data["start_date"] = (
                project_data["start_date"].isoformat()
            )

        now = datetime.now(timezone.utc)

        project_data["created_at"] = now
        project_data["updated_at"] = now

        # Record project ownership.
        project_data["created_by"] = request.user.id
        project_data["created_by_username"] = request.user.username

        result = db.projects.insert_one(project_data)

        created_project = db.projects.find_one(
            {"_id": result.inserted_id}
        )

        # Notify administrators about the newly created project.
        notify_project_created(
            created_project,
            request.user,
        )

        return Response(
            {
                "message": "Project created successfully.",
                **serialize_project(created_project),
            },
            status=status.HTTP_201_CREATED,
        )

    except PyMongoError:
        return Response(
            serialize_error("Unable to create project."),
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )


# =========================================================
# PROJECT DETAIL / UPDATE / DELETE
# =========================================================

@api_view(["GET", "PUT", "DELETE"])
@permission_classes([IsAuthenticated])
def project_detail(request, project_id):

    if not ObjectId.is_valid(project_id):
        return Response(
            serialize_error("Invalid project ID."),
            status=status.HTTP_400_BAD_REQUEST,
        )

    object_id = ObjectId(project_id)

    try:
        project = db.projects.find_one(
            {"_id": object_id}
        )

        if not project:
            return Response(
                serialize_error("Project not found."),
                status=status.HTTP_404_NOT_FOUND,
            )

        # -------------------------------------------------
        # GET: VIEW PROJECT
        # -------------------------------------------------

        if request.method == "GET":
            return Response(
                serialize_project(project),
                status=status.HTTP_200_OK,
            )

        # -------------------------------------------------
        # CHECK EDIT PERMISSION
        # -------------------------------------------------

        if not can_edit_project(
            project,
            request.user,
            project_id,
        ):
            return Response(
                serialize_error(
                    "You do not have permission to modify this project."
                ),
                status=status.HTTP_403_FORBIDDEN,
            )

        current_project_status = project.get("status")

        # -------------------------------------------------
        # PUT: UPDATE PROJECT
        # -------------------------------------------------

        if request.method == "PUT":

            # Project information can only be edited while
            # the project is in Planning or Ongoing status.
            if current_project_status not in EDITABLE_PROJECT_STATUSES:
                return Response(
                    serialize_error(
                        "This project cannot be edited while its "
                        f"status is '{current_project_status}'."
                    ),
                    status=status.HTTP_409_CONFLICT,
                )

            serializer = ProjectSerializer(
                data=request.data,
                partial=True,
            )

            if not serializer.is_valid():
                return Response(
                    serializer.errors,
                    status=status.HTTP_400_BAD_REQUEST,
                )

            update_data = dict(serializer.validated_data)

            # Project status is managed by the verification
            # workflow, not by the project editing form.
            requested_status = update_data.pop("status", None)

            if (
                requested_status is not None
                and requested_status != current_project_status
            ):
                return Response(
                    serialize_error(
                        "Project status cannot be changed manually. "
                        "Use the verification workflow."
                    ),
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if update_data.get("start_date"):
                update_data["start_date"] = (
                    update_data["start_date"].isoformat()
                )

            # Prevent changes to protected fields.
            update_data.pop("_id", None)
            update_data.pop("project_id", None)
            update_data.pop("created_by", None)
            update_data.pop("created_by_username", None)
            update_data.pop("created_at", None)

            update_data["updated_at"] = datetime.now(timezone.utc)

            result = db.projects.update_one(
                {
                    "_id": object_id,
                    "status": current_project_status,
                },
                {
                    "$set": update_data
                },
            )

            if result.modified_count == 0:
                # A no-op update is acceptable if the project
                # still exists and its status has not changed.
                latest_project = db.projects.find_one(
                    {"_id": object_id}
                )

                if (
                    not latest_project
                    or latest_project.get("status")
                    != current_project_status
                ):
                    return Response(
                        serialize_error(
                            "Project changed during editing. "
                            "Refresh and try again."
                        ),
                        status=status.HTTP_409_CONFLICT,
                    )

            updated_project = db.projects.find_one(
                {"_id": object_id}
            )

            return Response(
                {
                    "message": "Project updated successfully.",
                    **serialize_project(updated_project),
                },
                status=status.HTTP_200_OK,
            )

        # -------------------------------------------------
        # DELETE: DELETE PROJECT
        # -------------------------------------------------

        if request.method == "DELETE":

            # Preserve verification history.
            verification_history = (
                db.verification_requests.find_one(
                    {"project_id": project_id}
                )
            )

            if verification_history:
                return Response(
                    serialize_error(
                        "This project has verification history and "
                        "cannot be deleted."
                    ),
                    status=status.HTTP_409_CONFLICT,
                )

            # Preserve monitoring records.
            monitoring_history = db.monitoring_records.find_one(
                {"project_id": project_id}
            )

            if monitoring_history:
                return Response(
                    serialize_error(
                        "This project has monitoring records and "
                        "cannot be deleted."
                    ),
                    status=status.HTTP_409_CONFLICT,
                )

            result = db.projects.delete_one(
                {
                    "_id": object_id,
                    "status": current_project_status,
                }
            )

            if result.deleted_count != 1:
                return Response(
                    serialize_error(
                        "Project could not be deleted. Refresh and retry."
                    ),
                    status=status.HTTP_409_CONFLICT,
                )

            return Response(
                {"message": "Project deleted successfully."},
                status=status.HTTP_200_OK,
            )

    except PyMongoError:
        return Response(
            serialize_error(
                "A database error occurred while processing the project."
            ),
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )
