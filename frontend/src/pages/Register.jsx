
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { authAPI } from "../services/api";

function Register() {
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    first_name: "",
    last_name: "",
    username: "",
    email: "",
    password: "",
    password2: "",
  });

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  // ==========================================
  // HANDLE INPUT CHANGES
  // ==========================================

  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  // ==========================================
  // HANDLE REGISTRATION
  // ==========================================

  const handleSubmit = async (e) => {
    e.preventDefault();

    setError("");
    setSuccess("");

    if (formData.password !== formData.password2) {
      setError("Passwords do not match.");
      return;
    }

    if (formData.password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    setLoading(true);

    try {
      await authAPI.register({
        ...formData,
        first_name: formData.first_name.trim(),
        last_name: formData.last_name.trim(),
        username: formData.username.trim(),
        email: formData.email.trim().toLowerCase(),
      });

      setSuccess(
        "Your account has been created successfully. Redirecting to login..."
      );

      setTimeout(() => {
        navigate("/login", { replace: true });
      }, 1500);

    } catch (err) {
      setError(err.message || "Registration failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page premium-auth">

      {/* =====================================
          LEFT BRANDING / VISUAL SECTION
      ====================================== */}

      <section className="auth-visual">

        {/* Brand Logo */}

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

        {/* Main Visual Content */}

        <div className="auth-visual-content">

          <span className="visual-eyebrow">
            BE PART OF THE CHANGE
          </span>

          <h1>
            Every Action
            <br />
            <span>Creates Impact.</span>
          </h1>

          <p className="visual-tagline">
            Connect
            <i />
            Protect
            <i />
            Sustain
          </p>

          <div className="visual-divider" />

          <p className="visual-description">
            Join a growing community working towards
            healthier coastal ecosystems and a
            sustainable blue economy.
          </p>

          {/* Platform Features */}

          <div className="auth-feature-grid">

            <div className="auth-feature">
              <span>🌿</span>
              <strong>Manage</strong>
              <small>Projects</small>
            </div>

            <div className="auth-feature">
              <span>🌊</span>
              <strong>Explore</strong>
              <small>Ecosystems</small>
            </div>

            <div className="auth-feature">
              <span>✓</span>
              <strong>Support</strong>
              <small>Verification</small>
            </div>

            <div className="auth-feature">
              <span>♧</span>
              <strong>Build</strong>
              <small>Impact</small>
            </div>

          </div>
        </div>

        {/* Bottom Branding */}

        <div className="visual-bottom">
          <span>HEALTHY OCEANS.</span>
          <span>A GREENER PLANET.</span>
        </div>

      </section>

      {/* =====================================
          RIGHT REGISTRATION FORM SECTION
      ====================================== */}

      <section className="auth-form-side register-form-side">

        <div className="auth-form-card register-card">

          <div className="form-top-label">
            <span className="status-dot" />
            JOIN THE BLUE CARBON COMMUNITY
          </div>

          <div className="auth-heading">
            <h2>Create Account</h2>
            <p>Start making a difference today.</p>
          </div>

          {/* Error Message */}

          {error && (
            <div className="auth-error" role="alert">
              {error}
            </div>
          )}

          {/* Success Message */}

          {success && (
            <div className="auth-success" role="status">
              {success}
            </div>
          )}

          {/* Registration Form */}

          <form onSubmit={handleSubmit}>

            {/* First Name and Last Name */}

            <div className="register-input-grid">

              <div className="premium-input-group">
                <label htmlFor="register-first-name">
                  First Name
                </label>

                <div className="premium-input">
                  <input
                    id="register-first-name"
                    type="text"
                    name="first_name"
                    placeholder="First name"
                    value={formData.first_name}
                    onChange={handleChange}
                    autoComplete="given-name"
                    required
                  />
                </div>
              </div>

              <div className="premium-input-group">
                <label htmlFor="register-last-name">
                  Last Name
                </label>

                <div className="premium-input">
                  <input
                    id="register-last-name"
                    type="text"
                    name="last_name"
                    placeholder="Last name"
                    value={formData.last_name}
                    onChange={handleChange}
                    autoComplete="family-name"
                    required
                  />
                </div>
              </div>

            </div>

            {/* Username */}

            <div className="premium-input-group">
              <label htmlFor="register-username">
                Username
              </label>

              <div className="premium-input">
                <input
                  id="register-username"
                  type="text"
                  name="username"
                  placeholder="Choose a username"
                  value={formData.username}
                  onChange={handleChange}
                  autoComplete="username"
                  required
                />
              </div>
            </div>

            {/* Email */}

            <div className="premium-input-group">
              <label htmlFor="register-email">
                Email Address
              </label>

              <div className="premium-input">
                <input
                  id="register-email"
                  type="email"
                  name="email"
                  placeholder="Enter your email address"
                  value={formData.email}
                  onChange={handleChange}
                  autoComplete="email"
                  required
                />
              </div>
            </div>

            {/* Password */}

            <div className="premium-input-group">
              <label htmlFor="register-password">
                Password
              </label>

              <div className="premium-input">
                <input
                  id="register-password"
                  type={showPassword ? "text" : "password"}
                  name="password"
                  placeholder="Create a password"
                  value={formData.password}
                  onChange={handleChange}
                  autoComplete="new-password"
                  required
                />

                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={
                    showPassword ? "Hide password" : "Show password"
                  }
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            {/* Confirm Password */}

            <div className="premium-input-group">
              <label htmlFor="register-confirm-password">
                Confirm Password
              </label>

              <div className="premium-input">
                <input
                  id="register-confirm-password"
                  type={showConfirmPassword ? "text" : "password"}
                  name="password2"
                  placeholder="Confirm your password"
                  value={formData.password2}
                  onChange={handleChange}
                  autoComplete="new-password"
                  required
                />

                <button
                  type="button"
                  className="password-toggle"
                  onClick={() =>
                    setShowConfirmPassword((value) => !value)
                  }
                  aria-label={
                    showConfirmPassword
                      ? "Hide confirm password"
                      : "Show confirm password"
                  }
                >
                  {showConfirmPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            {/* Create Account Button */}

            <button
              type="submit"
              className="premium-submit"
              disabled={loading}
            >
              {loading ? "Creating Account..." : "Create Account"}

              {!loading && (
                <span aria-hidden="true">→</span>
              )}
            </button>

          </form>

          {/* Login Navigation */}

          <p className="auth-login-link">
            Already have an account?{" "}
            <Link to="/login">
              Sign In
            </Link>
          </p>

          {/* Trust Message */}

          <div className="auth-trust">
            <span>🌱</span>
            Together for a carbon-neutral future
          </div>

        </div>

        {/* Copyright */}

        <p className="auth-copyright">
          © 2026 Blue Carbon Registry. All rights reserved.
        </p>

      </section>
    </div>
  );
}

export default Register;
