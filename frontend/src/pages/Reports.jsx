
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  FileText,
  Download,
  Printer,
  Trees,
  Activity,
  Droplets,
  Leaf,
  Filter,
  RefreshCw,
  BarChart3,
} from "lucide-react";

import { projectAPI, monitoringAPI } from "../services/api";
import { useToast } from "../context/useToast";
import { getProjectStatusLabel } from "../utils/projectStatus";

function Reports() {
  const { showToast } = useToast();

  const [projects, setProjects] = useState([]);
  const [monitoringRecords, setMonitoringRecords] = useState([]);
  const [loading, setLoading] = useState(true);

  const [selectedProject, setSelectedProject] = useState("all");
  const [selectedEcosystem, setSelectedEcosystem] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // ==========================================
  // LOAD REPORT DATA
  // ==========================================

const loadReports = useCallback(async () => {
try {
setLoading(true);

const [projectData, monitoringData] = await Promise.all([
projectAPI.getAll(),
monitoringAPI.getAll(),
]);

setProjects(Array.isArray(projectData) ? projectData : []);
setMonitoringRecords(
Array.isArray(monitoringData) ? monitoringData : []
);
} catch (err) {
console.error("Reports loading error:", err);

showToast(
err.message || "Unable to load reports. Please try again.",
"error"
);
} finally {
setLoading(false);
}
}, [showToast]);

useEffect(() => {
let cancelled = false;

Promise.resolve().then(() => {
if (!cancelled) {
loadReports();
}
});

return () => {
cancelled = true;
};
}, [loadReports]);

  // ==========================================
  // FILTER PROJECTS
  // ==========================================

  const filteredProjects = useMemo(() => {
    return projects.filter((project) => {
      const projectMatch =
        selectedProject === "all" ||
        String(project.project_id) === selectedProject;

      const ecosystemMatch =
        selectedEcosystem === "all" ||
        String(project.ecosystem || "").toLowerCase() ===
          selectedEcosystem.toLowerCase();

      return projectMatch && ecosystemMatch;
    });
  }, [projects, selectedProject, selectedEcosystem]);

  // ==========================================
  // FILTER MONITORING RECORDS
  // ==========================================

  const filteredMonitoring = useMemo(() => {
    const allowedProjectIds = new Set(
      filteredProjects.map((project) => String(project.project_id))
    );

    return monitoringRecords.filter((record) => {
      const projectMatch = allowedProjectIds.has(
        String(record.project_id)
      );

      const recordDate = String(
        record.monitoring_date || ""
      ).slice(0, 10);

      const startMatch = !startDate || recordDate >= startDate;
      const endMatch = !endDate || recordDate <= endDate;

      return projectMatch && startMatch && endMatch;
    });
  }, [monitoringRecords, filteredProjects, startDate, endDate]);

  // ==========================================
  // PROJECT STATISTICS
  // ==========================================

  const totalProjects = filteredProjects.length;

  const totalArea = filteredProjects.reduce(
    (sum, project) => sum + (Number(project.area) || 0),
    0
  );

  const totalMonitoring = filteredMonitoring.length;

  const projectStatuses = useMemo(() => {
    const counts = {};

    filteredProjects.forEach((project) => {
      const status = project.status ? getProjectStatusLabel(project.status) : "Unspecified";
      counts[status] = (counts[status] || 0) + 1;
    });

    return Object.entries(counts);
  }, [filteredProjects]);

  const ecosystemStats = useMemo(() => {
    const counts = {};

    filteredProjects.forEach((project) => {
      const ecosystem = project.ecosystem || "Unspecified";
      counts[ecosystem] = (counts[ecosystem] || 0) + 1;
    });

    return Object.entries(counts);
  }, [filteredProjects]);

  // ==========================================
  // MONITORING STATISTICS
  // ==========================================

  const monitoringStats = useMemo(() => {
    const groups = new Map();

    filteredMonitoring.forEach((record) => {
      const parameter = record.parameter || "Unspecified";
      const unit = String(record.unit || "").trim();
      const groupKey = `${parameter}::${unit}`;

      if (!groups.has(groupKey)) {
        groups.set(groupKey, {
          parameter,
          unit,
          count: 0,
          total: 0,
          validValueCount: 0,
        });
      }

      const group = groups.get(groupKey);
      group.count += 1;

      const value = Number(record.value);

      if (
        record.value !== null &&
        record.value !== undefined &&
        record.value !== "" &&
        Number.isFinite(value)
      ) {
        group.total += value;
        group.validValueCount += 1;
      }
    });

    return Array.from(groups.values());
  }, [filteredMonitoring]);

  // ==========================================
  // EXCEL EXPORT FUNCTION
  // ==========================================

  const exportExcel = async ({
    filename,
    sheetName,
    title,
    headers,
    rows,
    numericColumns = [],
  }) => {
    if (!rows || rows.length === 0) {
      showToast("No data available to export.", "error");
      return;
    }

    try {
      const { default: ExcelJS } = await import("exceljs");
      const workbook = new ExcelJS.Workbook();

      workbook.creator = "Blue Carbon Registry";
      workbook.subject = title;
      workbook.title = title;
      workbook.created = new Date();

      const worksheet = workbook.addWorksheet(sheetName, {
        views: [
          {
            state: "frozen",
            ySplit: 1,
          },
        ],
        properties: {
          defaultRowHeight: 22,
        },
      });

      worksheet.columns = headers.map((header, index) => ({
        header,
        key: `column${index}`,
      }));

      rows.forEach((row) => {
        const rowObject = {};

        headers.forEach((header, index) => {
          rowObject[`column${index}`] = row[index] ?? "";
        });

        worksheet.addRow(rowObject);
      });

      // HEADER FORMATTING

      const headerRow = worksheet.getRow(1);

      headerRow.height = 32;

      headerRow.eachCell((cell) => {
        cell.font = {
          name: "Arial",
          size: 11,
          bold: true,
          color: { argb: "FFFFFFFF" },
        };

        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FF176B4A" },
        };

        cell.alignment = {
          horizontal: "center",
          vertical: "middle",
          wrapText: true,
        };

        cell.border = {
          top: { style: "thin", color: { argb: "FF125239" } },
          bottom: { style: "medium", color: { argb: "FF125239" } },
          left: { style: "thin", color: { argb: "FFDCEBE1" } },
          right: { style: "thin", color: { argb: "FFDCEBE1" } },
        };
      });

      // DATA FORMATTING

      worksheet.eachRow((row, rowNumber) => {
        if (rowNumber === 1) return;

        row.height = 25;

        row.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
          const isNumeric = numericColumns.includes(columnNumber - 1);

          cell.font = {
            name: "Arial",
            size: 10,
            color: { argb: "FF294C3B" },
          };

          cell.alignment = {
            horizontal: isNumeric ? "right" : "left",
            vertical: "middle",
            wrapText: true,
          };

          cell.border = {
            bottom: {
              style: "thin",
              color: { argb: "FFE5EEE8" },
            },
          };

          if (rowNumber % 2 === 0) {
            cell.fill = {
              type: "pattern",
              pattern: "solid",
              fgColor: { argb: "FFF2F8F4" },
            };
          }
        });
      });

      // AUTOMATIC COLUMN WIDTH

      worksheet.columns.forEach((column, columnIndex) => {
        let maxLength = String(headers[columnIndex] || "").length;

        column.eachCell({ includeEmpty: true }, (cell, rowNumber) => {
          if (rowNumber === 1) return;

          const value = cell.value;

          const cellLength =
            value === null || value === undefined
              ? 0
              : String(value).length;

          maxLength = Math.max(maxLength, cellLength);
        });

        column.width = Math.min(
          Math.max(maxLength + 4, 14),
          45
        );
      });

      // FILTERS AND PRINT SETTINGS

      const lastColumn = worksheet.columnCount;
      const lastRow = worksheet.rowCount;

      worksheet.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: lastRow, column: lastColumn },
      };

      worksheet.pageSetup = {
        orientation: "landscape",
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        paperSize: 9,
        margins: {
          left: 0.25,
          right: 0.25,
          top: 0.5,
          bottom: 0.5,
          header: 0.2,
          footer: 0.2,
        },
      };

      // GENERATE XLSX FILE

      const buffer = await workbook.xlsx.writeBuffer();

      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = filename;

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      window.setTimeout(() => {
        window.URL.revokeObjectURL(url);
      }, 1500);

      showToast(
        `${title} Excel file downloaded successfully.`,
        "success"
      );
    } catch (error) {
      console.error("Excel export error:", error);

      showToast(
        "Unable to generate Excel report. Please try again.",
        "error"
      );
    }
  };

  // ==========================================
  // EXPORT PROJECT REPORT
  // ==========================================

  const exportProjectReport = async () => {
    const rows = filteredProjects.map((project) => [
      project.project_id ?? "",
      project.name ?? "",
      project.location ?? "",
      project.state ?? "",
      project.ecosystem ?? "",
      Number(project.area) || 0,
      project.status ? getProjectStatusLabel(project.status) : "",
      project.start_date ?? "",
    ]);

    await exportExcel({
      filename: "Blue_Carbon_Project_Report.xlsx",
      sheetName: "Project Report",
      title: "Blue Carbon Project Report",
      headers: [
        "Project ID",
        "Project Name",
        "Location",
        "State",
        "Ecosystem",
        "Area (ha)",
        "Status",
        "Start Date",
      ],
      rows,
      numericColumns: [5],
    });
  };

  // ==========================================
  // EXPORT MONITORING REPORT
  // ==========================================

  const exportMonitoringReport = async () => {
    const projectNames = Object.fromEntries(
      projects.map((project) => [
        String(project.project_id),
        project.name,
      ])
    );

    const rows = filteredMonitoring.map((record) => [
      record.monitoring_id ?? "",
      projectNames[String(record.project_id)] || "Unknown Project",
      record.monitoring_date ?? "",
      record.parameter ?? "",
      record.value ?? "",
      record.unit ?? "",
      record.method ?? "",
      record.notes ?? "",
    ]);

    await exportExcel({
      filename: "Blue_Carbon_Monitoring_Report.xlsx",
      sheetName: "Monitoring Report",
      title: "Blue Carbon Monitoring Report",
      headers: [
        "Monitoring ID",
        "Project Name",
        "Monitoring Date",
        "Parameter",
        "Value",
        "Unit",
        "Method",
        "Notes",
      ],
      rows,
      numericColumns: [4],
    });
  };

  // ==========================================
  // PRINT / PDF
  // ==========================================

  const handlePrintPDF = () => {
    showToast(
      "Print dialog opened. Select 'Save as PDF' to save your report.",
      "info"
    );

    // Allow the toast to render before opening the browser print dialog.
    window.setTimeout(() => {
      window.print();
    }, 300);
  };

  // ==========================================
  // RESET FILTERS
  // ==========================================

  const resetFilters = () => {
    setSelectedProject("all");
    setSelectedEcosystem("all");
    setStartDate("");
    setEndDate("");
  };

  // ==========================================
  // UI
  // ==========================================

  return (
    <div className="page-container reports-page">
      {/* Page Header */}
      <div className="reports-header">
        <div>
          <h2>Reports & Analytics</h2>
          <p>
            View blue carbon project reports, monitoring summaries,
            and registry analytics.
          </p>
        </div>

        <div className="reports-actions">
          <button
            className="secondary-button"
            type="button"
            onClick={loadReports}
            disabled={loading}
          >
            <RefreshCw size={17} />
            Refresh
          </button>

          <button
            className="primary-button"
            type="button"
            onClick={handlePrintPDF}
          >
            <Printer size={17} />
            Print / PDF
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="content-card reports-filter-card">
        <div className="card-heading">
          <div>
            <h3>
              <Filter size={18} /> Report Filters
            </h3>
            <p>Project and ecosystem filters apply to project summaries; date filters apply to monitoring records.</p>
          </div>

          <button
            className="secondary-button"
            type="button"
            onClick={resetFilters}
          >
            Reset Filters
          </button>
        </div>

        <div className="reports-filter-grid">
          <div className="form-group">
            <label>Project</label>

            <select
              value={selectedProject}
              onChange={(e) => setSelectedProject(e.target.value)}
            >
              <option value="all">All Projects</option>

              {projects.map((project, index) => (
                <option
                  key={project.project_id || index}
                  value={String(project.project_id)}
                >
                  {project.name || "Unnamed Project"}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label>Ecosystem</label>

            <select
              value={selectedEcosystem}
              onChange={(e) => setSelectedEcosystem(e.target.value)}
            >
              <option value="all">All Ecosystems</option>

              {[...new Set(
                projects
                  .map((project) => project.ecosystem)
                  .filter(Boolean)
              )].map((ecosystem) => (
                <option key={ecosystem} value={ecosystem}>
                  {ecosystem}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label>From Date</label>

            <input
              type="date"
              value={startDate}
              max={endDate || undefined}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label>To Date</label>

            <input
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Summary Cards */}
      <section className="stats-grid reports-stats-grid">
        <div className="dashboard-stat-card">
          <div className="stat-card-top">
            <div className="stat-card-info">
              <h3>Total Projects</h3>
              <h2>{loading ? "..." : totalProjects}</h2>
            </div>

            <div className="stat-card-icon">
              <Trees size={23} />
            </div>
          </div>

          <p className="stat-card-description">
            Projects matching selected filters
          </p>
        </div>

        <div className="dashboard-stat-card">
          <div className="stat-card-top">
            <div className="stat-card-info">
              <h3>Total Area</h3>
              <h2>
                {loading
                  ? "..."
                  : `${totalArea.toLocaleString("en-IN", {
                      maximumFractionDigits: 2,
                    })} ha`}
              </h2>
            </div>

            <div className="stat-card-icon">
              <Droplets size={23} />
            </div>
          </div>

          <p className="stat-card-description">
            Combined area of filtered projects
          </p>
        </div>

        <div className="dashboard-stat-card">
          <div className="stat-card-top">
            <div className="stat-card-info">
              <h3>Monitoring Records</h3>
              <h2>{loading ? "..." : totalMonitoring}</h2>
            </div>

            <div className="stat-card-icon">
              <Activity size={23} />
            </div>
          </div>

          <p className="stat-card-description">
            Records matching project and date filters
          </p>
        </div>

        <div className="dashboard-stat-card">
          <div className="stat-card-top">
            <div className="stat-card-info">
              <h3>Carbon Assessment</h3>
              <h2>N/A</h2>
            </div>

            <div className="stat-card-icon">
              <Leaf size={23} />
            </div>
          </div>

          <p className="stat-card-description">
            Measurement-based estimates are available in Carbon Calculations; they are not aggregated here.
          </p>
        </div>
      </section>

      {/* Analytics Sections */}
      <section className="dashboard-grid reports-analytics-grid">
        {/* Project Status */}
        <div className="content-card">
          <div className="card-heading">
            <div>
              <h3>
                <BarChart3 size={18} /> Project Status
              </h3>
              <p>Distribution by project status</p>
            </div>
          </div>

          <div className="report-data-list">
            {projectStatuses.length > 0 ? (
              projectStatuses.map(([status, count]) => (
                <div className="report-data-item" key={status}>
                  <span>{status}</span>
                  <strong>{count}</strong>
                </div>
              ))
            ) : (
              <p>No project data available.</p>
            )}
          </div>
        </div>

        {/* Ecosystem Distribution */}
        <div className="content-card">
          <div className="card-heading">
            <div>
              <h3>
                <Trees size={18} /> Ecosystem Distribution
              </h3>
              <p>Projects grouped by ecosystem</p>
            </div>
          </div>

          <div className="report-data-list">
            {ecosystemStats.length > 0 ? (
              ecosystemStats.map(([ecosystem, count]) => {
                const percentage =
                  totalProjects > 0
                    ? Math.round((count / totalProjects) * 100)
                    : 0;

                return (
                  <div className="report-ecosystem-item" key={ecosystem}>
                    <div className="report-data-item">
                      <span>{ecosystem}</span>
                      <strong>
                        {percentage}% ({count})
                      </strong>
                    </div>

                    <div className="progress">
                      <div
                        className="progress-fill"
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                  </div>
                );
              })
            ) : (
              <p>No ecosystem data available.</p>
            )}
          </div>
        </div>
      </section>

      {/* Monitoring Summary */}
      <div className="content-card reports-table-card">
        <div className="card-heading">
          <div>
            <h3>
              <Activity size={18} /> Monitoring Summary
            </h3>
            <p>
              Environmental monitoring parameter analysis,
              separated by measurement unit
            </p>
          </div>

          <button
            className="secondary-button"
            type="button"
            onClick={exportMonitoringReport}
            disabled={loading || filteredMonitoring.length === 0}
          >
            <Download size={17} />
            Export Excel
          </button>
        </div>

        <div className="table-responsive">
          <table className="reports-table">
            <thead>
              <tr>
                <th>Parameter</th>
                <th>Records</th>
                <th>Total Value</th>
                <th>Unit</th>
              </tr>
            </thead>

            <tbody>
              {monitoringStats.length > 0 ? (
                monitoringStats.map((data) => (
                  <tr key={`${data.parameter}::${data.unit}`}>
                    <td>{data.parameter}</td>
                    <td>{data.count}</td>
                    <td>
                      {data.validValueCount > 0
                        ? data.total.toLocaleString("en-IN", {
                            maximumFractionDigits: 2,
                          })
                        : "-"}
                    </td>
                    <td>{data.unit || "-"}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="4">
                    {loading
                      ? "Loading monitoring data..."
                      : "No monitoring records available."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Project Report */}
      <div className="content-card reports-table-card">
        <div className="card-heading">
          <div>
            <h3>
              <FileText size={18} /> Project Report
            </h3>
            <p>Registered blue carbon projects</p>
          </div>

          <button
            className="secondary-button"
            type="button"
            onClick={exportProjectReport}
            disabled={loading || filteredProjects.length === 0}
          >
            <Download size={17} />
            Export Excel
          </button>
        </div>

        <div className="table-responsive">
          <table className="reports-table">
            <thead>
              <tr>
                <th>Project Name</th>
                <th>Location</th>
                <th>Ecosystem</th>
                <th>Area (ha)</th>
                <th>Status</th>
              </tr>
            </thead>

            <tbody>
              {filteredProjects.length > 0 ? (
                filteredProjects.map((project, index) => (
                  <tr key={project.project_id || index}>
                    <td>{project.name}</td>
                    <td>{project.location}</td>
                    <td>{project.ecosystem}</td>
                    <td>{Number(project.area) || 0}</td>
                    <td>{project.status ? getProjectStatusLabel(project.status) : "N/A"}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="5">
                    {loading
                      ? "Loading project data..."
                      : "No projects available."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Information Notice */}
      <div className="demo-notice">
        Reports use actual project and monitoring records.
        Carbon estimates are available in Carbon Calculations but are not
        aggregated into these reports or treated as verified credits. Excel exports contain the filtered records.
      </div>
    </div>
  );
}

export default Reports;
