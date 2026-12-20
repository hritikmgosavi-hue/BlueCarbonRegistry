
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  Calculator,
  Leaf,
  FlaskConical,
  Trees,
  CalendarDays,
  History,
  RefreshCw,
  AlertCircle,
  CheckCircle,
  Info,
  Database,
} from "lucide-react";

import {
  projectAPI,
  carbonCalculationAPI,
} from "../services/api";

import { useToast } from "../context/useToast";

import "./CarbonCalculations.css";

// ==========================================
// CONSTANTS
// ==========================================

const CALCULATION_TYPES = [
  {
    value: "SOIL_CARBON",
    label: "Soil Organic Carbon",
    description:
      "Estimate soil organic carbon stock using measured organic carbon, dry bulk density and soil depth.",
    icon: FlaskConical,
  },
  {
    value: "ABOVEGROUND_BIOMASS",
    label: "Above-ground Biomass",
    description:
      "Estimate above-ground biomass carbon stock using measured dry biomass and carbon fraction.",
    icon: Trees,
  },
  {
    value: "ANNUAL_CARBON_CHANGE",
    label: "Annual Carbon Stock Change",
    description:
      "Estimate annualized carbon stock change using two comparable measurements and their dates.",
    icon: CalendarDays,
  },
];

const DISCLAIMER =
  "These results are measurement-based estimates. They are not independently verified carbon credits and must not be treated as automatically issuable credits.";

// ==========================================
// HELPERS
// ==========================================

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

function getProjectId(project) {
  return (
    project?.project_id ||
    project?.id ||
    project?._id ||
    ""
  );
}

function formatNumber(value, maximumFractionDigits = 4) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return String(value ?? "—");
  }

  return number.toLocaleString("en-IN", {
    maximumFractionDigits,
  });
}

function formatLabel(key) {
  return String(key)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function displayValue(value) {
  if (value === null || value === undefined || value === "") {
    return "—";
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  if (typeof value === "number") {
    return formatNumber(value);
  }

  if (Array.isArray(value)) {
    return value.map(displayValue).join(", ");
  }

  if (typeof value === "object") {
    return JSON.stringify(value);
  }

  return String(value);
}

function extractHistory(response) {
  if (Array.isArray(response)) return response;

  if (Array.isArray(response?.calculations)) {
    return response.calculations;
  }

  if (Array.isArray(response?.results)) {
    return response.results;
  }

  return [];
}

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ==========================================
// INITIAL FORM
// ==========================================

const initialForm = {
  calculation_type: "SOIL_CARBON",

  organic_carbon_percent: "",
  bulk_density_g_cm3: "",
  soil_depth_cm: "",
  soil_area_ha: "",

  dry_biomass_mg: "",
  biomass_area_ha: "",
  carbon_fraction: "",

  initial_carbon_stock: "",
  final_carbon_stock: "",
  initial_date: "",
  final_date: "",
};

// ==========================================
// MAIN COMPONENT
// ==========================================

function CarbonCalculations() {
  const { showToast } = useToast();

  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");

  const [form, setForm] = useState(initialForm);

  const [history, setHistory] = useState([]);
  const [latestCalculation, setLatestCalculation] = useState(null);

  const [expandedHistoryId, setExpandedHistoryId] = useState(null);

  const [loadingProjects, setLoadingProjects] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [calculating, setCalculating] = useState(false);

  // Prevent rapid repeated submissions.
  const submittingRef = useRef(false);

  const [, setError] = useState("");

  // ----------------------------------------
  // SELECTED PROJECT
  // ----------------------------------------

  const selectedProject = useMemo(
    () =>
      projects.find(
        (project) =>
          String(getProjectId(project)) ===
          String(selectedProjectId)
      ) || null,
    [projects, selectedProjectId]
  );

  const ecosystem = selectedProject?.ecosystem || "";

  // ----------------------------------------
  // LOAD PROJECTS
  // ----------------------------------------

  const loadProjects = useCallback(async () => {
    try {
      setLoadingProjects(true);
      setError("");

      const response = await projectAPI.getAll();
      const projectList = extractProjects(response);

      setProjects(projectList);

      setSelectedProjectId((previous) => {
        const stillExists = projectList.some(
          (project) =>
            String(getProjectId(project)) === String(previous)
        );

        return stillExists
          ? previous
          : projectList.length
            ? String(getProjectId(projectList[0]))
            : "";
      });
    } catch (err) {
      console.error("Error loading projects:", err);

      setError(err.message || "Unable to load projects.");

      showToast(
        err.message || "Unable to load projects.",
        "error"
      );
    } finally {
      setLoadingProjects(false);
    }
  }, [showToast]);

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

  // ----------------------------------------
  // LOAD CALCULATION HISTORY
  // ----------------------------------------

  const loadHistory = useCallback(async (projectId = null) => {
    try {
      setLoadingHistory(true);

      const response =
        await carbonCalculationAPI.getHistory(projectId);

      setHistory(extractHistory(response));
    } catch (err) {
      console.error("Error loading calculation history:", err);

      showToast(
        err.message || "Unable to load calculation history.",
        "error"
      );
    } finally {
      setLoadingHistory(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (loadingProjects) return undefined;

    let cancelled = false;

    Promise.resolve().then(() => {
      if (!cancelled) {
        loadHistory(selectedProjectId || null);
        setExpandedHistoryId(null);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [loadingProjects, selectedProjectId, loadHistory]);

  // ----------------------------------------
  // FORM CHANGE
  // ----------------------------------------

  const handleChange = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const handleCalculationTypeChange = (event) => {
    if (submittingRef.current) return;

    setForm({
      ...initialForm,
      calculation_type: event.target.value,
    });

    setLatestCalculation(null);
  };

  // ----------------------------------------
  // PREPARE REQUEST PAYLOAD
  // ----------------------------------------

  const preparePayload = () => {
    if (!selectedProjectId || !selectedProject) {
      throw new Error("Please select a project.");
    }

    const payload = {
      project_id: selectedProjectId,
      ecosystem,
      calculation_type: form.calculation_type,
    };

    // Convert and validate numeric input.
    const toNumber = (value, label) => {
      if (
        value === "" ||
        value === null ||
        value === undefined ||
        (typeof value === "string" && value.trim() === "") ||
        !Number.isFinite(Number(value))
      ) {
        throw new Error(`Enter a valid ${label}.`);
      }

      return Number(value);
    };

    // Values that must be greater than zero.
    const requirePositive = (value, label) => {
      if (value <= 0) {
        throw new Error(
          `${label} must be greater than zero.`
        );
      }
    };

    // Values where zero is scientifically permitted.
    const requireNonNegative = (value, label) => {
      if (value < 0) {
        throw new Error(
          `${label} cannot be negative.`
        );
      }
    };

    // Validate sampled area against registered project area.
    const validateSampleArea = (area) => {
      requirePositive(area, "Sample area");

      const projectArea = Number(selectedProject.area);

      if (
        !Number.isFinite(projectArea) ||
        projectArea <= 0
      ) {
        throw new Error(
          "The selected project has an invalid registered area."
        );
      }

      if (area > projectArea) {
        throw new Error(
          `Sample area cannot exceed the registered project area of ${formatNumber(projectArea)} ha.`
        );
      }
    };

    // --------------------------------------
    // SOIL ORGANIC CARBON
    // --------------------------------------

    if (form.calculation_type === "SOIL_CARBON") {
      payload.organic_carbon_percent = toNumber(
        form.organic_carbon_percent,
        "organic carbon percentage"
      );

      payload.bulk_density_g_cm3 = toNumber(
        form.bulk_density_g_cm3,
        "dry bulk density"
      );

      payload.soil_depth_cm = toNumber(
        form.soil_depth_cm,
        "soil depth"
      );

      payload.area_ha = toNumber(
        form.soil_area_ha,
        "sample area"
      );

      requireNonNegative(
        payload.organic_carbon_percent,
        "Organic carbon percentage"
      );

      if (payload.organic_carbon_percent > 100) {
        throw new Error(
          "Organic carbon percentage cannot exceed 100."
        );
      }

      requirePositive(
        payload.bulk_density_g_cm3,
        "Dry bulk density"
      );

      requirePositive(
        payload.soil_depth_cm,
        "Soil depth"
      );

      validateSampleArea(payload.area_ha);
    }

    // --------------------------------------
    // ABOVE-GROUND BIOMASS
    // --------------------------------------

    if (form.calculation_type === "ABOVEGROUND_BIOMASS") {
      payload.dry_biomass_mg = toNumber(
        form.dry_biomass_mg,
        "dry biomass"
      );

      payload.area_ha = toNumber(
        form.biomass_area_ha,
        "sample area"
      );

      payload.carbon_fraction = toNumber(
        form.carbon_fraction,
        "carbon fraction"
      );

      requireNonNegative(
        payload.dry_biomass_mg,
        "Dry biomass"
      );

      validateSampleArea(payload.area_ha);

      requireNonNegative(
        payload.carbon_fraction,
        "Carbon fraction"
      );

      if (payload.carbon_fraction > 1) {
        throw new Error(
          "Carbon fraction must be between 0 and 1."
        );
      }
    }

    // --------------------------------------
    // ANNUAL CARBON STOCK CHANGE
    // --------------------------------------

    if (form.calculation_type === "ANNUAL_CARBON_CHANGE") {
      payload.initial_carbon_stock = toNumber(
        form.initial_carbon_stock,
        "initial carbon stock"
      );

      payload.final_carbon_stock = toNumber(
        form.final_carbon_stock,
        "final carbon stock"
      );

      requireNonNegative(
        payload.initial_carbon_stock,
        "Initial carbon stock"
      );

      requireNonNegative(
        payload.final_carbon_stock,
        "Final carbon stock"
      );

      if (!form.initial_date || !form.final_date) {
        throw new Error(
          "Please select both measurement dates."
        );
      }

      if (form.final_date <= form.initial_date) {
        throw new Error(
          "Final measurement date must be after initial measurement date."
        );
      }

      payload.initial_date = form.initial_date;
      payload.final_date = form.final_date;
    }

    return payload;
  };

  // ----------------------------------------
  // SUBMIT CALCULATION
  // ----------------------------------------

  const handleSubmit = async (event) => {
    event.preventDefault();

    // Synchronous guard prevents duplicate API requests.
    if (submittingRef.current) return;

    submittingRef.current = true;

    try {
      setCalculating(true);

      const payload = preparePayload();

      const response =
        await carbonCalculationAPI.calculate(payload);

      const calculation = response?.calculation || response;

      setLatestCalculation(calculation);

      showToast(
        response?.message ||
          "Carbon estimate calculated successfully.",
        "success"
      );

      await loadHistory(selectedProjectId);
    } catch (err) {
      console.error("Carbon calculation error:", err);

      showToast(
        err.message || "Unable to calculate carbon estimate.",
        "error"
      );
    } finally {
      submittingRef.current = false;
      setCalculating(false);
    }
  };

  // ----------------------------------------
  // HISTORY DETAILS TOGGLE
  // ----------------------------------------

  const toggleHistoryDetails = (item) => {
    const id = item.calculation_id || item._id;

    if (!id) return;

    setExpandedHistoryId((previous) =>
      previous === id ? null : id
    );
  };

  // ----------------------------------------
  // RESULT DISPLAY
  // ----------------------------------------

  const result = latestCalculation?.result || null;

  const resultEntries = result
    ? Object.entries(result).filter(
        ([key]) =>
          key !== "ecosystem" &&
          key !== "calculation_type"
      )
    : [];

  // ----------------------------------------
  // RENDER
  // ----------------------------------------

  return (
    <div className="carbon-page">

      {/* PAGE HEADER */}
      <div className="page-header carbon-page-header">
        <div>
          <h1>Carbon Calculations</h1>
          <p>
            Estimate carbon stocks and carbon stock changes
            across blue carbon ecosystems.
          </p>
        </div>

        <div className="carbon-header-icon">
          <Calculator size={27} />
        </div>
      </div>

      {/* INFORMATION NOTICE */}
      <div className="carbon-info-banner">
        <Info size={21} />

        <div>
          <strong>Measurement-based carbon estimates</strong>
          <p>{DISCLAIMER}</p>
        </div>
      </div>

      {/* PROJECT SELECTION */}
      <section className="content-card carbon-project-card">
        <div className="carbon-section-heading">
          <div className="carbon-heading-icon">
            <Leaf size={21} />
          </div>

          <div>
            <h2>Select Blue Carbon Project</h2>
            <p>
              Choose a registered project to calculate its
              carbon measurements.
            </p>
          </div>
        </div>

        <div className="carbon-project-grid">

          <div className="form-group">
            <label htmlFor="carbon-project">
              Select Project
            </label>

            <select
              id="carbon-project"
              value={selectedProjectId}
              onChange={(event) => {
                setSelectedProjectId(event.target.value);
                setLatestCalculation(null);
                setExpandedHistoryId(null);
              }}
              disabled={
                loadingProjects ||
                projects.length === 0 ||
                calculating
              }
            >
              <option value="">
                {loadingProjects
                  ? "Loading projects..."
                  : "Select a project"}
              </option>

              {projects.map((project) => {
                const id = getProjectId(project);

                return (
                  <option key={id} value={id}>
                    {project.name || "Unnamed Project"}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="carbon-project-detail">
            <span>Selected Ecosystem</span>
            <strong>
              {selectedProject
                ? selectedProject.ecosystem
                : "—"}
            </strong>
          </div>

          <div className="carbon-project-detail">
            <span>Registered Project Area</span>
            <strong>
              {selectedProject
                ? `${formatNumber(selectedProject.area)} ha`
                : "—"}
            </strong>
          </div>
        </div>

        {!loadingProjects && projects.length === 0 && (
          <div className="carbon-empty-project">
            <AlertCircle size={18} />
            No projects found. Create a project before
            performing carbon calculations.
          </div>
        )}
      </section>

      {/* CALCULATION FORM */}
      <section className="content-card carbon-calculator-card">
        <div className="carbon-section-heading">
          <div className="carbon-heading-icon">
            <Calculator size={21} />
          </div>

          <div>
            <h2>Carbon Estimation Engine</h2>
            <p>
              Select a calculation method and enter measured
              field data.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit}>

          {/* CALCULATION TYPE */}
          <div className="carbon-type-grid">
            {CALCULATION_TYPES.map((item) => {
              const Icon = item.icon;

              const active =
                form.calculation_type === item.value;

              return (
                <button
                  type="button"
                  key={item.value}
                  className={`carbon-type-option ${
                    active ? "active" : ""
                  }`}
                  onClick={() =>
                    handleCalculationTypeChange({
                      target: { value: item.value },
                    })
                  }
                  disabled={!selectedProject || calculating}
                >
                  <Icon size={23} />

                  <strong>{item.label}</strong>

                  <span>{item.description}</span>
                </button>
              );
            })}
          </div>

          {/* SOIL CARBON FORM */}
          {form.calculation_type === "SOIL_CARBON" && (
            <div className="carbon-input-section">
              <h3>Soil Organic Carbon Inputs</h3>

              <div className="carbon-input-grid">

                <div className="form-group">
                  <label htmlFor="organic-carbon">
                    Organic Carbon (%)
                  </label>

                  <input
                    id="organic-carbon"
                    type="number"
                    name="organic_carbon_percent"
                    value={form.organic_carbon_percent}
                    onChange={handleChange}
                    placeholder="e.g. 2.5"
                    min="0"
                    max="100"
                    step="any"
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="bulk-density">
                    Dry Bulk Density (g/cm³)
                  </label>

                  <input
                    id="bulk-density"
                    type="number"
                    name="bulk_density_g_cm3"
                    value={form.bulk_density_g_cm3}
                    onChange={handleChange}
                    placeholder="e.g. 0.8"
                    min="0"
                    step="any"
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="soil-depth">
                    Soil Sampling Depth (cm)
                  </label>

                  <input
                    id="soil-depth"
                    type="number"
                    name="soil_depth_cm"
                    value={form.soil_depth_cm}
                    onChange={handleChange}
                    placeholder="e.g. 30"
                    min="0"
                    step="any"
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="soil-area">
                    Sampled Area (hectares)
                  </label>

                  <input
                    id="soil-area"
                    type="number"
                    name="soil_area_ha"
                    value={form.soil_area_ha}
                    onChange={handleChange}
                    placeholder="e.g. 1"
                    min="0"
                    step="any"
                    required
                  />

                  <small>
                    Must not exceed registered project area.
                  </small>
                </div>

              </div>
            </div>
          )}

          {/* BIOMASS FORM */}
          {form.calculation_type === "ABOVEGROUND_BIOMASS" && (
            <div className="carbon-input-section">
              <h3>Above-ground Biomass Inputs</h3>

              <div className="carbon-input-grid">

                <div className="form-group">
                  <label htmlFor="dry-biomass">
                    Measured Dry Biomass (Mg)
                  </label>

                  <input
                    id="dry-biomass"
                    type="number"
                    name="dry_biomass_mg"
                    value={form.dry_biomass_mg}
                    onChange={handleChange}
                    placeholder="e.g. 100"
                    min="0"
                    step="any"
                    required
                  />

                  <small>
                    Enter dry biomass mass, not fresh biomass.
                  </small>
                </div>

                <div className="form-group">
                  <label htmlFor="biomass-area">
                    Sampled Area (hectares)
                  </label>

                  <input
                    id="biomass-area"
                    type="number"
                    name="biomass_area_ha"
                    value={form.biomass_area_ha}
                    onChange={handleChange}
                    placeholder="e.g. 1"
                    min="0"
                    step="any"
                    required
                  />

                  <small>
                    Must not exceed registered project area.
                  </small>
                </div>

                <div className="form-group">
                  <label htmlFor="carbon-fraction">
                    Carbon Fraction (0–1)
                  </label>

                  <input
                    id="carbon-fraction"
                    type="number"
                    name="carbon_fraction"
                    value={form.carbon_fraction}
                    onChange={handleChange}
                    placeholder="e.g. 0.47"
                    min="0"
                    max="1"
                    step="any"
                    required
                  />

                  <small>
                    Use a documented, ecosystem-appropriate
                    carbon fraction.
                  </small>
                </div>

              </div>
            </div>
          )}

          {/* ANNUAL CHANGE FORM */}
          {form.calculation_type === "ANNUAL_CARBON_CHANGE" && (
            <div className="carbon-input-section">
              <h3>Annual Carbon Stock Change Inputs</h3>

              <p className="carbon-form-note">
                Enter comparable carbon stock measurements
                for the same accounting area and carbon pool.
              </p>

              <div className="carbon-input-grid">

                <div className="form-group">
                  <label htmlFor="initial-stock">
                    Initial Carbon Stock (Mg C)
                  </label>

                  <input
                    id="initial-stock"
                    type="number"
                    name="initial_carbon_stock"
                    value={form.initial_carbon_stock}
                    onChange={handleChange}
                    placeholder="e.g. 100"
                    min="0"
                    step="any"
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="final-stock">
                    Final Carbon Stock (Mg C)
                  </label>

                  <input
                    id="final-stock"
                    type="number"
                    name="final_carbon_stock"
                    value={form.final_carbon_stock}
                    onChange={handleChange}
                    placeholder="e.g. 130"
                    min="0"
                    step="any"
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="initial-date">
                    Initial Measurement Date
                  </label>

                  <input
                    id="initial-date"
                    type="date"
                    name="initial_date"
                    value={form.initial_date}
                    onChange={handleChange}
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="final-date">
                    Final Measurement Date
                  </label>

                  <input
                    id="final-date"
                    type="date"
                    name="final_date"
                    value={form.final_date}
                    onChange={handleChange}
                    min={form.initial_date || undefined}
                    required
                  />
                </div>

              </div>
            </div>
          )}

          {/* SUBMIT */}
          <div className="carbon-submit-row">
            <button
              type="submit"
              className="carbon-submit-button"
              disabled={
                calculating ||
                !selectedProject ||
                loadingProjects
              }
            >
              {calculating ? (
                <>
                  <RefreshCw size={18} className="carbon-spin" />
                  Calculating...
                </>
              ) : (
                <>
                  <Calculator size={18} />
                  Calculate Carbon Estimate
                </>
              )}
            </button>
          </div>
        </form>
      </section>

      {/* CALCULATION RESULT */}
      {latestCalculation && (
        <section className="content-card carbon-result-card">
          <div className="carbon-result-heading">
            <div>
              <span className="carbon-result-eyebrow">
                <CheckCircle size={16} />
                CALCULATION COMPLETED
              </span>

              <h2>Carbon Calculation Result</h2>

              <p>
                {latestCalculation.project_name ||
                  selectedProject?.name}
              </p>
            </div>

            <span className="carbon-estimate-badge">
              ESTIMATE
            </span>
          </div>

          {resultEntries.length > 0 ? (
            <div className="carbon-result-grid">
              {resultEntries.map(([key, value]) => (
                <div className="carbon-result-item" key={key}>
                  <span>{formatLabel(key)}</span>
                  <strong>{displayValue(value)}</strong>
                </div>
              ))}
            </div>
          ) : (
            <p>No result fields were returned by the backend.</p>
          )}

          <div className="carbon-result-disclaimer">
            <Info size={18} />
            {DISCLAIMER}
          </div>
        </section>
      )}

      {/* ========================================
          CALCULATION HISTORY
      ======================================== */}

      <section className="content-card carbon-history-card">

        <div className="carbon-history-heading">
          <div className="carbon-section-heading">
            <div className="carbon-heading-icon">
              <History size={21} />
            </div>

            <div>
              <h2>Calculation History</h2>
              <p>
                Saved carbon estimates for the selected project.
              </p>
            </div>
          </div>

          <button
            type="button"
            className="carbon-refresh-button"
            onClick={() => loadHistory(selectedProjectId || null)}
            disabled={loadingHistory}
          >
            <RefreshCw
              size={16}
              className={loadingHistory ? "carbon-spin" : ""}
            />
            Refresh
          </button>
        </div>

        {loadingHistory ? (
          <div className="carbon-history-loading">
            <RefreshCw size={22} className="carbon-spin" />
            Loading calculation history...
          </div>
        ) : history.length === 0 ? (
          <div className="carbon-history-empty">
            <Database size={30} />
            <strong>No calculations found</strong>
            <span>
              Your saved calculations will appear here.
            </span>
          </div>
        ) : (
          <div className="carbon-history-table-wrapper">

            <table className="carbon-history-table">

              <thead>
                <tr>
                  <th>Project</th>
                  <th>Ecosystem</th>
                  <th>Calculation Type</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th>Details</th>
                </tr>
              </thead>

              <tbody>
                {history.map((item, index) => {
                  const historyId =
                    item.calculation_id ||
                    item._id ||
                    `${item.project_id}-${index}`;

                  const isExpanded =
                    expandedHistoryId === historyId;

                  return (
                    <Fragment key={historyId}>
                      {/* MAIN HISTORY ROW */}
                      <tr>

                        <td>
                          {item.project_name || "—"}
                        </td>

                        <td>
                          {item.ecosystem || "—"}
                        </td>

                        <td>
                          {formatLabel(
                            item.calculation_type || "—"
                          )}
                        </td>

                        <td>
                          {formatDate(item.created_at)}
                        </td>

                        <td>
                          <span className="carbon-history-status">
                            {item.record_status || "ESTIMATE"}
                          </span>
                        </td>

                        <td>
                          <button
                            type="button"
                            className="carbon-history-details-button"
                            onClick={() =>
                              toggleHistoryDetails(item)
                            }
                          >
                            {isExpanded
                              ? "Hide Details"
                              : "View Details"}
                          </button>
                        </td>

                      </tr>

                      {/* EXPANDED HISTORY DETAILS */}
                      {isExpanded && (
                        <tr className="carbon-history-expanded-row">
                          <td colSpan={6}>

                            <div className="carbon-history-expanded">

                              {/* INPUT PARAMETERS */}
                              <div className="carbon-history-detail-section">

                                <h3>
                                  <FlaskConical size={18} />
                                  Calculation Inputs
                                </h3>

                                {item.inputs &&
                                Object.keys(item.inputs).length > 0 ? (
                                  <div className="carbon-history-detail-grid">

                                    {Object.entries(item.inputs).map(
                                      ([key, value]) => (
                                        <div key={key}>
                                          <span>
                                            {formatLabel(key)}
                                          </span>

                                          <strong>
                                            {displayValue(value)}
                                          </strong>
                                        </div>
                                      )
                                    )}

                                  </div>
                                ) : (
                                  <p>
                                    No input parameters available.
                                  </p>
                                )}

                              </div>

                              {/* CALCULATED RESULTS */}
                              <div className="carbon-history-detail-section">

                                <h3>
                                  <Calculator size={18} />
                                  Calculated Results
                                </h3>

                                {item.result &&
                                Object.keys(item.result).length > 0 ? (
                                  <div className="carbon-history-detail-grid">

                                    {Object.entries(item.result).map(
                                      ([key, value]) => (
                                        <div key={key}>
                                          <span>
                                            {formatLabel(key)}
                                          </span>

                                          <strong>
                                            {displayValue(value)}
                                          </strong>
                                        </div>
                                      )
                                    )}

                                  </div>
                                ) : (
                                  <p>
                                    No calculated results available.
                                  </p>
                                )}

                              </div>

                              {/* RECORD INFORMATION */}
                              <div className="carbon-history-detail-section">

                                <h3>
                                  <Database size={18} />
                                  Record Information
                                </h3>

                                <div className="carbon-history-detail-grid">

                                  <div>
                                    <span>Calculation ID</span>
                                    <strong>
                                      {item.calculation_id ||
                                        item._id ||
                                        "—"}
                                    </strong>
                                  </div>

                                  <div>
                                    <span>Created By</span>
                                    <strong>
                                      {item.created_by_username || "—"}
                                    </strong>
                                  </div>

                                  <div>
                                    <span>Created At</span>
                                    <strong>
                                      {formatDateTime(item.created_at)}
                                    </strong>
                                  </div>

                                  <div>
                                    <span>Updated At</span>
                                    <strong>
                                      {formatDateTime(item.updated_at)}
                                    </strong>
                                  </div>

                                  <div>
                                    <span>Record Status</span>
                                    <strong>
                                      {item.record_status || "ESTIMATE"}
                                    </strong>
                                  </div>

                                  <div>
                                    <span>Verified Carbon Credit</span>
                                    <strong>
                                      {item.is_verified_carbon_credit
                                        ? "Yes"
                                        : "No"}
                                    </strong>
                                  </div>

                                </div>

                              </div>

                              {/* DISCLAIMER */}
                              <div className="carbon-history-detail-disclaimer">
                                <Info size={17} />
                                This record represents a measurement-based
                                estimate, not a verified carbon credit.
                              </div>

                            </div>

                          </td>
                        </tr>
                      )}

                    </Fragment>
                  );
                })}
              </tbody>

            </table>

          </div>
        )}

        <p className="carbon-history-limit">
          Showing up to 100 saved calculations.
        </p>

      </section>

      {/* SCIENTIFIC DISCLAIMER */}
      <div className="carbon-scientific-note">
        <AlertCircle size={20} />

        <div>
          <strong>Important scientific note</strong>

          <p>
            Soil carbon stock is not the same as annual
            sequestration. Annual stock change requires
            comparable measurements from different dates.
            Canopy cover and vegetation coverage alone cannot
            establish carbon stock or carbon removal.
          </p>
        </div>
      </div>

    </div>
  );
}

export default CarbonCalculations;
