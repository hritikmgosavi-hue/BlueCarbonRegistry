
import logging
import secrets
import uuid

from datetime import datetime, timedelta, timezone

from django.conf import settings

from eth_account import Account
from eth_account.messages import encode_defunct

from pymongo.errors import DuplicateKeyError, PyMongoError

from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework import status

from web3 import Web3

from config.mongodb import db


logger = logging.getLogger(__name__)

CHALLENGE_EXPIRY_MINUTES = 5


def ensure_wallet_index():
    """
    Ensure that one Ethereum wallet can only belong
    to one application user.
    """

    db.user_profiles.create_index(
        [("wallet_address_lower", 1)],
        unique=True,
        sparse=True,
        name="unique_wallet_address_lower",
    )


# ==================================================
# WALLET STATUS
# ==================================================

@api_view(["GET"])
@permission_classes([IsAuthenticated])
def wallet_status(request):
    """Return the authenticated user's wallet association."""

    try:
        profile = db.user_profiles.find_one(
            {"user_id": request.user.id}
        ) or {}

        return Response({
            "success": True,
            "data": {
                "wallet_connected": bool(
                    profile.get("wallet_verified", False)
                ),
                "wallet_verified": bool(
                    profile.get("wallet_verified", False)
                ),
                "wallet_address": profile.get(
                    "wallet_address", ""
                ),
                "chain_id": profile.get(
                    "wallet_chain_id"
                ),
                "verified_at": (
                    profile.get(
                        "wallet_verified_at"
                    ).isoformat()
                    if profile.get("wallet_verified_at")
                    else None
                ),
            },
        })

    except PyMongoError:
        logger.exception("Unable to retrieve wallet status.")

        return Response({
            "success": False,
            "message": "Unable to retrieve wallet status.",
        }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


# ==================================================
# GENERATE WALLET CHALLENGE
# ==================================================

@api_view(["POST"])
@permission_classes([IsAuthenticated])
def wallet_challenge(request):
    """
    Generate a short-lived challenge for MetaMask
    wallet ownership verification.
    """

    address = request.data.get("address")
    chain_id = request.data.get("chain_id")

    if not isinstance(address, str) or not address.strip():
        return Response({
            "success": False,
            "message": "A valid wallet address is required.",
        }, status=status.HTTP_400_BAD_REQUEST)

    if not Web3.is_address(address.strip()):
        return Response({
            "success": False,
            "message": "Invalid Ethereum wallet address.",
        }, status=status.HTTP_400_BAD_REQUEST)

    if isinstance(chain_id, bool):
        return Response({
            "success": False,
            "message": "Invalid blockchain chain ID.",
        }, status=status.HTTP_400_BAD_REQUEST)

    try:
        submitted_chain_id = int(chain_id)
    except (TypeError, ValueError):
        return Response({
            "success": False,
            "message": "Invalid blockchain chain ID.",
        }, status=status.HTTP_400_BAD_REQUEST)

    expected_chain_id = settings.BLOCKCHAIN_CHAIN_ID

    if submitted_chain_id != expected_chain_id:
        return Response({
            "success": False,
            "message": (
                f"Wrong network. Please connect to chain "
                f"{expected_chain_id}."
            ),
        }, status=status.HTTP_400_BAD_REQUEST)

    try:
        checksum_address = Web3.to_checksum_address(
            address.strip()
        )

        now = datetime.now(timezone.utc)
        expires_at = now + timedelta(
            minutes=CHALLENGE_EXPIRY_MINUTES
        )

        challenge_id = uuid.uuid4().hex
        nonce = secrets.token_urlsafe(32)

        message = (
            "Blue Carbon Registry - Wallet Ownership Verification\n\n"
            f"User ID: {request.user.id}\n"
            f"Wallet Address: {checksum_address}\n"
            f"Chain ID: {expected_chain_id}\n"
            f"Nonce: {nonce}\n"
            f"Issued At: {now.isoformat()}\n"
            f"Expires At: {expires_at.isoformat()}\n\n"
            "Sign this message to prove ownership of this wallet.\n"
            "This signature does not authorize a blockchain transaction.\n"
            "It does not transfer funds or grant credit permissions."
        )

        db.wallet_challenges.insert_one({
            "challenge_id": challenge_id,
            "user_id": request.user.id,
            "wallet_address": checksum_address,
            "wallet_address_lower": checksum_address.lower(),
            "chain_id": expected_chain_id,
            "message": message,
            "created_at": now,
            "expires_at": expires_at,
            "consumed": False,
        })

        return Response({
            "success": True,
            "message": "Wallet verification challenge generated.",
            "data": {
                "challenge_id": challenge_id,
                "address": checksum_address,
                "chain_id": expected_chain_id,
                "message": message,
                "expires_at": expires_at.isoformat(),
            },
        }, status=status.HTTP_201_CREATED)

    except PyMongoError:
        logger.exception("Unable to create wallet challenge.")

        return Response({
            "success": False,
            "message": "Unable to generate wallet verification challenge.",
        }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


# ==================================================
# VERIFY WALLET SIGNATURE
# ==================================================

@api_view(["POST"])
@permission_classes([IsAuthenticated])
def wallet_verify(request):
    """
    Verify a MetaMask signature and associate
    the verified public wallet address with the user.
    """

    challenge_id = request.data.get("challenge_id")
    signature = request.data.get("signature")

    if not isinstance(challenge_id, str) or not challenge_id.strip():
        return Response({
            "success": False,
            "message": "Challenge ID is required.",
        }, status=status.HTTP_400_BAD_REQUEST)

    if not isinstance(signature, str) or not signature.strip():
        return Response({
            "success": False,
            "message": "Wallet signature is required.",
        }, status=status.HTTP_400_BAD_REQUEST)

    try:
        now = datetime.now(timezone.utc)

        challenge = db.wallet_challenges.find_one({
            "challenge_id": challenge_id.strip(),
            "user_id": request.user.id,
            "consumed": False,
            "expires_at": {"$gt": now},
        })

        if not challenge:
            return Response({
                "success": False,
                "message": (
                    "Challenge is invalid, expired, "
                    "already used, or does not belong to this account."
                ),
            }, status=status.HTTP_400_BAD_REQUEST)

        # Recover the address that signed the exact challenge.
        signable_message = encode_defunct(
            text=challenge["message"]
        )

        recovered_address = Account.recover_message(
            signable_message,
            signature=signature.strip(),
        )

        recovered_address = Web3.to_checksum_address(
            recovered_address
        )

        expected_address = Web3.to_checksum_address(
            challenge["wallet_address"]
        )

        if recovered_address != expected_address:
            return Response({
                "success": False,
                "message": "Signature does not match the requested wallet.",
            }, status=status.HTTP_400_BAD_REQUEST)

        # Atomically consume the challenge to prevent replay.
        consumed_challenge = db.wallet_challenges.find_one_and_update(
            {
                "challenge_id": challenge_id.strip(),
                "user_id": request.user.id,
                "consumed": False,
                "expires_at": {"$gt": now},
            },
            {
                "$set": {
                    "consumed": True,
                    "consumed_at": now,
                }
            },
        )

        if not consumed_challenge:
            return Response({
                "success": False,
                "message": "This challenge has already been used.",
            }, status=status.HTTP_400_BAD_REQUEST)

        # Enforce unique wallet ownership in MongoDB.
        ensure_wallet_index()

        wallet_lower = expected_address.lower()

        db.user_profiles.update_one(
            {
                "wallet_address_lower": wallet_lower,
                "user_id": {"$ne": request.user.id},
            },
            {
                "$set": {
                    "wallet_conflict_check": True,
                }
            },
        )

        existing_owner = db.user_profiles.find_one({
            "wallet_address_lower": wallet_lower,
            "user_id": {"$ne": request.user.id},
        })

        if existing_owner:
            return Response({
                "success": False,
                "message": (
                    "This wallet is already associated "
                    "with another application account."
                ),
            }, status=status.HTTP_409_CONFLICT)

        db.user_profiles.update_one(
            {"user_id": request.user.id},
            {
                "$set": {
                    "wallet_address": expected_address,
                    "wallet_address_lower": wallet_lower,
                    "wallet_verified": True,
                    "wallet_chain_id": challenge["chain_id"],
                    "wallet_verified_at": now,
                    "updated_at": now,
                }
            },
            upsert=True,
        )

        return Response({
            "success": True,
            "message": "Wallet ownership verified successfully.",
            "data": {
                "wallet_verified": True,
                "wallet_address": expected_address,
                "chain_id": challenge["chain_id"],
                "verified_at": now.isoformat(),
            },
        }, status=status.HTTP_200_OK)

    except DuplicateKeyError:
        return Response({
            "success": False,
            "message": (
                "This wallet is already associated "
                "with another application account."
            ),
        }, status=status.HTTP_409_CONFLICT)

    except PyMongoError:
        logger.exception("Wallet verification database error.")

        return Response({
            "success": False,
            "message": "Wallet verification database operation failed.",
        }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    except Exception:
        logger.exception("Wallet signature verification failed.")

        return Response({
            "success": False,
            "message": "Unable to verify the wallet signature.",
        }, status=status.HTTP_400_BAD_REQUEST)
