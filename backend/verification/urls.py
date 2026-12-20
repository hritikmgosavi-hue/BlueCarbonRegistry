
from django.urls import path
from . import views

app_name = "verification"

urlpatterns = [
    # List all accessible verification requests / Submit request
    path(
        "",
        views.verification_list,
        name="verification-list"
    ),

    # View request details and audit history / Perform review actions
    path(
        "<str:verification_id>/",
        views.verification_detail,
        name="verification-detail"
    ),
]
