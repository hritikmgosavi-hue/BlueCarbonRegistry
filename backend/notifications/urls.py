
from django.urls import path
from . import views

urlpatterns = [
    path(
        "",
        views.notification_list,
        name="notification-list",
    ),
    path(
        "unread-count/",
        views.unread_count,
        name="unread-count",
    ),
    path(
        "read-all/",
        views.mark_all_as_read,
        name="mark-all-as-read",
    ),
    path(
        "<str:notification_id>/read/",
        views.mark_as_read,
        name="mark-as-read",
    ),
    path(
        "<str:notification_id>/",
        views.delete_notification,
        name="delete-notification",
    ),
]
