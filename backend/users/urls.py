
from django.urls import path
from rest_framework_simplejwt.views import (
    TokenObtainPairView,
    TokenRefreshView,
)

from . import views
from . import wallet_views


urlpatterns = [

    # ==========================================
    # USER REGISTRATION
    # ==========================================

    path(
        "register/",
        views.register,
        name="user-register",
    ),

    # ==========================================
    # AUTHENTICATION
    # ==========================================

    path(
        "login/",
        TokenObtainPairView.as_view(),
        name="user-login",
    ),

    path(
        "token/refresh/",
        TokenRefreshView.as_view(),
        name="token-refresh",
    ),

    # ==========================================
    # USER PROFILE
    # ==========================================

    path(
        "profile/",
        views.profile,
        name="user-profile",
    ),

    # ==========================================
    # PASSWORD RESET
    # ==========================================

    path(
        "forgot-password/",
        views.forgot_password,
        name="forgot-password",
    ),

    path(
        "reset-password/",
        views.reset_password,
        name="reset-password",
    ),

    # ==========================================
    # BLOCKCHAIN WALLET VERIFICATION
    # ==========================================

    path(
        "wallet/status/",
        wallet_views.wallet_status,
        name="wallet-status",
    ),

    path(
        "wallet/challenge/",
        wallet_views.wallet_challenge,
        name="wallet-challenge",
    ),

    path(
        "wallet/verify/",
        wallet_views.wallet_verify,
        name="wallet-verify",
    ),

]
