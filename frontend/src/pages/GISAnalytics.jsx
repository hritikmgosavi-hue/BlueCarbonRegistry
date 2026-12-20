
import { MapPin } from "lucide-react";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";

const CHART_COLORS = [
  "#087f5b",
  "#0d9488",
  "#2563eb",
  "#7c3aed",
  "#f59e0b",
  "#e76f51",
  "#64748b",
];

function formatArea(area) {
  return `${Number(area || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  })} ha`;
}

function ChartCard({ title, subtitle, children }) {
  return (
    <div className="gis-analytics-card gis-visual-chart-card">
      <div className="gis-analytics-card-header">
        <div>
          <h3>{title}</h3>
          <p>{subtitle}</p>
        </div>
      </div>

      <div className="gis-chart-container">
        {children}
      </div>
    </div>
  );
}

function EmptyChart() {
  return (
    <div className="gis-analytics-empty">
      No data available for this chart.
    </div>
  );
}

function GISAnalytics({
  projectCount,
  stateAnalytics,
  ecosystemAnalytics,
  statusAnalytics,
  mappingAnalytics,
}) {
  return (
<section className="gis-analytics-section">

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

        <div className="gis-analytics-grid">

          {/* STATE-WISE BAR CHART */}
          <ChartCard
            title="State-wise Project Distribution"
            subtitle="Number of registered projects in each state"
          >
            {stateAnalytics.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={stateAnalytics}
                  margin={{
                    top: 10,
                    right: 15,
                    left: 0,
                    bottom: 45,
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" />

                  <XAxis
                    dataKey="name"
                    angle={-25}
                    textAnchor="end"
                    interval={0}
                    tick={{ fontSize: 11 }}
                  />

                  <YAxis allowDecimals={false} />

                  <Tooltip />

                  <Bar
                    dataKey="value"
                    name="Projects"
                    fill="#087f5b"
                    radius={[5, 5, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart />
            )}
          </ChartCard>

          {/* ECOSYSTEM DOUGHNUT CHART */}
          <ChartCard
            title="Ecosystem-wise Area"
            subtitle="Distribution of registered project area"
          >
            {ecosystemAnalytics.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={ecosystemAnalytics}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="45%"
                    innerRadius={55}
                    outerRadius={95}
                    paddingAngle={3}
                    label={({ name, percent }) =>
                      `${name} ${(percent * 100).toFixed(0)}%`
                    }
                  >
                    {ecosystemAnalytics.map((entry, index) => (
                      <Cell
                        key={entry.name}
                        fill={
                          CHART_COLORS[index % CHART_COLORS.length]
                        }
                      />
                    ))}
                  </Pie>

                  <Tooltip
                    formatter={(value) => formatArea(value)}
                  />

                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart />
            )}
          </ChartCard>

          {/* STATUS PIE CHART */}
          <ChartCard
            title="Project Verification Status"
            subtitle="Projects grouped by their current status"
          >
            {statusAnalytics.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusAnalytics}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="45%"
                    outerRadius={95}
                    label={({ name, percent }) =>
                      `${name} ${(percent * 100).toFixed(0)}%`
                    }
                  >
                    {statusAnalytics.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={entry.color}
                      />
                    ))}
                  </Pie>

                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart />
            )}
          </ChartCard>

          {/* MAPPING COVERAGE BAR CHART */}
          <ChartCard
            title="Mapping Coverage by State"
            subtitle="Comparison of mapped and unmapped projects"
          >
            {mappingAnalytics.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={mappingAnalytics}
                  margin={{
                    top: 10,
                    right: 15,
                    left: 0,
                    bottom: 45,
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" />

                  <XAxis
                    dataKey="name"
                    angle={-25}
                    textAnchor="end"
                    interval={0}
                    tick={{ fontSize: 11 }}
                  />

                  <YAxis allowDecimals={false} />

                  <Tooltip />
                  <Legend />

                  <Bar
                    dataKey="mapped"
                    name="Mapped"
                    stackId="projects"
                    fill="#087f5b"
                  />

                  <Bar
                    dataKey="unmapped"
                    name="Unmapped"
                    stackId="projects"
                    fill="#f59e0b"
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart />
            )}
          </ChartCard>

        </div>

        {/* STATE-WISE MAPPING COVERAGE TABLE */}
        <div className="gis-density-table-card">

          <div className="gis-analytics-card-header">
            <div className="gis-analytics-icon">
              <MapPin size={20} />
            </div>

            <div>
              <h3>State-wise Mapping Coverage</h3>
              <p>
                Registered projects compared with projects having map data
              </p>
            </div>
          </div>

          {mappingAnalytics.length === 0 ? (
            <div className="gis-analytics-empty">
              No state data available.
            </div>
          ) : (
            <div className="gis-density-table-wrap">
              <table className="gis-density-table">

                <thead>
                  <tr>
                    <th>State</th>
                    <th>Total Projects</th>
                    <th>Mapped Projects</th>
                    <th>Mapping Coverage</th>
                  </tr>
                </thead>

                <tbody>
                  {mappingAnalytics.map((item) => {
                    const coverage = item.total > 0
                      ? (item.mapped / item.total) * 100
                      : 0;

                    return (
                      <tr key={item.name}>
                        <td>{item.name}</td>
                        <td>{item.total}</td>
                        <td>{item.mapped}</td>

                        <td>
                          <div className="gis-coverage-cell">
                            <div className="gis-coverage-track">
                              <div
                                className="gis-coverage-fill"
                                style={{
                                  width: `${coverage}%`,
                                }}
                              />
                            </div>

                            <span>
                              {coverage.toFixed(0)}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>

              </table>
            </div>
          )}
        </div>

      </section>
  );
}

export default GISAnalytics;
