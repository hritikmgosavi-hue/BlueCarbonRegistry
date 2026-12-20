
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  Search,
  Activity,
  Trees,
  CalendarDays,
  Pencil,
  Trash2,
  X,
  Eye,
  RefreshCw,
  Upload,
  Download,
  FileText,
  Image as ImageIcon,
  File,
  Paperclip,
  ShieldCheck,
  LoaderCircle,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

import {
  monitoringAPI,
  projectAPI,
  profileAPI,
} from "../services/api";

import { useToast } from "../context/useToast";
import "./Monitoring.css";

const API_BASE_URL = "http://127.0.0.1:8000/api";

const initialForm = {
  project_id: "",
  monitoring_date: new Date().toISOString().split("T")[0],
  parameter: "Mangrove Canopy Cover",
  value: "",
  unit: "%",
  method: "",
  notes: "",
};

const PARAMETERS = [
  "Mangrove Canopy Cover",
  "Above-ground Biomass",
  "Soil Organic Carbon",
  "Seagrass Coverage",
  "Water Quality",
  "Vegetation Density",
];

const MAX_FILE_SIZE = 10 * 1024 * 1024;

const ALLOWED_EXTENSIONS = [
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".pdf",
];

// ======================================================
// HELPER FUNCTIONS
// ======================================================

function normalizeArray(response, keys = []) {
  if (Array.isArray(response)) return response;
  if (!response) return [];

  for (const key of keys) {
    if (Array.isArray(response[key])) {
      return response[key];
    }
  }

  return [];
}

function getMonitoringId(record) {
  return (
    record?.monitoring_id ||
    record?._id ||
    record?.id ||
    ""
  );
}

function getProjectId(project) {
  return (
    project?.project_id ||
    project?._id ||
    project?.id ||
    ""
  );
}

function formatDate(date) {
  if (!date) return "—";

  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) return "—";

  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(date) {
  if (!date) return "—";

  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) return "—";

  return parsed.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatFileSize(bytes) {
  if (!bytes) return "0 KB";

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileExtension(filename = "") {
  return filename.substring(filename.lastIndexOf(".")).toLowerCase();
}

function getAccessToken() {
  return localStorage.getItem("access_token");
}

function getAuthHeaders() {
  const token = getAccessToken();

  if (!token) {
    throw new Error("Please log in to access monitoring evidence.");
  }

  return {
    Authorization: `Bearer ${token}`,
  };
}

async function parseResponse(response) {
  const contentType = response.headers.get("content-type") || "";

const data = contentType.includes("application/json")
? await response.json()
: await response.text();

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("Your session has expired. Please log in again.");
    }

    const message =
      typeof data === "string"
        ? data
        : data?.detail ||
          data?.error ||
          data?.message ||
          Object.values(data || {})
            .flat()
            .join(" ");

    throw new Error(message || "Something went wrong.");
  }

  return data;
}

function getEvidenceIcon(fileType = "", filename = "") {
  const extension = getFileExtension(filename);

  if (
    fileType.startsWith("image/") ||
    [".jpg", ".jpeg", ".png", ".webp"].includes(extension)
  ) {
    return ImageIcon;
  }

  if (fileType === "application/pdf" || extension === ".pdf") {
    return FileText;
  }

  return File;
}

// ======================================================
// MAIN COMPONENT
// ======================================================

function Monitoring() {
  const { showToast } = useToast();

  const [records, setRecords] = useState([]);
  const [projects, setProjects] = useState([]);

  // Authenticated user profile
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(true);

  const [form, setForm] = useState(initialForm);

  const [search, setSearch] = useState("");
  const [filterParameter, setFilterParameter] = useState("All");

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [viewRecord, setViewRecord] = useState(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Evidence states
  const [evidence, setEvidence] = useState([]);
  const [evidenceLoading, setEvidenceLoading] = useState(false);
  const [evidenceUploading, setEvidenceUploading] = useState(false);

  const [selectedEvidenceFile, setSelectedEvidenceFile] = useState(null);
  const [evidenceDescription, setEvidenceDescription] = useState("");

  const [evidenceError, setEvidenceError] = useState("");
  const [evidenceSuccess, setEvidenceSuccess] = useState("");

  const [previewEvidence, setPreviewEvidence] = useState(null);

  // ====================================================
  // USER PERMISSIONS
  // ====================================================

  const isAdmin = Boolean(
    profile?.is_staff || profile?.is_superuser
  );

const profileId = profile?.id;
const hasProfile = Boolean(profileId);

  const canManageProject = useCallback(
    (projectId) => {
      if (!hasProfile) return false;

      // Staff and superusers can manage every project.
      if (isAdmin) return true;

      const project = projects.find(
        (item) => String(getProjectId(item)) === String(projectId)
      );

      if (!project) return false;

      // Legacy projects without an owner are admin-only.
      if (
        project.created_by === null ||
        project.created_by === undefined ||
        project.created_by === ""
      ) {
        return false;
      }

return String(project.created_by) === String(profileId);
},
[hasProfile, isAdmin, projects, profileId]
  );

  const canManageRecord = useCallback(
    (record) => {
      if (!record) return false;
      return canManageProject(record.project_id);
    },
    [canManageProject]
  );

  const manageableProjects = useMemo(
    () =>
      projects.filter((project) =>
        canManageProject(getProjectId(project))
      ),
    [projects, canManageProject]
  );

  const canManageSelectedProject = canManageProject(form.project_id);

  // ====================================================
  // LOAD DATA
  // ====================================================

  const loadData = useCallback(async () => {
    setLoading(true);
    setProfileLoading(true);
    setError("");

    try {
      const results = await Promise.allSettled([
        monitoringAPI.getAll(),
        projectAPI.getAll(),
        profileAPI.get(),
      ]);

      const [
        monitoringResult,
        projectResult,
        profileResult,
      ] = results;

      let loadError = "";

      if (monitoringResult.status === "fulfilled") {
        const monitoringData = normalizeArray(
          monitoringResult.value,
          ["records", "monitoring", "results", "data"]
        );

        setRecords(monitoringData);
      } else {
        setRecords([]);
        loadError =
          monitoringResult.reason?.message ||
          "Unable to load monitoring records.";
      }

      if (projectResult.status === "fulfilled") {
        const projectData = normalizeArray(
          projectResult.value,
          ["projects", "results", "data"]
        );

        setProjects(projectData);
      } else {
        setProjects([]);
        loadError =
          loadError ||
          projectResult.reason?.message ||
          "Unable to load projects.";
      }

      if (profileResult.status === "fulfilled") {
        setProfile(profileResult.value);
      } else {
        setProfile(null);
        loadError =
          loadError ||
          "Unable to load your account permissions. Please refresh or log in again.";
      }

      setError(loadError);

      if (
        projectResult.status === "fulfilled" &&
        profileResult.status === "fulfilled"
      ) {
        const projectData = normalizeArray(
          projectResult.value,
          ["projects", "results", "data"]
        );

        const currentProfile = profileResult.value;

        const admin = Boolean(
          currentProfile?.is_staff ||
          currentProfile?.is_superuser
        );

        const availableProjects = admin
          ? projectData
          : projectData.filter(
              (project) =>
                project.created_by !== null &&
                project.created_by !== undefined &&
                project.created_by !== "" &&
                String(project.created_by) ===
                  String(currentProfile?.id)
            );

        setForm((previous) => {
          const currentProjectAvailable = availableProjects.some(
            (project) =>
              String(getProjectId(project)) ===
              String(previous.project_id)
          );

          return {
            ...previous,
            project_id: currentProjectAvailable
              ? previous.project_id
              : getProjectId(availableProjects[0]) || "",
          };
        });
      }
    } catch (err) {
      setError(err.message || "Unable to load monitoring data.");
      setProfile(null);
    } finally {
      setLoading(false);
      setProfileLoading(false);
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

  // ====================================================
  // EVIDENCE: LOAD
  // ====================================================

  const loadEvidence = useCallback(async (monitoringId) => {
    if (!monitoringId) {
      setEvidence([]);
      return;
    }

    setEvidenceLoading(true);
    setEvidenceError("");

    try {
      const response = await fetch(
        `${API_BASE_URL}/monitoring/${encodeURIComponent(
          monitoringId
        )}/evidence/`,
        {
          method: "GET",
          headers: getAuthHeaders(),
        }
      );

      const data = await parseResponse(response);

      setEvidence(
        normalizeArray(data, ["evidence", "results", "data"])
      );
    } catch (err) {
      setEvidenceError(err.message || "Unable to load evidence.");
      setEvidence([]);
    } finally {
      setEvidenceLoading(false);
    }
  }, []);

useEffect(() => {
let cancelled = false;
const monitoringId = getMonitoringId(viewRecord);

Promise.resolve().then(() => {
if (cancelled) return;

setEvidence([]);
setSelectedEvidenceFile(null);
setEvidenceDescription("");
setEvidenceError("");
setEvidenceSuccess("");
setPreviewEvidence(null);

if (monitoringId) {
loadEvidence(monitoringId);
}
});

return () => {
cancelled = true;
};
}, [viewRecord, loadEvidence]);

  // ====================================================
  // EVIDENCE: FILE SELECTION
  // ====================================================

  const handleEvidenceFileChange = (event) => {
    const file = event.target.files?.[0];

    setEvidenceError("");
    setEvidenceSuccess("");

    if (!file) {
      setSelectedEvidenceFile(null);
      return;
    }

    const extension = getFileExtension(file.name);

    if (!ALLOWED_EXTENSIONS.includes(extension)) {
      setEvidenceError(
        "Only JPG, JPEG, PNG, WebP and PDF files are allowed."
      );

      event.target.value = "";
      setSelectedEvidenceFile(null);
      return;
    }

    if (file.size > MAX_FILE_SIZE) {
      setEvidenceError("File size must not exceed 10 MB.");

      event.target.value = "";
      setSelectedEvidenceFile(null);
      return;
    }

    setSelectedEvidenceFile(file);
  };

  // ====================================================
  // EVIDENCE: UPLOAD
  // ====================================================

  const handleEvidenceUpload = async (event) => {
    event.preventDefault();

    const monitoringId = getMonitoringId(viewRecord);

    if (!canManageRecord(viewRecord)) {
      setEvidenceError(
        "You do not have permission to upload evidence for this record."
      );
      return;
    }

    if (!monitoringId) {
      setEvidenceError("Monitoring record could not be identified.");
      return;
    }

    if (!selectedEvidenceFile) {
      setEvidenceError("Please select a file to upload.");
      return;
    }

    setEvidenceUploading(true);
    setEvidenceError("");
    setEvidenceSuccess("");

    try {
      const formData = new FormData();

      formData.append("file", selectedEvidenceFile);
      formData.append("description", evidenceDescription.trim());

      const response = await fetch(
        `${API_BASE_URL}/monitoring/${encodeURIComponent(
          monitoringId
        )}/evidence/`,
        {
          method: "POST",
          headers: getAuthHeaders(),
          body: formData,
        }
      );

      await parseResponse(response);

      setSelectedEvidenceFile(null);
      setEvidenceDescription("");

      const fileInput = document.getElementById("evidence-file-input");

      if (fileInput) {
        fileInput.value = "";
      }

      setEvidenceSuccess("Evidence uploaded successfully.");

      showToast("Evidence uploaded successfully!", "success");

      await loadEvidence(monitoringId);
    } catch (err) {
      const message = err.message || "Evidence upload failed.";
      setEvidenceError(message);
      showToast(message, "error");
    } finally {
      setEvidenceUploading(false);
    }
  };

  // ====================================================
  // EVIDENCE: DOWNLOAD
  // ====================================================

  const handleEvidenceDownload = async (item) => {
    if (!item?.evidence_id) return;

    setEvidenceError("");
    setEvidenceSuccess("");

    try {
      const response = await fetch(
        `${API_BASE_URL}/monitoring/evidence/${encodeURIComponent(
          item.evidence_id
        )}/?download=1`,
        {
          method: "GET",
          headers: getAuthHeaders(),
        }
      );

      if (!response.ok) {
        await parseResponse(response);
      }

      const blob = await response.blob();
      const objectUrl = window.URL.createObjectURL(blob);

      const link = document.createElement("a");

      link.href = objectUrl;
      link.download = item.original_filename || "monitoring-evidence";

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.setTimeout(() => {
        window.URL.revokeObjectURL(objectUrl);
      }, 1000);
    } catch (err) {
      const message = err.message || "Unable to download evidence.";
      setEvidenceError(message);
      showToast(message, "error");
    }
  };

  // ====================================================
  // EVIDENCE: DELETE
  // ====================================================

  const handleEvidenceDelete = async (item) => {
    if (!item?.evidence_id) return;

    if (!canManageRecord(viewRecord)) {
      setEvidenceError(
        "You do not have permission to delete this evidence."
      );
      return;
    }

    const confirmed = window.confirm(
      `Delete "${item.original_filename}"? This action cannot be undone.`
    );

    if (!confirmed) return;

    setEvidenceError("");
    setEvidenceSuccess("");

    try {
      const response = await fetch(
        `${API_BASE_URL}/monitoring/evidence/${encodeURIComponent(
          item.evidence_id
        )}/`,
        {
          method: "DELETE",
          headers: getAuthHeaders(),
        }
      );

      await parseResponse(response);

      setEvidence((previous) =>
        previous.filter(
          (file) => file.evidence_id !== item.evidence_id
        )
      );

      if (previewEvidence?.evidence_id === item.evidence_id) {
        setPreviewEvidence(null);
      }

      setEvidenceSuccess("Evidence deleted successfully.");
      showToast("Evidence deleted successfully!", "success");
    } catch (err) {
      const message = err.message || "Unable to delete evidence.";
      setEvidenceError(message);
      showToast(message, "error");
    }
  };

  // ====================================================
  // FORM HANDLING
  // ====================================================

  const handleChange = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const openAddModal = () => {
    if (profileLoading || !hasProfile) {
      showToast(
        "Unable to verify your account permissions. Please refresh.",
        "error"
      );
      return;
    }

    if (manageableProjects.length === 0) {
      showToast(
        "You do not have any projects available for monitoring.",
        "error"
      );
      return;
    }

    setEditingId(null);

    setForm({
      ...initialForm,
      project_id: getProjectId(manageableProjects[0]),
    });

    setError("");
    setSuccess("");
    setShowModal(true);
  };

  const openEditModal = (record) => {
    if (!canManageRecord(record)) {
      showToast(
        "You do not have permission to edit this monitoring record.",
        "error"
      );
      return;
    }

    setEditingId(getMonitoringId(record));

    setForm({
      project_id: record.project_id || "",
      monitoring_date: record.monitoring_date
        ? String(record.monitoring_date).split("T")[0]
        : initialForm.monitoring_date,
      parameter: record.parameter || PARAMETERS[0],
      value: String(record.value ?? ""),
      unit: record.unit || "",
      method: record.method || "",
      notes: record.notes || "",
    });

    setError("");
    setSuccess("");
    setShowModal(true);
  };

  const closeModal = () => {
    if (saving) return;

    setShowModal(false);
    setEditingId(null);
    setForm(initialForm);
  };

  // ====================================================
  // ADD / UPDATE MONITORING RECORD
  // ====================================================

  const handleSubmit = async (event) => {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (!hasProfile) {
      setError("Unable to verify your account permissions.");
      return;
    }

    if (!canManageProject(form.project_id)) {
      setError(
        "You do not have permission to manage monitoring for this project."
      );
      return;
    }

    if (editingId) {
      const existingRecord = records.find(
        (record) =>
          String(getMonitoringId(record)) === String(editingId)
      );

      if (!existingRecord || !canManageRecord(existingRecord)) {
        setError(
          "You do not have permission to edit this monitoring record."
        );
        return;
      }
    }

    if (!form.project_id) {
      setError("Please select a project.");
      return;
    }

    if (!String(form.value ?? "").trim()) {
      setError("Please enter a measurement value.");
      return;
    }

    if (!form.unit.trim()) {
      setError("Please enter a measurement unit.");
      return;
    }

    if (!form.method.trim()) {
      setError("Please enter the monitoring method.");
      return;
    }

    const numericValue = Number(form.value);

    if (!Number.isFinite(numericValue) || numericValue < 0) {
      setError("Enter a valid non-negative measurement value.");
      return;
    }

    const payload = {
      project_id: form.project_id,
      monitoring_date: form.monitoring_date,
      parameter: form.parameter,
      value: numericValue,
      unit: form.unit.trim(),
      method: form.method.trim(),
      notes: form.notes.trim(),
    };

    const isEditing = Boolean(editingId);

    setSaving(true);

    try {
      if (isEditing) {
        await monitoringAPI.update(editingId, payload);

        showToast(
          "Monitoring record updated successfully!",
          "success"
        );
      } else {
        await monitoringAPI.create(payload);
        showToast("Monitoring record added successfully!", "success");
      }

      setShowModal(false);
      setEditingId(null);
      setForm(initialForm);

      await loadData();
    } catch (err) {
      const message =
        err.message || "Unable to save monitoring record.";

      if (isEditing) {
        setError("");
        showToast(message, "error");
      } else {
        setError(message);
      }
    } finally {
      setSaving(false);
    }
  };

  // ====================================================
  // VIEW AND DELETE
  // ====================================================

  const handleView = (record) => {
    setViewRecord(record);
  };

  const handleDelete = async (record) => {
    const monitoringId = getMonitoringId(record);

    if (!monitoringId) return;

    if (!canManageRecord(record)) {
      showToast(
        "You do not have permission to delete this monitoring record.",
        "error"
      );
      return;
    }

    const confirmed = window.confirm(
      "Are you sure you want to delete this monitoring record? Its attached evidence will also be deleted."
    );

    if (!confirmed) return;

    setError("");
    setSuccess("");

    try {
      await monitoringAPI.delete(monitoringId);

      showToast("Monitoring record deleted successfully!", "success");

      if (getMonitoringId(viewRecord) === monitoringId) {
        setViewRecord(null);
      }

      await loadData();
    } catch (err) {
      const message = err.message || "Unable to delete monitoring record.";
      setError(message);
      showToast(message, "error");
    }
  };

  // ====================================================
  // PROJECT HELPERS
  // ====================================================

  const getProjectName = (projectId) => {
    const project = projects.find(
      (item) =>
        String(getProjectId(item)) === String(projectId)
    );

    return project?.name || project?.project_name || "Unknown Project";
  };

  // ====================================================
  // FILTERING AND STATISTICS
  // ====================================================

  const filteredRecords = useMemo(() => {
    return records.filter((record) => {
      const project = projects.find(
        (item) =>
          String(getProjectId(item)) === String(record.project_id)
      );

      const projectName =
        project?.name || project?.project_name || "Unknown Project";

      const searchText = search.toLowerCase();

      const matchesSearch =
        projectName.toLowerCase().includes(searchText) ||
        String(record.parameter || "").toLowerCase().includes(searchText) ||
        String(record.method || "").toLowerCase().includes(searchText) ||
        String(record.notes || "").toLowerCase().includes(searchText);

      const matchesParameter =
        filterParameter === "All" ||
        record.parameter === filterParameter;

      return matchesSearch && matchesParameter;
    });
  }, [records, projects, search, filterParameter]);

  const parameterStats = useMemo(() => {
    return PARAMETERS.map((parameter) => ({
      name: parameter,
      count: records.filter(
        (record) => record.parameter === parameter
      ).length,
    }));
  }, [records]);

  const monitoredProjects = useMemo(() => {
    return new Set(records.map((record) => record.project_id)).size;
  }, [records]);

  const latestDate = useMemo(() => {
    if (!records.length) return "—";

    const dates = records
      .map((record) => new Date(record.monitoring_date))
      .filter((date) => !Number.isNaN(date.getTime()));

    if (!dates.length) return "—";

    dates.sort((a, b) => b - a);

    return formatDate(dates[0]);
  }, [records]);

  // ====================================================
  // JSX
  // ====================================================

  return (
    <div className="monitoring-page">
      {/* PAGE HEADER */}

      <div className="monitoring-header">
        <div>
          <div className="monitoring-title-row">
            <div className="monitoring-title-icon">
              <Trees size={25} />
            </div>

            <div>
              <h1>Blue Carbon Monitoring</h1>
              <p>
                Track environmental parameters and monitor blue carbon
                ecosystem health.
              </p>
            </div>
          </div>
        </div>

        {!profileLoading && manageableProjects.length > 0 && (
          <button
            type="button"
            className="add-monitoring-btn"
            onClick={openAddModal}
          >
            <Plus size={18} />
            <span>Add Monitoring</span>
          </button>
        )}
      </div>

      {/* ALERTS */}

      {error && (
        <div className="monitoring-alert error-alert">
          <AlertCircle size={17} />
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError("")}
            aria-label="Dismiss error"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {success && (
        <div className="monitoring-alert success-alert">
          <CheckCircle2 size={17} />
          <span>{success}</span>
          <button
            type="button"
            onClick={() => setSuccess("")}
            aria-label="Dismiss success"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* STATISTICS */}

      <div className="monitoring-stats">
        <div className="monitoring-stat-card">
          <div className="monitoring-stat-icon green">
            <Activity size={22} />
          </div>
          <div>
            <span>Total Records</span>
            <h2>{records.length}</h2>
          </div>
        </div>

        <div className="monitoring-stat-card">
          <div className="monitoring-stat-icon blue">
            <Trees size={22} />
          </div>
          <div>
            <span>Monitored Projects</span>
            <h2>{monitoredProjects}</h2>
          </div>
        </div>

        <div className="monitoring-stat-card">
          <div className="monitoring-stat-icon purple">
            <ShieldCheck size={22} />
          </div>
          <div>
            <span>Parameters Tracked</span>
            <h2>
              {new Set(records.map((record) => record.parameter)).size}
            </h2>
          </div>
        </div>

        <div className="monitoring-stat-card">
          <div className="monitoring-stat-icon orange">
            <CalendarDays size={22} />
          </div>
          <div>
            <span>Latest Monitoring</span>
            <h2 className="monitoring-stat-date">{latestDate}</h2>
          </div>
        </div>
      </div>

      {/* PARAMETER SUMMARY */}

      <section className="monitoring-section">
        <div className="monitoring-section-heading">
          <div>
            <h2>Environmental Parameter Summary</h2>
            <p>Monitoring activity across tracked parameters.</p>
          </div>
        </div>

        <div className="parameter-summary-grid">
          {parameterStats.map((item, index) => (
            <div className="parameter-summary-card" key={item.name}>
              <div className={`parameter-summary-icon parameter-${index}`}>
                <Activity size={19} />
              </div>

              <div>
                <span>{item.name}</span>
                <strong>{item.count}</strong>
                <small>Records</small>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* MONITORING RECORDS */}

      <section className="monitoring-section">
        <div className="monitoring-section-heading records-heading">
          <div>
            <h2>Monitoring Records</h2>
            <p>View, manage and review monitoring observations.</p>
          </div>

          <button
            type="button"
            className="monitoring-refresh-btn"
            onClick={loadData}
            disabled={loading}
            title="Refresh monitoring records"
          >
            <RefreshCw
              size={16}
              className={loading ? "refresh-spinning" : ""}
            />
            <span>{loading ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>

        {/* SEARCH AND FILTER */}

        <div className="monitoring-toolbar">
          <div className="monitoring-search">
            <Search size={17} />

            <input
              type="text"
              placeholder="Search project, parameter or method..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />

            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <select
            className="monitoring-filter"
            value={filterParameter}
            onChange={(event) => setFilterParameter(event.target.value)}
          >
            <option value="All">All Parameters</option>

            {PARAMETERS.map((parameter) => (
              <option key={parameter} value={parameter}>
                {parameter}
              </option>
            ))}
          </select>
        </div>

        {/* TABLE */}

        <div className="monitoring-table-wrapper">
          {loading ? (
            <div className="monitoring-loading">
              <LoaderCircle className="refresh-spinning" size={25} />
              <span>Loading monitoring records...</span>
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="monitoring-empty">
              <div className="monitoring-empty-icon">
                <Activity size={30} />
              </div>

              <h3>No Monitoring Records Found</h3>

              <p>
                {search || filterParameter !== "All"
                  ? "Try changing your search or filter."
                  : "No monitoring records are available."}
              </p>

              {!search &&
                filterParameter === "All" &&
                manageableProjects.length > 0 && (
                  <button
                    type="button"
                    className="add-monitoring-btn"
                    onClick={openAddModal}
                  >
                    <Plus size={17} />
                    Add Monitoring
                  </button>
                )}
            </div>
          ) : (
            <table className="monitoring-table">
              <thead>
                <tr>
                  <th>Project</th>
                  <th>Monitoring Date</th>
                  <th>Parameter</th>
                  <th>Measurement</th>
                  <th>Method</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredRecords.map((record) => (
                  <tr key={getMonitoringId(record)}>
                    <td>
                      <div className="monitoring-project-cell">
                        <div className="monitoring-project-icon">
                          <Trees size={17} />
                        </div>

                        <span>{getProjectName(record.project_id)}</span>
                      </div>
                    </td>

                    <td>{formatDate(record.monitoring_date)}</td>

                    <td>
                      <span className="parameter-badge">
                        {record.parameter}
                      </span>
                    </td>

                    <td>
                      <strong>
                        {record.value} {record.unit}
                      </strong>
                    </td>

                    <td>{record.method || "—"}</td>

                    <td>
                      <div className="monitoring-actions">
                        <button
                          type="button"
                          title="View record"
                          onClick={() => handleView(record)}
                        >
                          <Eye size={17} />
                        </button>

                        {canManageRecord(record) && (
                          <>
                            <button
                              type="button"
                              title="Edit record"
                              onClick={() => openEditModal(record)}
                            >
                              <Pencil size={17} />
                            </button>

                            <button
                              type="button"
                              title="Delete record"
                              className="delete-action"
                              onClick={() => handleDelete(record)}
                            >
                              <Trash2 size={17} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {!loading && filteredRecords.length > 0 && (
          <div className="monitoring-table-footer">
            Showing {filteredRecords.length} of {records.length} records
          </div>
        )}
      </section>

      {/* ADD / EDIT MODAL */}

      {showModal && (
        <div
          className="monitoring-modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <div className="monitoring-modal">
            <div className="monitoring-modal-header">
              <div>
                <h2>
                  {editingId
                    ? "Edit Monitoring Record"
                    : "Add Monitoring Record"}
                </h2>

                <p>
                  Enter the environmental monitoring observation details.
                </p>
              </div>

              <button
                type="button"
                className="monitoring-modal-close"
                onClick={closeModal}
                disabled={saving}
                aria-label="Close modal"
              >
                <X size={21} />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="monitoring-modal-body">
                {error && (
                  <div className="monitoring-alert error-alert">
                    <AlertCircle size={16} />
                    <span>{error}</span>
                  </div>
                )}

                {manageableProjects.length === 0 ? (
                  <div className="monitoring-alert error-alert">
                    You do not have permission to manage monitoring for
                    any available project.
                  </div>
                ) : (
                  <div className="monitoring-form-grid">
                    <div className="monitoring-form-group full-width">
                      <label htmlFor="project_id">Project *</label>

                      <select
                        id="project_id"
                        name="project_id"
                        value={form.project_id}
                        onChange={handleChange}
                        required
                      >
                        <option value="">Select Project</option>

                        {manageableProjects.map((project) => {
                          const id = getProjectId(project);

                          return (
                            <option key={id} value={id}>
                              {project.name ||
                                project.project_name ||
                                "Unnamed Project"}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div className="monitoring-form-group">
                      <label htmlFor="monitoring_date">
                        Monitoring Date *
                      </label>

                      <input
                        id="monitoring_date"
                        type="date"
                        name="monitoring_date"
                        value={form.monitoring_date}
                        onChange={handleChange}
                        required
                      />
                    </div>

                    <div className="monitoring-form-group">
                      <label htmlFor="parameter">Parameter *</label>

                      <select
                        id="parameter"
                        name="parameter"
                        value={form.parameter}
                        onChange={handleChange}
                        required
                      >
                        {PARAMETERS.map((parameter) => (
                          <option key={parameter} value={parameter}>
                            {parameter}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="monitoring-form-group">
                      <label htmlFor="value">Measurement Value *</label>

                      <input
                        id="value"
                        type="number"
                        name="value"
                        min="0"
                        step="any"
                        placeholder="Enter value"
                        value={form.value}
                        onChange={handleChange}
                        required
                      />
                    </div>

                    <div className="monitoring-form-group">
                      <label htmlFor="unit">Unit *</label>

                      <input
                        id="unit"
                        type="text"
                        name="unit"
                        placeholder="e.g. %, tonnes/ha"
                        value={form.unit}
                        onChange={handleChange}
                        required
                      />
                    </div>

                    <div className="monitoring-form-group full-width">
                      <label htmlFor="method">Monitoring Method *</label>

                      <input
                        id="method"
                        type="text"
                        name="method"
                        placeholder="e.g. Satellite imagery, field survey"
                        value={form.method}
                        onChange={handleChange}
                        required
                      />
                    </div>

                    <div className="monitoring-form-group full-width">
                      <label htmlFor="notes">Notes</label>

                      <textarea
                        id="notes"
                        name="notes"
                        rows="4"
                        maxLength="1000"
                        placeholder="Additional observations or remarks..."
                        value={form.notes}
                        onChange={handleChange}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="monitoring-modal-footer">
                <button
                  type="button"
                  className="monitoring-cancel-btn"
                  onClick={closeModal}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="monitoring-save-btn"
                  disabled={
                    saving ||
                    manageableProjects.length === 0 ||
                    !canManageSelectedProject
                  }
                >
                  {saving ? (
                    <>
                      <LoaderCircle
                        className="refresh-spinning"
                        size={16}
                      />
                      Saving...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={17} />
                      {editingId ? "Update Record" : "Save Record"}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIEW DETAILS MODAL */}

      {viewRecord && (
        <div
          className="monitoring-modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setViewRecord(null);
            }
          }}
        >
          <div className="monitoring-modal monitoring-view-modal">
            <div className="monitoring-modal-header">
              <div>
                <h2>Monitoring Record Details</h2>
                <p>
                  Observation information and supporting evidence.
                </p>
              </div>

              <button
                type="button"
                className="monitoring-modal-close"
                onClick={() => setViewRecord(null)}
                aria-label="Close details"
              >
                <X size={21} />
              </button>
            </div>

            <div className="monitoring-modal-body">
              <div className="monitoring-details">
                <div className="monitoring-detail-item">
                  <span>Project</span>
                  <strong>
                    {getProjectName(viewRecord.project_id)}
                  </strong>
                </div>

                <div className="monitoring-detail-item">
                  <span>Monitoring Date</span>
                  <strong>
                    {formatDate(viewRecord.monitoring_date)}
                  </strong>
                </div>

                <div className="monitoring-detail-item">
                  <span>Environmental Parameter</span>
                  <strong>{viewRecord.parameter || "—"}</strong>
                </div>

                <div className="monitoring-detail-item">
                  <span>Measurement</span>
                  <strong>
                    {viewRecord.value} {viewRecord.unit}
                  </strong>
                </div>

                <div className="monitoring-detail-item">
                  <span>Monitoring Method</span>
                  <strong>{viewRecord.method || "—"}</strong>
                </div>

                <div className="monitoring-detail-item">
                  <span>Created By</span>
                  <strong>{viewRecord.created_by ?? "—"}</strong>
                </div>

                <div className="monitoring-detail-item full-width">
                  <span>Notes</span>
                  <strong>
                    {viewRecord.notes || "No additional notes."}
                  </strong>
                </div>

                <div className="monitoring-detail-item full-width">
                  <span>Monitoring Record ID</span>
                  <strong className="monitoring-id-text">
                    {getMonitoringId(viewRecord)}
                  </strong>
                </div>
              </div>

              {/* EVIDENCE MANAGEMENT */}

              <section className="evidence-panel">
                <div className="evidence-panel-heading">
                  <div className="evidence-heading-icon">
                    <Paperclip size={19} />
                  </div>

                  <div>
                    <h3>Supporting Evidence</h3>
                    <p>
                      Attach photographs, satellite images or PDF reports
                      for this monitoring record.
                    </p>
                  </div>

                  <span className="evidence-count">
                    {evidence.length}{" "}
                    {evidence.length === 1 ? "File" : "Files"}
                  </span>
                </div>

                {evidenceError && (
                  <div className="monitoring-alert error-alert evidence-alert">
                    <AlertCircle size={16} />
                    <span>{evidenceError}</span>

                    <button
                      type="button"
                      onClick={() => setEvidenceError("")}
                      aria-label="Dismiss evidence error"
                    >
                      <X size={15} />
                    </button>
                  </div>
                )}

                {evidenceSuccess && (
                  <div className="monitoring-alert success-alert evidence-alert">
                    <CheckCircle2 size={16} />
                    <span>{evidenceSuccess}</span>

                    <button
                      type="button"
                      onClick={() => setEvidenceSuccess("")}
                      aria-label="Dismiss evidence success"
                    >
                      <X size={15} />
                    </button>
                  </div>
                )}

                {/* UPLOAD FORM: OWNER OR ADMIN ONLY */}

                {canManageRecord(viewRecord) && (
                  <form
                    className="evidence-upload-box"
                    onSubmit={handleEvidenceUpload}
                  >
                    <div className="evidence-upload-top">
                      <Upload size={19} />

                      <div>
                        <strong>Upload monitoring evidence</strong>
                        <span>
                          JPG, JPEG, PNG, WebP or PDF · Maximum 10 MB
                        </span>
                      </div>
                    </div>

                    {/*
                      Keep the file input visually accessible.
                      Do not use display:none here: it can prevent the
                      browser's file picker from opening through the label.
                    */}

                    <label
                      className="evidence-file-input-label"
                      htmlFor="evidence-file-input"
                    >
                      <input
                        id="evidence-file-input"
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp,.pdf"
                        onChange={handleEvidenceFileChange}
                        disabled={evidenceUploading}
                        style={{
                          display: "block",
                          position: "absolute",
                          width: "1px",
                          height: "1px",
                          padding: 0,
                          margin: "-1px",
                          overflow: "hidden",
                          clip: "rect(0, 0, 0, 0)",
                          whiteSpace: "nowrap",
                          border: 0,
                        }}
                      />

                      <Paperclip size={16} />

                      <span>
                        {selectedEvidenceFile
                          ? selectedEvidenceFile.name
                          : "Choose a file"}
                      </span>
                    </label>

                    {selectedEvidenceFile && (
                      <div className="evidence-selected-file">
                        <span>
                          {formatFileSize(selectedEvidenceFile.size)}
                        </span>

                        <button
                          type="button"
                          disabled={evidenceUploading}
                          onClick={() => {
                            setSelectedEvidenceFile(null);

                            const input = document.getElementById(
                              "evidence-file-input"
                            );

                            if (input) input.value = "";
                          }}
                          aria-label="Remove selected file"
                        >
                          <X size={15} />
                        </button>
                      </div>
                    )}

                    <textarea
                      className="evidence-description-input"
                      rows="2"
                      maxLength="500"
                      placeholder="Evidence description (optional)"
                      value={evidenceDescription}
                      onChange={(event) =>
                        setEvidenceDescription(event.target.value)
                      }
                      disabled={evidenceUploading}
                    />

                    <div className="evidence-upload-actions">
                      <button
                        type="submit"
                        className="evidence-upload-btn"
                        disabled={
                          !selectedEvidenceFile ||
                          evidenceUploading
                        }
                      >
                        {evidenceUploading ? (
                          <>
                            <LoaderCircle
                              size={16}
                              className="refresh-spinning"
                            />
                            Uploading...
                          </>
                        ) : (
                          <>
                            <Upload size={16} />
                            Upload Evidence
                          </>
                        )}
                      </button>
                    </div>
                  </form>
                )}

                {!canManageRecord(viewRecord) && (
                  <div className="evidence-security-note">
                    <ShieldCheck size={16} />
                    <span>
                      You have view-only access to this record's evidence.
                    </span>
                  </div>
                )}

                {/* EVIDENCE LIST */}

                <div className="evidence-list-section">
                  <div className="evidence-list-heading">
                    <h4>Uploaded Files</h4>

                    <button
                      type="button"
                      className="evidence-refresh-btn"
                      onClick={() =>
                        loadEvidence(getMonitoringId(viewRecord))
                      }
                      disabled={evidenceLoading}
                      title="Refresh evidence"
                    >
                      <RefreshCw
                        size={14}
                        className={
                          evidenceLoading ? "refresh-spinning" : ""
                        }
                      />
                    </button>
                  </div>

                  {evidenceLoading ? (
                    <div className="evidence-loading">
                      <LoaderCircle
                        size={20}
                        className="refresh-spinning"
                      />
                      <span>Loading evidence...</span>
                    </div>
                  ) : evidence.length === 0 ? (
                    <div className="evidence-empty">
                      <Paperclip size={25} />
                      <strong>No evidence uploaded yet</strong>
                      <span>
                        Supporting photographs and documents will appear here.
                      </span>
                    </div>
                  ) : (
                    <div className="evidence-list">
                      {evidence.map((item) => {
                        const EvidenceIcon = getEvidenceIcon(
                          item.file_type,
                          item.original_filename
                        );

                        const isImage =
                          item.file_type?.startsWith("image/") ||
                          [".jpg", ".jpeg", ".png", ".webp"].includes(
                            getFileExtension(item.original_filename)
                          );

                        return (
                          <div
                            className="evidence-item"
                            key={item.evidence_id}
                          >
                            <div className="evidence-file-icon">
                              <EvidenceIcon size={21} />
                            </div>

                            <div className="evidence-file-info">
                              <strong title={item.original_filename}>
                                {item.original_filename}
                              </strong>

                              <span>
                                {formatFileSize(item.file_size)}
                                {" · "}
                                {formatDateTime(item.uploaded_at)}
                              </span>

                              {item.description && (
                                <p>{item.description}</p>
                              )}
                            </div>

                            <div className="evidence-item-actions">
                              {isImage && (
                                <button
                                  type="button"
                                  title="Preview image"
                                  onClick={() =>
                                    setPreviewEvidence(item)
                                  }
                                >
                                  <Eye size={16} />
                                </button>
                              )}

                              <button
                                type="button"
                                title="Download file"
                                onClick={() =>
                                  handleEvidenceDownload(item)
                                }
                              >
                                <Download size={16} />
                              </button>

                              {canManageRecord(viewRecord) && (
                                <button
                                  type="button"
                                  title="Delete file"
                                  className="evidence-delete-btn"
                                  onClick={() =>
                                    handleEvidenceDelete(item)
                                  }
                                >
                                  <Trash2 size={16} />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="evidence-security-note">
                  <ShieldCheck size={16} />
                  <span>
                    Evidence is accessed through authenticated API endpoints.
                  </span>
                </div>
              </section>
            </div>

            <div className="monitoring-modal-footer">
              <button
                type="button"
                className="monitoring-cancel-btn"
                onClick={() => setViewRecord(null)}
              >
                Close
              </button>

              {canManageRecord(viewRecord) && (
                <button
                  type="button"
                  className="monitoring-save-btn"
                  onClick={() => {
                    const record = viewRecord;

                    setViewRecord(null);
                    openEditModal(record);
                  }}
                >
                  <Pencil size={16} />
                  Edit Record
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* IMAGE PREVIEW */}

      {previewEvidence && (
        <div
          className="evidence-preview-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setPreviewEvidence(null);
            }
          }}
        >
          <div className="evidence-preview-modal">
            <div className="evidence-preview-header">
              <div>
                <h3>{previewEvidence.original_filename}</h3>
                <span>
                  {formatFileSize(previewEvidence.file_size)}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setPreviewEvidence(null)}
                aria-label="Close image preview"
              >
                <X size={21} />
              </button>
            </div>

            <EvidenceImagePreview item={previewEvidence} />

            <div className="evidence-preview-footer">
              <button
                type="button"
                onClick={() =>
                  handleEvidenceDownload(previewEvidence)
                }
              >
                <Download size={16} />
                Download Image
              </button>

              <button
                type="button"
                onClick={() => setPreviewEvidence(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ======================================================
// AUTHENTICATED IMAGE PREVIEW
// ======================================================

function EvidenceImagePreview({ item }) {
  const [imageUrl, setImageUrl] = useState("");
  const [imageError, setImageError] = useState("");

  useEffect(() => {
    let objectUrl = "";
    let cancelled = false;

    const loadImage = async () => {
      try {
        const response = await fetch(
          `${API_BASE_URL}/monitoring/evidence/${encodeURIComponent(
            item.evidence_id
          )}/`,
          {
            headers: getAuthHeaders(),
          }
        );

        if (!response.ok) {
          await parseResponse(response);
        }

        const blob = await response.blob();

        if (cancelled) return;

        objectUrl = window.URL.createObjectURL(blob);
        setImageUrl(objectUrl);
      } catch (err) {
        if (!cancelled) {
          setImageError(
            err.message || "Unable to load image preview."
          );
        }
      }
    };

    loadImage();

    return () => {
      cancelled = true;

      if (objectUrl) {
        window.URL.revokeObjectURL(objectUrl);
      }
    };
  }, [item.evidence_id]);

  if (imageError) {
    return (
      <div className="evidence-preview-error">
        <AlertCircle size={25} />
        <p>{imageError}</p>
      </div>
    );
  }

  if (!imageUrl) {
    return (
      <div className="evidence-preview-loading">
        <LoaderCircle size={25} className="refresh-spinning" />
        <span>Loading image...</span>
      </div>
    );
  }

  return (
    <div className="evidence-preview-image">
      <img src={imageUrl} alt={item.original_filename} />
    </div>
  );
}

export default Monitoring;
