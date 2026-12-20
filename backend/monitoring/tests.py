from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase
from rest_framework.test import APIRequestFactory, force_authenticate

from monitoring.views import (
    monitoring_detail,
    monitoring_evidence_detail,
    monitoring_evidence_list,
)


MONITORING_ID = "507f1f77bcf86cd799439011"
EVIDENCE_ID = "507f1f77bcf86cd799439022"
PROJECT_ID = "507f1f77bcf86cd799439033"


class MonitoringReviewLockSecurityTests(SimpleTestCase):

    def setUp(self):
        self.factory = APIRequestFactory()

        self.user = SimpleNamespace(
            id=1001,
            is_authenticated=True,
            is_staff=False,
            is_superuser=False,
        )

        self.monitoring_record = {
            "_id": MONITORING_ID,
            "project_id": PROJECT_ID,
            "created_by": self.user.id,
            "parameter": "Mangrove Canopy Cover",
            "value": 75.0,
            "unit": "%",
            "method": "Field observation",
            "notes": "",
        }

        self.evidence_record = {
            "_id": EVIDENCE_ID,
            "monitoring_id": MONITORING_ID,
            "original_filename": "evidence.pdf",
            "file_path": "monitoring_evidence/test/evidence.pdf",
            "file_type": "application/pdf",
            "file_size": 100,
            "uploaded_by": self.user.id,
        }

        self.update_payload = {
            "project_id": PROJECT_ID,
            "monitoring_date": "2026-12-19",
            "parameter": "Mangrove Canopy Cover",
            "value": 80,
            "unit": "%",
            "method": "Updated field observation",
            "notes": "Security test",
        }

    def authenticated_request(self, request):
        force_authenticate(request, user=self.user)
        return request

    def test_locked_monitoring_record_rejects_update(self):

        request = self.factory.put(
            f"/api/monitoring/{MONITORING_ID}/",
            self.update_payload,
            format="json",
        )

        request = self.authenticated_request(request)

        with (
            patch("monitoring.views.db") as mock_db,
            patch(
                "monitoring.views.can_manage_monitoring_record",
                return_value=True,
            ),
            patch(
                "monitoring.views.is_monitoring_record_locked",
                return_value=True,
            ),
        ):

            mock_db.monitoring_records.find_one.return_value = (
                self.monitoring_record
            )

            response = monitoring_detail(request, MONITORING_ID)

            self.assertEqual(response.status_code, 409)

            mock_db.monitoring_records.update_one.assert_not_called()

    def test_locked_monitoring_record_rejects_delete(self):

        request = self.factory.delete(
            f"/api/monitoring/{MONITORING_ID}/"
        )

        request = self.authenticated_request(request)

        with (
            patch("monitoring.views.db") as mock_db,
            patch(
                "monitoring.views.can_manage_monitoring_record",
                return_value=True,
            ),
            patch(
                "monitoring.views.is_monitoring_record_locked",
                return_value=True,
            ),
        ):

            mock_db.monitoring_records.find_one.return_value = (
                self.monitoring_record
            )

            response = monitoring_detail(request, MONITORING_ID)

            self.assertEqual(response.status_code, 409)

            mock_db.monitoring_records.delete_one.assert_not_called()

    def test_monitoring_update_rejects_lock_applied_after_precheck(self):

        request = self.factory.put(
            f"/api/monitoring/{MONITORING_ID}/",
            self.update_payload,
            format="json",
        )

        request = self.authenticated_request(request)

        with (
            patch("monitoring.views.db") as mock_db,
            patch(
                "monitoring.views.can_manage_monitoring_record",
                return_value=True,
            ),
            patch(
                "monitoring.views.is_monitoring_record_locked",
                return_value=False,
            ),
            patch(
                "monitoring.views.validate_project",
                return_value={
                    "_id": PROJECT_ID,
                    "created_by": self.user.id,
                },
            ),
        ):

            mock_db.monitoring_records.find_one.side_effect = [
                self.monitoring_record,
                {
                    **self.monitoring_record,
                    "review_locked": True,
                },
            ]

            mock_db.monitoring_records.update_one.return_value = (
                SimpleNamespace(matched_count=0)
            )

            response = monitoring_detail(request, MONITORING_ID)

            self.assertEqual(response.status_code, 409)

            update_filter = (
                mock_db.monitoring_records.update_one.call_args.args[0]
            )

            self.assertEqual(
                update_filter["review_locked"],
                {"$ne": True},
            )

    def test_locked_evidence_rejects_delete(self):

        request = self.factory.delete(
            f"/api/monitoring/evidence/{EVIDENCE_ID}/"
        )

        request = self.authenticated_request(request)

        with (
            patch("monitoring.views.db") as mock_db,
            patch(
                "monitoring.views.can_manage_monitoring_record",
                return_value=True,
            ),
            patch(
                "monitoring.views.is_evidence_locked",
                return_value=True,
            ),
        ):

            mock_db.monitoring_evidence.find_one.return_value = (
                self.evidence_record
            )

            mock_db.monitoring_records.find_one.return_value = (
                self.monitoring_record
            )

            response = monitoring_evidence_detail(
                request,
                EVIDENCE_ID,
            )

            self.assertEqual(response.status_code, 409)

            mock_db.monitoring_evidence.delete_one.assert_not_called()

    def test_evidence_delete_rejects_lock_applied_after_precheck(self):

        request = self.factory.delete(
            f"/api/monitoring/evidence/{EVIDENCE_ID}/"
        )

        request = self.authenticated_request(request)

        with (
            patch("monitoring.views.db") as mock_db,
            patch(
                "monitoring.views.can_manage_monitoring_record",
                return_value=True,
            ),
            patch(
                "monitoring.views.is_evidence_locked",
                return_value=False,
            ),
        ):

            mock_db.monitoring_evidence.find_one.return_value = (
                self.evidence_record
            )

            mock_db.monitoring_records.find_one.return_value = (
                self.monitoring_record
            )

            mock_db.monitoring_evidence.delete_one.return_value = (
                SimpleNamespace(deleted_count=0)
            )

            response = monitoring_evidence_detail(
                request,
                EVIDENCE_ID,
            )

            self.assertEqual(response.status_code, 409)

            delete_filter = (
                mock_db.monitoring_evidence.delete_one.call_args.args[0]
            )

            self.assertEqual(
                delete_filter["review_locked"],
                {"$ne": True},
            )

    def test_unauthenticated_monitoring_update_is_rejected(self):

        request = self.factory.put(
            f"/api/monitoring/{MONITORING_ID}/",
            self.update_payload,
            format="json",
        )

        response = monitoring_detail(request, MONITORING_ID)

        self.assertEqual(response.status_code, 401)

    def test_unauthenticated_evidence_delete_is_rejected(self):

        request = self.factory.delete(
            f"/api/monitoring/evidence/{EVIDENCE_ID}/"
        )

        response = monitoring_evidence_detail(
            request,
            EVIDENCE_ID,
        )

        self.assertEqual(response.status_code, 401)

    def test_locked_monitoring_record_rejects_evidence_upload(self):

        uploaded_file = SimpleUploadedFile(
            "evidence.pdf",
            b"%PDF-1.4 test evidence",
            content_type="application/pdf",
        )

        request = self.factory.post(
            f"/api/monitoring/{MONITORING_ID}/evidence/",
            {"file": uploaded_file},
            format="multipart",
        )

        request = self.authenticated_request(request)

        with (
            patch("monitoring.views.db") as mock_db,
            patch(
                "monitoring.views.can_manage_monitoring_record",
                return_value=True,
            ),
            patch(
                "monitoring.views.is_monitoring_record_locked",
                return_value=True,
            ),
            patch("monitoring.views.get_evidence_path") as mock_path,
        ):

            mock_db.monitoring_records.find_one.return_value = (
                self.monitoring_record
            )

            response = monitoring_evidence_list(
                request,
                MONITORING_ID,
            )

            self.assertEqual(response.status_code, 409)

            mock_path.assert_not_called()
            mock_db.monitoring_records.update_one.assert_not_called()
            mock_db.monitoring_evidence.insert_one.assert_not_called()

    def test_evidence_upload_rejects_lock_applied_during_transaction(self):

        uploaded_file = SimpleUploadedFile(
            "evidence.pdf",
            b"%PDF-1.4 test evidence",
            content_type="application/pdf",
        )

        request = self.factory.post(
            f"/api/monitoring/{MONITORING_ID}/evidence/",
            {"file": uploaded_file},
            format="multipart",
        )

        request = self.authenticated_request(request)

        with TemporaryDirectory() as temporary_directory:
            with (
                patch("monitoring.views.db") as mock_db,
                patch("monitoring.views.client") as mock_client,
                patch(
                    "monitoring.views.can_manage_monitoring_record",
                    return_value=True,
                ),
                patch(
                    "monitoring.views.is_monitoring_record_locked",
                    return_value=False,
                ),
                patch(
                    "monitoring.views.validate_file_signature",
                    return_value=True,
                ),
                patch(
                    "monitoring.views.get_evidence_path",
                    side_effect=lambda relative_path: (
                        Path(temporary_directory) / relative_path
                    ),
                ),
                patch("monitoring.views.notify_admins") as mock_notify,
            ):

                session = MagicMock()
                mock_client.start_session.return_value.__enter__.return_value = (
                    session
                )

                session.with_transaction.side_effect = (
                    lambda callback: callback(session)
                )

                mock_db.monitoring_records.find_one.side_effect = [
                    self.monitoring_record,
                    {
                        **self.monitoring_record,
                        "review_locked": True,
                    },
                ]

                mock_db.monitoring_records.update_one.return_value = (
                    SimpleNamespace(matched_count=0)
                )

                response = monitoring_evidence_list(
                    request,
                    MONITORING_ID,
                )

                self.assertEqual(response.status_code, 409)

                update_filter = (
                    mock_db.monitoring_records.update_one.call_args.args[0]
                )

                self.assertEqual(
                    update_filter["review_locked"],
                    {"$ne": True},
                )

                mock_db.monitoring_evidence.insert_one.assert_not_called()
                mock_notify.assert_not_called()

                # The temporary file must be removed after the transaction
                # rejects the upload.
                remaining_files = [
                    path
                    for path in Path(temporary_directory).rglob("*")
                    if path.is_file()
                ]

                self.assertEqual(remaining_files, [])
