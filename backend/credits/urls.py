
from django.urls import path
from . import views

urlpatterns = [
    path("", views.credit_list, name="credit-list"),
    path("balance/", views.credit_balance, name="credit-balance"),
    path("transactions/", views.credit_transactions, name="credit-transactions"),
    path("issue/", views.issue_credits, name="issue-credits"),
    path("transfer/", views.transfer_credits, name="transfer-credits"),
    path("retire/", views.retire_credits, name="retire-credits"),
    path(
        "certificates/",
        views.retirement_certificates,
        name="retirement-certificates",
    ),
]
