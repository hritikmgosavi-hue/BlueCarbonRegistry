
from django.urls import path
from . import views


urlpatterns = [
    # =================================================
    # MONITORING RECORDS
    # =================================================

    # GET: List monitoring records
    # POST: Create monitoring record
    path(
        "",
        views.monitoring_list,
        name="monitoring-list"
    ),

    # GET: Retrieve monitoring record
    # PUT: Update monitoring record
    # DELETE: Delete monitoring record
    path(
        "<str:monitoring_id>/",
        views.monitoring_detail,
        name="monitoring-detail"
    ),

    # =================================================
    # MONITORING EVIDENCE
    # =================================================

    # GET: List evidence
    # POST: Upload evidence
    path(
        "<str:monitoring_id>/evidence/",
        views.monitoring_evidence_list,
        name="monitoring-evidence-list"
    ),

    # GET: View or download evidence
    # DELETE: Delete evidence
    path(
        "evidence/<str:evidence_id>/",
        views.monitoring_evidence_detail,
        name="monitoring-evidence-detail"
    ),
]
