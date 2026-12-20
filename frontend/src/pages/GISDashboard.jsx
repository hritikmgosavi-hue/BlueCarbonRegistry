
import React, {
  Suspense,
  lazy,
  useRef,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polygon,
  useMap,
} from "react-leaflet";

import L from "leaflet";

import {
  Search,
  MapPin,
  Trees,
  CheckCircle,
  Layers,
  RefreshCw,
  AlertCircle,
  LocateFixed,
  Download,

  FileSpreadsheet,
  Copy,
} from "lucide-react";

import { projectAPI } from "../services/api";
import { useToast } from "../context/useToast";
import {
  getProjectStatusColor,
  getProjectStatusLabel,
  normalizeProjectStatus,
} from "../utils/projectStatus";

import "leaflet/dist/leaflet.css";
const GISAnalytics = lazy(() => import("./GISAnalytics"));


// ==================================================
// MAP SETTINGS
// ==================================================

const DEFAULT_CENTER = [20.5937, 78.9629];
const DEFAULT_ZOOM = 5;

function createProjectIcon(status) {
  const color = getProjectStatusColor(status);

  return L.divIcon({
    className: "gis-project-marker",
    html: `
      <div style="
        width: 20px;
        height: 20px;
        background: ${color};
        border: 3px solid white;
        border-radius: 50%;
        box-shadow: 0 2px 8px rgba(0,0,0,0.45);
      "></div>
    `,
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  });
}

// ==================================================
// DATA HELPERS
// ==================================================

function getProjectId(project) {
  return String(
    project.project_id ||
    project._id ||
    project.id ||
    project.name
  );
}

function getCoordinates(project) {
  if (
    project.latitude === null ||
    project.latitude === undefined ||
    project.longitude === null ||
    project.longitude === undefined ||
    project.latitude === "" ||
    project.longitude === ""
  ) {
    return null;
  }

  const latitude = Number(project.latitude);
  const longitude = Number(project.longitude);

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }

  return [latitude, longitude];
}

function getPolygonPositions(boundary) {
  if (
    !boundary ||
    boundary.type !== "Polygon" ||
    !Array.isArray(boundary.coordinates)
  ) {
    return null;
  }

  try {
    return boundary.coordinates.map((ring) => {
      if (!Array.isArray(ring) || ring.length < 4) {
        throw new Error("Invalid polygon ring");
      }

      return ring.map((position) => {
        const longitude = Number(position[0]);
        const latitude = Number(position[1]);

        if (
          !Number.isFinite(latitude) ||
          !Number.isFinite(longitude) ||
          latitude < -90 ||
          latitude > 90 ||
          longitude < -180 ||
          longitude > 180
        ) {
          throw new Error("Invalid polygon coordinates");
        }

        return [latitude, longitude];
      });
    });
  } catch (error) {
    console.error("Invalid project boundary:", error);
    return null;
  }
}

function getProjectArea(project) {
  const area = Number(project.area);

  return Number.isFinite(area) && area > 0 ? area : 0;
}

function getGroupLabel(value) {
  return String(value || "").trim() || "Not specified";
}

function formatArea(area) {
  return `${Number(area || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  })} ha`;
}

// ==================================================
// CSV EXPORT
// ==================================================

function exportProjectsCSV(projects, showToast) {
  try {
    if (!projects || projects.length === 0) {
      showToast("No project data available to export.", "error");
      return;
    }

    const headers = [
      "Project ID",
      "Project Name",
      "Location",
      "State",
      "Ecosystem",
      "Area (hectares)",
      "Status",
      "Latitude",
      "Longitude",
      "Has Boundary",
      "Description",
    ];

    const escapeCSV = (value) => {
      const text = String(value ?? "");
      return `"${text.replace(/"/g, '""')}"`;
    };

    const rows = projects.map((project) => {
      const coordinates = getCoordinates(project);

      return [
        getProjectId(project),
        project.name,
        project.location,
        project.state,
        project.ecosystem,
        getProjectArea(project),
        project.status,
        coordinates?.[0] ?? "",
        coordinates?.[1] ?? "",
        getPolygonPositions(project.boundary) ? "Yes" : "No",
        project.description,
      ];
    });

    const csvContent = [
      headers.map(escapeCSV).join(","),
      ...rows.map((row) => row.map(escapeCSV).join(",")),
    ].join("\r\n");

    const blob = new Blob(
      ["\uFEFF" + csvContent],
      { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `blue-carbon-projects-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setTimeout(() => URL.revokeObjectURL(url), 1000);

    showToast(
      "GIS Dashboard CSV download started successfully!",
      "success"
    );
  } catch (error) {
    console.error("CSV export error:", error);

    showToast(
      "Unable to generate CSV file. Please try again.",
      "error"
    );
  }
}

// ==================================================
// EXCEL EXPORT
// ==================================================

async function exportProjectsExcel(projects, showToast) {
  if (!projects || projects.length === 0) {
    showToast("No project data available to export.", "error");
    return;
  }

  try {
    const { default: ExcelJS } = await import("exceljs");
    const workbook = new ExcelJS.Workbook();

    workbook.creator = "Blue Carbon Registry";
    workbook.created = new Date();

    // PROJECT DETAILS WORKSHEET
    const sheet = workbook.addWorksheet("Projects");

    sheet.columns = [
      { header: "Project ID", key: "id", width: 22 },
      { header: "Project Name", key: "name", width: 28 },
      { header: "Location", key: "location", width: 25 },
      { header: "State", key: "state", width: 20 },
      { header: "Ecosystem", key: "ecosystem", width: 20 },
      { header: "Area (ha)", key: "area", width: 16 },
      { header: "Status", key: "status", width: 22 },
      { header: "Latitude", key: "latitude", width: 16 },
      { header: "Longitude", key: "longitude", width: 16 },
      { header: "Has Boundary", key: "boundary", width: 16 },
      { header: "Description", key: "description", width: 40 },
    ];

    projects.forEach((project) => {
      const coordinates = getCoordinates(project);

      sheet.addRow({
        id: getProjectId(project),
        name: project.name || "",
        location: project.location || "",
        state: project.state || "",
        ecosystem: project.ecosystem || "",
        area: getProjectArea(project),
        status: project.status || "Unknown",
        latitude: coordinates?.[0] ?? "",
        longitude: coordinates?.[1] ?? "",
        boundary: getPolygonPositions(project.boundary) ? "Yes" : "No",
        description: project.description || "",
      });
    });

    sheet.getRow(1).font = {
      bold: true,
      color: { argb: "FFFFFFFF" },
    };

    sheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF087F5B" },
    };

    sheet.views = [{ state: "frozen", ySplit: 1 }];

    sheet.autoFilter = {
      from: "A1",
      to: "K1",
    };

    sheet.eachRow((row, rowNumber) => {
      if (rowNumber > 1) {
        row.alignment = {
          vertical: "middle",
          wrapText: true,
        };
      }
    });

    // GIS ANALYTICS WORKSHEET
    const analytics = workbook.addWorksheet("GIS Analytics");

    analytics.columns = [
      { header: "Metric", key: "metric", width: 32 },
      { header: "Category", key: "category", width: 28 },
      { header: "Value", key: "value", width: 20 },
    ];

    analytics.addRow({
      metric: "Total Projects",
      category: "All",
      value: projects.length,
    });

    analytics.addRow({
      metric: "Mapped Projects",
      category: "All",
      value: projects.filter(
        (p) => getCoordinates(p) || getPolygonPositions(p.boundary)
      ).length,
    });

    analytics.addRow({
      metric: "Total Project Area (ha)",
      category: "All",
      value: projects.reduce(
        (sum, p) => sum + getProjectArea(p),
        0
      ),
    });

    analytics.addRow({
      metric: "Verified Projects",
      category: "All",
      value: projects.filter(
        (p) => normalizeProjectStatus(p.status) === "verified"
      ).length,
    });

    analytics.addRow({});

    // STATE-WISE DISTRIBUTION
    analytics.addRow({
      metric: "State-wise Distribution",
      category: "State",
      value: "Project Count",
    });

    const states = {};

    projects.forEach((p) => {
      const state = getGroupLabel(p.state);
      states[state] = (states[state] || 0) + 1;
    });

    Object.entries(states).forEach(([state, count]) => {
      analytics.addRow({
        metric: "State",
        category: state,
        value: count,
      });
    });

    analytics.addRow({});

    // ECOSYSTEM-WISE AREA
    analytics.addRow({
      metric: "Ecosystem-wise Area",
      category: "Ecosystem",
      value: "Area (ha)",
    });

    const ecosystems = {};

    projects.forEach((p) => {
      const ecosystem = getGroupLabel(p.ecosystem);

      ecosystems[ecosystem] =
        (ecosystems[ecosystem] || 0) + getProjectArea(p);
    });

    Object.entries(ecosystems).forEach(([ecosystem, area]) => {
      analytics.addRow({
        metric: "Ecosystem",
        category: ecosystem,
        value: area,
      });
    });

    analytics.addRow({});

    // STATUS DISTRIBUTION
    analytics.addRow({
      metric: "Status Distribution",
      category: "Status",
      value: "Project Count",
    });

    const statuses = {};

    projects.forEach((p) => {
      const status = getProjectStatusLabel(p.status);

      statuses[status] = (statuses[status] || 0) + 1;
    });

    Object.entries(statuses).forEach(([status, count]) => {
      analytics.addRow({
        metric: "Status",
        category: status,
        value: count,
      });
    });

    analytics.getRow(1).font = {
      bold: true,
      color: { argb: "FFFFFFFF" },
    };

    analytics.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF087F5B" },
    };

    analytics.views = [{ state: "frozen", ySplit: 1 }];

    const buffer = await workbook.xlsx.writeBuffer();

    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `blue-carbon-gis-report-${new Date()
      .toISOString()
      .slice(0, 10)}.xlsx`;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setTimeout(() => URL.revokeObjectURL(url), 1000);

    showToast(
      "GIS Dashboard Excel download started successfully!",
      "success"
    );
  } catch (error) {
    console.error("Excel export error:", error);

    showToast(
      "Unable to generate Excel file. Please try again.",
      "error"
    );
  }
}

// ==================================================
// MAP CONTROLLER
// ==================================================

function MapController({ selectedProject }) {
  const map = useMap();

  useEffect(() => {
    if (!selectedProject) return;

    const coordinates = getCoordinates(selectedProject);
    const polygon = getPolygonPositions(selectedProject.boundary);

    if (polygon && polygon.length > 0) {
      const bounds = L.latLngBounds(polygon[0]);

      if (bounds.isValid()) {
        map.flyToBounds(bounds, {
          padding: [60, 60],
          maxZoom: 15,
          duration: 1,
        });

        return;
      }
    }

    if (coordinates) {
      map.flyTo(coordinates, 14, {
        duration: 1,
      });
    }
  }, [selectedProject, map]);

  return null;
}

// ==================================================
// MAP SIZE FIXER
// ==================================================

function MapSizeFixer() {
  const map = useMap();

  useEffect(() => {
    const resize = () => map.invalidateSize();

    const frame = requestAnimationFrame(resize);
    const timeout = setTimeout(resize, 300);

    let observer;

    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(resize);
      observer.observe(map.getContainer());
    }

    window.addEventListener("resize", resize);

    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
      observer?.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, [map]);

  return null;
}

// ==================================================
// PROJECT POPUP
// ==================================================

function ProjectPopup({ project }) {
  const coordinates = getCoordinates(project);

  return (
    <div style={{ minWidth: "190px", fontSize: "13px" }}>
      <strong style={{ fontSize: "15px" }}>
        {project.name || "Unnamed Project"}
      </strong>

      <hr style={{ margin: "8px 0" }} />

      <p>
        <strong>Location:</strong> {project.location || "N/A"}
      </p>

      <p>
        <strong>State:</strong> {project.state || "N/A"}
      </p>

      <p>
        <strong>Ecosystem:</strong> {project.ecosystem || "N/A"}
      </p>

      <p>
        <strong>Area:</strong> {project.area ?? "N/A"} hectares
      </p>

      <p>
        <strong>Status:</strong>{" "}
        <span
          style={{
            color: getProjectStatusColor(project.status),
            fontWeight: "bold",
          }}
        >
          {getProjectStatusLabel(project.status)}
        </span>
      </p>

      {coordinates && (
        <p>
          <strong>Coordinates:</strong>
          <br />
          {coordinates[0].toFixed(6)}, {coordinates[1].toFixed(6)}
        </p>
      )}

      {project.description && (
        <p>
          <strong>Description:</strong> {project.description}
        </p>
      )}
    </div>
  );
}

// ==================================================
// STAT CARD
// ==================================================

function StatCard({ icon: Icon, title, value, subtitle }) {
  return (
    <div className="gis-stat-card">
      <div className="gis-stat-icon">
        <Icon size={23} />
      </div>

      <div>
        <p>{title}</p>
        <h2>{value}</h2>
        <span>{subtitle}</span>
      </div>
    </div>
  );
}

// ==================================================
function DeferredGISAnalytics({
  projectCount,
  stateAnalytics,
  ecosystemAnalytics,
  statusAnalytics,
  mappingAnalytics,
}) {
  const analyticsRef = useRef(null);
const [isVisible, setIsVisible] = useState(() => typeof IntersectionObserver === "undefined");

  useEffect(() => {
    if (isVisible) return;

    const element = analyticsRef.current;

    if (!element) return;


    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "500px 0px" }
    );

    observer.observe(element);

    return () => observer.disconnect();
  }, [isVisible]);

  return (
    <div ref={analyticsRef}>
      {isVisible ? (
        <Suspense
          fallback={
            <section className="gis-analytics-section">
              <p>Loading GIS analytics...</p>
            </section>
          }
        >
          <GISAnalytics
            projectCount={projectCount}
            stateAnalytics={stateAnalytics}
            ecosystemAnalytics={ecosystemAnalytics}
            statusAnalytics={statusAnalytics}
            mappingAnalytics={mappingAnalytics}
          />
        </Suspense>
      ) : (
        <section
          className="gis-analytics-section"
          aria-label="GIS analytics"
          style={{ minHeight: "440px" }}
        >
          <div className="gis-analytics-heading">
            <div>
              <h2>Advanced GIS Analytics</h2>
              <p>
                Graphical insights from all registered projects.
              </p>
            </div>

            <span className="gis-analytics-count">
              {projectCount} projects analysed
            </span>
          </div>

          <p>GIS analytics will load when this section approaches view.</p>
        </section>
      )}
    </div>
  );
}
// MAIN GIS DASHBOARD
// ==================================================

function GISDashboard() {
  const { showToast } = useToast();

  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [ecosystemFilter, setEcosystemFilter] = useState("All");

  const [selectedProjectId, setSelectedProjectId] = useState(null);
  const [mapLayer, setMapLayer] = useState("street");

  // ==================================================
  // FETCH PROJECTS
  // ==================================================

  const loadProjects = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const response = await projectAPI.getAll();

      const projectList = Array.isArray(response)
        ? response
        : Array.isArray(response?.projects)
          ? response.projects
          : Array.isArray(response?.data)
            ? response.data
            : [];

      setProjects(projectList);
    } catch (err) {
      console.error("GIS Dashboard loading error:", err);
      setError(err.message || "Unable to load projects.");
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

  // ==================================================
  // ECOSYSTEM OPTIONS
  // ==================================================

  const ecosystems = useMemo(() => {
    return [
      ...new Set(
        projects
          .map((project) => project.ecosystem)
          .filter(Boolean)
      ),
    ].sort();
  }, [projects]);

  // ==================================================
  // FILTER PROJECTS
  // ==================================================

  const filteredProjects = useMemo(() => {
    const search = searchTerm.toLowerCase().trim();

    return projects.filter((project) => {
      const matchesSearch =
        !search ||
        String(project.name || "").toLowerCase().includes(search) ||
        String(project.location || "").toLowerCase().includes(search) ||
        String(project.state || "").toLowerCase().includes(search);

      const matchesStatus =
        statusFilter === "All" ||
        normalizeProjectStatus(project.status) === normalizeProjectStatus(statusFilter);

      const matchesEcosystem =
        ecosystemFilter === "All" ||
        project.ecosystem === ecosystemFilter;

      return (
        matchesSearch &&
        matchesStatus &&
        matchesEcosystem
      );
    });
  }, [projects, searchTerm, statusFilter, ecosystemFilter]);

  // ==================================================
  // GENERAL STATISTICS
  // ==================================================

  const mappedProjects = useMemo(() => {
    return projects.filter((project) => (
      getCoordinates(project) !== null ||
      getPolygonPositions(project.boundary) !== null
    ));
  }, [projects]);

  const totalArea = useMemo(() => {
    return projects.reduce(
      (total, project) => total + getProjectArea(project),
      0
    );
  }, [projects]);

  const verifiedProjects = useMemo(() => {
    return projects.filter(
      (project) => normalizeProjectStatus(project.status) === "verified"
    ).length;
  }, [projects]);

  // ==================================================
  // STATE-WISE PROJECT DISTRIBUTION
  // ==================================================

  const stateAnalytics = useMemo(() => {
    const groups = {};

    projects.forEach((project) => {
      const state = getGroupLabel(project.state);
      groups[state] = (groups[state] || 0) + 1;
    });

    return Object.entries(groups)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [projects]);

  // ==================================================
  // ECOSYSTEM-WISE AREA
  // ==================================================

  const ecosystemAnalytics = useMemo(() => {
    const groups = {};

    projects.forEach((project) => {
      const ecosystem = getGroupLabel(project.ecosystem);

      groups[ecosystem] =
        (groups[ecosystem] || 0) + getProjectArea(project);
    });

    return Object.entries(groups)
      .map(([name, value]) => ({ name, value }))
      .filter((item) => item.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [projects]);

  // ==================================================
  // VERIFICATION STATUS
  // ==================================================

  const statusAnalytics = useMemo(() => {
    const groups = {};

    projects.forEach((project) => {
      const status = getProjectStatusLabel(project.status);
      groups[status] = (groups[status] || 0) + 1;
    });

    return Object.entries(groups)
      .map(([name, value]) => ({
        name,
        value,
        color: getProjectStatusColor(name),
      }))
      .sort((a, b) => b.value - a.value);
  }, [projects]);

  // ==================================================
  // MAPPING COVERAGE BY STATE
  // ==================================================

  const mappingAnalytics = useMemo(() => {
    const groups = {};

    projects.forEach((project) => {
      const state = getGroupLabel(project.state);

      if (!groups[state]) {
        groups[state] = {
          total: 0,
          mapped: 0,
          unmapped: 0,
        };
      }

      groups[state].total += 1;

      if (
        getCoordinates(project) ||
        getPolygonPositions(project.boundary)
      ) {
        groups[state].mapped += 1;
      } else {
        groups[state].unmapped += 1;
      }
    });

    return Object.entries(groups)
      .map(([name, values]) => ({
        name,
        ...values,
      }))
      .sort((a, b) => b.total - a.total);
  }, [projects]);

  // ==================================================
  // SELECT PROJECT
  // ==================================================

  const selectedProject = useMemo(() => {
    return filteredProjects.find(
      (project) => getProjectId(project) === selectedProjectId
    ) || null;
  }, [filteredProjects, selectedProjectId]);

  const handleSelectProject = (project) => {
    setSelectedProjectId(getProjectId(project));
  };

  // ==================================================
  // MAP LAYERS
  // ==================================================

  const tileLayerUrl =
    mapLayer === "satellite"
      ? "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
      : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

  const tileAttribution =
    mapLayer === "satellite"
      ? "Tiles &copy; Esri"
      : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

  // ==================================================
  // RENDER
  // ==================================================

  return (
    <div className="gis-dashboard">

      {/* HEADER */}
      <div className="gis-page-header">
        <div>
          <h1>GIS Dashboard</h1>
          <p>
            Geographic Information System – Blue Carbon Project Monitoring
          </p>
        </div>

        <div className="gis-header-actions">
          <button
            className="gis-export-btn"
            onClick={() => exportProjectsCSV(projects, showToast)}
            disabled={!projects.length}
          >
            <Download size={17} />
            Export CSV
          </button>

          <button
            className="gis-export-btn"
            onClick={() => exportProjectsExcel(projects, showToast)}
            disabled={!projects.length}
          >
            <FileSpreadsheet size={17} />
            Export Excel
          </button>

          <button
            className="gis-refresh-btn"
            onClick={loadProjects}
            disabled={loading}
          >
            <RefreshCw size={17} />
            {loading ? "Loading..." : "Refresh"}
          </button>
        </div>
      </div>

      {/* STATISTICS */}
      <div className="gis-stats-grid">
        <StatCard
          icon={Trees}
          title="Total Projects"
          value={projects.length}
          subtitle="Registered projects"
        />

        <StatCard
          icon={MapPin}
          title="Mapped Projects"
          value={mappedProjects.length}
          subtitle="With coordinates or boundaries"
        />

        <StatCard
          icon={Layers}
          title="Total Project Area"
          value={formatArea(totalArea)}
          subtitle="Registered project area"
        />

        <StatCard
          icon={CheckCircle}
          title="Verified Projects"
          value={verifiedProjects}
          subtitle="Successfully verified"
        />
      </div>

      {/* ==================================================
          ADVANCED GIS ANALYTICS
      ================================================== */}

      <DeferredGISAnalytics
        projectCount={projects.length}
        stateAnalytics={stateAnalytics}
        ecosystemAnalytics={ecosystemAnalytics}
        statusAnalytics={statusAnalytics}
        mappingAnalytics={mappingAnalytics}
      />

      {/* ==================================================
          FILTERS
      ================================================== */}

      <div className="gis-filter-panel">

        <div className="gis-search-box">
          <Search size={18} />

          <input
            type="text"
            placeholder="Search project, location or state..."
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
          />
        </div>

        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
        >
          <option value="All">All Statuses</option>
          <option value="Planning">Planning</option>
          <option value="Ongoing">Ongoing / Active</option>
          <option value="Under Verification">Under Verification</option>
          <option value="Verified">Verified</option>
          <option value="Completed">Completed</option>
        </select>

        <select
          value={ecosystemFilter}
          onChange={(event) => setEcosystemFilter(event.target.value)}
        >
          <option value="All">All Ecosystems</option>

          {ecosystems.map((ecosystem) => (
            <option key={ecosystem} value={ecosystem}>
              {ecosystem}
            </option>
          ))}
        </select>

        <button
          className="gis-clear-btn"
          onClick={() => {
            setSearchTerm("");
            setStatusFilter("All");
            setEcosystemFilter("All");
            setSelectedProjectId(null);
          }}
        >
          Clear Filters
        </button>

      </div>

      {/* ERROR */}
      {error && (
        <div className="gis-error">
          <AlertCircle size={19} />
          <span>{error}</span>
        </div>
      )}

      {/* ==================================================
          MAP AND PROJECT LIST
      ================================================== */}

      <div className="gis-content-grid">

        {/* MAP */}
        <div className="gis-map-card">

          <div className="gis-map-header">
            <div>
              <h3>Project Geographic Map</h3>
              <p>
                Showing {filteredProjects.length} of {projects.length} projects
              </p>
            </div>

            <div className="gis-layer-controls">

              <button
                className={mapLayer === "street" ? "active" : ""}
                onClick={() => setMapLayer("street")}
              >
                Street
              </button>

              <button
                className={mapLayer === "satellite" ? "active" : ""}
                onClick={() => setMapLayer("satellite")}
              >
                Satellite
              </button>

            </div>
          </div>

          <div className="gis-map-container">

            <MapContainer
              center={DEFAULT_CENTER}
              zoom={DEFAULT_ZOOM}
              scrollWheelZoom={true}
              style={{
                width: "100%",
                height: "100%",
              }}
            >
              <TileLayer
                key={mapLayer}
                attribution={tileAttribution}
                url={tileLayerUrl}
              />

              <MapSizeFixer />

              <MapController selectedProject={selectedProject} />

              {filteredProjects.map((project) => {
                const coordinates = getCoordinates(project);
                const polygon = getPolygonPositions(project.boundary);

                return (
                  <React.Fragment key={getProjectId(project)}>

                    {polygon && (
                      <Polygon
                        positions={polygon}
                        pathOptions={{
                          color: getProjectStatusColor(project.status),
                          weight: 3,
                          opacity: 0.9,
                          fillColor: getProjectStatusColor(project.status),
                          fillOpacity: 0.2,
                        }}
                        eventHandlers={{
                          click: () => handleSelectProject(project),
                        }}
                      >
                        <Popup>
                          <ProjectPopup project={project} />
                        </Popup>
                      </Polygon>
                    )}

                    {coordinates && (
                      <Marker
                        position={coordinates}
                        icon={createProjectIcon(project.status)}
                        eventHandlers={{
                          click: () => handleSelectProject(project),
                        }}
                      >
                        <Popup>
                          <ProjectPopup project={project} />
                        </Popup>
                      </Marker>
                    )}

                  </React.Fragment>
                );
              })}

            </MapContainer>

            {/* MAP LEGEND */}
            <div className="gis-map-legend">
              <strong>Project Status</strong>

              {[
                ["Ongoing / Active", "#087f5b"],
                ["Planning / Pending", "#f59e0b"],
                ["Under Verification", "#2563eb"],
                ["Verified", "#7c3aed"],
                ["Completed", "#64748b"],
              ].map(([label, color]) => (
                <div key={label}>
                  <span style={{ background: color }} />
                  {label}
                </div>
              ))}
            </div>

          </div>
        </div>

        {/* PROJECT LIST */}
        <div className="gis-project-panel">

          <div className="gis-project-panel-header">
            <div>
              <h3>Project Locations</h3>
              <p>{filteredProjects.length} projects found</p>
            </div>
          </div>

          <div className="gis-project-list">

            {loading ? (
              <div className="gis-empty-state">
                Loading projects...
              </div>
            ) : filteredProjects.length === 0 ? (
              <div className="gis-empty-state">
                <MapPin size={30} />
                <p>No projects found.</p>
              </div>
            ) : (
              filteredProjects.map((project) => {
                const coordinates = getCoordinates(project);

                const hasBoundary =
                  getPolygonPositions(project.boundary) !== null;

                const isSelected =
                  selectedProjectId === getProjectId(project);

                return (
                  <button
                    key={getProjectId(project)}
                    className={`gis-project-item ${
                      isSelected ? "selected" : ""
                    }`}
                    onClick={() => handleSelectProject(project)}
                  >
                    <div
                      className="gis-project-status-dot"
                      style={{
                        background: getProjectStatusColor(project.status),
                      }}
                    />

                    <div className="gis-project-item-content">

                      <strong>
                        {project.name || "Unnamed Project"}
                      </strong>

                      <span>
                        {project.location || "Location unavailable"}
                        {project.state ? `, ${project.state}` : ""}


                        <span
                          className="gis-project-id-copy"
                          role="button"
                          tabIndex={0}
                          title="Copy project ID"
                          aria-label={`Copy project ID ${getProjectId(project)}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            navigator.clipboard.writeText(getProjectId(project))
                              .then(() => showToast("Project ID copied to clipboard.", "success"))
                              .catch(() => showToast("Unable to copy project ID.", "error"));
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              event.stopPropagation();
                              navigator.clipboard.writeText(getProjectId(project))
                                .then(() => showToast("Project ID copied to clipboard.", "success"))
                                .catch(() => showToast("Unable to copy project ID.", "error"));
                            }
                          }}
                        >
                          <small>ID: {getProjectId(project)}</small>
                          <Copy size={13} />
                        </span>  </span>

                      <div className="gis-project-meta">
                        <span>
                          {project.ecosystem || "Unknown ecosystem"}
                        </span>

                        <span>
                          {getProjectStatusLabel(project.status)}
                        </span>
                      </div>

                      <small>
                        {coordinates
                          ? "Location mapped"
                          : hasBoundary
                            ? "Boundary mapped"
                            : "No map coordinates"}
                      </small>

                    </div>

                    <LocateFixed size={18} />
                  </button>
                );
              })
            )}

          </div>
        </div>

      </div>
    </div>
  );
}

export default GISDashboard;
