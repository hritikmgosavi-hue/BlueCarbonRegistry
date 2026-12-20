
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  Plus,
  Search,
  Trees,
  Droplets,
  Leaf,
  MapPin,
  Eye,
  Pencil,
  Trash2,
  X,
  FolderKanban,
  CheckCircle,
  AlertCircle,
  Map,
  Ruler,
  RefreshCw,
} from "lucide-react";

import { projectAPI } from "../services/api";
import { useToast } from "../context/useToast";

import {
  getProjectStatusLabel,
  normalizeProjectStatus,
  toBackendProjectStatus,
} from "../utils/projectStatus";

const ProjectLocationMap = lazy(() => import("../components/ProjectLocationMap"));

// --------------------------------------------------
// INITIAL FORM
// --------------------------------------------------

const initialForm = {
  name: "",
  location: "",
  state: "",
  latitude: "",
  longitude: "",
  ecosystem: "Mangrove",
  area: "",
  startDate: "",
  status: "Pending",
  description: "",
};

// --------------------------------------------------
// FORMAT PROJECT DATA
// --------------------------------------------------

function formatProject(project) {
  const status = getProjectStatusLabel(project.status || "Planning");

  return {
    ...project,
    id: project.project_id || project.id || project._id,
    project_id: project.project_id || project.id || project._id,
    name: project.name || project.project_name || "",
    location: project.location || "",
    state: project.state || "",

    latitude:
      project.latitude !== null &&
      project.latitude !== undefined
        ? String(project.latitude)
        : "",

    longitude:
      project.longitude !== null &&
      project.longitude !== undefined
        ? String(project.longitude)
        : "",

    ecosystem: project.ecosystem || "Mangrove",
    area: project.area ?? "",
    boundary: project.boundary || null,

    startDate: project.start_date
      ? String(project.start_date).split("T")[0]
      : project.startDate || "",

    status,
    description: project.description || "",
  };
}

// --------------------------------------------------
// PREPARE DATA FOR BACKEND
// --------------------------------------------------

function prepareProjectData(form, boundary) {
  const backendStatus = toBackendProjectStatus(form.status);

  return {
    name: form.name.trim(),
    location: form.location.trim(),
    state: form.state.trim(),
    ecosystem: form.ecosystem,
    area: Number(form.area),
    start_date: form.startDate || null,
    status: backendStatus,
    description: form.description.trim(),

    latitude:
      form.latitude !== ""
        ? Number(form.latitude)
        : null,

    longitude:
      form.longitude !== ""
        ? Number(form.longitude)
        : null,

    boundary: boundary || null,
  };
}

// --------------------------------------------------
// EXTRACT PROJECT ARRAY
// --------------------------------------------------

function extractProjects(response) {
  if (Array.isArray(response)) return response;

  if (Array.isArray(response?.projects)) {
    return response.projects;
  }

  if (Array.isArray(response?.results)) {
    return response.results;
  }

  if (Array.isArray(response?.data)) {
    return response.data;
  }

  return [];
}

// --------------------------------------------------
// VALIDATE GEOJSON POLYGON
// --------------------------------------------------

function validateBoundary(boundary) {
  if (boundary === null || boundary === undefined) {
    return true;
  }

  if (
    boundary.type !== "Polygon" ||
    !Array.isArray(boundary.coordinates) ||
    boundary.coordinates.length === 0
  ) {
    return false;
  }

  return boundary.coordinates.every((ring) => {
    if (!Array.isArray(ring) || ring.length < 4) {
      return false;
    }

    const first = ring[0];
    const last = ring[ring.length - 1];

    if (
      !Array.isArray(first) ||
      !Array.isArray(last) ||
      first.length < 2 ||
      last.length < 2
    ) {
      return false;
    }

    const closed =
      Number(first[0]) === Number(last[0]) &&
      Number(first[1]) === Number(last[1]);

    if (!closed) return false;

    return ring.every((position) => {
      if (
        !Array.isArray(position) ||
        position.length < 2
      ) {
        return false;
      }

      const longitude = Number(position[0]);
      const latitude = Number(position[1]);

      return (
        Number.isFinite(longitude) &&
        Number.isFinite(latitude) &&
        longitude >= -180 &&
        longitude <= 180 &&
        latitude >= -90 &&
        latitude <= 90
      );
    });
  });
}

// --------------------------------------------------
// PROJECTS COMPONENT
// --------------------------------------------------

function Projects() {
  const { showToast } = useToast();

  const [projects, setProjects] = useState([]);

  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("All");
  const [filterEcosystem, setFilterEcosystem] = useState("All");

  const [showForm, setShowForm] = useState(false);
  const [showMap, setShowMap] = useState(false);

  const [selectedProject, setSelectedProject] = useState(null);
  const [editingId, setEditingId] = useState(null);

  const [form, setForm] = useState(initialForm);

  const [calculatedArea, setCalculatedArea] = useState(null);
  const [projectBoundary, setProjectBoundary] = useState(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");

  const savingRef = useRef(false);

  // ----------------------------------------------
  // LOAD PROJECTS
  // ----------------------------------------------

  const loadProjects = useCallback(async (showLoader = true) => {
    try {
      if (showLoader) {
        setLoading(true);
      }

      setError("");

      const response = await projectAPI.getAll();
      const projectList = extractProjects(response);

      setProjects(projectList.map(formatProject));
    } catch (err) {
      console.error("Error loading projects:", err);

      const message =
        err.message ||
        "Unable to load projects. Please try again.";

      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

useEffect(() => {
let cancelled = false;

Promise.resolve().then(() => {
if (!cancelled) {
loadProjects();
}
});

return () => {
cancelled = true;
};
}, [loadProjects]);

  // ----------------------------------------------
  // NAVBAR GLOBAL SEARCH INTEGRATION
  // ----------------------------------------------

  useEffect(() => {
    const handleNavbarSearch = (event) => {
      const searchValue =
        typeof event.detail === "string"
          ? event.detail
          : "";

      setSearch(searchValue);
    };

    window.addEventListener(
      "navbar-project-search",
      handleNavbarSearch
    );

    return () => {
      window.removeEventListener(
        "navbar-project-search",
        handleNavbarSearch
      );
    };
  }, []);

  // ----------------------------------------------
  // FORM INPUT
  // ----------------------------------------------

  const handleChange = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));

    setFormError("");
  };

  // ----------------------------------------------
  // RESET FORM
  // ----------------------------------------------

  const resetForm = () => {
    setForm({ ...initialForm });
    setEditingId(null);
    setFormError("");
    setCalculatedArea(null);
    setProjectBoundary(null);
    setShowMap(false);
  };

  // ----------------------------------------------
  // OPEN ADD FORM
  // ----------------------------------------------

  const openAddForm = () => {
    resetForm();
    setSelectedProject(null);
    setShowForm(true);
  };

  // ----------------------------------------------
  // OPEN EDIT FORM
  // ----------------------------------------------

  const handleEdit = (project) => {
    const formattedProject = formatProject(project);

    setForm({
      ...initialForm,
      ...formattedProject,
    });

    setEditingId(
      formattedProject.project_id ||
        formattedProject.id ||
        formattedProject._id
    );

    setProjectBoundary(formattedProject.boundary || null);

    setCalculatedArea(null);
    setFormError("");

    setSelectedProject(null);
    setShowMap(false);
    setShowForm(true);
  };

  // ----------------------------------------------
  // MAP LOCATION CALLBACK
  // ----------------------------------------------

  const handleMapLocationSelect = useCallback((location) => {
    if (!location) return;

    const latitude = Number(location.latitude);
    const longitude = Number(location.longitude);

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return;
    }

    setForm((previous) => ({
      ...previous,
      latitude: latitude.toFixed(6),
      longitude: longitude.toFixed(6),
    }));

    setFormError("");
  }, []);

  // ----------------------------------------------
  // POLYGON BOUNDARY CALLBACK
  // ----------------------------------------------

  const handleBoundarySelect = useCallback((result) => {
    if (result === null || result === undefined) {
      setCalculatedArea(null);
      setProjectBoundary(null);
      return;
    }

    if (typeof result === "number") {
      if (Number.isFinite(result) && result > 0) {
        setCalculatedArea({
          areaHectares: result,
        });
      }

      return;
    }

    const areaValue = Number(result.areaHectares);

    if (
      !Number.isFinite(areaValue) ||
      areaValue <= 0 ||
      !validateBoundary(result.boundary)
    ) {
      setFormError(
        "Invalid project boundary. Please draw the polygon again."
      );

      return;
    }

    setCalculatedArea({
      areaHectares: areaValue,
    });

    setProjectBoundary(result.boundary);
    setFormError("");
  }, []);

  // ----------------------------------------------
  // APPLY CALCULATED AREA
  // ----------------------------------------------

  const applyCalculatedArea = () => {
    const area = Number(calculatedArea?.areaHectares);

    if (!Number.isFinite(area) || area <= 0) {
      setFormError(
        "Please draw a valid project boundary first."
      );

      return;
    }

    setForm((previous) => ({
      ...previous,
      area: area.toFixed(4),
    }));

    setFormError("");
  };

  // ----------------------------------------------
  // VALIDATE FORM
  // ----------------------------------------------

  const validateForm = () => {
    if (!form.name.trim()) {
      return "Please enter the project name.";
    }

    if (!form.location.trim()) {
      return "Please enter the project location.";
    }

    if (!form.state.trim()) {
      return "Please enter the state.";
    }

    if (
      form.area === "" ||
      !Number.isFinite(Number(form.area)) ||
      Number(form.area) <= 0
    ) {
      return "Please enter a valid project area.";
    }

    if ((form.latitude === "") !== (form.longitude === "")) {
      return "Please select both latitude and longitude.";
    }

    if (form.latitude !== "" && form.longitude !== "") {
      const latitude = Number(form.latitude);
      const longitude = Number(form.longitude);

      if (
        !Number.isFinite(latitude) ||
        latitude < -90 ||
        latitude > 90
      ) {
        return "Please enter a valid latitude.";
      }

      if (
        !Number.isFinite(longitude) ||
        longitude < -180 ||
        longitude > 180
      ) {
        return "Please enter a valid longitude.";
      }
    }

    if (!validateBoundary(projectBoundary)) {
      return "The project boundary is invalid. Please redraw it.";
    }

    return "";
  };

  // ----------------------------------------------
  // SAVE / UPDATE PROJECT
  // ----------------------------------------------

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (savingRef.current) return;

    const validationError = validateForm();

    if (validationError) {
      setFormError(validationError);
      return;
    }

    const isEditing = Boolean(editingId);

    try {
      savingRef.current = true;

      setSaving(true);
      setFormError("");

      const projectData = prepareProjectData(
        form,
        projectBoundary
      );

      if (isEditing) {
        await projectAPI.update(editingId, projectData);
      } else {
        await projectAPI.create(projectData);
      }

      setShowForm(false);
      resetForm();

      showToast(
        isEditing
          ? "Project updated successfully!"
          : "Project registered successfully!",
        "success"
      );

      await loadProjects(false);
    } catch (err) {
      console.error("Error saving project:", err);

      const message =
        err.message ||
        "Unable to save project. Please try again.";

      setFormError("");
      showToast(message, "error");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  // ----------------------------------------------
  // DELETE PROJECT
  // ----------------------------------------------

  const handleDelete = async (project) => {
    const projectId =
      project.project_id ||
      project.id ||
      project._id;

    if (!projectId) {
      showToast(
        "Project ID is missing. Unable to delete project.",
        "error"
      );

      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to delete "${project.name}"?`
    );

    if (!confirmed) return;

    try {
      setError("");

      await projectAPI.delete(projectId);

      setSelectedProject(null);

      showToast(
        "Project deleted successfully!",
        "success"
      );

      await loadProjects(false);
    } catch (err) {
      console.error("Error deleting project:", err);

      const message =
        err.message ||
        "Unable to delete project. Please try again.";

      showToast(message, "error");
    }
  };

  // ----------------------------------------------
  // VIEW PROJECT
  // ----------------------------------------------

  const handleView = (project) => {
    setSelectedProject(project);
  };

  // ----------------------------------------------
  // SEARCH AND FILTER
  // ----------------------------------------------

  const filteredProjects = useMemo(() => {
    return projects.filter((project) => {
      const searchValue = search.trim().toLowerCase();

      const matchesSearch =
        project.name.toLowerCase().includes(searchValue) ||
        project.location.toLowerCase().includes(searchValue) ||
        project.state.toLowerCase().includes(searchValue) ||
        project.ecosystem.toLowerCase().includes(searchValue);

      const matchesStatus =
        filterStatus === "All" ||
        normalizeProjectStatus(project.status) ===
          normalizeProjectStatus(filterStatus);

      const matchesEcosystem =
        filterEcosystem === "All" ||
        project.ecosystem === filterEcosystem;

      return matchesSearch && matchesStatus && matchesEcosystem;
    });
  }, [
    projects,
    search,
    filterStatus,
    filterEcosystem,
  ]);

  // ----------------------------------------------
  // PROJECTS TO DISPLAY ON MAP
  // ----------------------------------------------

  const mapProjects = useMemo(() => {
    return projects.filter((project) => {
      const projectId =
        project.project_id ||
        project.id ||
        project._id;

      return (
        !editingId ||
        String(projectId) !== String(editingId)
      );
    });
  }, [projects, editingId]);

  // ----------------------------------------------
  // STATISTICS
  // ----------------------------------------------

  const totalProjects = projects.length;

  const activeProjects = projects.filter(
    (project) => normalizeProjectStatus(project.status) === "ongoing"
  ).length;

  const verifiedProjects = projects.filter(
    (project) => normalizeProjectStatus(project.status) === "verified"
  ).length;

  const totalArea = projects.reduce(
    (total, project) =>
      total + (Number(project.area) || 0),
    0
  );

  // ----------------------------------------------
  // PROJECT DISPLAY ID
  // ----------------------------------------------

  const getDisplayId = (project) => {
    const id = String(
      project.project_id ||
        project.id ||
        project._id ||
        ""
    );

    return id
      ? `BC${id.slice(-6).toUpperCase()}`
      : "BC-PENDING";
  };

  // ----------------------------------------------
  // STATUS CLASS
  // ----------------------------------------------

  const getStatusClass = (status) => {
    switch (status) {
      case "Active":
        return "status-active";

      case "Verified":
        return "status-verified";

      case "Completed":
        return "status-completed";

      case "Pending":
        return "status-pending";

      default:
        return "status-pending";
    }
  };

  // ----------------------------------------------
  // CLOSE FORM
  // ----------------------------------------------

  const closeForm = () => {
    if (saving) return;

    setShowForm(false);
    resetForm();
  };

  // ----------------------------------------------
  // RENDER
  // ----------------------------------------------

  return (
    <div className="projects-page">

      {/* PAGE HEADER */}

      <div className="page-header">
        <div>
          <h1>Projects</h1>
          <p>
            Manage and monitor blue carbon conservation projects.
          </p>
        </div>

        <button
          type="button"
          className="primary-button"
          onClick={openAddForm}
        >
          <Plus size={18} />
          Register Project
        </button>
      </div>

      {/* ERROR MESSAGE */}

      {error && (
        <div className="alert alert-error">
          <AlertCircle size={18} />

          <span>{error}</span>

          <button
            type="button"
            onClick={() => setError("")}
          >
            <X size={17} />
          </button>
        </div>
      )}

      {/* PROJECT STATISTICS */}

      <div className="project-stats-grid">

        <div className="project-stat-card">
          <div className="stat-icon">
            <FolderKanban size={23} />
          </div>

          <div>
            <p>Total Projects</p>
            <h2>{totalProjects}</h2>
          </div>
        </div>

        <div className="project-stat-card">
          <div className="stat-icon">
            <Trees size={23} />
          </div>

          <div>
            <p>Active Projects</p>
            <h2>{activeProjects}</h2>
          </div>
        </div>

        <div className="project-stat-card">
          <div className="stat-icon">
            <CheckCircle size={23} />
          </div>

          <div>
            <p>Verified Projects</p>
            <h2>{verifiedProjects}</h2>
          </div>
        </div>

        <div className="project-stat-card">
          <div className="stat-icon">
            <Droplets size={23} />
          </div>

          <div>
            <p>Total Project Area</p>

            <h2>
              {totalArea.toLocaleString("en-IN", {
                maximumFractionDigits: 2,
              })}{" "}
              <small>ha</small>
            </h2>
          </div>
        </div>

      </div>

      {/* SEARCH AND FILTERS */}

      <div className="content-card projects-table-card">

        <div className="projects-toolbar">

          <div className="projects-filters">

            <div className="project-search">
              <Search size={18} />

              <input
                type="text"
                placeholder="Search projects, location or state..."
                value={search}
                onChange={(event) =>
                  setSearch(event.target.value)
                }
              />
            </div>

            <select
              value={filterStatus}
              onChange={(event) =>
                setFilterStatus(event.target.value)
              }
            >
              <option value="All">All Status</option>
              <option value="Pending">Pending</option>
              <option value="Active">Active</option>
              <option value="Verified">Verified</option>
              <option value="Completed">Completed</option>
            </select>

            <select
              value={filterEcosystem}
              onChange={(event) =>
                setFilterEcosystem(event.target.value)
              }
            >
              <option value="All">All Ecosystems</option>
              <option value="Mangrove">Mangrove</option>
              <option value="Seagrass">Seagrass</option>
              <option value="Salt Marsh">Salt Marsh</option>
            </select>

          </div>

          <button
            type="button"
            className="secondary-button"
            onClick={() => loadProjects()}
            title="Refresh projects"
          >
            <RefreshCw size={17} />
            Refresh
          </button>

        </div>

        {/* TABLE HEADER */}

        <div className="section-header">
          <div>
            <h2>All Projects</h2>

            <p>
              Showing {filteredProjects.length} of {totalProjects} projects
            </p>
          </div>
        </div>

        {/* LOADING */}

        {loading ? (
          <div className="loading-state">
            <RefreshCw size={25} className="loading-icon" />
            <p>Loading projects...</p>
          </div>
        ) : filteredProjects.length === 0 ? (

          <div className="empty-state">
            <FolderKanban size={42} />

            <h3>No Projects Found</h3>

            <p>
              {projects.length === 0
                ? "Register your first blue carbon project."
                : "Try changing your search or filters."}
            </p>

            {projects.length === 0 && (
              <button
                type="button"
                className="primary-button"
                onClick={openAddForm}
              >
                <Plus size={17} />
                Register Project
              </button>
            )}
          </div>

        ) : (

          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Project ID</th>
                  <th>Project Name</th>
                  <th>Location</th>
                  <th>Ecosystem</th>
                  <th>Area (ha)</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredProjects.map((project) => (
                  <tr
                    key={
                      project.project_id ||
                      project.id ||
                      project._id
                    }
                  >

                    <td>
                      <span className="project-id">
                        {getDisplayId(project)}
                      </span>
                    </td>

                    <td>
                      <div className="project-name-cell">
                        <strong>{project.name}</strong>

                        <small>
                          {project.state || "State not specified"}
                        </small>
                      </div>
                    </td>

                    <td>
                      <div className="location-cell">
                        <MapPin size={15} />
                        {project.location}
                      </div>
                    </td>

                    <td>{project.ecosystem}</td>

                    <td>
                      {Number(project.area).toLocaleString(
                        "en-IN",
                        {
                          maximumFractionDigits: 2,
                        }
                      )}
                    </td>

                    <td>
                      <span
                        className={`status-badge ${getStatusClass(
                          project.status
                        )}`}
                      >
                        {project.status}
                      </span>
                    </td>

                    <td>
                      <div className="project-actions">

                        <button
                          type="button"
                          className="action-btn view-btn"
                          title="View project"
                          onClick={() => handleView(project)}
                        >
                          <Eye size={17} />
                        </button>

                        <button
                          type="button"
                          className="action-btn edit-btn"
                          title="Edit project"
                          onClick={() => handleEdit(project)}
                        >
                          <Pencil size={17} />
                        </button>

                        <button
                          type="button"
                          className="action-btn delete-btn"
                          title="Delete project"
                          onClick={() => handleDelete(project)}
                        >
                          <Trash2 size={17} />
                        </button>

                      </div>
                    </td>

                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

      </div>

      {/* REGISTER / EDIT PROJECT MODAL */}

      {showForm && (
        <div className="project-modal-overlay">

          <div className="project-modal project-form-modal">

            <div className="modal-header">
              <div>
                <h2>
                  {editingId
                    ? "Edit Project"
                    : "Register New Project"}
                </h2>

                <p>
                  Enter project information and location details.
                </p>
              </div>

              <button
                type="button"
                className="modal-close"
                onClick={closeForm}
                disabled={saving}
              >
                <X size={21} />
              </button>
            </div>

            <form onSubmit={handleSubmit}>

              {/* PROJECT INFORMATION */}

              <div className="form-section">
                <h3>Project Information</h3>

                <div className="form-grid">

                  <div className="form-group">
                    <label>
                      Project Name <span>*</span>
                    </label>

                    <input
                      type="text"
                      name="name"
                      value={form.name}
                      onChange={handleChange}
                      placeholder="Enter project name"
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label>
                      Location <span>*</span>
                    </label>

                    <input
                      type="text"
                      name="location"
                      value={form.location}
                      onChange={handleChange}
                      placeholder="Enter village / district"
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label>
                      State <span>*</span>
                    </label>

                    <input
                      type="text"
                      name="state"
                      value={form.state}
                      onChange={handleChange}
                      placeholder="Enter state"
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label>
                      Ecosystem <span>*</span>
                    </label>

                    <select
                      name="ecosystem"
                      value={form.ecosystem}
                      onChange={handleChange}
                      required
                    >
                      <option value="Mangrove">Mangrove</option>
                      <option value="Seagrass">Seagrass</option>
                      <option value="Salt Marsh">Salt Marsh</option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label>
                      Project Area (hectares) <span>*</span>
                    </label>

                    <input
                      type="number"
                      name="area"
                      value={form.area}
                      onChange={handleChange}
                      placeholder="Enter area in hectares"
                      min="0.0001"
                      step="any"
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label>Start Date</label>

                    <input
                      type="date"
                      name="startDate"
                      value={form.startDate}
                      onChange={handleChange}
                    />
                  </div>

                  <div className="form-group">
                    <label>Project Status</label>

                    <select
                      name="status"
                      value={form.status}
                      onChange={handleChange}
                    >
                      <option value="Pending">Pending</option>
                      <option value="Active">Active</option>
                      <option value="Verified">Verified</option>
                      <option value="Completed">Completed</option>
                    </select>
                  </div>

                </div>
              </div>

              {/* GIS LOCATION SECTION */}

              <div className="form-section">

                <div className="gis-section-header">
                  <div>
                    <h3>
                      <Map size={19} />
                      Project Location & GIS Mapping
                    </h3>

                    <p>
                      Select the geographical location and optionally
                      draw the project boundary.
                    </p>
                  </div>

                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => setShowMap(true)}
                  >
                    <MapPin size={17} />

                    {form.latitude && form.longitude
                      ? "Update Location"
                      : "Select Location on Map"}
                  </button>
                </div>

                <div className="coordinates-display">

                  <div>
                    <label>Latitude</label>

                    <strong>
                      {form.latitude || "Not selected"}
                    </strong>
                  </div>

                  <div>
                    <label>Longitude</label>

                    <strong>
                      {form.longitude || "Not selected"}
                    </strong>
                  </div>

                </div>

                {/* CALCULATED AREA */}

                <div className="calculated-area-card">

                  <div>
                    <Ruler size={20} />

                    <div>
                      <strong>Calculated Boundary Area</strong>

                      <p>
                        {calculatedArea
                          ? `${calculatedArea.areaHectares.toFixed(
                              4
                            )} hectares`
                          : projectBoundary
                            ? "Saved boundary loaded. Open the map to calculate its area."
                            : "Draw a polygon on the map to calculate area."}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="secondary-button"
                    onClick={applyCalculatedArea}
                    disabled={!calculatedArea}
                  >
                    Use Calculated Area
                  </button>

                </div>

              </div>

              {/* DESCRIPTION */}

              <div className="form-section">
                <h3>Project Description</h3>

                <div className="form-group">
                  <label>Description</label>

                  <textarea
                    name="description"
                    value={form.description}
                    onChange={handleChange}
                    placeholder="Enter project description..."
                    rows="4"
                  />
                </div>
              </div>

              {/* FORM VALIDATION ERROR */}

              {formError && (
                <div className="alert alert-error">
                  <AlertCircle size={18} />
                  <span>{formError}</span>
                </div>
              )}

              {/* FORM ACTIONS */}

              <div className="modal-actions">

                <button
                  type="button"
                  className="secondary-button"
                  onClick={closeForm}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="primary-button"
                  disabled={saving}
                >
                  {saving ? (
                    <>
                      <RefreshCw
                        size={17}
                        className="loading-icon"
                      />
                      Saving...
                    </>
                  ) : (
                    <>
                      <CheckCircle size={17} />

                      {editingId
                        ? "Update Project"
                        : "Save Project"}
                    </>
                  )}
                </button>

              </div>

            </form>
          </div>
        </div>
      )}

      {/* GIS MAP MODAL */}

      {showMap && (
        <div className="project-modal-overlay gis-map-overlay">

          <div className="project-modal gis-map-modal">

            <div className="modal-header">
              <div>
                <h2>Project Location & Boundary</h2>

                <p>
                  Click the map to select a location or draw a polygon
                  to calculate the project area.
                </p>
              </div>

              <button
                type="button"
                className="modal-close"
                onClick={() => setShowMap(false)}
              >
                <X size={21} />
              </button>
            </div>

            <div className="gis-map-content">

              <Suspense
                fallback={
                  <div className="gis-map-loading">
                    Loading project map...
                  </div>
                }
              >
                <ProjectLocationMap
                  latitude={form.latitude}
                  longitude={form.longitude}
                  onLocationSelect={handleMapLocationSelect}
                  onBoundarySelect={handleBoundarySelect}
                  boundary={projectBoundary}
                  projects={mapProjects}
                />
              </Suspense>

              <div className="coordinates-display map-coordinates">

                <div>
                  <label>Selected Latitude</label>

                  <strong>
                    {form.latitude || "Not selected"}
                  </strong>
                </div>

                <div>
                  <label>Selected Longitude</label>

                  <strong>
                    {form.longitude || "Not selected"}
                  </strong>
                </div>

                <div>
                  <label>Calculated Area</label>

                  <strong>
                    {calculatedArea
                      ? `${calculatedArea.areaHectares.toFixed(
                          4
                        )} ha`
                      : "Not calculated"}
                  </strong>
                </div>

              </div>
            </div>

            <div className="modal-actions">

              <button
                type="button"
                className="secondary-button"
                onClick={() => setShowMap(false)}
              >
                Cancel
              </button>

              <button
                type="button"
                className="primary-button"
                onClick={() => setShowMap(false)}
              >
                <CheckCircle size={17} />
                Confirm Location
              </button>

            </div>

          </div>
        </div>
      )}

      {/* PROJECT DETAILS MODAL */}

      {selectedProject && (
        <div className="project-modal-overlay">

          <div className="project-modal project-details-modal">

            <div className="modal-header">
              <div>
                <h2>Project Details</h2>

                <p>{getDisplayId(selectedProject)}</p>
              </div>

              <button
                type="button"
                className="modal-close"
                onClick={() => setSelectedProject(null)}
              >
                <X size={21} />
              </button>
            </div>

            <div className="project-details">

              <div className="project-details-title">

                <div className="project-details-icon">
                  <Leaf size={26} />
                </div>

                <div>
                  <h3>{selectedProject.name}</h3>

                  <span
                    className={`status-badge ${getStatusClass(
                      selectedProject.status
                    )}`}
                  >
                    {selectedProject.status}
                  </span>
                </div>

              </div>

              <div className="details-grid">

                <div className="detail-item">
                  <label>Location</label>

                  <strong>
                    {selectedProject.location || "N/A"}
                  </strong>
                </div>

                <div className="detail-item">
                  <label>State</label>

                  <strong>
                    {selectedProject.state || "N/A"}
                  </strong>
                </div>

                <div className="detail-item">
                  <label>Ecosystem</label>

                  <strong>
                    {selectedProject.ecosystem || "N/A"}
                  </strong>
                </div>

                <div className="detail-item">
                  <label>Project Area</label>

                  <strong>
                    {selectedProject.area || "N/A"} ha
                  </strong>
                </div>

                <div className="detail-item">
                  <label>Start Date</label>

                  <strong>
                    {selectedProject.startDate || "N/A"}
                  </strong>
                </div>

                <div className="detail-item">
                  <label>Latitude</label>

                  <strong>
                    {selectedProject.latitude || "N/A"}
                  </strong>
                </div>

                <div className="detail-item">
                  <label>Longitude</label>

                  <strong>
                    {selectedProject.longitude || "N/A"}
                  </strong>
                </div>

                <div className="detail-item">
                  <label>Project Boundary</label>

                  <strong>
                    {selectedProject.boundary
                      ? "Saved"
                      : "Not available"}
                  </strong>
                </div>

              </div>

              <div className="detail-description">
                <label>Description</label>

                <p>
                  {selectedProject.description ||
                    "No description provided."}
                </p>
              </div>

            </div>

            <div className="modal-actions">

              <button
                type="button"
                className="secondary-button"
                onClick={() => setSelectedProject(null)}
              >
                Close
              </button>

              <button
                type="button"
                className="primary-button"
                onClick={() => handleEdit(selectedProject)}
              >
                <Pencil size={17} />
                Edit Project
              </button>

            </div>

          </div>
        </div>
      )}

    </div>
  );
}

export default Projects;
