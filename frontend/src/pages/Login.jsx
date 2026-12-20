
import { useState, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { authAPI } from "../services/api";

function Login() {
  const navigate = useNavigate();
  const location = useLocation();

  const [formData, setFormData] = useState({
    username: "",
    password: "",
  });

  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const [successMessage, setSuccessMessage] = useState(
    location.state?.logoutSuccess || ""
  );

  useEffect(() => {
    if (!successMessage) return;

    const timer = setTimeout(() => {
      setSuccessMessage("");
    }, 3000);

    navigate(location.pathname, {
      replace: true,
      state: null,
    });

    return () => clearTimeout(timer);
  }, [successMessage, navigate, location.pathname]);

  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    setError("");
    setSuccessMessage("");
    setLoading(true);

    try {
      await authAPI.login({
        username: formData.username.trim(),
        password: formData.password,
      });

      navigate("/", { replace: true });
    } catch (err) {
      setError(
        err.message || "Unable to sign in. Please check your credentials."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page premium-auth">
      <section className="auth-visual">
        <div className="auth-brand">
          <div className="brand-symbol">
            <svg
              viewBox="0 0 48 48"
              width="38"
              height="38"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <path
                d="M24 39C10 31 9 17 25 7C31 20 30 30 24 39Z"
                fill="#80E0B0"
              />
              <path
                d="M23 39C16 30 13 21 12 15"
                stroke="#FFFFFF"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d="M7 31C14 27 19 27 24 30C31 34 37 32 42 27"
                stroke="#67C9E8"
                strokeWidth="3"
                strokeLinecap="round"
              />
              <path
                d="M8 38C16 34 21 35 26 37C32 40 38 38 42 35"
                stroke="#67C9E8"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </svg>
          </div>

          <div className="brand-name">
            <strong>BLUE CARBON</strong>
            <span>REGISTRY</span>
          </div>
        </div>

        <div className="auth-visual-content">
          <span className="visual-eyebrow">
            PROTECT OUR COASTLINES
          </span>

          <h1>
            Blue Carbon
            <br />
            <span>Registry.</span>
          </h1>

          <p className="visual-tagline">
            Monitor
            <i />
            Verify
            <i />
            Trade
          </p>

          <div className="visual-divider" />

          <p className="visual-description">
            A trusted platform for blue carbon project
            management, ecosystem monitoring and
            carbon credit tracking.
          </p>

          <div className="auth-feature-grid">
            <div className="auth-feature">
              <span>🌿</span>
              <strong>Track</strong>
              <small>Projects</small>
            </div>

            <div className="auth-feature">
              <span>🌊</span>
              <strong>Monitor</strong>
              <small>Carbon</small>
            </div>

            <div className="auth-feature">
              <span>✓</span>
              <strong>Verify</strong>
              <small>Impact</small>
            </div>

            <div className="auth-feature">
              <span>♧</span>
              <strong>Trade</strong>
              <small>Credits</small>
            </div>
          </div>
        </div>

        <div className="visual-bottom">
          <span>HEALTHY OCEANS.</span>
          <span>A GREENER PLANET.</span>
        </div>
      </section>

      <section className="auth-form-side">
        <div className="auth-form-card">
          <div className="form-top-label">
            <span className="status-dot" />
            BLUE CARBON REGISTRY
          </div>

          <div className="auth-heading">
            <h2>Welcome Back!</h2>
            <p>Sign in to continue your journey.</p>
          </div>

          {successMessage && (
            <div
              className="auth-success"
              role="status"
              aria-live="polite"
            >
              <span className="success-icon">✓</span>
              <span>{successMessage}</span>
            </div>
          )}

          {error && (
            <div className="auth-error" role="alert">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="premium-input-group">
              <label htmlFor="login-username">
                Username
              </label>

              <div className="premium-input">
                <span aria-hidden="true">
                  <svg
                    viewBox="0 0 24 24"
                    width="20"
                    height="20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <circle cx="12" cy="8" r="4" />
                    <path d="M4 21c0-4.2 3.6-7 8-7s8 2.8 8 7" />
                  </svg>
                </span>

                <input
                  id="login-username"
                  type="text"
                  name="username"
                  placeholder="Enter your username"
                  value={formData.username}
                  onChange={handleChange}
                  autoComplete="username"
                  autoFocus
                  required
                />
              </div>
            </div>

            <div className="premium-input-group">
              <label htmlFor="login-password">
                Password
              </label>

              <div className="premium-input">
                <span aria-hidden="true">
                  <svg
                    viewBox="0 0 24 24"
                    width="20"
                    height="20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <rect
                      x="4"
                      y="10"
                      width="16"
                      height="11"
                      rx="2"
                    />
                    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
                    <circle cx="12" cy="15" r="1" />
                  </svg>
                </span>

                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  name="password"
                  placeholder="Enter your password"
                  value={formData.password}
                  onChange={handleChange}
                  autoComplete="current-password"
                  required
                />

                <button
                  type="button"
                  className="password-toggle"
                  onClick={() =>
                    setShowPassword((value) => !value)
                  }
                  aria-label={
                    showPassword ? "Hide password" : "Show password"
                  }
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            <div className="login-options">
              <label className="remember-option">
                <input type="checkbox" />
                <span>Remember me</span>
              </label>

              <Link
                to="/forgot-password"
                className="forgot-password"
              >
                Forgot password?
              </Link>
            </div>

            <button
              type="submit"
              className="premium-submit"
              disabled={loading}
            >
              {loading ? "Signing in..." : "Sign In"}

              {!loading && (
                <span aria-hidden="true">→</span>
              )}
            </button>
          </form>

          <div className="auth-separator">
            <span />
            <small>NEW TO OUR PLATFORM?</small>
            <span />
          </div>

          <Link to="/register" className="premium-secondary">
            <span>Create an Account</span>
            <span aria-hidden="true">↗</span>
          </Link>

          <div className="auth-trust">
            <span>🌱</span>
            Together for a carbon-neutral future
          </div>
        </div>

        <p className="auth-copyright">
          © 2026 Blue Carbon Registry. All rights reserved.
        </p>
      </section>
    </div>
  );
}

export default Login;
