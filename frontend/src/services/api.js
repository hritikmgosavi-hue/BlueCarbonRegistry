const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV
    ? "http://127.0.0.1:8000/api"
    : "https://bluecarbonregistry.onrender.com/api")
).replace(/\/+$/, "");

// ==========================================
// JWT TOKEN MANAGEMENT
// ==========================================

const TOKEN_KEYS = {
  access: "access_token",
  refresh: "refresh_token",
};

const tokenStorage = {
  getAccess: () => localStorage.getItem(TOKEN_KEYS.access),
  getRefresh: () => localStorage.getItem(TOKEN_KEYS.refresh),

  save: (tokens) => {
    if (tokens?.access) {
      localStorage.setItem(TOKEN_KEYS.access, tokens.access);
    }

    if (tokens?.refresh) {
      localStorage.setItem(TOKEN_KEYS.refresh, tokens.refresh);
    }
  },

  clear: () => {
    localStorage.removeItem(TOKEN_KEYS.access);
    localStorage.removeItem(TOKEN_KEYS.refresh);
  },
};

// ==========================================
// CUSTOM API ERROR
// ==========================================

export class ApiError extends Error {
  constructor(message, statusCode = 500, data = null) {
    super(message);

    this.name = "ApiError";
    this.status = statusCode;
    this.statusCode = statusCode;
    this.data = data;
  }
}

// ==========================================
// ERROR MESSAGE EXTRACTION
// ==========================================

function getErrorMessage(data, statusCode) {
  if (typeof data === "string" && data.trim()) {
    return data;
  }

  if (!data || typeof data !== "object") {
    return `Request failed with status ${statusCode}`;
  }

  if (typeof data.error === "string") {
    return data.error;
  }

  if (typeof data.detail === "string") {
    return data.detail;
  }

  if (typeof data.message === "string") {
    return data.message;
  }

  const messages = [];

  const extract = (value) => {
    if (typeof value === "string") {
      return value;
    }

    if (Array.isArray(value)) {
      return value.map(extract).filter(Boolean).join(", ");
    }

    if (value && typeof value === "object") {
      return Object.entries(value)
        .map(([key, item]) => `${key}: ${extract(item)}`)
        .join("; ");
    }

    return String(value);
  };

  for (const [key, value] of Object.entries(data)) {
    messages.push(`${key}: ${extract(value)}`);
  }

  return messages.length
    ? messages.join("\n")
    : `Request failed with status ${statusCode}`;
}

// ==========================================
// RESPONSE PARSER
// ==========================================

async function parseResponse(response) {
  if (response.status === 204) {
    return null;
  }

  const responseText = await response.text();

  if (!responseText) {
    return null;
  }

  try {
    return JSON.parse(responseText);
  } catch {
    if (!response.ok) {
      return responseText;
    }

    throw new ApiError(
      `Backend returned invalid JSON. HTTP ${response.status}: ${responseText.slice(0, 300)}`,
      response.status,
      responseText
    );
  }
}

// ==========================================
// REFRESH ACCESS TOKEN
// ==========================================

let refreshPromise = null;

async function refreshAccessToken() {
  const refreshToken = tokenStorage.getRefresh();

  if (!refreshToken) {
    tokenStorage.clear();
    return false;
  }

  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const response = await fetch(
        `${API_BASE_URL}/users/token/refresh/`,
        {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            refresh: refreshToken,
          }),
        }
      );

      const data = await parseResponse(response);

      if (!response.ok || !data?.access) {
        throw new Error("Session expired.");
      }

      tokenStorage.save(data);

      return true;
    } catch {
      tokenStorage.clear();
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

// ==========================================
// COMMON API REQUEST HANDLER
// Supports JSON and FormData
// ==========================================

async function apiRequest(endpoint, options = {}, retry = true) {
  const {
    auth = true,
    ...fetchOptions
  } = options;

  const isFormData =
    typeof FormData !== "undefined" &&
    fetchOptions.body instanceof FormData;

  const headers = {
    Accept: "application/json",
    ...fetchOptions.headers,
  };

  if (!isFormData && fetchOptions.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (auth) {
    const accessToken = tokenStorage.getAccess();

    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
  }

  let response;

  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...fetchOptions,
      headers,
    });
  } catch (error) {
    throw new ApiError(
      `Unable to connect to the backend. Make sure Django is running at ${API_BASE_URL}. Details: ${error.message}`,
      0
    );
  }

  // Automatically refresh expired access token.
  if (
    response.status === 401 &&
    auth &&
    retry &&
    tokenStorage.getRefresh()
  ) {
    const refreshed = await refreshAccessToken();

    if (refreshed) {
      return apiRequest(endpoint, options, false);
    }

    throw new ApiError(
      "Your session has expired. Please log in again.",
      401
    );
  }

  const data = await parseResponse(response);

  if (!response.ok) {
    throw new ApiError(
      getErrorMessage(data, response.status),
      response.status,
      data
    );
  }

  return data;
}

// ==========================================
// AUTHENTICATED FILE REQUEST
// ==========================================

async function apiBlobRequest(endpoint, retry = true) {
  const headers = {
    Accept: "*/*",
  };

  const accessToken = tokenStorage.getAccess();

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  let response;

  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      method: "GET",
      headers,
    });
  } catch (error) {
    throw new ApiError(
      `Unable to connect to the backend. Details: ${error.message}`,
      0
    );
  }

  if (
    response.status === 401 &&
    retry &&
    tokenStorage.getRefresh()
  ) {
    const refreshed = await refreshAccessToken();

    if (refreshed) {
      return apiBlobRequest(endpoint, false);
    }

    throw new ApiError(
      "Your session has expired. Please log in again.",
      401
    );
  }

  if (!response.ok) {
    const text = await response.text();

    let data = text;

    try {
      data = JSON.parse(text);
    } catch {
      // Keep original response text.
    }

    throw new ApiError(
      getErrorMessage(data, response.status),
      response.status,
      data
    );
  }

  return response.blob();
}

// ==========================================
// AUTHENTICATION API
// ==========================================

export const authAPI = {
  register: (userData) =>
    apiRequest("/users/register/", {
      method: "POST",
      auth: false,
      body: JSON.stringify(userData),
    }),

  login: async (credentials) => {
    const data = await apiRequest("/users/login/", {
      method: "POST",
      auth: false,
      body: JSON.stringify(credentials),
    });

    tokenStorage.save(data);

    return data;
  },

  forgotPassword: (email) =>
    apiRequest("/users/forgot-password/", {
      method: "POST",
      auth: false,
      body: JSON.stringify({ email }),
    }),

  resetPassword: (resetData) =>
    apiRequest("/users/reset-password/", {
      method: "POST",
      auth: false,
      body: JSON.stringify(resetData),
    }),

  logout: () => {
    tokenStorage.clear();
  },

  refresh: async () => {
    const refreshed = await refreshAccessToken();

    if (!refreshed) {
      throw new ApiError(
        "Session expired. Please log in again.",
        401
      );
    }

    return true;
  },

  isAuthenticated: () => Boolean(tokenStorage.getAccess()),
};

// ==========================================
// USER PROFILE API
// ==========================================

export const profileAPI = {
  get: () => apiRequest("/users/profile/"),

  update: (profileData) =>
    apiRequest("/users/profile/", {
      method: "PUT",
      body: JSON.stringify(profileData),
    }),
};

// ==========================================
// BLOCKCHAIN WALLET API
// ==========================================

export const walletAPI = {
  // Retrieve the authenticated user's wallet status.
  getStatus: () =>
    apiRequest("/users/wallet/status/"),

  // Request a signature challenge from Django.
  createChallenge: (address, chainId) =>
    apiRequest("/users/wallet/challenge/", {
      method: "POST",
      body: JSON.stringify({
        address,
        chain_id: Number(chainId),
      }),
    }),

  // Submit the signed challenge for backend verification.
  verify: (challengeId, signature) =>
    apiRequest("/users/wallet/verify/", {
      method: "POST",
      body: JSON.stringify({
        challenge_id: challengeId,
        signature,
      }),
    }),
};

// ==========================================
// NOTIFICATIONS API
// ==========================================

export const notificationAPI = {
  getAll: () =>
    apiRequest("/notifications/"),

  getUnreadCount: () =>
    apiRequest("/notifications/unread-count/"),

  markAsRead: (id) =>
    apiRequest(
      `/notifications/${encodeURIComponent(id)}/read/`,
      {
        method: "PATCH",
      }
    ),

  markAllAsRead: () =>
    apiRequest("/notifications/read-all/", {
      method: "PATCH",
    }),

  delete: (id) =>
    apiRequest(
      `/notifications/${encodeURIComponent(id)}/`,
      {
        method: "DELETE",
      }
    ),
};

// ==========================================
// PROJECTS API
// ==========================================

export const projectAPI = {
  getAll: () => apiRequest("/projects/"),

  getById: (id) =>
    apiRequest(`/projects/${encodeURIComponent(id)}/`),

  create: (projectData) =>
    apiRequest("/projects/", {
      method: "POST",
      body: JSON.stringify(projectData),
    }),

  update: (id, projectData) =>
    apiRequest(`/projects/${encodeURIComponent(id)}/`, {
      method: "PUT",
      body: JSON.stringify(projectData),
    }),

  delete: (id) =>
    apiRequest(`/projects/${encodeURIComponent(id)}/`, {
      method: "DELETE",
    }),
};

// ==========================================
// CARBON CALCULATIONS API
// ==========================================

export const carbonCalculationAPI = {
  // Calculate and save a carbon estimate.
  calculate: (calculationData) =>
    apiRequest("/carbon-calculations/", {
      method: "POST",
      body: JSON.stringify(calculationData),
    }),

  // Retrieve calculation history.
  // Optional projectId filters results by project.
  getHistory: (projectId = null) => {
    const query = projectId
      ? `?project_id=${encodeURIComponent(projectId)}`
      : "";

    return apiRequest(
      `/carbon-calculations/history/${query}`
    );
  },
};

// ==========================================
// MONITORING API
// ==========================================

export const monitoringAPI = {
  getAll: () => apiRequest("/monitoring/"),

  getById: (id) =>
    apiRequest(`/monitoring/${encodeURIComponent(id)}/`),

  create: (monitoringData) =>
    apiRequest("/monitoring/", {
      method: "POST",
      body: JSON.stringify(monitoringData),
    }),

  update: (id, monitoringData) =>
    apiRequest(`/monitoring/${encodeURIComponent(id)}/`, {
      method: "PUT",
      body: JSON.stringify(monitoringData),
    }),

  delete: (id) =>
    apiRequest(`/monitoring/${encodeURIComponent(id)}/`, {
      method: "DELETE",
    }),

  getEvidence: (monitoringId) =>
    apiRequest(
      `/monitoring/${encodeURIComponent(monitoringId)}/evidence/`
    ),

  uploadEvidence: (monitoringId, file, description = "") => {
    const formData = new FormData();

    formData.append("file", file);
    formData.append("description", description);

    return apiRequest(
      `/monitoring/${encodeURIComponent(monitoringId)}/evidence/`,
      {
        method: "POST",
        body: formData,
      }
    );
  },

  getEvidenceFile: (evidenceId) =>
    apiBlobRequest(
      `/monitoring/evidence/${encodeURIComponent(evidenceId)}/`
    ),

  downloadEvidence: (evidenceId) =>
    apiBlobRequest(
      `/monitoring/evidence/${encodeURIComponent(evidenceId)}/?download=1`
    ),

  deleteEvidence: (evidenceId) =>
    apiRequest(
      `/monitoring/evidence/${encodeURIComponent(evidenceId)}/`,
      {
        method: "DELETE",
      }
    ),
};

// ==========================================
// VERIFICATION API
// ==========================================

export const verificationAPI = {
  getAll: () => apiRequest("/verification/"),

  getById: (id) =>
    apiRequest(`/verification/${encodeURIComponent(id)}/`),

  create: (verificationData) =>
    apiRequest("/verification/", {
      method: "POST",
      body: JSON.stringify(verificationData),
    }),

  update: (id, decisionData) =>
    apiRequest(`/verification/${encodeURIComponent(id)}/`, {
      method: "POST",
      body: JSON.stringify(decisionData),
    }),
};

// ==========================================
// CARBON CREDITS API
// ==========================================

export const creditsAPI = {
  getAll: () => apiRequest("/credits/"),

  getBalance: () => apiRequest("/credits/balance/"),

  getTransactions: () => apiRequest("/credits/transactions/"),

  issue: (creditData) =>
    apiRequest("/credits/issue/", {
      method: "POST",
      body: JSON.stringify(creditData),
    }),

  transfer: (transferData) =>
    apiRequest("/credits/transfer/", {
      method: "POST",
      body: JSON.stringify(transferData),
    }),

  retire: (retirementData) =>
    apiRequest("/credits/retire/", {
      method: "POST",
      body: JSON.stringify(retirementData),
    }),
};

// ==========================================
// RETIREMENT CERTIFICATES API
// ==========================================

export const certificateAPI = {
  getAll: () => apiRequest("/credits/certificates/"),
};

// ==========================================
// EXPORT DEFAULT API COLLECTION
// ==========================================

const api = {
  authAPI,
  profileAPI,
  walletAPI,
  notificationAPI,
  projectAPI,
  carbonCalculationAPI,
  monitoringAPI,
  verificationAPI,
  creditsAPI,
  certificateAPI,
};

export default api;
