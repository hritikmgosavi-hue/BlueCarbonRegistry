from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from bson import ObjectId
from pymongo.errors import PyMongoError

from django.test import SimpleTestCase
from rest_framework.test import APIRequestFactory, force_authenticate

from carbon_calculations.views import carbon_review_decision


class CarbonReviewDecisionAPITests(SimpleTestCase):

    def setUp(self):
        self.factory = APIRequestFactory()
        self.review_id = ObjectId()
        self.review_id_string = str(self.review_id)

        self.admin = SimpleNamespace(
            id=2,
            username="review_admin",
            is_authenticated=True,
            is_anonymous=False,
            is_staff=True,
            is_superuser=False,
        )

        self.normal_user = SimpleNamespace(
            id=3,
            username="normal_user",
            is_authenticated=True,
            is_anonymous=False,
            is_staff=False,
            is_superuser=False,
        )

    def make_request(self, data, user=None):
        request = self.factory.post(
            (
                "/api/carbon-calculations/reviews/"
                f"{self.review_id_string}/decision/"
            ),
            data,
            format="json",
        )

        if user is not None:
            force_authenticate(request, user=user)

        return request

    def make_review(self, review_status="UNDER_REVIEW"):
        return {
            "_id": self.review_id,
            "review_id": self.review_id_string,
            "calculation_id": str(ObjectId()),
            "project_id": "project_test_1",
            "project_name": "Test Mangrove Project",
            "submitted_by": 3,
            "submitted_by_username": "normal_user",
            "status": review_status,
            "calculation_snapshot": {
                "calculation_type": "SOIL_CARBON",
                "result": {
                    "total_soil_carbon_stock_mg_c": 100.0,
                    "total_soil_carbon_stock_mg_co2e": 366.7,
                },
            },
        }

    def make_transaction_session(self):
        session = MagicMock()

        session.__enter__.return_value = session

        def execute_transaction(callback):
            return callback(session)

        session.with_transaction.side_effect = execute_transaction

        return session

    def make_mock_database(self, collection):
        return SimpleNamespace(
            carbon_review_requests=collection,
        )

    def test_unauthenticated_request_returns_401(self):
        request = self.make_request({
            "action": "start_review",
        })

        response = carbon_review_decision(
            request,
            self.review_id_string,
        )

        self.assertEqual(response.status_code, 401)

    def test_non_admin_cannot_make_review_decision(self):
        request = self.make_request(
            {"action": "start_review"},
            user=self.normal_user,
        )

        with patch(
            "carbon_calculations.views.client.start_session"
        ) as start_session:

            response = carbon_review_decision(
                request,
                self.review_id_string,
            )

        self.assertEqual(response.status_code, 403)
        start_session.assert_not_called()

    def test_invalid_review_id_returns_400(self):
        request = self.make_request(
            {"action": "start_review"},
            user=self.admin,
        )

        response = carbon_review_decision(
            request,
            "invalid-review-id",
        )

        self.assertEqual(response.status_code, 400)

    def test_rejection_requires_comments(self):
        request = self.make_request(
            {"action": "reject"},
            user=self.admin,
        )

        with patch(
            "carbon_calculations.views.client.start_session"
        ) as start_session:

            response = carbon_review_decision(
                request,
                self.review_id_string,
            )

        self.assertEqual(response.status_code, 400)
        start_session.assert_not_called()

    def test_approval_requires_quantity_unit_and_justification(self):
        request = self.make_request(
            {"action": "approve"},
            user=self.admin,
        )

        with patch(
            "carbon_calculations.views.client.start_session"
        ) as start_session:

            response = carbon_review_decision(
                request,
                self.review_id_string,
            )

        self.assertEqual(response.status_code, 400)
        start_session.assert_not_called()

    def test_start_review_successfully_changes_pending_status(self):
        review = self.make_review("PENDING_REVIEW")
        updated_review = {
            **review,
            "status": "UNDER_REVIEW",
        }

        collection = MagicMock()
        collection.find_one.side_effect = [
            review,
            updated_review,
        ]

        collection.update_one.return_value.modified_count = 1

        session = self.make_transaction_session()

        request = self.make_request(
            {"action": "start_review"},
            user=self.admin,
        )

        with (
            patch(
                "carbon_calculations.views.db",
                self.make_mock_database(collection),
            ),
            patch(
                "carbon_calculations.views.client.start_session",
                return_value=session,
            ),
            patch(
                "carbon_calculations.views.write_review_audit_log"
            ) as audit_log,
            patch(
                "carbon_calculations.views.notify_carbon_review_owner"
            ) as notify,
        ):

            response = carbon_review_decision(
                request,
                self.review_id_string,
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data["review"]["status"],
            "UNDER_REVIEW",
        )

        collection.update_one.assert_called_once()
        audit_log.assert_called_once()
        notify.assert_called_once()

    def test_approval_within_snapshot_limit_succeeds(self):
        review = self.make_review("UNDER_REVIEW")
        updated_review = {
            **review,
            "status": "APPROVED",
            "approved_quantity": 75.0,
            "approved_quantity_unit": "Mg C",
        }

        collection = MagicMock()
        collection.find_one.side_effect = [
            review,
            updated_review,
        ]

        collection.update_one.return_value.modified_count = 1

        session = self.make_transaction_session()

        request = self.make_request(
            {
                "action": "approve",
                "approved_quantity": 75,
                "approved_quantity_unit": "Mg C",
                "approval_justification": (
                    "Approved after reviewing the submitted "
                    "calculation and evidence."
                ),
            },
            user=self.admin,
        )

        with (
            patch(
                "carbon_calculations.views.db",
                self.make_mock_database(collection),
            ),
            patch(
                "carbon_calculations.views.client.start_session",
                return_value=session,
            ),
            patch(
                "carbon_calculations.views.write_review_audit_log"
            ) as audit_log,
            patch(
                "carbon_calculations.views.notify_carbon_review_owner"
            ) as notify,
        ):

            response = carbon_review_decision(
                request,
                self.review_id_string,
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data["review"]["status"],
            "APPROVED",
        )

        update_fields = collection.update_one.call_args.args[1]["$set"]

        self.assertEqual(update_fields["approved_quantity"], 75.0)
        self.assertEqual(update_fields["approved_quantity_unit"], "Mg C")

        audit_log.assert_called_once()
        notify.assert_called_once()

    def test_approval_above_snapshot_limit_returns_400(self):
        review = self.make_review("UNDER_REVIEW")

        collection = MagicMock()
        collection.find_one.return_value = review

        session = self.make_transaction_session()

        request = self.make_request(
            {
                "action": "approve",
                "approved_quantity": 101,
                "approved_quantity_unit": "Mg C",
                "approval_justification": (
                    "Reviewed the calculation and supporting evidence."
                ),
            },
            user=self.admin,
        )

        with (
            patch(
                "carbon_calculations.views.db",
                self.make_mock_database(collection),
            ),
            patch(
                "carbon_calculations.views.client.start_session",
                return_value=session,
            ),
            patch(
                "carbon_calculations.views.write_review_audit_log"
            ) as audit_log,
            patch(
                "carbon_calculations.views.notify_carbon_review_owner"
            ) as notify,
        ):

            response = carbon_review_decision(
                request,
                self.review_id_string,
            )

        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.data)

        collection.update_one.assert_not_called()
        audit_log.assert_not_called()
        notify.assert_not_called()

    def test_approval_rejects_unsupported_measurement_unit(self):
        review = self.make_review("UNDER_REVIEW")

        collection = MagicMock()
        collection.find_one.return_value = review

        session = self.make_transaction_session()

        request = self.make_request(
            {
                "action": "approve",
                "approved_quantity": 50,
                "approved_quantity_unit": "Mg C/year",
                "approval_justification": (
                    "Reviewed the calculation and supporting evidence."
                ),
            },
            user=self.admin,
        )

        with (
            patch(
                "carbon_calculations.views.db",
                self.make_mock_database(collection),
            ),
            patch(
                "carbon_calculations.views.client.start_session",
                return_value=session,
            ),
        ):

            response = carbon_review_decision(
                request,
                self.review_id_string,
            )

        self.assertEqual(response.status_code, 400)
        collection.update_one.assert_not_called()

    def test_approval_rejects_missing_snapshot_measurement(self):
        review = self.make_review("UNDER_REVIEW")
        review["calculation_snapshot"]["result"] = {}

        collection = MagicMock()
        collection.find_one.return_value = review

        session = self.make_transaction_session()

        request = self.make_request(
            {
                "action": "approve",
                "approved_quantity": 50,
                "approved_quantity_unit": "Mg C",
                "approval_justification": (
                    "Reviewed the calculation and supporting evidence."
                ),
            },
            user=self.admin,
        )

        with (
            patch(
                "carbon_calculations.views.db",
                self.make_mock_database(collection),
            ),
            patch(
                "carbon_calculations.views.client.start_session",
                return_value=session,
            ),
        ):

            response = carbon_review_decision(
                request,
                self.review_id_string,
            )

        self.assertEqual(response.status_code, 400)
        collection.update_one.assert_not_called()

    def test_invalid_status_transition_returns_400(self):
        review = self.make_review("PENDING_REVIEW")

        collection = MagicMock()
        collection.find_one.return_value = review

        session = self.make_transaction_session()

        request = self.make_request(
            {"action": "approve"},
            user=self.admin,
        )

        with (
            patch(
                "carbon_calculations.views.db",
                self.make_mock_database(collection),
            ),
            patch(
                "carbon_calculations.views.client.start_session",
                return_value=session,
            ),
        ):

            response = carbon_review_decision(
                request,
                self.review_id_string,
            )

        self.assertEqual(response.status_code, 400)
        collection.update_one.assert_not_called()

    def test_concurrent_status_change_is_rejected(self):
        review = self.make_review("PENDING_REVIEW")

        collection = MagicMock()
        collection.find_one.return_value = review
        collection.update_one.return_value.modified_count = 0

        session = self.make_transaction_session()

        request = self.make_request(
            {"action": "start_review"},
            user=self.admin,
        )

        with (
            patch(
                "carbon_calculations.views.db",
                self.make_mock_database(collection),
            ),
            patch(
                "carbon_calculations.views.client.start_session",
                return_value=session,
            ),
            patch(
                "carbon_calculations.views.write_review_audit_log"
            ) as audit_log,
            patch(
                "carbon_calculations.views.notify_carbon_review_owner"
            ) as notify,
        ):

            response = carbon_review_decision(
                request,
                self.review_id_string,
            )

        self.assertEqual(response.status_code, 400)
        audit_log.assert_not_called()
        notify.assert_not_called()

    def test_database_failure_returns_500(self):
        request = self.make_request(
            {"action": "start_review"},
            user=self.admin,
        )

        with patch(
            "carbon_calculations.views.client.start_session",
            side_effect=PyMongoError("simulated database failure"),
        ):

            response = carbon_review_decision(
                request,
                self.review_id_string,
            )

        self.assertEqual(response.status_code, 500)
        self.assertIn("error", response.data)
