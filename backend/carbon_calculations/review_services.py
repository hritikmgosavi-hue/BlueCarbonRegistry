
import hashlib
import json

from datetime import datetime, timezone
from pathlib import Path

from bson import ObjectId
from django.conf import settings

from config.mongodb import db


# =========================================================
# REVIEW CONFIGURATION
# =========================================================

REVIEW_STATUSES = (
    "PENDING_REVIEW",
    "UNDER_REVIEW",
    "CHANGES_REQUESTED",
    "APPROVED",
    "REJECTED",
)

# Once evidence is included in a submitted review snapshot,
# it remains locked regardless of the review's later decision.
LOCKED_REVIEW_STATUSES = REVIEW_STATUSES


# =========================================================
# CUSTOM EXCEPTION
# =========================================================

class CarbonReviewError(Exception):
    """Raised when carbon review validation fails."""


# =========================================================
# GENERAL HELPERS
# =========================================================

def utc_now():
    return datetime.now(timezone.utc)


def canonical_json(data):
    """Create deterministic JSON for hashing and snapshots."""

    return json.dumps(
        data,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        default=str,
    )


def sha256_text(value):
    return hashlib.sha256(
        value.encode("utf-8")
    ).hexdigest()


def safe_evidence_path(relative_path):
    """Resolve evidence paths without allowing directory traversal."""

    if not isinstance(relative_path, str) or not relative_path.strip():
        raise CarbonReviewError("Evidence file path is missing.")

    media_root = Path(settings.MEDIA_ROOT).resolve()
    file_path = (media_root / relative_path).resolve()

    if not file_path.is_relative_to(media_root):
        raise CarbonReviewError("Invalid evidence file path.")

    return file_path


def hash_evidence_file(relative_path):
    """Hash the actual stored evidence file using SHA-256."""

    file_path = safe_evidence_path(relative_path)

    if not file_path.is_file():
        raise CarbonReviewError(
            "An evidence file is missing from storage."
        )

    digest = hashlib.sha256()

    try:
        with file_path.open("rb") as source:
            for chunk in iter(lambda: source.read(1024 * 1024), b""):
                digest.update(chunk)
    except OSError as exc:
        raise CarbonReviewError(
            "Unable to read an evidence file."
        ) from exc

    return digest.hexdigest()


# =========================================================
# REVIEW LOOKUP HELPERS
# =========================================================

def get_review_for_calculation(calculation_id, session=None):
    """Return the review associated with a calculation, if present."""

    if not ObjectId.is_valid(str(calculation_id)):
        return None

    return db.carbon_review_requests.find_one(
        {"calculation_id": str(calculation_id)},
        session=session,
    )


def validate_review_submission_ownership(
    calculation,
    user,
    session=None,
):
    """
    Validate that the authenticated calculation creator also owns
    the associated project.

    Legacy projects without created_by require an existing
    Changes Requested verification request belonging to the creator.

    This function deliberately does not allow administrators to
    bypass calculation/project ownership mismatches.
    """

    if not calculation:
        raise CarbonReviewError("Carbon calculation not found.")

    calculation_owner = calculation.get("created_by")

    if calculation_owner != user.id:
        raise CarbonReviewError(
            "Only the original calculation creator can submit it for review."
        )

    project_id = str(calculation.get("project_id", ""))

    if not ObjectId.is_valid(project_id):
        raise CarbonReviewError(
            "The calculation has an invalid project reference."
        )

    project = db.projects.find_one(
        {"_id": ObjectId(project_id)},
        session=session,
    )

    if not project:
        raise CarbonReviewError(
            "The calculation's project no longer exists."
        )

    project_owner = project.get("created_by")

    if project_owner is not None:
        if project_owner != calculation_owner:
            raise CarbonReviewError(
                "Calculation ownership does not match project ownership. "
                "An administrator must investigate this discrepancy."
            )

    else:
        recovery_request = db.verification_requests.find_one(
            {
                "project_id": project_id,
                "requested_by": calculation_owner,
                "status": "Changes Requested",
            },
            session=session,
        )

        if not recovery_request:
            raise CarbonReviewError(
                "Ownership of this legacy project has not been established "
                "for the calculation creator."
            )

    if calculation.get("ecosystem") != project.get("ecosystem"):
        raise CarbonReviewError(
            "The calculation ecosystem does not match the registered "
            "project ecosystem."
        )

    return project


# =========================================================
# REVIEW LOCK HELPERS
# =========================================================

def is_monitoring_record_locked(monitoring_id):
    """
    Check whether a monitoring record is permanently locked.

    The persistent marker is authoritative. The review lookup is retained
    as a fallback for review documents created before markers were added.
    """

    monitoring_id = str(monitoring_id)

    if not ObjectId.is_valid(monitoring_id):
        return False

    monitoring = db.monitoring_records.find_one(
        {"_id": ObjectId(monitoring_id)},
        {"review_locked": 1},
    )

    if not monitoring:
        return False

    if monitoring.get("review_locked") is True:
        return True

    evidence_ids = [
        str(item.get("_id"))
        for item in db.monitoring_evidence.find(
            {"monitoring_id": monitoring_id},
            {"_id": 1},
        )
    ]

    if not evidence_ids:
        return False

    return db.carbon_review_requests.find_one({
        "status": {"$in": list(LOCKED_REVIEW_STATUSES)},
        "evidence_manifest.evidence.evidence_id": {
            "$in": evidence_ids
        },
    }) is not None


def is_evidence_locked(evidence_id):
    """
    Check whether evidence is permanently locked.

    The persistent marker is authoritative. The review lookup is retained
    as a fallback for older review documents.
    """

    evidence_id = str(evidence_id)

    if not ObjectId.is_valid(evidence_id):
        return False

    evidence = db.monitoring_evidence.find_one(
        {"_id": ObjectId(evidence_id)},
        {"review_locked": 1},
    )

    if not evidence:
        return False

    if evidence.get("review_locked") is True:
        return True

    return db.carbon_review_requests.find_one({
        "status": {"$in": list(LOCKED_REVIEW_STATUSES)},
        "evidence_manifest.evidence.evidence_id": evidence_id,
    }) is not None


# =========================================================
# EVIDENCE MANIFEST
# =========================================================

def build_evidence_manifest(
    calculation,
    evidence_ids,
    session=None,
):
    """
    Validate explicitly selected evidence and create a deterministic
    snapshot of the evidence and its associated monitoring records.

    The optional session allows database reads to participate in the
    caller's MongoDB transaction.
    """

    if not isinstance(evidence_ids, list) or not evidence_ids:
        raise CarbonReviewError(
            "Select at least one monitoring evidence item."
        )

    if len(evidence_ids) > 50:
        raise CarbonReviewError(
            "A maximum of 50 evidence items can be submitted per review."
        )

    normalized_ids = []

    for evidence_id in evidence_ids:
        evidence_id = str(evidence_id)

        if not ObjectId.is_valid(evidence_id):
            raise CarbonReviewError(
                "One or more evidence IDs are invalid."
            )

        if evidence_id in normalized_ids:
            raise CarbonReviewError(
                "Duplicate evidence IDs are not allowed."
            )

        normalized_ids.append(evidence_id)

    project_id = str(calculation.get("project_id", ""))

    if not ObjectId.is_valid(project_id):
        raise CarbonReviewError(
            "The calculation has an invalid project reference."
        )

    project = db.projects.find_one(
        {"_id": ObjectId(project_id)},
        session=session,
    )

    if not project:
        raise CarbonReviewError(
            "The calculation's project no longer exists."
        )

    evidence_snapshots = []
    monitoring_snapshots = []

    seen_file_hashes = set()
    seen_monitoring_ids = set()

    for evidence_id in normalized_ids:
        evidence = db.monitoring_evidence.find_one(
            {"_id": ObjectId(evidence_id)},
            session=session,
        )

        if not evidence:
            raise CarbonReviewError(
                "One or more selected evidence items do not exist."
            )

        if evidence.get("review_locked") is True:
            raise CarbonReviewError(
                "One or more selected evidence items are already locked "
                "by a submitted carbon review."
            )

        monitoring_id = str(evidence.get("monitoring_id", ""))

        if not ObjectId.is_valid(monitoring_id):
            raise CarbonReviewError(
                "An evidence item has an invalid monitoring reference."
            )

        monitoring = db.monitoring_records.find_one(
            {"_id": ObjectId(monitoring_id)},
            session=session,
        )

        if not monitoring:
            raise CarbonReviewError(
                "An evidence item's monitoring record does not exist."
            )

        if monitoring.get("review_locked") is True:
            raise CarbonReviewError(
                "A selected monitoring record is already locked "
                "by a submitted carbon review."
            )

        if str(monitoring.get("project_id", "")) != project_id:
            raise CarbonReviewError(
                "All selected evidence must belong to the calculation's project."
            )

        file_hash = hash_evidence_file(
            evidence.get("file_path", "")
        )

        if file_hash in seen_file_hashes:
            raise CarbonReviewError(
                "Duplicate evidence file contents detected. "
                "Each selected evidence item must contain distinct file content."
            )

        seen_file_hashes.add(file_hash)

        evidence_snapshots.append({
            "evidence_id": evidence_id,
            "monitoring_id": monitoring_id,
            "original_filename": evidence.get("original_filename", ""),
            "file_type": evidence.get("file_type", ""),
            "file_size": evidence.get("file_size", 0),
            "description": evidence.get("description", ""),
            "uploaded_by": evidence.get("uploaded_by"),
            "uploaded_at": evidence.get("uploaded_at"),
            "sha256": file_hash,
        })

        if monitoring_id not in seen_monitoring_ids:
            seen_monitoring_ids.add(monitoring_id)

            monitoring_snapshots.append({
                "monitoring_id": monitoring_id,
                "project_id": project_id,
                "monitoring_date": monitoring.get("monitoring_date"),
                "parameter": monitoring.get("parameter", ""),
                "value": monitoring.get("value"),
                "unit": monitoring.get("unit", ""),
                "method": monitoring.get("method", ""),
                "notes": monitoring.get("notes", ""),
                "created_by": monitoring.get("created_by"),
                "created_at": monitoring.get("created_at"),
            })

    manifest = {
        "schema_version": 1,
        "project_id": project_id,
        "calculation_id": str(calculation["_id"]),
        "ecosystem": calculation.get("ecosystem", ""),
        "calculation_type": calculation.get("calculation_type", ""),
        "evidence": sorted(
            evidence_snapshots,
            key=lambda item: item["evidence_id"],
        ),
        "monitoring_records": sorted(
            monitoring_snapshots,
            key=lambda item: item["monitoring_id"],
        ),
    }

    manifest_hash = sha256_text(canonical_json(manifest))

    return {
        "manifest": manifest,
        "manifest_hash": manifest_hash,
        "evidence_count": len(evidence_snapshots),
        "monitoring_record_count": len(monitoring_snapshots),
    }


# =========================================================
# AUDIT LOG HELPER
# =========================================================

def write_review_audit_log(
    session,
    review_id,
    calculation_id,
    project_id,
    action,
    actor_id,
    from_status,
    to_status,
    comments="",
    extra=None,
):
    """Insert an audit event within the caller's MongoDB transaction."""

    document = {
        "review_id": str(review_id),
        "calculation_id": str(calculation_id),
        "project_id": str(project_id),
        "action": action,
        "actor_id": actor_id,
        "from_status": from_status,
        "to_status": to_status,
        "comments": comments,
        "extra": extra or {},
        "created_at": utc_now(),
    }

    db.carbon_review_audit_logs.insert_one(
        document,
        session=session,
    )

    return document
