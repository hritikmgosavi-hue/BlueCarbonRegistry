from datetime import datetime, timezone
import math

from bson import ObjectId
from pymongo.errors import DuplicateKeyError, PyMongoError

from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework import status

from config.mongodb import db, client

from .serializers import CarbonReviewDecisionSerializer

from .services.carbon_utils import CarbonCalculationError

from .review_services import (
    CarbonReviewError,
    canonical_json,
    sha256_text,
    validate_review_submission_ownership,
    build_evidence_manifest,
    write_review_audit_log,
)

from .services.mangrove import (
    calculate_mangrove_soil_carbon,
    calculate_mangrove_aboveground_biomass_carbon,
    calculate_mangrove_annual_carbon_change,
)

from .services.seagrass import (
    calculate_seagrass_soil_carbon,
    calculate_seagrass_aboveground_biomass_carbon,
    calculate_seagrass_annual_carbon_change,
)

from .services.salt_marsh import (
    calculate_salt_marsh_soil_carbon,
    calculate_salt_marsh_aboveground_biomass_carbon,
    calculate_salt_marsh_annual_carbon_change,
)


# =========================================================
# CONSTANTS
# =========================================================

ECOSYSTEMS = {
    "Mangrove": {
        "soil": calculate_mangrove_soil_carbon,
        "biomass": calculate_mangrove_aboveground_biomass_carbon,
        "annual": calculate_mangrove_annual_carbon_change,
    },
    "Seagrass": {
        "soil": calculate_seagrass_soil_carbon,
        "biomass": calculate_seagrass_aboveground_biomass_carbon,
        "annual": calculate_seagrass_annual_carbon_change,
    },
    "Salt Marsh": {
        "soil": calculate_salt_marsh_soil_carbon,
        "biomass": calculate_salt_marsh_aboveground_biomass_carbon,
        "annual": calculate_salt_marsh_annual_carbon_change,
    },
}

DISCLAIMER = (
    "This is a measurement-based estimate, not a verified "
    "carbon credit or an automatically issuable credit."
)


# =========================================================
# GENERAL HELPERS
# =========================================================

def is_admin(user):
    return user.is_authenticated and (
        user.is_staff or user.is_superuser
    )


def make_json_safe(value):
    """
    Convert MongoDB values into JSON-compatible values.
    """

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
        return [
            make_json_safe(item)
            for item in value
        ]

    return value


def serialize_calculation(record):
    """
    Serialize a MongoDB calculation and preserve its ID.
    """

    serialized = make_json_safe(record)

    if record and record.get("_id"):
        serialized["calculation_id"] = str(record["_id"])

    return serialized


def get_accessible_project(project_id, user):
    """
    Return a project only when it exists and the user is its
    owner or an administrator.
    """

    if not ObjectId.is_valid(project_id):
        return (
            None,
            "Invalid project ID.",
            status.HTTP_400_BAD_REQUEST,
        )

    project = db.projects.find_one(
        {"_id": ObjectId(project_id)}
    )

    if not project:
        return (
            None,
            "Project not found.",
            status.HTTP_404_NOT_FOUND,
        )

    if not is_admin(user) and project.get("created_by") != user.id:
        return (
            None,
            "You do not have permission to calculate carbon for this project.",
            status.HTTP_403_FORBIDDEN,
        )

    return project, None, None


# =========================================================
# CARBON CALCULATION VALIDATION
# =========================================================

def validate_sample_area(data, project):
    """
    Ensure soil and biomass sample areas are positive and
    do not exceed the registered project area.
    """

    calculation_type = data.get("calculation_type")

    if calculation_type not in (
        "SOIL_CARBON",
        "ABOVEGROUND_BIOMASS",
    ):
        return

    area_value = data.get("area_ha")
    project_area = project.get("area")

    if isinstance(area_value, bool):
        raise CarbonCalculationError(
            "Sampled area must be a valid positive number."
        )

    try:
        sample_area = float(area_value)
        registered_area = float(project_area)

    except (TypeError, ValueError):
        raise CarbonCalculationError(
            "Sampled area and registered project area must be valid numbers."
        )

    if not math.isfinite(sample_area) or sample_area <= 0:
        raise CarbonCalculationError(
            "Sampled area must be greater than zero."
        )

    if not math.isfinite(registered_area) or registered_area <= 0:
        raise CarbonCalculationError(
            "Registered project area must be greater than zero."
        )

    if sample_area > registered_area:
        raise CarbonCalculationError(
            f"Sampled area ({sample_area} ha) cannot exceed "
            f"registered project area ({registered_area} ha)."
        )


def execute_calculation(data, ecosystem):
    """
    Dispatch the requested calculation to the selected ecosystem.
    """

    calculation_type = data.get("calculation_type")

    if calculation_type == "SOIL_CARBON":
        return ECOSYSTEMS[ecosystem]["soil"](
            organic_carbon_percent=data.get("organic_carbon_percent"),
            bulk_density_g_cm3=data.get("bulk_density_g_cm3"),
            soil_depth_cm=data.get("soil_depth_cm"),
            area_ha=data.get("area_ha"),
        )

    if calculation_type == "ABOVEGROUND_BIOMASS":
        return ECOSYSTEMS[ecosystem]["biomass"](
            dry_biomass_mg=data.get("dry_biomass_mg"),
            area_ha=data.get("area_ha"),
            carbon_fraction=data.get("carbon_fraction"),
        )

    if calculation_type == "ANNUAL_CARBON_CHANGE":
        return ECOSYSTEMS[ecosystem]["annual"](
            initial_carbon_stock=data.get("initial_carbon_stock"),
            final_carbon_stock=data.get("final_carbon_stock"),
            initial_date=data.get("initial_date"),
            final_date=data.get("final_date"),
        )

    raise CarbonCalculationError(
        "Unsupported calculation type. Use SOIL_CARBON, "
        "ABOVEGROUND_BIOMASS, or ANNUAL_CARBON_CHANGE."
    )


# =========================================================
# CREATE CARBON CALCULATION
# =========================================================

@api_view(["POST"])
@permission_classes([IsAuthenticated])
def calculate_carbon(request):

    data = request.data

    if not hasattr(data, "get"):
        return Response(
            {"error": "Request body must be a JSON object."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    project_id = data.get("project_id")
    ecosystem = data.get("ecosystem")

    if not isinstance(project_id, str) or not project_id.strip():
        return Response(
            {"error": "Project ID is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if not isinstance(ecosystem, str) or ecosystem not in ECOSYSTEMS:
        return Response(
            {
                "error": (
                    "Unsupported ecosystem. Choose Mangrove, "
                    "Seagrass, or Salt Marsh."
                )
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        project, error, error_status = get_accessible_project(
            project_id,
            request.user,
        )

        if error:
            return Response(
                {"error": error},
                status=error_status,
            )

        if project.get("ecosystem") != ecosystem:
            return Response(
                {
                    "error": (
                        "Selected ecosystem does not match the "
                        "registered project ecosystem."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        validate_sample_area(data, project)

        result = execute_calculation(data, ecosystem)

        now = datetime.now(timezone.utc)

        calculation_record = {
            "project_id": project_id,
            "project_name": project.get("name", ""),
            "ecosystem": ecosystem,
            "calculation_type": data.get("calculation_type"),
            "inputs": {
                key: data.get(key)
                for key in (
                    "organic_carbon_percent",
                    "bulk_density_g_cm3",
                    "soil_depth_cm",
                    "area_ha",
                    "dry_biomass_mg",
                    "carbon_fraction",
                    "initial_carbon_stock",
                    "final_carbon_stock",
                    "initial_date",
                    "final_date",
                )
                if key in data
            },
            "result": make_json_safe(result),
            "created_by": request.user.id,
            "created_by_username": request.user.username,
            "created_at": now,
            "updated_at": now,
            "is_verified_carbon_credit": False,
            "record_status": "ESTIMATE",
        }

        insert_result = db.carbon_calculations.insert_one(
            calculation_record
        )

        saved_record = db.carbon_calculations.find_one(
            {"_id": insert_result.inserted_id}
        )

        return Response(
            {
                "message": "Carbon estimate calculated and saved successfully.",
                "calculation": serialize_calculation(saved_record),
                "disclaimer": DISCLAIMER,
            },
            status=status.HTTP_201_CREATED,
        )

    except CarbonCalculationError as exc:
        return Response(
            {"error": str(exc)},
            status=status.HTTP_400_BAD_REQUEST,
        )

    except PyMongoError:
        return Response(
            {"error": "Database error while saving carbon calculation."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )


# =========================================================
# CARBON CALCULATION HISTORY
# =========================================================

@api_view(["GET"])
@permission_classes([IsAuthenticated])
def carbon_calculation_history(request):

    project_id = request.query_params.get("project_id")

    query = {}

    # Normal users can only access their own calculations.
    if not is_admin(request.user):
        query["created_by"] = request.user.id

    # Optional project filter.
    if project_id:
        if not ObjectId.is_valid(project_id):
            return Response(
                {"error": "Invalid project ID."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        project, error, error_status = get_accessible_project(
            project_id,
            request.user,
        )

        if error:
            return Response(
                {"error": error},
                status=error_status,
            )

        query["project_id"] = project_id

    try:
        records = list(
            db.carbon_calculations.find(query)
            .sort("created_at", -1)
            .limit(100)
        )

        return Response(
            {
                "count": len(records),
                "calculations": [
                    serialize_calculation(record)
                    for record in records
                ],
                "disclaimer": DISCLAIMER,
            },
            status=status.HTTP_200_OK,
        )

    except PyMongoError:
        return Response(
            {"error": "Database error while retrieving calculation history."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )


# =========================================================
# SUBMIT CARBON CALCULATION FOR REVIEW
# =========================================================

@api_view(["POST"])
@permission_classes([IsAuthenticated])
def submit_carbon_review(request, calculation_id):
    """
    Submit an existing carbon estimate for independent review.

    Submission atomically:
    - Validates calculation and project ownership.
    - Builds the evidence manifest.
    - Locks selected monitoring records.
    - Locks selected evidence records.
    - Creates the review request.
    - Creates the submission audit event.

    Submission does not approve carbon credits and does not
    execute blockchain transactions.
    """

    if not ObjectId.is_valid(str(calculation_id)):
        return Response(
            {"error": "Invalid calculation ID."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    data = request.data

    if not hasattr(data, "get"):
        return Response(
            {"error": "Request body must be a JSON object."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    evidence_ids = data.get("evidence_ids")
    submission_comments = data.get("submission_comments", "")

    if not isinstance(evidence_ids, list) or not evidence_ids:
        return Response(
            {
                "error": (
                    "Select at least one evidence item using evidence_ids."
                )
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    if not isinstance(submission_comments, str):
        return Response(
            {"error": "Submission comments must be text."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    submission_comments = submission_comments.strip()

    if len(submission_comments) > 2000:
        return Response(
            {"error": "Submission comments cannot exceed 2000 characters."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    calculation_object_id = ObjectId(str(calculation_id))

    # Keep the same ID if MongoDB retries the transaction callback.
    review_id = ObjectId()

    try:

        def transaction_callback(session):
            """
            Perform all submission and locking operations atomically.
            """

            # -------------------------------------------------
            # 1. FETCH CURRENT CALCULATION
            # -------------------------------------------------

            current_calculation = db.carbon_calculations.find_one(
                {"_id": calculation_object_id},
                session=session,
            )

            if not current_calculation:
                raise CarbonReviewError(
                    "Carbon calculation no longer exists."
                )

            if current_calculation.get("created_by") != request.user.id:
                raise CarbonReviewError(
                    "Only the original calculation creator "
                    "can submit it for review."
                )

            if current_calculation.get("record_status") != "ESTIMATE":
                raise CarbonReviewError(
                    "Only calculations with ESTIMATE status "
                    "can be submitted for review."
                )

            if current_calculation.get(
                "is_verified_carbon_credit"
            ) is True:
                raise CarbonReviewError(
                    "This calculation is already marked as a "
                    "verified carbon credit and cannot be submitted "
                    "through the estimate review workflow."
                )

            # -------------------------------------------------
            # 2. VALIDATE PROJECT OWNERSHIP
            # -------------------------------------------------

            project = validate_review_submission_ownership(
                current_calculation,
                request.user,
                session=session,
            )

            # -------------------------------------------------
            # 3. PREVENT DUPLICATE REVIEW SUBMISSIONS
            # -------------------------------------------------

            existing_review = db.carbon_review_requests.find_one(
                {
                    "calculation_id": str(calculation_object_id)
                },
                session=session,
            )

            if existing_review:
                raise CarbonReviewError(
                    "A review request already exists for this calculation."
                )

            # -------------------------------------------------
            # 4. BUILD MANIFEST INSIDE TRANSACTION
            # -------------------------------------------------

            evidence_result = build_evidence_manifest(
                current_calculation,
                evidence_ids,
                session=session,
            )

            manifest = evidence_result["manifest"]
            manifest_hash = evidence_result["manifest_hash"]

            # -------------------------------------------------
            # 5. CREATE CALCULATION SNAPSHOT
            # -------------------------------------------------

            calculation_snapshot = make_json_safe(
                current_calculation
            )

            calculation_snapshot["calculation_id"] = str(
                calculation_object_id
            )

            calculation_snapshot_hash = sha256_text(
                canonical_json(calculation_snapshot)
            )

            now = datetime.now(timezone.utc)

            # -------------------------------------------------
            # 6. PERMANENTLY LOCK MONITORING RECORDS
            # -------------------------------------------------

            monitoring_ids = sorted({
                str(item["monitoring_id"])
                for item in manifest["monitoring_records"]
            })

            for monitoring_id in monitoring_ids:

                if not ObjectId.is_valid(monitoring_id):
                    raise CarbonReviewError(
                        "An invalid monitoring record was found "
                        "in the evidence manifest."
                    )

                lock_result = db.monitoring_records.update_one(
                    {
                        "_id": ObjectId(monitoring_id),
                        "review_locked": {"$ne": True},
                        "project_id": str(
                            current_calculation.get("project_id")
                        ),
                    },
                    {
                        "$set": {
                            "review_locked": True,
                            "review_lock_review_id": str(review_id),
                            "review_locked_at": now,
                        }
                    },
                    session=session,
                )

                if lock_result.matched_count != 1:
                    raise CarbonReviewError(
                        "A monitoring record could not be locked. "
                        "It may have changed or already been submitted "
                        "for another review."
                    )

            # -------------------------------------------------
            # 7. PERMANENTLY LOCK SELECTED EVIDENCE
            # -------------------------------------------------

            for evidence in manifest["evidence"]:

                evidence_id = str(evidence["evidence_id"])
                monitoring_id = str(evidence["monitoring_id"])

                if not ObjectId.is_valid(evidence_id):
                    raise CarbonReviewError(
                        "An invalid evidence ID was found "
                        "in the evidence manifest."
                    )

                if not ObjectId.is_valid(monitoring_id):
                    raise CarbonReviewError(
                        "An invalid monitoring reference was found "
                        "in the evidence manifest."
                    )

                lock_result = db.monitoring_evidence.update_one(
                    {
                        "_id": ObjectId(evidence_id),
                        "monitoring_id": monitoring_id,
                        "review_locked": {"$ne": True},
                    },
                    {
                        "$set": {
                            "review_locked": True,
                            "review_lock_review_id": str(review_id),
                            "review_locked_at": now,
                        }
                    },
                    session=session,
                )

                if lock_result.matched_count != 1:
                    raise CarbonReviewError(
                        "An evidence item could not be locked. "
                        "It may have changed, been deleted, or already "
                        "been submitted for another review."
                    )

            # -------------------------------------------------
            # 8. CREATE REVIEW DOCUMENT
            # -------------------------------------------------

            review_document = {
                "_id": review_id,
                "review_id": str(review_id),

                "calculation_id": str(calculation_object_id),
                "project_id": str(
                    current_calculation.get("project_id")
                ),
                "project_name": project.get("name", ""),
                "ecosystem": current_calculation.get("ecosystem"),

                "status": "PENDING_REVIEW",

                "submitted_by": request.user.id,
                "submitted_by_username": request.user.username,
                "submitted_at": now,
                "submission_comments": submission_comments,

                "calculation_snapshot": calculation_snapshot,
                "calculation_snapshot_hash": (
                    calculation_snapshot_hash
                ),

                "evidence_manifest": manifest,
                "manifest_hash": manifest_hash,

                "evidence_count": evidence_result["evidence_count"],
                "monitoring_record_count": (
                    evidence_result["monitoring_record_count"]
                ),

                # These values must be explicitly entered by a reviewer.
                "approved_quantity": None,
                "approved_quantity_unit": None,
                "approval_justification": None,

                "reviewer_id": None,
                "reviewer_username": None,
                "reviewer_comments": None,

                "created_at": now,
                "updated_at": now,
                "review_started_at": None,
                "review_completed_at": None,
            }

            db.carbon_review_requests.insert_one(
                review_document,
                session=session,
            )

            # -------------------------------------------------
            # 9. WRITE AUDIT EVENT
            # -------------------------------------------------

            write_review_audit_log(
                session=session,
                review_id=str(review_id),
                calculation_id=str(calculation_object_id),
                project_id=str(
                    current_calculation.get("project_id")
                ),
                action="REVIEW_SUBMITTED",
                actor_id=request.user.id,
                from_status=None,
                to_status="PENDING_REVIEW",
                comments=submission_comments,
                extra={
                    "manifest_hash": manifest_hash,
                    "calculation_snapshot_hash": (
                        calculation_snapshot_hash
                    ),
                    "evidence_count": (
                        evidence_result["evidence_count"]
                    ),
                    "monitoring_record_count": (
                        evidence_result["monitoring_record_count"]
                    ),
                    "locked_monitoring_ids": monitoring_ids,
                    "locked_evidence_ids": sorted(
                        item["evidence_id"]
                        for item in manifest["evidence"]
                    ),
                },
            )

            return review_document

        # -----------------------------------------------------
        # 10. EXECUTE MONGODB TRANSACTION
        # -----------------------------------------------------

        with client.start_session() as session:
            saved_review = session.with_transaction(
                transaction_callback
            )

        return Response(
            {
                "message": (
                    "Carbon calculation submitted successfully "
                    "for independent review."
                ),
                "review": make_json_safe(saved_review),
                "disclaimer": (
                    "Submission is not approval. No verified carbon "
                    "credits have been created or issued."
                ),
            },
            status=status.HTTP_201_CREATED,
        )

    except CarbonReviewError as exc:
        return Response(
            {"error": str(exc)},
            status=status.HTTP_400_BAD_REQUEST,
        )

    except DuplicateKeyError:
        return Response(
            {
                "error": (
                    "A review request already exists for this "
                    "carbon calculation."
                )
            },
            status=status.HTTP_409_CONFLICT,
        )

    except PyMongoError:
        return Response(
            {
                "error": (
                    "Database transaction failed while submitting "
                    "the carbon review. No successful submission "
                    "has been confirmed."
                )
            },
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    except (OSError, ValueError) as exc:
        return Response(
            {"error": str(exc)},
            status=status.HTTP_400_BAD_REQUEST,
        )


# =========================================================
# CARBON REVIEW HELPERS
# =========================================================

def carbon_review_can_access(review, user):
    """Only the submitter or an authorized reviewer can access a review."""
    return (
        is_admin(user)
        or review.get("submitted_by") == user.id
    )


def get_approved_quantity_limit(snapshot, unit):
    """
    Return the matching measurement from the immutable calculation
    snapshot. Stock and annualized quantities cannot be interchanged.
    """

    result = snapshot.get("result", {})
    calculation_type = snapshot.get("calculation_type")

    quantity_fields = {
        "SOIL_CARBON": {
            "Mg C": "total_soil_carbon_stock_mg_c",
            "Mg CO2e": "total_soil_carbon_stock_mg_co2e",
        },
        "SOIL_CARBON_STOCK": {
            "Mg C": "total_soil_carbon_stock_mg_c",
            "Mg CO2e": "total_soil_carbon_stock_mg_co2e",
        },
        "ABOVEGROUND_BIOMASS": {
            "Mg C": "biomass_carbon_stock_mg_c",
            "Mg CO2e": "biomass_co2e_stock_mg",
        },
        "ABOVEGROUND_BIOMASS_CARBON_STOCK": {
            "Mg C": "biomass_carbon_stock_mg_c",
            "Mg CO2e": "biomass_co2e_stock_mg",
        },
        "ANNUAL_CARBON_CHANGE": {
            "Mg C/year": "annualized_carbon_change_mg_c_per_year",
            "Mg CO2e/year": "annualized_co2e_change_mg_per_year",
        },
        "ANNUALIZED_CARBON_STOCK_CHANGE": {
            "Mg C/year": "annualized_carbon_change_mg_c_per_year",
            "Mg CO2e/year": "annualized_co2e_change_mg_per_year",
        },
    }

    allowed_fields = quantity_fields.get(calculation_type, {})
    result_field = allowed_fields.get(unit)

    if not result_field:
        return None

    value = result.get(result_field)

    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None

    if not math.isfinite(value) or value <= 0:
        return None

    return float(value)


def notify_carbon_review_owner(review, title, message):
    """Best-effort notification after a successful transaction."""
    try:
        from notifications.views import create_notification

        create_notification(
            user_id=review.get("submitted_by"),
            title=title,
            message=message,
            notification_type="carbon_review",
            related_id=review.get("review_id"),
        )
    except Exception:
        # Notification failure must not reverse a committed decision.
        pass


# =========================================================
# CARBON REVIEW LIST
# =========================================================

@api_view(["GET"])
@permission_classes([IsAuthenticated])
def carbon_review_list(request):

    query = {}

    if not is_admin(request.user):
        query["submitted_by"] = request.user.id

    try:
        records = list(
            db.carbon_review_requests.find(query)
            .sort("submitted_at", -1)
            .limit(100)
        )

        return Response(
            {
                "count": len(records),
                "reviews": [
                    make_json_safe(record)
                    for record in records
                ],
            },
            status=status.HTTP_200_OK,
        )

    except PyMongoError:
        return Response(
            {"error": "Unable to retrieve carbon review requests."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )


# =========================================================
# CARBON REVIEW DETAIL AND AUDIT HISTORY
# =========================================================

@api_view(["GET"])
@permission_classes([IsAuthenticated])
def carbon_review_detail(request, review_id):

    if not ObjectId.is_valid(str(review_id)):
        return Response(
            {"error": "Invalid carbon review ID."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    object_id = ObjectId(str(review_id))

    try:
        review = db.carbon_review_requests.find_one(
            {"_id": object_id}
        )

        if not review:
            return Response(
                {"error": "Carbon review request not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        if not carbon_review_can_access(review, request.user):
            return Response(
                {"error": "You do not have permission to view this review."},
                status=status.HTTP_403_FORBIDDEN,
            )

        history = list(
            db.carbon_review_audit_logs.find(
                {"review_id": str(review.get("review_id"))}
            ).sort("created_at", 1)
        )

        return Response(
            {
                "review": make_json_safe(review),
                "history": make_json_safe(history),
            },
            status=status.HTTP_200_OK,
        )

    except PyMongoError:
        return Response(
            {"error": "Unable to retrieve carbon review details."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )


# =========================================================
# CARBON REVIEW DECISION
# =========================================================

@api_view(["POST"])
@permission_classes([IsAuthenticated])
def carbon_review_decision(request, review_id):
    """
    Process an independent carbon review decision.

    No project status, credit balance, credit transaction or
    blockchain state is changed by this endpoint.
    """

    if not is_admin(request.user):
        return Response(
            {"error": "Only staff members or administrators can review carbon calculations."},
            status=status.HTTP_403_FORBIDDEN,
        )

    if not ObjectId.is_valid(str(review_id)):
        return Response(
            {"error": "Invalid carbon review ID."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    decision_serializer = CarbonReviewDecisionSerializer(
        data=request.data
    )

    if not decision_serializer.is_valid():
        return Response(
            decision_serializer.errors,
            status=status.HTTP_400_BAD_REQUEST,
        )

    decision = decision_serializer.validated_data
    action = decision["action"]
    comments = decision.get("comments", "")
    timestamp = datetime.now(timezone.utc)

    object_id = ObjectId(str(review_id))

    try:

        def review_transaction(session):

            review = db.carbon_review_requests.find_one(
                {"_id": object_id},
                session=session,
            )

            if not review:
                raise CarbonReviewError(
                    "Carbon review request not found."
                )

            current_status = review.get("status")

            if action == "start_review":

                if current_status != "PENDING_REVIEW":
                    raise CarbonReviewError(
                        "Only pending carbon reviews can start review."
                    )

                new_status = "UNDER_REVIEW"

            elif action in ("approve", "reject", "request_changes"):

                if current_status != "UNDER_REVIEW":
                    raise CarbonReviewError(
                        "Start the carbon review before recording a decision."
                    )

                new_status = {
                    "approve": "APPROVED",
                    "reject": "REJECTED",
                    "request_changes": "CHANGES_REQUESTED",
                }[action]

            else:
                raise CarbonReviewError("Invalid carbon review action.")

            update_fields = {
                "status": new_status,
                "reviewer_id": request.user.id,
                "reviewer_username": request.user.username,
                "reviewer_comments": comments,
                "updated_at": timestamp,
            }

            if action == "start_review":
                update_fields["review_started_at"] = timestamp

            if action == "approve":

                snapshot = review.get("calculation_snapshot", {})

                unit = decision["approved_quantity_unit"]
                quantity = decision["approved_quantity"]

                maximum_quantity = get_approved_quantity_limit(
                    snapshot,
                    unit,
                )

                if maximum_quantity is None:
                    raise CarbonReviewError(
                        "The requested unit is not supported by the "
                        "calculation result, or its corresponding "
                        "measurement is not a positive valid value."
                    )

                if quantity > maximum_quantity:
                    raise CarbonReviewError(
                        (
                            "Approved quantity cannot exceed the "
                            "corresponding calculation snapshot value "
                            f"of {maximum_quantity} {unit}."
                        )
                    )

                update_fields.update({
                    "approved_quantity": quantity,
                    "approved_quantity_unit": unit,
                    "approval_justification": (
                        decision["approval_justification"]
                    ),
                    "review_completed_at": timestamp,
                })

            elif new_status in ("REJECTED", "CHANGES_REQUESTED"):
                update_fields["review_completed_at"] = timestamp

            # Conditional update prevents concurrent reviewers
            # from processing the same status transition.
            update_result = db.carbon_review_requests.update_one(
                {
                    "_id": object_id,
                    "status": current_status,
                },
                {
                    "$set": update_fields,
                },
                session=session,
            )

            if update_result.modified_count != 1:
                raise CarbonReviewError(
                    "Another reviewer changed this request. Refresh and retry."
                )

            write_review_audit_log(
                session=session,
                review_id=review.get("review_id"),
                calculation_id=review.get("calculation_id"),
                project_id=review.get("project_id"),
                action=action.upper(),
                actor_id=request.user.id,
                from_status=current_status,
                to_status=new_status,
                comments=comments,
                extra={
                    "approved_quantity": (
                        decision.get("approved_quantity")
                        if action == "approve" else None
                    ),
                    "approved_quantity_unit": (
                        decision.get("approved_quantity_unit")
                        if action == "approve" else None
                    ),
                },
            )

            return new_status

        with client.start_session() as session:
            new_status = session.with_transaction(review_transaction)

        updated_review = db.carbon_review_requests.find_one(
            {"_id": object_id}
        )

        if updated_review:

            project_name = (
                updated_review.get("project_name")
                or "Your project"
            )

            notification_messages = {
                "UNDER_REVIEW": (
                    "Carbon calculation review started",
                    f"The carbon calculation review for '{project_name}' has started.",
                ),
                "APPROVED": (
                    "Carbon calculation approved",
                    f"The carbon calculation for '{project_name}' has been approved for the recorded quantity. This does not issue carbon credits.",
                ),
                "REJECTED": (
                    "Carbon calculation rejected",
                    f"The carbon calculation review for '{project_name}' was rejected. Reviewer comments: {comments}",
                ),
                "CHANGES_REQUESTED": (
                    "Carbon calculation changes requested",
                    f"Changes have been requested for the carbon calculation for '{project_name}'. Reviewer comments: {comments}",
                ),
            }

            if new_status in notification_messages:
                title, message = notification_messages[new_status]

                notify_carbon_review_owner(
                    updated_review,
                    title,
                    message,
                )

        return Response(
            {
                "message": "Carbon review updated successfully.",
                "review": make_json_safe(updated_review),
                "disclaimer": (
                    "Review approval does not issue carbon credits, "
                    "change project verification status, or execute "
                    "blockchain transactions."
                ),
            },
            status=status.HTTP_200_OK,
        )

    except CarbonReviewError as exc:
        return Response(
            {"error": str(exc)},
            status=status.HTTP_400_BAD_REQUEST,
        )

    except PyMongoError:
        return Response(
            {
                "error": (
                    "Database transaction failed while processing "
                    "the carbon review decision."
                )
            },
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )
