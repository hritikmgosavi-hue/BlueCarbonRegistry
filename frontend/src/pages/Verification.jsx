
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  ShieldCheck,
  FileCheck,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  RefreshCw,
  Search,
  Plus,
  Eye,
  ClipboardCheck,
  Leaf,
  CalendarDays,
  User,
  MessageSquare,
  History,
  X,
  Send,
  Loader2,
  ChevronDown,
  FileText,
  RotateCcw,
  Sprout,
  Filter,
} from "lucide-react";

import {
  projectAPI,
  verificationAPI,
  profileAPI,
} from "../services/api";

import { useToast } from "../context/useToast";

import "./Verification.css";


/* =========================================================
   HELPERS
========================================================= */

const normalizeArray = (response, keys = []) => {
  if (Array.isArray(response)) return response;

  if (!response || typeof response !== "object") return [];

  for (const key of keys) {
    if (Array.isArray(response[key])) return response[key];
  }

  if (response.data) {
    if (Array.isArray(response.data)) return response.data;

    for (const key of keys) {
      if (Array.isArray(response.data[key])) {
        return response.data[key];
      }
    }
  }

  return [];
};


const normalizeId = (value) => {
  if (value === null || value === undefined) return "";

  if (typeof value === "object") {
    return String(
      value.$oid ||
      value.id ||
      value._id ||
      value.project_id ||
      ""
    );
  }

  return String(value);
};


const getVerificationId = (request) =>
  normalizeId(
    request?.verification_id ??
    request?.verificationId ??
    request?._id ??
    request?.id
  );


const getProjectId = (project) =>
  normalizeId(
    project?.project_id ??
    project?.projectId ??
    project?._id ??
    project?.id
  );


const getRequestProjectId = (request) =>
  normalizeId(
    request?.project_id ??
    request?.projectId ??
    request?.project?._id ??
    request?.project?.project_id
  );


const getProjectName = (project) =>
  project?.project_name ||
  project?.projectName ||
  project?.name ||
  project?.title ||
  "Untitled Project";


const getRequestProjectName = (request) =>
  request?.project_name ||
  request?.projectName ||
  request?.project?.name ||
  "Untitled Project";


const getApplicantName = (request) =>
  request?.requested_by_username ||
  request?.requested_by_name ||
  request?.applicant_name ||
  request?.username ||
  request?.requested_by?.username ||
  "Unknown Applicant";


const getStatus = (item) =>
  String(item?.status || "Pending").trim();


const normalizedStatus = (item) =>
  getStatus(item).toLowerCase().replace(/[_-]/g, " ").trim();


const isPending = (request) =>
  normalizedStatus(request) === "pending";


const isUnderReview = (request) =>
  normalizedStatus(request) === "under review";


const isActiveRequest = (request) =>
  isPending(request) || isUnderReview(request);


const isChangesRequested = (request) =>
  normalizedStatus(request) === "changes requested";


const formatDate = (value) => {
  if (!value) return "Not available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Not available";

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};


const formatDateTime = (value) => {
  if (!value) return "Not available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Not available";

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};


const getStatusClass = (status) =>
  String(status || "pending")
    .toLowerCase()
    .replace(/[_\s]+/g, "-");


const getErrorMessage = (error) => {
  if (typeof error === "string") return error;

  return (
    error?.message ||
    error?.error ||
    "Something went wrong. Please try again."
  );
};


const getActionLabel = (action) => {
  const labels = {
    start_review: "Start Review",
    approve: "Approve",
    reject: "Permanent Reject",
    request_changes: "Temporary Reject",
  };

  return labels[action] || "Submit Decision";
};


/* =========================================================
   ADMIN ROLE DETECTION
========================================================= */

const detectAdminRole = (response) => {
  const candidates = [
    response,
    response?.profile,
    response?.user,
    response?.data,
    response?.data?.profile,
    response?.data?.user,
    response?.profile?.user,
    response?.data?.profile?.user,
  ];

  return candidates.some(
    (item) =>
      item?.is_staff === true ||
      item?.is_superuser === true
  );
};


/* =========================================================
   COMPONENT
========================================================= */

export default function Verification() {

  const { showToast } = useToast();

  /* -------------------------------------------------------
     DATA
  ------------------------------------------------------- */

  const [requests, setRequests] = useState([]);
  const [projects, setProjects] = useState([]);

  const [isAdmin, setIsAdmin] = useState(false);


  /* -------------------------------------------------------
     LOADING AND ACTION STATES
  ------------------------------------------------------- */

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [processingAction, setProcessingAction] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);


  /* -------------------------------------------------------
     ALERTS
  ------------------------------------------------------- */

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");


  /* -------------------------------------------------------
     SEARCH AND FILTER
  ------------------------------------------------------- */

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");


  /* -------------------------------------------------------
     SUBMISSION MODAL
  ------------------------------------------------------- */

  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [correctionMode, setCorrectionMode] = useState(false);

  const [selectedProject, setSelectedProject] = useState("");
  const [requestReason, setRequestReason] = useState("");


  /* -------------------------------------------------------
     DETAILS MODAL
  ------------------------------------------------------- */

  const [showDetailModal, setShowDetailModal] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [requestHistory, setRequestHistory] = useState([]);


  /* -------------------------------------------------------
     DECISION MODAL
  ------------------------------------------------------- */

  const [showDecisionModal, setShowDecisionModal] = useState(false);
  const [decisionAction, setDecisionAction] = useState("");
  const [decisionComments, setDecisionComments] = useState("");


  /* =======================================================
     LOAD DATA
  ======================================================= */

  const loadData = useCallback(async (isRefresh = false) => {

    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    try {

      const results = await Promise.allSettled([
        verificationAPI.getAll(),
        projectAPI.getAll(),
        profileAPI.get(),
      ]);

      if (results[0].status === "fulfilled") {

        setRequests(
          normalizeArray(results[0].value, [
            "requests",
            "verifications",
            "results",
          ])
        );

      } else {
        throw results[0].reason;
      }


      if (results[1].status === "fulfilled") {

        setProjects(
          normalizeArray(results[1].value, [
            "projects",
            "results",
          ])
        );

      } else {
        setProjects([]);
      }


      if (results[2].status === "fulfilled") {

        setIsAdmin(
          detectAdminRole(results[2].value)
        );

      } else {
        setIsAdmin(false);
      }

      setError("");

    } catch (err) {

      console.error("Verification loading error:", err);
      setError(getErrorMessage(err));

    } finally {

      setLoading(false);
      setRefreshing(false);

    }

  }, []);


useEffect(() => {
let cancelled = false;

Promise.resolve().then(() => {
if (!cancelled) {
loadData();
}
});

return () => {
cancelled = true;
};
}, [loadData]);


  /* =======================================================
     ACTIVE PROJECT REQUESTS
  ======================================================= */

  const activeProjectIds = useMemo(() => {

    return new Set(
      requests
        .filter(isActiveRequest)
        .map(getRequestProjectId)
        .filter(Boolean)
    );

  }, [requests]);


  /* =======================================================
     ELIGIBLE PROJECTS
  ======================================================= */

  const eligibleProjects = useMemo(() => {

    return projects.filter((project) => {

      const id = getProjectId(project);

      const projectStatus = String(project?.status || "")
        .trim()
        .toLowerCase();

      return (
        id &&
        ["planning", "ongoing"].includes(projectStatus) &&
        !activeProjectIds.has(id)
      );

    });

  }, [projects, activeProjectIds]);


  /* =======================================================
     STATISTICS
  ======================================================= */

  const stats = useMemo(() => ({

    total: requests.length,

    pending: requests.filter(isPending).length,

    reviewing: requests.filter(isUnderReview).length,

    approved: requests.filter(
      (r) => normalizedStatus(r) === "approved"
    ).length,

    rejected: requests.filter(
      (r) =>
        ["rejected", "changes requested"].includes(
          normalizedStatus(r)
        )
    ).length,

  }), [requests]);


  /* =======================================================
     SEARCH AND FILTER
  ======================================================= */

  const filteredRequests = useMemo(() => {

    const query = search.toLowerCase().trim();

    return requests.filter((request) => {

      const matchesSearch =
        !query ||
        getRequestProjectName(request).toLowerCase().includes(query) ||
        getApplicantName(request).toLowerCase().includes(query) ||
        getVerificationId(request).toLowerCase().includes(query);

      const matchesStatus =
        statusFilter === "All" ||
        normalizedStatus(request) === statusFilter.toLowerCase();

      return matchesSearch && matchesStatus;

    });

  }, [requests, search, statusFilter]);


  /* =======================================================
     ALERT HELPERS
  ======================================================= */

  const showErrorMessage = (message) => {
    setError(message);
    setSuccess("");
  };


  const showSuccessMessage = (message) => {
    setSuccess(message);
    setError("");
  };


  /* =======================================================
     SUBMISSION MODAL
  ======================================================= */

  const openSubmitModal = () => {

    setCorrectionMode(false);
    setSelectedProject("");
    setRequestReason("");

    setError("");
    setSuccess("");

    setShowSubmitModal(true);

  };


  /* =======================================================
     CORRECT AND RESUBMIT
  ======================================================= */

  const openCorrectionModal = (request) => {

    if (isAdmin) return;

    if (!isChangesRequested(request)) {

      showErrorMessage(
        "Only temporarily rejected projects can be resubmitted."
      );

      return;
    }

    const projectId = getRequestProjectId(request);

    const project = projects.find(
      (item) => getProjectId(item) === projectId
    );

    if (!project) {

      showErrorMessage(
        "The project could not be found. Please refresh the page."
      );

      return;
    }

    const projectStatus = String(project.status || "")
      .trim()
      .toLowerCase();

    if (!["planning", "ongoing"].includes(projectStatus)) {

      showErrorMessage(
        "This project is not currently eligible for correction and resubmission."
      );

      return;
    }

    const newerActiveRequest = requests.find(
      (item) =>
        getRequestProjectId(item) === projectId &&
        isActiveRequest(item)
    );

    if (newerActiveRequest) {

      showErrorMessage(
        "An active verification request already exists for this project."
      );

      return;
    }

    setCorrectionMode(true);

    setSelectedProject(projectId);

    setRequestReason(
      "The project information has been updated according to the administrator's feedback. The required monitoring records and supporting evidence have also been updated. We request a fresh review of the corrected project and its monitoring information."
    );

    setError("");
    setSuccess("");

    setShowSubmitModal(true);

  };


  const closeSubmitModal = () => {

    if (submitting) return;

    setShowSubmitModal(false);
    setSelectedProject("");
    setRequestReason("");
    setCorrectionMode(false);

  };


  /* =======================================================
     SUBMIT / RESUBMIT REQUEST
  ======================================================= */

  const handleSubmitRequest = async (event) => {

    event.preventDefault();

    if (submitting) return;

    if (!selectedProject) {

      showErrorMessage("Please select a project.");
      return;

    }

    if (requestReason.trim().length < 10) {

      showErrorMessage(
        "Reason must contain at least 10 characters."
      );

      return;

    }

    const project = projects.find(
      (item) => getProjectId(item) === String(selectedProject)
    );

    if (!project) {

      showErrorMessage(
        "Selected project was not found. Refresh and try again."
      );

      return;

    }

    const projectStatus = String(project.status || "")
      .trim()
      .toLowerCase();

    if (!["planning", "ongoing"].includes(projectStatus)) {

      showErrorMessage(
        "This project is not eligible for verification."
      );

      return;

    }


    /* Duplicate protection */

    const duplicate = requests.find(
      (request) =>
        getRequestProjectId(request) === String(selectedProject) &&
        isActiveRequest(request)
    );

    if (duplicate) {

      setShowSubmitModal(false);

      showErrorMessage(
        `An active verification request already exists. Request ID: ${getVerificationId(duplicate)}`
      );

      await loadData(true);

      return;

    }


    /* Correction-specific validation */

    if (correctionMode) {

      const previousRequest = requests.find(
        (request) =>
          getRequestProjectId(request) === String(selectedProject) &&
          isChangesRequested(request)
      );

      if (!previousRequest) {

        showErrorMessage(
          "The previous temporary rejection could not be found. Refresh and try again."
        );

        return;

      }

    }


    setSubmitting(true);
    setError("");
    setSuccess("");

    try {

      await verificationAPI.create({

        project_id: selectedProject,

        reason: requestReason.trim(),

      });


      setShowSubmitModal(false);
      setSelectedProject("");
      setRequestReason("");
      setCorrectionMode(false);


      showSuccessMessage(
        correctionMode
          ? "Corrected project successfully resubmitted for verification."
          : "Verification request submitted successfully."
      );


      await loadData(true);

    } catch (err) {

      console.error("Verification submission error:", err);

      const message = getErrorMessage(err);

      const isConflict =
        err?.status === 409 ||
        err?.statusCode === 409 ||
        /active verification request already exists|409|conflict/i.test(message);

      if (isConflict) {

        setShowSubmitModal(false);
        setSelectedProject("");
        setRequestReason("");
        setCorrectionMode(false);

        showErrorMessage(
          "This project already has an active verification request. The existing request has been preserved. Refreshing the request list."
        );

        await loadData(true);

      } else {

        showErrorMessage(message);

      }

    } finally {

      setSubmitting(false);

    }

  };


  /* =======================================================
     VIEW REQUEST DETAILS
  ======================================================= */

  const openDetails = async (request) => {

    const id = getVerificationId(request);

    if (!id) {

      showErrorMessage(
        "Verification request ID is missing."
      );

      return;

    }

    setSelectedRequest(request);
    setRequestHistory([]);

    setShowDetailModal(true);
    setDetailLoading(true);

    try {

      const response = await verificationAPI.getById(id);

      const detail =
        response?.verification ||
        response?.data?.verification ||
        response?.data ||
        response;

      const history = normalizeArray(
        response?.history ||
        response?.data?.history ||
        []
      );

      setSelectedRequest(detail);
      setRequestHistory(history);

    } catch (err) {

      console.error("Verification details error:", err);
      showErrorMessage(getErrorMessage(err));

    } finally {

      setDetailLoading(false);

    }

  };


  const closeDetails = () => {

    if (processingAction) return;

    setShowDetailModal(false);
    setSelectedRequest(null);
    setRequestHistory([]);

  };


  /* =======================================================
     ADMIN DECISION
  ======================================================= */

  const openDecisionModal = (action, request) => {

    if (!isAdmin) return;

    setSelectedRequest(request);
    setDecisionAction(action);
    setDecisionComments("");

    setError("");
    setSuccess("");
    setShowDecisionModal(true);

  };


  const closeDecisionModal = () => {

    if (processingAction) return;

    setShowDecisionModal(false);
    setDecisionAction("");
    setDecisionComments("");

  };


  const handleDecisionSubmit = async (event) => {

    event.preventDefault();

    if (!isAdmin || processingAction) return;

    const id = getVerificationId(selectedRequest);

    if (!id) {

      showToast("Verification request ID is missing.", "error");
      return;

    }

    if (
      ["reject", "request_changes"].includes(decisionAction) &&
      !decisionComments.trim()
    ) {

      showToast("Comments are required for this decision.", "error");
      return;

    }

    setProcessingAction(true);

    try {

      await verificationAPI.update(id, {

        action: decisionAction,

        comments: decisionComments.trim(),

      });


      setShowDecisionModal(false);
      setShowDetailModal(false);

      setSelectedRequest(null);
      setRequestHistory([]);

      setDecisionAction("");
      setDecisionComments("");

      setError("");
      setSuccess("");

      showToast(
        `${getActionLabel(decisionAction)} completed successfully.`,
        "success"
      );

      await loadData(true);

    } catch (err) {

      console.error(
        "Verification decision error:",
        err
      );

      setError("");
      setSuccess("");

      showToast(
        getErrorMessage(err),
        "error"
      );

    } finally {

      setProcessingAction(false);

    }

  };


  /* =======================================================
     ADMIN BUTTONS
  ======================================================= */

  const renderAdminActions = (request) => {

    if (!isAdmin) return null;

    const status = normalizedStatus(request);

    if (status === "pending") {

      return (

        <div className="verification-admin-action-group">

          <button
            type="button"
            className="verification-action-btn review"
            onClick={() =>
              openDecisionModal("start_review", request)
            }
          >
            <ClipboardCheck size={14} />
            Start Review
          </button>

        </div>

      );

    }


    if (status === "under review") {

      return (

        <div className="verification-admin-action-group">

          <button
            type="button"
            className="verification-action-btn approve"
            onClick={() =>
              openDecisionModal("approve", request)
            }
          >
            <CheckCircle2 size={14} />
            Approve
          </button>


          <button
            type="button"
            className="verification-action-btn changes"
            onClick={() =>
              openDecisionModal("request_changes", request)
            }
          >
            <RotateCcw size={14} />
            Temporary Reject
          </button>


          <button
            type="button"
            className="verification-action-btn reject"
            onClick={() =>
              openDecisionModal("reject", request)
            }
          >
            <XCircle size={14} />
            Permanent Reject
          </button>

        </div>

      );

    }

    return null;

  };


  /* =======================================================
     STATUS BADGE
  ======================================================= */

  const renderStatus = (status) => {

    const value = status || "Pending";

    const className = getStatusClass(value);

    const icons = {

      pending: <Clock size={12} />,

      "under-review": <ClipboardCheck size={12} />,

      approved: <CheckCircle2 size={12} />,

      rejected: <XCircle size={12} />,

      "changes-requested": <RotateCcw size={12} />,

    };

    return (

      <span className={`verification-status ${className}`}>

        {icons[className] || <AlertCircle size={12} />}

        {value}

      </span>

    );

  };


  /* =======================================================
     LOADING
  ======================================================= */

  if (loading) {

    return (

      <div className="verification-page">

        <div className="verification-loading">

          <Loader2
            size={34}
            className="verification-spin"
          />

          <p>Loading verification requests...</p>

        </div>

      </div>

    );

  }


  /* =======================================================
     MAIN UI
  ======================================================= */

  return (

    <div className="verification-page">


      {/* =================================================
          HEADER
      ================================================= */}

      <div className="verification-header">

        <div>

          <div className="verification-eyebrow">

            <Leaf size={14} />

            BLUE CARBON REGISTRY

          </div>

          <h1>Project Verification</h1>

          <p>
            Submit projects for verification, track review progress,
            and manage verification decisions.
          </p>

        </div>


        <div className="verification-header-meta">

          <div className="verification-header-icon">

            <ShieldCheck size={24} />

            <Sprout
              size={13}
              className="verification-leaf-icon"
            />

          </div>

          <div>

            <strong>
              {isAdmin
                ? "Administrator Panel"
                : "Verification Portal"}
            </strong>

            <span>
              {isAdmin
                ? "Review and manage requests"
                : "Submit and track requests"}
            </span>

          </div>

        </div>

      </div>


      {/* =================================================
          ALERTS
      ================================================= */}

      {error && (

        <div className="verification-alert error">

          <AlertCircle size={18} />

          <span>{error}</span>

          <button
            type="button"
            onClick={() => setError("")}
          >
            <X size={16} />
          </button>

        </div>

      )}


      {success && (

        <div className="verification-alert success">

          <CheckCircle2 size={18} />

          <span>{success}</span>

          <button
            type="button"
            onClick={() => setSuccess("")}
          >
            <X size={16} />
          </button>

        </div>

      )}


      {/* =================================================
          STATISTICS
      ================================================= */}

      <div className="verification-stats">

        {[
          {
            label: "Total Requests",
            value: stats.total,
            icon: FileCheck,
            type: "total",
          },
          {
            label: "Pending",
            value: stats.pending,
            icon: Clock,
            type: "pending",
          },
          {
            label: "Under Review",
            value: stats.reviewing,
            icon: ClipboardCheck,
            type: "reviewing",
          },
          {
            label: "Approved",
            value: stats.approved,
            icon: CheckCircle2,
            type: "approved",
          },
          {
            label: "Rejected / Changes",
            value: stats.rejected,
            icon: XCircle,
            type: "rejected",
          },
        ].map((item) => {

          const Icon = item.icon;

          return (

            <div
              className={`verification-stat-card ${item.type}`}
              key={item.type}
            >

              <div className="verification-stat-icon">

                <Icon size={21} />

              </div>

              <div>

                <span>{item.label}</span>

                <strong>{item.value}</strong>

              </div>

            </div>

          );

        })}

      </div>


      {/* =================================================
          REQUEST TABLE
      ================================================= */}

      <div className="verification-section">

        <div className="verification-section-header">

          <div>

            <h2>Verification Requests</h2>

            <p>
              View and manage submitted project verification requests.
            </p>

          </div>


          <div className="verification-header-actions">

            <button
              type="button"
              className="verification-refresh-btn"
              onClick={() => loadData(true)}
              disabled={refreshing}
            >

              <RefreshCw
                size={15}
                className={
                  refreshing ? "verification-spin" : ""
                }
              />

              {refreshing
                ? "Refreshing..."
                : "Refresh"}

            </button>


            <button
              type="button"
              className="verification-primary-btn"
              onClick={openSubmitModal}
            >

              <Plus size={16} />

              Submit for Verification

            </button>

          </div>

        </div>


        {/* SEARCH AND FILTER */}

        <div className="verification-toolbar">

          <div className="verification-search">

            <Search size={16} />

            <input
              type="text"
              placeholder="Search project, applicant or request ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

            {search && (

              <button
                type="button"
                onClick={() => setSearch("")}
              >

                <X size={14} />

              </button>

            )}

          </div>


          <div className="verification-filter">

            <Filter size={15} />

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >

              <option value="All">All Statuses</option>

              <option value="Pending">Pending</option>

              <option value="Under Review">Under Review</option>

              <option value="Approved">Approved</option>

              <option value="Rejected">Rejected</option>

              <option value="Changes Requested">
                Changes Requested
              </option>

            </select>

            <ChevronDown size={13} />

          </div>

        </div>


        {/* TABLE */}

        {filteredRequests.length > 0 ? (

          <div className="verification-table-wrapper">

            <table className="verification-table">

              <thead>

                <tr>

                  <th>Project</th>

                  <th>Applicant</th>

                  <th>Submitted</th>

                  <th>Status</th>

                  <th>Actions</th>

                </tr>

              </thead>


              <tbody>

                {filteredRequests.map((request) => {

                  const id = getVerificationId(request);

                  const changesRequested =
                    isChangesRequested(request);

                  return (

                    <tr key={id}>

                      <td>

                        <div className="verification-project-cell">

                          <div className="verification-project-icon">

                            <Leaf size={18} />

                          </div>

                          <div>

                            <strong>
                              {getRequestProjectName(request)}
                            </strong>

                            <span>
                              ID: {id || "Not available"}
                            </span>

                          </div>

                        </div>

                      </td>


                      <td>

                        <div className="verification-applicant">

                          <User size={14} />

                          {getApplicantName(request)}

                        </div>

                      </td>


                      <td>

                        <div className="verification-date">

                          <CalendarDays size={14} />

                          {formatDate(
                            request.requested_at ||
                            request.created_at
                          )}

                        </div>

                      </td>


                      <td>

                        {renderStatus(getStatus(request))}

                        {changesRequested && request.comments && (

                          <div
                            style={{
                              marginTop: "7px",
                              maxWidth: "230px",
                              fontSize: "11px",
                              color: "#9a6b20",
                              lineHeight: "1.5",
                              whiteSpace: "normal",
                            }}
                          >

                            <strong>Admin feedback:</strong>{" "}

                            {request.comments}

                          </div>

                        )}

                      </td>


                      <td>

                        <div className="verification-actions">

                          <button
                            type="button"
                            className="verification-action-btn view"
                            onClick={() => openDetails(request)}
                          >

                            <Eye size={14} />

                            View

                          </button>


                          {!isAdmin && changesRequested && (

                            <button
                              type="button"
                              className="verification-action-btn changes"
                              onClick={() =>
                                openCorrectionModal(request)
                              }
                            >

                              <RotateCcw size={14} />

                              Correct & Resubmit

                            </button>

                          )}


                          {renderAdminActions(request)}

                        </div>

                      </td>

                    </tr>

                  );

                })}

              </tbody>

            </table>

          </div>

        ) : (

          <div className="verification-empty">

            <div className="verification-empty-icon">

              <FileCheck size={28} />

            </div>

            <h3>

              {requests.length === 0
                ? "No Verification Requests Yet"
                : "No Matching Requests Found"}

            </h3>

            <p>

              {requests.length === 0
                ? "Submitted verification requests will appear here."
                : "Try changing your search or status filter."}

            </p>

          </div>

        )}


        <div className="verification-section-footer">

          Showing {filteredRequests.length} of{" "}
          {requests.length} verification requests.

        </div>

      </div>


      {/* =================================================
          FOOTER
      ================================================= */}

      <div className="verification-footer">

        <ShieldCheck size={15} />

        Verification decisions and request history are recorded
        in the system audit trail.

      </div>


      {/* =================================================
          SUBMISSION / CORRECTION MODAL
      ================================================= */}

      {showSubmitModal && (

        <div
          className="verification-modal-overlay"
          onMouseDown={(e) => {

            if (e.target === e.currentTarget) {
              closeSubmitModal();
            }

          }}
        >

          <div className="verification-modal">

            <div className="verification-modal-header">

              <div>

                <div className="verification-modal-icon">

                  <FileCheck size={21} />

                </div>

                <h2>

                  {correctionMode
                    ? "Correct & Resubmit Project"
                    : "Submit Verification Request"}

                </h2>

                <p>

                  {correctionMode
                    ? "Review your corrections and submit the project for another review."
                    : "Select an eligible project and provide a reason."}

                </p>

              </div>


              <button
                type="button"
                onClick={closeSubmitModal}
                disabled={submitting}
              >

                <X size={19} />

              </button>

            </div>


            <form onSubmit={handleSubmitRequest}>

              <div className="verification-modal-body">


                {eligibleProjects.length > 0 ? (

                  <>

                    <div className="verification-form-group">

                      <label htmlFor="verification-project">

                        Select Project <span>*</span>

                      </label>


                      <div className="verification-select-wrapper">

                        <select
                          id="verification-project"
                          value={selectedProject}
                          onChange={(e) =>
                            setSelectedProject(e.target.value)
                          }
                          required
                          disabled={
                            submitting || correctionMode
                          }
                        >

                          <option value="">
                            Choose an eligible project
                          </option>


                          {eligibleProjects.map((project) => (

                            <option
                              key={getProjectId(project)}
                              value={getProjectId(project)}
                            >

                              {getProjectName(project)}{" "}
                              ({project.status})

                            </option>

                          ))}

                        </select>

                        <ChevronDown size={15} />

                      </div>


                      <small>

                        {correctionMode
                          ? "The original temporarily rejected project is selected."
                          : "Projects with active verification requests are excluded."}

                      </small>

                    </div>


                    <div className="verification-form-group">

                      <label htmlFor="verification-reason">

                        Reason for Verification <span>*</span>

                      </label>


                      <textarea
                        id="verification-reason"
                        value={requestReason}
                        onChange={(e) =>
                          setRequestReason(e.target.value)
                        }
                        placeholder="Explain why this project is ready for verification..."
                        rows={5}
                        maxLength={1000}
                        required
                        disabled={submitting}
                      />


                      <div className="verification-character-count">

                        {requestReason.length}/1000 characters

                      </div>


                      <small>
                        Minimum 10 characters required.
                      </small>

                    </div>

                  </>

                ) : (

                  <div className="verification-inline-notice warning">

                    <AlertCircle size={19} />

                    <span>

                      No eligible projects available. Projects with
                      active verification requests are excluded.
                      Refresh after the existing request has been completed.

                    </span>

                  </div>

                )}


                {correctionMode && (

                  <div className="verification-inline-notice warning">

                    <RotateCcw size={18} />

                    <span>

                      This will create a new verification request.
                      Your previous request and administrator comments
                      will remain in the verification history.

                    </span>

                  </div>

                )}


                <div className="verification-inline-notice">

                  <ShieldCheck size={18} />

                  <span>

                    Each project can have only one active
                    verification request.

                  </span>

                </div>

              </div>


              <div className="verification-modal-footer">

                <button
                  type="button"
                  className="verification-secondary-btn"
                  onClick={closeSubmitModal}
                  disabled={submitting}
                >

                  Cancel

                </button>


                <button
                  type="submit"
                  className="verification-primary-btn"
                  disabled={
                    submitting ||
                    eligibleProjects.length === 0 ||
                    !selectedProject ||
                    requestReason.trim().length < 10
                  }
                >

                  {submitting ? (

                    <>

                      <Loader2
                        size={15}
                        className="verification-spin"
                      />

                      Submitting...

                    </>

                  ) : (

                    <>

                      <Send size={15} />

                      {correctionMode
                        ? "Resubmit for Verification"
                        : "Submit Request"}

                    </>

                  )}

                </button>

              </div>

            </form>

          </div>

        </div>

      )}


      {/* =================================================
          DETAILS MODAL
      ================================================= */}

      {showDetailModal && selectedRequest && (

        <div
          className="verification-modal-overlay"
          onMouseDown={(e) => {

            if (e.target === e.currentTarget) {
              closeDetails();
            }

          }}
        >

          <div className="verification-modal verification-details-modal">

            <div className="verification-modal-header">

              <div>

                <div className="verification-modal-icon">

                  <FileText size={21} />

                </div>

                <h2>Verification Details</h2>

                <p>
                  Review the request and its activity history.
                </p>

              </div>


              <button
                type="button"
                onClick={closeDetails}
              >

                <X size={19} />

              </button>

            </div>


            <div className="verification-modal-body">

              {detailLoading ? (

                <div className="verification-loading">

                  <Loader2
                    size={28}
                    className="verification-spin"
                  />

                  <p>Loading request details...</p>

                </div>

              ) : (

                <>

                  <div className="verification-detail-banner">

                    <div>

                      <Leaf size={21} />

                      <div>

                        <strong>
                          {getRequestProjectName(selectedRequest)}
                        </strong>

                        <span>Verification Request</span>

                      </div>

                    </div>

                    {renderStatus(
                      getStatus(selectedRequest)
                    )}

                  </div>


                  <div className="verification-details-grid">

                    <div className="verification-detail-item">

                      <span>Verification ID</span>

                      <strong>
                        {getVerificationId(selectedRequest)}
                      </strong>

                    </div>


                    <div className="verification-detail-item">

                      <span>Project ID</span>

                      <strong>
                        {getRequestProjectId(selectedRequest) || "N/A"}
                      </strong>

                    </div>


                    <div className="verification-detail-item">

                      <span>Applicant</span>

                      <strong>
                        {getApplicantName(selectedRequest)}
                      </strong>

                    </div>


                    <div className="verification-detail-item">

                      <span>Submitted Date</span>

                      <strong>

                        {formatDateTime(
                          selectedRequest.requested_at ||
                          selectedRequest.created_at
                        )}

                      </strong>

                    </div>


                    <div className="verification-detail-item">

                      <span>Reviewed By</span>

                      <strong>

                        {selectedRequest.reviewed_by_username ||
                          selectedRequest.reviewed_by ||
                          "Not reviewed"}

                      </strong>

                    </div>


                    <div className="verification-detail-item">

                      <span>Last Reviewed</span>

                      <strong>
                        {formatDateTime(
                          selectedRequest.reviewed_at
                        )}
                      </strong>

                    </div>

                  </div>


                  <div className="verification-detail-description">

                    <h3>

                      <MessageSquare size={15} />

                      Submission Reason

                    </h3>

                    <p>
                      {selectedRequest.reason || "No reason provided."}
                    </p>

                  </div>


                  {selectedRequest.comments && (

                    <div className="verification-detail-description">

                      <h3>

                        <ClipboardCheck size={15} />

                        Latest Review Comments

                      </h3>

                      <p>{selectedRequest.comments}</p>

                    </div>

                  )}


                  <div className="verification-history-section">

                    <h3>

                      <History size={16} />

                      Verification Activity History

                    </h3>


                    {requestHistory.length > 0 ? (

                      <div className="verification-timeline">

                        {requestHistory.map((item, index) => (

                          <div
                            className="verification-timeline-item"
                            key={
                              item._id ||
                              item.id ||
                              `${item.action}-${index}`
                            }
                          >

                            <div className="verification-timeline-marker">

                              <CheckCircle2 size={14} />

                            </div>


                            <div className="verification-timeline-content">

                              <strong>
                                {item.action || "Verification Update"}
                              </strong>

                              <span>
                                {item.actor_username ||
                                  item.actor_id ||
                                  "System"}
                              </span>

                              <small>
                                {formatDateTime(item.created_at)}
                              </small>

                              {item.comments && (

                                <p>{item.comments}</p>

                              )}

                            </div>

                          </div>

                        ))}

                      </div>

                    ) : (

                      <div className="verification-history-empty">

                        No additional activity history is available.

                      </div>

                    )}

                  </div>


                  {isAdmin && (

                    <div className="verification-detail-admin-actions">

                      {renderAdminActions(selectedRequest)}

                    </div>

                  )}


                  {!isAdmin &&
                    isChangesRequested(selectedRequest) && (

                      <div className="verification-detail-admin-actions">

                        <button
                          type="button"
                          className="verification-action-btn changes"
                          onClick={() => {
                            closeDetails();
                            openCorrectionModal(selectedRequest);
                          }}
                        >

                          <RotateCcw size={14} />

                          Correct & Resubmit

                        </button>

                      </div>

                    )}

                </>

              )}

            </div>


            <div className="verification-modal-footer">

              <button
                type="button"
                className="verification-secondary-btn"
                onClick={closeDetails}
              >

                Close

              </button>

            </div>

          </div>

        </div>

      )}


      {/* =================================================
          ADMIN DECISION MODAL
      ================================================= */}

      {showDecisionModal && selectedRequest && (

        <div
          className="verification-modal-overlay"
          onMouseDown={(e) => {

            if (e.target === e.currentTarget) {
              closeDecisionModal();
            }

          }}
        >

          <div className="verification-modal verification-decision-modal">

            <div className="verification-modal-header">

              <div>

                <div className="verification-modal-icon">

                  <ClipboardCheck size={21} />

                </div>

                <h2>
                  {getActionLabel(decisionAction)}
                </h2>

                <p>
                  {getRequestProjectName(selectedRequest)}
                </p>

              </div>


              <button
                type="button"
                onClick={closeDecisionModal}
                disabled={processingAction}
              >

                <X size={19} />

              </button>

            </div>


            <form onSubmit={handleDecisionSubmit}>

              <div className="verification-modal-body">


                {decisionAction === "approve" && (

                  <div className="verification-inline-notice success">

                    <CheckCircle2 size={19} />

                    <span>

                      Approving this request will mark the project
                      as Verified.

                    </span>

                  </div>

                )}


                {decisionAction === "request_changes" && (

                  <div className="verification-inline-notice warning">

                    <RotateCcw size={19} />

                    <span>

                      Temporary rejection returns the project to its
                      previous status and marks the request as
                      Changes Requested.

                    </span>

                  </div>

                )}


                {decisionAction === "reject" && (

                  <div className="verification-inline-notice warning">

                    <AlertCircle size={19} />

                    <span>

                      Permanent rejection rejects this request and
                      returns the project to its previous status.

                    </span>

                  </div>

                )}


                {decisionAction === "start_review" && (

                  <div className="verification-inline-notice">

                    <ClipboardCheck size={19} />

                    <span>

                      This request will move from Pending
                      to Under Review.

                    </span>

                  </div>

                )}


                <div className="verification-form-group">

                  <label htmlFor="verification-comments">

                    Review Comments

                    {["reject", "request_changes"].includes(
                      decisionAction
                    ) && (

                      <span> *</span>

                    )}

                  </label>


                  <textarea
                    id="verification-comments"
                    value={decisionComments}
                    onChange={(e) =>
                      setDecisionComments(e.target.value)
                    }
                    placeholder="Enter review comments..."
                    rows={5}
                    maxLength={1000}
                    required={[
                      "reject",
                      "request_changes",
                    ].includes(decisionAction)}
                    disabled={processingAction}
                  />


                  <div className="verification-character-count">

                    {decisionComments.length}/1000 characters

                  </div>

                </div>

              </div>


              <div className="verification-modal-footer">

                <button
                  type="button"
                  className="verification-secondary-btn"
                  onClick={closeDecisionModal}
                  disabled={processingAction}
                >

                  Cancel

                </button>


                <button
                  type="submit"
                  className="verification-primary-btn"
                  disabled={
                    processingAction ||
                    (
                      ["reject", "request_changes"].includes(
                        decisionAction
                      ) &&
                      !decisionComments.trim()
                    )
                  }
                >

                  {processingAction ? (

                    <>

                      <Loader2
                        size={15}
                        className="verification-spin"
                      />

                      Processing...

                    </>

                  ) : (

                    <>

                      <CheckCircle2 size={15} />

                      Confirm {getActionLabel(decisionAction)}

                    </>

                  )}

                </button>

              </div>

            </form>

          </div>

        </div>

      )}

    </div>

  );

}
