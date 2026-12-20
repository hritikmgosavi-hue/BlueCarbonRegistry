from django.urls import path
from . import views

urlpatterns = [
    path("", views.calculate_carbon, name="calculate-carbon"),
    path(
        "history/",
        views.carbon_calculation_history,
        name="carbon-calculation-history",
    ),
    path(
        "reviews/",
        views.carbon_review_list,
        name="carbon-review-list",
    ),
    path(
        "reviews/<str:review_id>/",
        views.carbon_review_detail,
        name="carbon-review-detail",
    ),
    path(
        "reviews/<str:review_id>/decision/",
        views.carbon_review_decision,
        name="carbon-review-decision",
    ),
    path(
        "<str:calculation_id>/submit-review/",
        views.submit_carbon_review,
        name="submit-carbon-review",
    ),
]
