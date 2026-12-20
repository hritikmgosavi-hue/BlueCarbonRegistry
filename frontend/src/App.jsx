import { lazy, Suspense } from "react";
import { Routes, Route } from "react-router-dom";

import Sidebar from "./components/Sidebar";
import Navbar from "./components/Navbar";
import ProtectedRoute from "./components/ProtectedRoute";

import "./App.css";

// Lazy-loaded authentication pages
const Login = lazy(() => import("./pages/Login"));
const Register = lazy(() => import("./pages/Register"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));

// Lazy-loaded application pages
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Projects = lazy(() => import("./pages/Projects"));
const GISDashboard = lazy(() => import("./pages/GISDashboard"));
const Monitoring = lazy(() => import("./pages/Monitoring"));
const CarbonCalculations = lazy(() => import("./pages/CarbonCalculations"));
const Reports = lazy(() => import("./pages/Reports"));
const Verification = lazy(() => import("./pages/Verification"));
const Credits = lazy(() => import("./pages/Credits"));
const Certificates = lazy(() => import("./pages/Certificates"));
const Profile = lazy(() => import("./pages/Profile"));
const Notifications = lazy(() => import("./pages/Notifications"));
const Blockchain = lazy(() => import("./pages/Blockchain"));

// ==========================================
// PAGE LOADING FALLBACK
// ==========================================

function PageLoader() {
  return (
    <div
      style={{
        minHeight: "200px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "#087f5b",
        fontSize: "14px",
        fontWeight: 500,
      }}
      role="status"
      aria-live="polite"
    >
      Loading page...
    </div>
  );
}

// ==========================================
// MAIN APPLICATION LAYOUT
// ==========================================

function AppLayout() {
  return (
    <div className="app-container">
      <Sidebar />

      <main className="main-content">
        <Navbar />

        <div className="page-content">
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/projects" element={<Projects />} />
              <Route path="/gis-dashboard" element={<GISDashboard />} />
              <Route path="/monitoring" element={<Monitoring />} />
              <Route path="/carbon-calculations" element={<CarbonCalculations />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="/verification" element={<Verification />} />
              <Route path="/credits" element={<Credits />} />
              <Route path="/certificates" element={<Certificates />} />
              <Route path="/blockchain" element={<Blockchain />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/notifications" element={<Notifications />} />
            </Routes>
          </Suspense>
        </div>
      </main>
    </div>
  );
}

// ==========================================
// ROOT APPLICATION
// ==========================================

function App() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* PUBLIC AUTHENTICATION ROUTES */}
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />

        {/* PASSWORD RESET ROUTES */}
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route
          path="/reset-password/:uid/:token"
          element={<ResetPassword />}
        />

        {/* PROTECTED APPLICATION ROUTES */}
        <Route element={<ProtectedRoute />}>
          <Route path="/*" element={<AppLayout />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

export default App;
