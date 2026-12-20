
from datetime import datetime, timezone

from bson import ObjectId
from pymongo.errors import PyMongoError

from django.contrib.auth import get_user_model

from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework import status

from config.mongodb import db, client
from notifications.views import create_notification


User = get_user_model()


# --------------------------------------------------
# CUSTOM EXCEPTIONS
# --------------------------------------------------

class InsufficientBalanceError(Exception):
    pass


class ProjectNotFoundError(Exception):
    pass


class ProjectNotVerifiedError(Exception):
    pass


# --------------------------------------------------
# COMMON HELPERS
# --------------------------------------------------

def current_time():
    return datetime.now(timezone.utc)


def get_balance(user_id):
    account = db.credits.find_one({"user_id": user_id})

    if not account:
        return 0

    return account.get("balance", 0)


def create_account(user_id):
    timestamp = current_time()

    db.credits.update_one(
        {"user_id": user_id},
        {
            "$setOnInsert": {
                "user_id": user_id,
                "balance": 0,
                "created_at": timestamp,
                "updated_at": timestamp,
            }
        },
        upsert=True,
    )


def send_credit_notification(
    user_id,
    title,
    message,
    related_id=None,
):
    """
    Create a notification without interrupting
    the main credit transaction if notification fails.
    """
    if user_id is None:
        return

    try:
        create_notification(
            user_id=user_id,
            title=title,
            message=message,
            notification_type="credit",
            related_id=related_id,
        )
    except Exception:
        # Notifications are best-effort.
        # A notification failure must not affect credits.
        pass


def serialize_transaction(transaction):
    return {
        "transaction_id": str(transaction["_id"]),
        "type": transaction.get("type"),
        "amount": transaction.get("amount"),
        "from_user_id": transaction.get("from_user_id"),
        "to_user_id": transaction.get("to_user_id"),
        "issued_by": transaction.get("issued_by"),
        "project_id": transaction.get("project_id"),
        "created_at": (
            transaction["created_at"].isoformat()
            if transaction.get("created_at")
            else None
        ),
    }


def serialize_certificate(certificate):
    created_at = certificate.get("created_at")

    return {
        "certificate_id": str(certificate.get("_id")),
        "certificate_number": certificate.get("certificate_number"),
        "transaction_id": certificate.get("transaction_id"),
        "user_id": certificate.get("user_id"),
        "username": certificate.get("username"),
        "beneficiary_name": certificate.get("beneficiary_name"),
        "retirement_purpose": certificate.get("retirement_purpose"),
        "retired_amount": certificate.get("retired_amount"),
        "unit": certificate.get("unit", "tCO2e"),
        "status": certificate.get("status", "Issued"),
        "created_at": created_at.isoformat() if created_at else None,
    }


def validate_amount(value):
    if isinstance(value, bool):
        return None

    try:
        amount = int(value)
    except (TypeError, ValueError, OverflowError):
        return None

    if str(amount) != str(value).strip() or amount <= 0:
        return None

    return amount


def validate_user_id(value):
    if isinstance(value, bool):
        return None

    try:
        user_id = int(value)
    except (TypeError, ValueError, OverflowError):
        return None

    if user_id <= 0 or str(user_id) != str(value).strip():
        return None

    return user_id


def validate_optional_text(value, field_name, max_length):
    if value is None:
        return ""

    if not isinstance(value, str):
        raise ValueError(f"{field_name} must be text.")

    value = value.strip()

    if len(value) > max_length:
        raise ValueError(
            f"{field_name} cannot exceed {max_length} characters."
        )

    return value


# --------------------------------------------------
# CREDIT ACCOUNT
# --------------------------------------------------

@api_view(["GET"])
@permission_classes([IsAuthenticated])
def credit_list(request):
    try:
        user_id = request.user.id

        create_account(user_id)

        account = db.credits.find_one({"user_id": user_id})

        return Response({
            "user_id": user_id,
            "balance": account.get("balance", 0),
            "unit": "tCO2e",
        })

    except PyMongoError:
        return Response(
            {"error": "Unable to retrieve credit account."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def credit_balance(request):
    try:
        user_id = request.user.id

        create_account(user_id)

        return Response({
            "user_id": user_id,
            "balance": get_balance(user_id),
            "unit": "tCO2e",
        })

    except PyMongoError:
        return Response(
            {"error": "Unable to retrieve credit balance."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )


# --------------------------------------------------
# TRANSACTION HISTORY
# --------------------------------------------------

@api_view(["GET"])
@permission_classes([IsAuthenticated])
def credit_transactions(request):
    try:
        user_id = request.user.id

        transaction_conditions = [
            {"from_user_id": user_id},
            {"to_user_id": user_id},
        ]

        if request.user.is_staff or request.user.is_superuser:
            transaction_conditions.append(
                {"issued_by": user_id}
            )

        transactions = list(
            db.credit_transactions.find({
                "$or": transaction_conditions
            }).sort("created_at", -1).limit(100)
        )

        return Response({
            "transactions": [
                serialize_transaction(item)
                for item in transactions
            ]
        })

    except PyMongoError:
        return Response(
            {"error": "Unable to retrieve transactions."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )


# --------------------------------------------------
# ISSUE CARBON CREDITS
# --------------------------------------------------

@api_view(["POST"])
@permission_classes([IsAuthenticated])
def issue_credits(request):

    if not (request.user.is_staff or request.user.is_superuser):
        return Response(
            {"error": "Only administrators can issue carbon credits."},
            status=status.HTTP_403_FORBIDDEN,
        )

    amount = validate_amount(request.data.get("amount"))
    project_id = str(request.data.get("project_id", "")).strip()
    recipient_id = validate_user_id(request.data.get("user_id"))

    if amount is None:
        return Response(
            {"error": "Amount must be a positive whole number."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if not ObjectId.is_valid(project_id):
        return Response(
            {"error": "A valid project ID is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if recipient_id is None:
        return Response(
            {"error": "A valid recipient user ID is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        recipient = User.objects.filter(id=recipient_id).first()

        if not recipient:
            return Response(
                {"error": "Recipient user not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        user_id = recipient.id

        create_account(user_id)

        transaction_id = ObjectId()
        timestamp = current_time()

        def issue_operation(session):

            project = db.projects.find_one(
                {"_id": ObjectId(project_id)},
                session=session,
            )

            if not project:
                raise ProjectNotFoundError()

            if project.get("status") != "Verified":
                raise ProjectNotVerifiedError()

            update = db.credits.update_one(
                {"user_id": user_id},
                {
                    "$inc": {"balance": amount},
                    "$set": {"updated_at": timestamp},
                },
                session=session,
            )

            if update.matched_count != 1:
                raise RuntimeError("Credit account not found.")

            db.credit_transactions.insert_one(
                {
                    "_id": transaction_id,
                    "type": "ISSUE",
                    "amount": amount,
                    "from_user_id": None,
                    "to_user_id": user_id,
                    "project_id": project_id,
                    "issued_by": request.user.id,
                    "created_at": timestamp,
                },
                session=session,
            )

        with client.start_session() as session:
            session.with_transaction(issue_operation)

        # Notify recipient after successful transaction.
        send_credit_notification(
            user_id=user_id,
            title="Carbon Credits Issued",
            message=(
                f"{amount} tCO2e carbon credits have been "
                f"issued to your account by the administrator."
            ),
            related_id=transaction_id,
        )

        return Response(
            {
                "message": "Carbon credits issued successfully.",
                "transaction_id": str(transaction_id),
                "user_id": user_id,
                "project_id": project_id,
                "amount": amount,
                "new_balance": get_balance(user_id),
            },
            status=status.HTTP_201_CREATED,
        )

    except ProjectNotFoundError:
        return Response(
            {"error": "Project not found."},
            status=status.HTTP_404_NOT_FOUND,
        )

    except ProjectNotVerifiedError:
        return Response(
            {"error": "Credits can only be issued for verified projects."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    except PyMongoError:
        return Response(
            {"error": "Database transaction failed while issuing credits."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )


# --------------------------------------------------
# TRANSFER CARBON CREDITS
# --------------------------------------------------

@api_view(["POST"])
@permission_classes([IsAuthenticated])
def transfer_credits(request):

    amount = validate_amount(request.data.get("amount"))
    recipient_id = validate_user_id(
        request.data.get("recipient_user_id")
    )

    if amount is None:
        return Response(
            {"error": "Amount must be a positive whole number."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if recipient_id is None:
        return Response(
            {"error": "A valid recipient user ID is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        recipient = User.objects.filter(id=recipient_id).first()

        if not recipient:
            return Response(
                {"error": "Recipient user not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        sender_id = request.user.id
        receiver_id = recipient.id

        if sender_id == receiver_id:
            return Response(
                {"error": "You cannot transfer credits to yourself."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        create_account(sender_id)
        create_account(receiver_id)

        transaction_id = ObjectId()
        timestamp = current_time()

        def transfer_operation(session):

            deduction = db.credits.update_one(
                {
                    "user_id": sender_id,
                    "balance": {"$gte": amount},
                },
                {
                    "$inc": {"balance": -amount},
                    "$set": {"updated_at": timestamp},
                },
                session=session,
            )

            if deduction.modified_count != 1:
                raise InsufficientBalanceError()

            addition = db.credits.update_one(
                {"user_id": receiver_id},
                {
                    "$inc": {"balance": amount},
                    "$set": {"updated_at": timestamp},
                },
                session=session,
            )

            if addition.matched_count != 1:
                raise RuntimeError("Recipient account not found.")

            db.credit_transactions.insert_one(
                {
                    "_id": transaction_id,
                    "type": "TRANSFER",
                    "amount": amount,
                    "from_user_id": sender_id,
                    "to_user_id": receiver_id,
                    "created_at": timestamp,
                },
                session=session,
            )

        with client.start_session() as session:
            session.with_transaction(transfer_operation)

        # Notify sender.
        send_credit_notification(
            user_id=sender_id,
            title="Carbon Credits Transferred",
            message=(
                f"You successfully transferred {amount} tCO2e "
                f"carbon credits to {recipient.get_username()}."
            ),
            related_id=transaction_id,
        )

        # Notify receiver.
        send_credit_notification(
            user_id=receiver_id,
            title="Carbon Credits Received",
            message=(
                f"You received {amount} tCO2e carbon credits "
                f"from {request.user.get_username()}."
            ),
            related_id=transaction_id,
        )

        return Response({
            "message": "Credits transferred successfully.",
            "transaction_id": str(transaction_id),
            "amount": amount,
            "sender_balance": get_balance(sender_id),
            "recipient_balance": get_balance(receiver_id),
        })

    except InsufficientBalanceError:
        return Response(
            {"error": "Insufficient carbon credit balance."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    except PyMongoError:
        return Response(
            {"error": "Database transaction failed while transferring credits."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )


# --------------------------------------------------
# RETIRE CARBON CREDITS + GENERATE CERTIFICATE
# --------------------------------------------------

@api_view(["POST"])
@permission_classes([IsAuthenticated])
def retire_credits(request):

    amount = validate_amount(request.data.get("amount"))

    if amount is None:
        return Response(
            {"error": "Amount must be a positive whole number."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        beneficiary_name = validate_optional_text(
            request.data.get("beneficiary_name"),
            "Beneficiary name",
            150,
        )

        retirement_purpose = validate_optional_text(
            request.data.get("retirement_purpose"),
            "Retirement purpose",
            500,
        )

    except ValueError as error:
        return Response(
            {"error": str(error)},
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        user_id = request.user.id

        create_account(user_id)

        transaction_id = ObjectId()
        certificate_object_id = ObjectId()
        timestamp = current_time()

        username = request.user.get_username()

        if not beneficiary_name:
            beneficiary_name = (
                request.user.get_full_name().strip()
                or username
            )

        certificate_number = (
            f"BCRC-{timestamp.strftime('%Y')}-"
            f"{str(certificate_object_id).upper()}"
        )

        def retire_operation(session):

            deduction = db.credits.update_one(
                {
                    "user_id": user_id,
                    "balance": {"$gte": amount},
                },
                {
                    "$inc": {"balance": -amount},
                    "$set": {"updated_at": timestamp},
                },
                session=session,
            )

            if deduction.modified_count != 1:
                raise InsufficientBalanceError()

            db.credit_transactions.insert_one(
                {
                    "_id": transaction_id,
                    "type": "RETIRE",
                    "amount": amount,
                    "from_user_id": user_id,
                    "to_user_id": None,
                    "created_at": timestamp,
                },
                session=session,
            )

            db.credit_retirement_certificates.insert_one(
                {
                    "_id": certificate_object_id,
                    "certificate_number": certificate_number,
                    "transaction_id": str(transaction_id),
                    "user_id": user_id,
                    "username": username,
                    "beneficiary_name": beneficiary_name,
                    "retirement_purpose": retirement_purpose,
                    "retired_amount": amount,
                    "unit": "tCO2e",
                    "status": "Issued",
                    "created_at": timestamp,
                },
                session=session,
            )

        with client.start_session() as session:
            session.with_transaction(retire_operation)

        # Notify user after successful retirement and certificate creation.
        send_credit_notification(
            user_id=user_id,
            title="Carbon Credits Retired",
            message=(
                f"You successfully retired {amount} tCO2e "
                f"carbon credits. Your retirement certificate "
                f"{certificate_number} has been generated."
            ),
            related_id=transaction_id,
        )

        certificate = {
            "_id": certificate_object_id,
            "certificate_number": certificate_number,
            "transaction_id": str(transaction_id),
            "user_id": user_id,
            "username": username,
            "beneficiary_name": beneficiary_name,
            "retirement_purpose": retirement_purpose,
            "retired_amount": amount,
            "unit": "tCO2e",
            "status": "Issued",
            "created_at": timestamp,
        }

        return Response(
            {
                "message": "Carbon credits retired successfully. Retirement certificate generated.",
                "transaction_id": str(transaction_id),
                "retired_amount": amount,
                "remaining_balance": get_balance(user_id),
                "certificate": serialize_certificate(certificate),
            },
            status=status.HTTP_201_CREATED,
        )

    except InsufficientBalanceError:
        return Response(
            {"error": "Insufficient carbon credit balance."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    except PyMongoError:
        return Response(
            {"error": "Database transaction failed while retiring credits."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )


# --------------------------------------------------
# RETRIEVE MY RETIREMENT CERTIFICATES
# --------------------------------------------------

@api_view(["GET"])
@permission_classes([IsAuthenticated])
def retirement_certificates(request):
    try:
        user_id = request.user.id

        certificates = list(
            db.credit_retirement_certificates.find(
                {"user_id": user_id}
            ).sort("created_at", -1).limit(100)
        )

        return Response({
            "certificates": [
                serialize_certificate(item)
                for item in certificates
            ],
            "count": len(certificates),
        })

    except PyMongoError:
        return Response(
            {"error": "Unable to retrieve retirement certificates."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )
