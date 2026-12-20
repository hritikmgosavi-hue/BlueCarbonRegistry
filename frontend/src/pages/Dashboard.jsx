
import { useEffect, useState, useCallback } from "react";

import {
  Trees,
  Droplets,
  Leaf,
  Coins,
  ArrowUpRight,
  Activity,
  ShieldCheck,
  Clock,
  Bell,
  RefreshCw,
} from "lucide-react";

import {
  projectAPI,
  monitoringAPI,
  creditsAPI,
  carbonCalculationAPI,
} from "../services/api";

import { useToast } from "../context/useToast";

function Dashboard() {
  const { showToast } = useToast();

  const [projects, setProjects] = useState([]);
  const [monitoringRecords, setMonitoringRecords] = useState([]);
  const [carbonEstimate, setCarbonEstimate] = useState(null);

  const [creditBalance, setCreditBalance] = useState(null);
  const [creditUnit, setCreditUnit] = useState("tCO₂e");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // ==========================================
  // LOAD DASHBOARD DATA
  // ==========================================

  const loadDashboardData = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const [
        projectResult,
        monitoringResult,
        creditResult,
        carbonResult,
      ] = await Promise.allSettled([
        projectAPI.getAll(),
        monitoringAPI.getAll(),
        creditsAPI.getAll(),
        carbonCalculationAPI.getHistory(),
      ]);

      // Projects are required for the dashboard.
      if (projectResult.status === "rejected") {
        throw projectResult.reason;
      }

      // Monitoring records are also required.
      if (monitoringResult.status === "rejected") {
        throw monitoringResult.reason;
      }

      const projectData = projectResult.value;
      const monitoringData = monitoringResult.value;

      const projectList = Array.isArray(projectData)
        ? projectData
        : projectData?.projects || projectData?.results || [];

      const monitoringList = Array.isArray(monitoringData)
        ? monitoringData
        : monitoringData?.monitoring_records ||
          monitoringData?.records ||
          monitoringData?.results ||
          [];

      setProjects(projectList);
      setMonitoringRecords(monitoringList);

      // Carbon calculation history is optional.
      // Display the latest valid estimate without mixing calculation types.
      if (carbonResult.status === "fulfilled") {
        const carbonData = carbonResult.value;

        const carbonRecords = Array.isArray(carbonData)
          ? carbonData
          : carbonData?.calculations || [];

        const validEstimates = carbonRecords
          .map((record) => {
            const type = String(
              record?.calculation_type || ""
            ).toUpperCase().trim();

            const result = record?.result || {};

            let value;
            let title;
            let unit;

            if (
              type === "SOIL_CARBON" ||
              type === "SOIL_CARBON_STOCK"
            ) {
              value = result.total_soil_carbon_stock_mg_co2e;
              title = "Soil Carbon Stock";
              unit = "Mg CO₂e";
            } else if (type === "ABOVEGROUND_BIOMASS") {
              value = result.biomass_co2e_stock_mg;
              title = "Biomass Carbon Stock";
              unit = "Mg CO₂e";
            } else if (type === "ANNUAL_CARBON_CHANGE") {
              value = result.annualized_co2e_change_mg_per_year;
              title = "Annual Carbon Change";
              unit = "Mg CO₂e/year";
            } else {
              return null;
            }

            if (
              value === undefined ||
              value === null ||
              value === "" ||
              typeof value === "boolean"
            ) {
              return null;
            }

            const numericValue = Number(value);

            if (!Number.isFinite(numericValue)) {
              return null;
            }

            return {
              value: numericValue,
              title,
              unit,
              projectName: record.project_name || "",
              createdAt: record.created_at || "",
              recordStatus: record.record_status || "ESTIMATE",
            };
          })
          .filter(Boolean)
          .sort((a, b) => {
            const dateA = new Date(a.createdAt).getTime();
            const dateB = new Date(b.createdAt).getTime();

            if (!Number.isFinite(dateA)) return 1;
            if (!Number.isFinite(dateB)) return -1;

            return dateB - dateA;
          });

        setCarbonEstimate(validEstimates[0] || null);
      } else {
        console.warn(
          "Unable to load carbon calculation history:",
          carbonResult.reason
        );

        setCarbonEstimate(null);
      }

      // Credit data is optional.
      // A credit API failure must not block the dashboard.

      if (creditResult.status === "fulfilled") {
        const creditData = creditResult.value;
        const balance = Number(creditData?.balance);

        if (
          creditData?.balance !== undefined &&
          creditData?.balance !== null &&
          Number.isFinite(balance)
        ) {
          setCreditBalance(balance);
          setCreditUnit(creditData?.unit || "tCO₂e");
        } else {
          setCreditBalance(null);
        }
      } else {
        console.warn(
          "Unable to load carbon credit balance:",
          creditResult.reason
        );

        setCreditBalance(null);
      }
    } catch (err) {
      const message =
        err.message || "Unable to load dashboard data.";

      setError(message);
      showToast(message, "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

useEffect(() => {
let cancelled = false;

Promise.resolve().then(() => {
if (!cancelled) {
loadDashboardData();
}
});

return () => {
cancelled = true;
};
}, [loadDashboardData]);

  // ==========================================
  // PROJECT STATISTICS
  // ==========================================

  const totalProjects = projects.length;

  const totalArea = projects.reduce(
    (total, project) =>
      total + (Number(project.area) || 0),
    0
  );

  const totalMonitoring = monitoringRecords.length;

  const projectsUnderVerification = projects.filter(
    (project) =>
      String(project.status || "").toLowerCase().trim() ===
      "under verification"
  ).length;

  // ==========================================
  // ECOSYSTEM DISTRIBUTION
  // ==========================================

  const ecosystemNames = [
    "Mangrove",
    "Seagrass",
    "Salt Marsh",
  ];

  const ecosystems = ecosystemNames.map((name) => {
    const count = projects.filter(
      (project) =>
        String(project.ecosystem || "").toLowerCase().trim() ===
        name.toLowerCase()
    ).length;

    return {
      name,
      count,
      percentage:
        totalProjects > 0
          ? Math.round((count / totalProjects) * 100)
          : 0,
    };
  });

  // ==========================================
  // RECENT ACTIVITIES
  // ==========================================

  const projectActivities = projects.map((project) => ({
    id: `project-${project.project_id || project._id}`,
    title: "Project Registered",
    description: project.name || "New blue carbon project",
    time: project.created_at,
    icon: Trees,
  }));

  const monitoringActivities = monitoringRecords.map((record) => ({
    id: `monitoring-${record.monitoring_id || record._id}`,
    title: "Monitoring Updated",
    description:
      record.parameter || "Environmental monitoring record",
    time: record.updated_at || record.created_at,
    icon: Activity,
  }));

  const activities = [
    ...projectActivities,
    ...monitoringActivities,
  ]
    .sort(
      (a, b) =>
        new Date(b.time || 0).getTime() -
        new Date(a.time || 0).getTime()
    )
    .slice(0, 5);

  // ==========================================
  // FORMAT ACTIVITY DATE
  // ==========================================

  const formatTime = (date) => {
    if (!date) return "Recently";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
      return "Recently";
    }

    return parsedDate.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };

  // ==========================================
  // FORMAT CREDIT BALANCE
  // ==========================================

  const formattedCreditBalance =
    creditBalance === null
      ? "Unavailable"
      : creditBalance.toLocaleString("en-IN", {
          maximumFractionDigits: 2,
        });

  // ==========================================
  // DASHBOARD STATISTICS
  // ==========================================

  const stats = [
    {
      title: "Total Projects",
      value: loading
        ? "..."
        : totalProjects.toLocaleString("en-IN"),
      description: "Registered blue carbon projects",
      icon: Trees,
    },
    {
      title: "Total Project Area",
      value: loading
        ? "..."
        : `${totalArea.toLocaleString("en-IN", {
            maximumFractionDigits: 2,
          })} ha`,
      description: "Combined area across registered projects",
      icon: Droplets,
    },
    {
      title: carbonEstimate?.title || "Carbon Estimate",
      value: loading
        ? "..."
        : carbonEstimate
          ? `${carbonEstimate.value.toLocaleString("en-IN", {
              maximumFractionDigits: 2,
            })} ${carbonEstimate.unit}`
          : "No estimate",
      description: carbonEstimate
        ? `${carbonEstimate.projectName || "Project"} · Estimate only; not a verified credit`
        : "No saved carbon calculation estimates",
      icon: Leaf,
    },
    {
      title: "My Carbon Credits",
      value: loading
        ? "..."
        : creditBalance === null
          ? "Unavailable"
          : `${formattedCreditBalance} ${creditUnit}`,
      description: "Your available carbon credit balance",
      icon: Coins,
    },
  ];

  // ==========================================
  // TEST NOTIFICATION
  // ==========================================

  const handleTestNotification = () => {
    showToast(
      "Global notification system is working successfully!",
      "success"
    );
  };

  // ==========================================
  // UI
  // ==========================================

  return (
    <div className="dashboard">

      {/* Welcome Section */}
      <section className="welcome-section">
        <div className="welcome-text">
          <h1>Dashboard Overview</h1>

          <p>
            Welcome to your Blue Carbon Registry.
            Monitor projects and environmental activities.
          </p>
        </div>

        <div
          style={{
            display: "flex",
            gap: "10px",
            flexWrap: "wrap",
          }}
        >
          <button
            className="primary-button"
            type="button"
            onClick={() => {
              window.location.href = "/projects";
            }}
          >
            <span>+</span> Register Project
          </button>

          <button
            className="primary-button"
            type="button"
            onClick={handleTestNotification}
          >
            <Bell size={17} />
            Test Notification
          </button>
        </div>
      </section>

      {/* Error Message */}
      {error && (
        <div className="demo-notice">
          <p>{error}</p>

          <button
            type="button"
            onClick={loadDashboardData}
            disabled={loading}
          >
            <RefreshCw size={15} />
            Retry
          </button>
        </div>
      )}

      {/* Statistics Cards */}
      <section className="stats-grid">
        {stats.map((stat) => {
          const Icon = stat.icon;

          return (
            <div
              className="dashboard-stat-card"
              key={stat.title}
            >
              <div className="stat-card-top">
                <div className="stat-card-info">
                  <h3>{stat.title}</h3>
                  <h2>{stat.value}</h2>
                </div>

                <div className="stat-card-icon">
                  <Icon size={23} />
                </div>
              </div>

              <p className="stat-card-description">
                {stat.description}
              </p>
            </div>
          );
        })}
      </section>

      {/* Main Dashboard Sections */}
      <section className="dashboard-grid">

        {/* Ecosystem Distribution */}
        <div className="content-card">
          <div className="card-heading">
            <div>
              <h3>Ecosystem Distribution</h3>
              <p>Distribution of registered projects</p>
            </div>

            <div className="section-icon">
              <Trees size={23} />
            </div>
          </div>

          <div className="ecosystem-list">
            {ecosystems.map((ecosystem) => (
              <div
                className="ecosystem-item"
                key={ecosystem.name}
              >
                <div className="ecosystem-info">
                  <span>
                    {ecosystem.name} ({ecosystem.count})
                  </span>

                  <strong>{ecosystem.percentage}%</strong>
                </div>

                <div className="progress">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${ecosystem.percentage}%`,
                    }}
                  />
                </div>
              </div>
            ))}

            {totalProjects === 0 && !loading && (
              <p>No projects registered yet.</p>
            )}
          </div>
        </div>

        {/* MRV Overview */}
        <div className="content-card">
          <div className="card-heading">
            <div>
              <h3>MRV Overview</h3>
              <p>Monitoring, Reporting & Verification</p>
            </div>

            <div className="section-icon">
              <Activity size={23} />
            </div>
          </div>

          <div className="mrv-stats">

            {/* Monitoring */}
            <div className="mrv-item">
              <div className="mrv-icon monitoring-icon">
                <Activity size={22} />
              </div>

              <div>
                <h4>Monitoring</h4>

                <p>
                  {loading
                    ? "Loading..."
                    : `${totalMonitoring} monitoring records`}
                </p>
              </div>
            </div>

            {/* Reporting */}
            <div className="mrv-item">
              <div className="mrv-icon reporting-icon">
                <Clock size={22} />
              </div>

              <div>
                <h4>Reporting</h4>
                <p>Reports module</p>
              </div>
            </div>

            {/* Verification */}
            <div className="mrv-item">
              <div className="mrv-icon verification-icon">
                <ShieldCheck size={22} />
              </div>

              <div>
                <h4>Verification</h4>

                <p>
                  {loading
                    ? "Loading..."
                    : `${projectsUnderVerification} projects under verification`}
                </p>
              </div>
            </div>

          </div>
        </div>

      </section>

      {/* Recent Activities */}
      <section className="content-card recent-projects">
        <div className="card-heading">
          <div>
            <h3>Recent Activities</h3>
            <p>Latest registry activities</p>
          </div>

          <div className="section-icon">
            <ArrowUpRight size={22} />
          </div>
        </div>

        <div className="activity-list">
          {loading ? (
            <p>Loading recent activities...</p>
          ) : activities.length > 0 ? (
            activities.map((activity) => {
              const Icon = activity.icon;

              return (
                <div
                  className="activity-item"
                  key={activity.id}
                >
                  <div className="activity-icon">
                    <Icon size={20} />
                  </div>

                  <div className="activity-details">
                    <h4>{activity.title}</h4>
                    <p>{activity.description}</p>
                  </div>

                  <span className="activity-time">
                    {formatTime(activity.time)}
                  </span>
                </div>
              );
            })
          ) : (
            <p>No recent activities available.</p>
          )}
        </div>
      </section>

      {/* Data Information */}
      <div className="demo-notice">
        Dashboard statistics, ecosystem distribution, monitoring
        totals, recent activities and personal carbon credit balance
        are connected to backend records.

        Carbon estimates show the latest saved calculation and are not verified credits.
      </div>

    </div>
  );
}

export default Dashboard;
