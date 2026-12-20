
from django.contrib import admin
from django.urls import path, include


urlpatterns = [

    # ==================================================
    # DJANGO ADMIN
    # ==================================================

    path(
        "admin/",
        admin.site.urls
    ),

    # ==================================================
    # PROJECT MANAGEMENT
    # ==================================================

    path(
        "api/projects/",
        include("projects.urls")
    ),

    # ==================================================
    # MRV MONITORING
    # ==================================================

    path(
        "api/monitoring/",
        include("monitoring.urls")
    ),

    # ==================================================
    # VERIFICATION WORKFLOW
    # ==================================================

    path(
        "api/verification/",
        include("verification.urls")
    ),

    # ==================================================
    # CARBON CREDITS
    # ==================================================

    path(
        "api/credits/",
        include("credits.urls")
    ),

    # ==================================================
    # CARBON CALCULATION ENGINE
    # ==================================================

    path(
        "api/carbon-calculations/",
        include("carbon_calculations.urls")
    ),

    # ==================================================
    # BLOCKCHAIN INTEGRATION
    # ==================================================

    path(
        "api/blockchain/",
        include("blockchain_integration.urls")
    ),

    # ==================================================
    # NOTIFICATIONS
    # ==================================================

    path(
        "api/notifications/",
        include("notifications.urls")
    ),

    # ==================================================
    # USER AUTHENTICATION AND PROFILE
    # ==================================================

    path(
        "api/users/",
        include("users.urls")
    ),

]
