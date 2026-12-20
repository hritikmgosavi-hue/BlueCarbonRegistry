from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from bson import ObjectId
from pymongo.errors import DuplicateKeyError, PyMongoError

from django.test import SimpleTestCase
from rest_framework.test import APIRequestFactory, force_authenticate

from carbon_calculations.views import submit_carbon_review


class CarbonReviewSubmissionAPITests(SimpleTestCase):

    def setUp(self):
        self.factory = APIRequestFactory()

        # DRF requires an authenticated user object.
        self.user = SimpleNamespace(
            id=2,
            username="review_test_user",
            is_authenticated=True,
            is_anonymous=False,
            is_staff=False,
            is_superuser=False,
        )

        self.calculation_id = str(ObjectId())

    def make_request(self, data):
        request = self.factory.post(
            (
                "/api/carbon-calculations/"
                f"{self.calculation_id}/submit-review/"
            ),
            data,
            format="json",
        )

        force_authenticate(request, user=self.user)

        return request

    def make_session(self, exception):
        """
        Create a mocked MongoDB session.

        The transaction callback is simulated by raising the
        supplied exception. No real database operation occurs.
        """
        session = MagicMock()

        session.__enter__.return_value = session
        session.with_transaction.side_effect = exception

        return session

    def test_invalid_calculation_id_returns_400(self):
        request = self.make_request({
            "evidence_ids": [
                "507f1f77bcf86cd799439011"
            ],
        })

        response = submit_carbon_review(
            request,
            "invalid-id",
        )

        self.assertEqual(
            response.status_code,
            400,
        )

        self.assertIn(
            "error",
            response.data,
        )

    def test_empty_evidence_list_returns_400_without_database_session(self):
        request = self.make_request({
            "evidence_ids": [],
        })

        with patch(
            "carbon_calculations.views.client.start_session"
        ) as start_session:

            response = submit_carbon_review(
                request,
                self.calculation_id,
            )

        self.assertEqual(
            response.status_code,
            400,
        )

        self.assertIn(
            "error",
            response.data,
        )

        start_session.assert_not_called()

    def test_duplicate_review_returns_409(self):
        session = self.make_session(
            DuplicateKeyError("duplicate review")
        )

        request = self.make_request({
            "evidence_ids": [
                "507f1f77bcf86cd799439011"
            ],
        })

        with patch(
            "carbon_calculations.views.client.start_session",
            return_value=session,
        ):

            response = submit_carbon_review(
                request,
                self.calculation_id,
            )

        self.assertEqual(
            response.status_code,
            409,
        )

        self.assertIn(
            "error",
            response.data,
        )

        session.with_transaction.assert_called_once()

    def test_database_transaction_failure_returns_500(self):
        session = self.make_session(
            PyMongoError("simulated transaction failure")
        )

        request = self.make_request({
            "evidence_ids": [
                "507f1f77bcf86cd799439011"
            ],
        })

        with patch(
            "carbon_calculations.views.client.start_session",
            return_value=session,
        ):

            response = submit_carbon_review(
                request,
                self.calculation_id,
            )

        self.assertEqual(
            response.status_code,
            500,
        )

        self.assertIn(
            "error",
            response.data,
        )

        session.with_transaction.assert_called_once()