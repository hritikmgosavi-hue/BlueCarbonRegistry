const STATUS_LABELS = {
  planning: "Pending",
  ongoing: "Active",
  "under verification": "Under Verification",
  verified: "Verified",
  completed: "Completed",
};

const STATUS_COLORS = {
  planning: "#f59e0b",
  ongoing: "#087f5b",
  "under verification": "#2563eb",
  verified: "#7c3aed",
  completed: "#64748b",
};

export function normalizeProjectStatus(status) {
  let value = String(status || "").toLowerCase().trim();

  value = value.replace(/[_-]+/g, " ");

  if (value === "active") return "ongoing";
  if (value === "pending") return "planning";

  return value;
}

export function getProjectStatusLabel(status) {
  const original = String(status || "").trim();

  if (!original) return "Unknown";

  const normalized = normalizeProjectStatus(original);

  return STATUS_LABELS[normalized] || original;
}

export function getProjectStatusColor(status) {
  const normalized = normalizeProjectStatus(status);

  return STATUS_COLORS[normalized] || "#087f5b";
}

export function toBackendProjectStatus(status) {
  const normalized = normalizeProjectStatus(status);

  const backendStatuses = {
    planning: "Planning",
    ongoing: "Ongoing",
    "under verification": "Under Verification",
    verified: "Verified",
    completed: "Completed",
  };

  return backendStatuses[normalized] || String(status || "").trim();
}
