
from datetime import datetime, timezone

from bson import ObjectId
from bson.errors import InvalidId
from pymongo.errors import PyMongoError

from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework import status

from config.mongodb import db


# ==================================================
# COMMON HELPERS
# ==================================================

def current_time():
    return datetime.now(timezone.utc)


def serialize_notification(notification):
    created_at = notification.get("created_at")

    return {
        "notification_id": str(notification["_id"]),
        "title": notification.get("title", ""),
        "message": notification.get("message", ""),
        "type": notification.get("type", "general"),
        "is_read": notification.get("is_read", False),
        "related_id": notification.get("related_id"),
        "created_at": (
            created_at.isoformat()
            if created_at else None
        ),
    }


# ==================================================
# CREATE NOTIFICATION
# ==================================================

def create_notification(
    user_id,
    title,
    message,
    notification_type="general",
    related_id=None,
):
    """
    Create a notification for a specific user.

    This helper can be imported by projects, monitoring,
    verification, and credits views.
    """

    try:
        notification = {
            "user_id": user_id,
            "title": title,
            "message": message,
            "type": notification_type,
            "is_read": False,
            "related_id": (
                str(related_id)
                if related_id is not None
                else None
            ),
            "created_at": current_time(),
        }

        result = db.notifications.insert_one(notification)

        return str(result.inserted_id)

    except PyMongoError:
        return None


# ==================================================
# LIST USER NOTIFICATIONS
# GET /api/notifications/
# ==================================================

@api_view(["GET"])
@permission_classes([IsAuthenticated])
def notification_list(request):
    try:
        user_id = request.user.id

        notifications = list(
            db.notifications.find({
                "user_id": user_id
            })
            .sort("created_at", -1)
            .limit(100)
        )

        unread_count = db.notifications.count_documents({
            "user_id": user_id,
            "is_read": False,
        })

        return Response({
            "notifications": [
                serialize_notification(item)
                for item in notifications
            ],
            "unread_count": unread_count,
        })

    except PyMongoError:
        return Response(
            {"error": "Unable to retrieve notifications."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )


# ==================================================
# GET UNREAD NOTIFICATION COUNT
# GET /api/notifications/unread-count/
# ==================================================

@api_view(["GET"])
@permission_classes([IsAuthenticated])
def unread_count(request):
    try:
        count = db.notifications.count_documents({
            "user_id": request.user.id,
            "is_read": False,
        })

        return Response({
            "unread_count": count
        })

    except PyMongoError:
        return Response(
            {"error": "Unable to retrieve unread count."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )


# ==================================================
# MARK SINGLE NOTIFICATION AS READ
# PATCH /api/notifications/<id>/read/
# ==================================================

@api_view(["PATCH"])
@permission_classes([IsAuthenticated])
def mark_as_read(request, notification_id):
    try:
        object_id = ObjectId(notification_id)

        result = db.notifications.update_one(
            {
                "_id": object_id,
                "user_id": request.user.id,
            },
            {
                "$set": {
                    "is_read": True,
                    "read_at": current_time(),
                }
            },
        )

        if result.matched_count == 0:
            return Response(
                {"error": "Notification not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        return Response({
            "message": "Notification marked as read."
        })

    except InvalidId:
        return Response(
            {"error": "Invalid notification ID."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    except PyMongoError:
        return Response(
            {"error": "Unable to update notification."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )


# ==================================================
# MARK ALL NOTIFICATIONS AS READ
# PATCH /api/notifications/read-all/
# ==================================================

@api_view(["PATCH"])
@permission_classes([IsAuthenticated])
def mark_all_as_read(request):
    try:
        result = db.notifications.update_many(
            {
                "user_id": request.user.id,
                "is_read": False,
            },
            {
                "$set": {
                    "is_read": True,
                    "read_at": current_time(),
                }
            },
        )

        return Response({
            "message": "Notifications marked as read.",
            "updated_count": result.modified_count,
        })

    except PyMongoError:
        return Response(
            {"error": "Unable to update notifications."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )


# ==================================================
# DELETE SINGLE NOTIFICATION
# DELETE /api/notifications/<id>/
# ==================================================

@api_view(["DELETE"])
@permission_classes([IsAuthenticated])
def delete_notification(request, notification_id):
    try:
        object_id = ObjectId(notification_id)

        result = db.notifications.delete_one({
            "_id": object_id,
            "user_id": request.user.id,
        })

        if result.deleted_count == 0:
            return Response(
                {"error": "Notification not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        return Response({
            "message": "Notification deleted successfully."
        })

    except InvalidId:
        return Response(
            {"error": "Invalid notification ID."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    except PyMongoError:
        return Response(
            {"error": "Unable to delete notification."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
