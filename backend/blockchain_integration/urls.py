from django.urls import path

from .views import (
    BlockchainStatusView,
    BlockchainProjectView,
    BlockchainCarbonRecordView,
    BlockchainCreditBalanceView,
    BlockchainAvailableCreditsView,
    BlockchainIssuerAuthorizationView,
    BlockchainVerifierAuthorizationView,
)


urlpatterns = [
    path(
        "status/",
        BlockchainStatusView.as_view(),
        name="blockchain-status",
    ),

    path(
        "projects/<str:project_id>/",
        BlockchainProjectView.as_view(),
        name="blockchain-project",
    ),

    path(
        "carbon-records/<str:record_id>/",
        BlockchainCarbonRecordView.as_view(),
        name="blockchain-carbon-record",
    ),

    path(
        "carbon-records/<str:record_id>/available-credits/",
        BlockchainAvailableCreditsView.as_view(),
        name="blockchain-available-credits",
    ),

    path(
        "credits/<str:wallet_address>/",
        BlockchainCreditBalanceView.as_view(),
        name="blockchain-credit-balance",
    ),

    path(
        "issuers/<str:wallet_address>/",
        BlockchainIssuerAuthorizationView.as_view(),
        name="blockchain-issuer-authorization",
    ),

    path(
        "verifiers/<str:wallet_address>/",
        BlockchainVerifierAuthorizationView.as_view(),
        name="blockchain-verifier-authorization",
    ),
]