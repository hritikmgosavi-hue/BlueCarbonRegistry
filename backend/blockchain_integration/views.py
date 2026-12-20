from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework import status

from .services import (
    BlockchainService,
    BlockchainIntegrationError,
)


class BlockchainStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            service = BlockchainService()
            result = service.connect()

            result["credit_statistics"] = (
                service.get_credit_statistics()
            )

            return Response({
                "success": True,
                "message": "Blockchain connection successful.",
                "data": result,
            })

        except BlockchainIntegrationError as exc:
            return Response({
                "success": False,
                "message": str(exc),
            }, status=status.HTTP_503_SERVICE_UNAVAILABLE)


class BlockchainProjectView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, project_id):
        try:
            service = BlockchainService()

            return Response({
                "success": True,
                "data": service.get_project(project_id),
            })

        except BlockchainIntegrationError as exc:
            return Response({
                "success": False,
                "message": str(exc),
            }, status=status.HTTP_503_SERVICE_UNAVAILABLE)


class BlockchainCarbonRecordView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, record_id):
        try:
            service = BlockchainService()

            return Response({
                "success": True,
                "data": service.get_carbon_record(record_id),
            })

        except BlockchainIntegrationError as exc:
            return Response({
                "success": False,
                "message": str(exc),
            }, status=status.HTTP_503_SERVICE_UNAVAILABLE)


class BlockchainCreditBalanceView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, wallet_address):
        try:
            service = BlockchainService()

            return Response({
                "success": True,
                "data": service.get_credit_balance(wallet_address),
            })

        except ValueError as exc:
            return Response({
                "success": False,
                "message": str(exc),
            }, status=status.HTTP_400_BAD_REQUEST)

        except BlockchainIntegrationError as exc:
            return Response({
                "success": False,
                "message": str(exc),
            }, status=status.HTTP_503_SERVICE_UNAVAILABLE)


class BlockchainAvailableCreditsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, record_id):
        try:
            service = BlockchainService()

            return Response({
                "success": True,
                "data": service.get_available_credits(record_id),
            })

        except BlockchainIntegrationError as exc:
            return Response({
                "success": False,
                "message": str(exc),
            }, status=status.HTTP_503_SERVICE_UNAVAILABLE)


class BlockchainIssuerAuthorizationView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, wallet_address):
        try:
            service = BlockchainService()

            return Response({
                "success": True,
                "data": service.is_authorized_issuer(wallet_address),
            })

        except ValueError as exc:
            return Response({
                "success": False,
                "message": str(exc),
            }, status=status.HTTP_400_BAD_REQUEST)

        except BlockchainIntegrationError as exc:
            return Response({
                "success": False,
                "message": str(exc),
            }, status=status.HTTP_503_SERVICE_UNAVAILABLE)


class BlockchainVerifierAuthorizationView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, wallet_address):
        try:
            service = BlockchainService()

            return Response({
                "success": True,
                "data": service.is_authorized_verifier(wallet_address),
            })

        except ValueError as exc:
            return Response({
                "success": False,
                "message": str(exc),
            }, status=status.HTTP_400_BAD_REQUEST)

        except BlockchainIntegrationError as exc:
            return Response({
                "success": False,
                "message": str(exc),
            }, status=status.HTTP_503_SERVICE_UNAVAILABLE)