
import logging
from datetime import datetime, timezone

from django.conf import settings
from django.contrib.auth.models import User
from django.contrib.auth.tokens import default_token_generator
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.mail import send_mail
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_encode, urlsafe_base64_decode

from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework import status

from pymongo.errors import PyMongoError

from config.mongodb import db
from .serializers import RegisterSerializer


logger = logging.getLogger(__name__)


# ==========================================
# USER REGISTRATION
# ==========================================

@api_view(["POST"])
@permission_classes([AllowAny])
def register(request):

    serializer = RegisterSerializer(data=request.data)

    if not serializer.is_valid():
        return Response(
            serializer.errors,
            status=status.HTTP_400_BAD_REQUEST
        )

    try:
        user = serializer.save()

        now = datetime.now(timezone.utc)

        db.user_profiles.insert_one({
            "user_id": user.id,
            "organization": "",
            "designation": "",
            "phone": "",
            "location": "",
            "bio": "",
            "profile_image": "",
            "created_at": now,
            "updated_at": now,
        })

        return Response(
            {
                "message": "Registration successful",
                "user": {
                    "id": user.id,
                    "username": user.username,
                    "email": user.email,
                    "first_name": user.first_name,
                    "last_name": user.last_name,
                }
            },
            status=status.HTTP_201_CREATED
        )

    except PyMongoError:
        if "user" in locals():
            user.delete()

        return Response(
            {"error": "Unable to create user profile. Please try again."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )


# ==========================================
# USER PROFILE
# ==========================================

@api_view(["GET", "PUT"])
@permission_classes([IsAuthenticated])
def profile(request):

    user = request.user

    try:
        profile_data = db.user_profiles.find_one({
            "user_id": user.id
        })

        if not profile_data:
            now = datetime.now(timezone.utc)

            db.user_profiles.update_one(
                {"user_id": user.id},
                {
                    "$setOnInsert": {
                        "organization": "",
                        "designation": "",
                        "phone": "",
                        "location": "",
                        "bio": "",
                        "profile_image": "",
                        "created_at": now,
                    },
                    "$set": {
                        "updated_at": now
                    }
                },
                upsert=True
            )

            profile_data = db.user_profiles.find_one({
                "user_id": user.id
            })

        if request.method == "GET":

            return Response({
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "first_name": user.first_name,
                "last_name": user.last_name,

                # Permissions from Django authentication
                "is_staff": user.is_staff,
                "is_superuser": user.is_superuser,

                "organization": profile_data.get("organization", ""),
                "designation": profile_data.get("designation", ""),
                "phone": profile_data.get("phone", ""),
                "location": profile_data.get("location", ""),
                "bio": profile_data.get("bio", ""),
                "profile_image": profile_data.get("profile_image", ""),
            })

        # PUT: Update profile
        allowed_fields = [
            "organization",
            "designation",
            "phone",
            "location",
            "bio",
            "profile_image",
        ]

        update_data = {}

        for field in allowed_fields:
            if field in request.data:
                value = request.data[field]

                if not isinstance(value, str):
                    return Response(
                        {"error": f"{field} must be text."},
                        status=status.HTTP_400_BAD_REQUEST
                    )

                update_data[field] = value.strip()

        if "first_name" in request.data:
            user.first_name = str(
                request.data["first_name"]
            ).strip()

        if "last_name" in request.data:
            user.last_name = str(
                request.data["last_name"]
            ).strip()

        user.save()

        update_data["updated_at"] = datetime.now(timezone.utc)

        db.user_profiles.update_one(
            {"user_id": user.id},
            {"$set": update_data},
            upsert=True
        )

        updated_profile = db.user_profiles.find_one({
            "user_id": user.id
        })

        return Response({
            "message": "Profile updated successfully",
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "first_name": user.first_name,
            "last_name": user.last_name,

            # Permissions from Django authentication
            "is_staff": user.is_staff,
            "is_superuser": user.is_superuser,

            "organization": updated_profile.get("organization", ""),
            "designation": updated_profile.get("designation", ""),
            "phone": updated_profile.get("phone", ""),
            "location": updated_profile.get("location", ""),
            "bio": updated_profile.get("bio", ""),
            "profile_image": updated_profile.get("profile_image", ""),
        })

    except PyMongoError:
        return Response(
            {"error": "Database operation failed."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )


# ==========================================
# FORGOT PASSWORD
# ==========================================

@api_view(["POST"])
@permission_classes([AllowAny])
def forgot_password(request):

    email = request.data.get("email", "")

    if not isinstance(email, str) or not email.strip():
        return Response(
            {"error": "Please enter your registered email address."},
            status=status.HTTP_400_BAD_REQUEST
        )

    email = email.strip()

    generic_message = (
        "If an account with that email exists, "
        "a password reset link has been sent."
    )

    users = User.objects.filter(
        email__iexact=email,
        is_active=True
    )

    for user in users:

        uid = urlsafe_base64_encode(force_bytes(user.pk))
        token = default_token_generator.make_token(user)

        reset_link = (
            f"{settings.FRONTEND_URL}/reset-password/{uid}/{token}"
        )

        subject = "Reset Your Blue Carbon Registry Password"

        message = (
            f"Hello {user.first_name or user.username},\n\n"
            "We received a request to reset your Blue Carbon Registry "
            "account password.\n\n"
            "Use the link below to create a new password:\n\n"
            f"{reset_link}\n\n"
            "This link expires after one hour.\n\n"
            "If you did not request a password reset, you can safely "
            "ignore this email. Your password will not be changed.\n\n"
            "Regards,\n"
            "Blue Carbon Registry Team"
        )

        try:
            send_mail(
                subject=subject,
                message=message,
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[user.email],
                fail_silently=False,
            )

        except Exception:
            logger.exception(
                "Password reset email could not be sent."
            )

    # Same response whether the email exists or not.
    # This prevents revealing registered email addresses.
    return Response(
        {"message": generic_message},
        status=status.HTTP_200_OK
    )


# ==========================================
# RESET PASSWORD
# ==========================================

@api_view(["POST"])
@permission_classes([AllowAny])
def reset_password(request):

    uid = request.data.get("uid")
    token = request.data.get("token")
    new_password = request.data.get("new_password")
    confirm_password = request.data.get("confirm_password")

    if not all([uid, token, new_password, confirm_password]):
        return Response(
            {"error": "All password reset fields are required."},
            status=status.HTTP_400_BAD_REQUEST
        )

    if not all(
        isinstance(value, str)
        for value in [uid, token, new_password, confirm_password]
    ):
        return Response(
            {"error": "Invalid password reset request."},
            status=status.HTTP_400_BAD_REQUEST
        )

    if new_password != confirm_password:
        return Response(
            {"error": "Passwords do not match."},
            status=status.HTTP_400_BAD_REQUEST
        )

    try:
        decoded_uid = force_str(urlsafe_base64_decode(uid))

        user = User.objects.get(
            pk=decoded_uid,
            is_active=True
        )

    except (
        User.DoesNotExist,
        ValueError,
        TypeError,
        OverflowError,
        UnicodeDecodeError
    ):
        return Response(
            {"error": "Invalid or expired password reset link."},
            status=status.HTTP_400_BAD_REQUEST
        )

    if not default_token_generator.check_token(user, token):
        return Response(
            {"error": "Invalid or expired password reset link."},
            status=status.HTTP_400_BAD_REQUEST
        )

    try:
        validate_password(new_password, user=user)

    except ValidationError as error:
        return Response(
            {"error": list(error.messages)},
            status=status.HTTP_400_BAD_REQUEST
        )

    user.set_password(new_password)
    user.save(update_fields=["password"])

    return Response(
        {
            "message": (
                "Your password has been reset successfully. "
                "You can now log in with your new password."
            )
        },
        status=status.HTTP_200_OK
    )
