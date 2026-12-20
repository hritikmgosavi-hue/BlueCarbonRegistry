
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { authAPI } from "../services/api";

function ResetPassword() {
  const navigate = useNavigate();
  const { uid, token } = useParams();

  const [formData, setFormData] = useState({
    new_password: "",
    confirm_password: "",
  });

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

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
    setSuccess("");

    if (!uid || !token) {
      setError("Invalid password reset link.");
      return;
    }

    if (
      !formData.new_password ||
      !formData.confirm_password
    ) {
      setError("Please complete both password fields.");
      return;
    }

    if (formData.new_password !== formData.confirm_password) {
      setError("Passwords do not match.");
      return;
    }

    if (formData.new_password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    setLoading(true);

    try {
      const response = await authAPI.resetPassword({
        uid,
        token,
        new_password: formData.new_password,
        confirm_password: formData.confirm_password,
      });

      setSuccess(
        response?.message ||
        "Your password has been reset successfully. You can now sign in."
      );

      setFormData({
        new_password: "",
        confirm_password: "",
      });

      setTimeout(() => {
        navigate("/login", {
          replace: true,
          state: {
            logoutSuccess: "Password reset successfully. Please sign in with your new password.",
          },
        });
      }, 2000);

    } catch (err) {
      setError(
        err.message || "Unable to reset your password. The link may be invalid or expired."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page premium-auth">
      {/* LEFT BRANDING SECTION */}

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
            SECURE YOUR ACCOUNT
          </span>

          <h1>
            A Fresh Start.
            <br />
            <span>Stronger Security.</span>
          </h1>

          <p className="visual-tagline">
            Protect
            <i />
            Restore
            <i />
            Continue
          </p>

          <div className="visual-divider" />

          <p className="visual-description">
            Create a new password to protect your
            account and continue your contribution
            towards a sustainable blue economy.
          </p>

          <div className="auth-feature-grid">
            <div className="auth-feature">
              <span>🔐</span>
              <strong>Secure</strong>
              <small>Password</small>
            </div>

            <div className="auth-feature">
              <span>✓</span>
              <strong>Protect</strong>
              <small>Account</small>
            </div>

            <div className="auth-feature">
              <span>🌊</span>
              <strong>Support</strong>
              <small>Oceans</small>
            </div>

            <div className="auth-feature">
              <span>🌿</span>
              <strong>Continue</strong>
              <small>Impact</small>
            </div>
          </div>
        </div>

        <div className="visual-bottom">
          <span>HEALTHY OCEANS.</span>
          <span>A GREENER PLANET.</span>
        </div>
      </section>

      {/* RIGHT RESET PASSWORD FORM */}

      <section className="auth-form-side">
        <div className="auth-form-card">
          <div className="form-top-label">
            <span className="status-dot" />
            BLUE CARBON REGISTRY
          </div>

          <div className="auth-heading">
            <h2>Reset Password</h2>
            <p>Create a new password for your account.</p>
          </div>

          {/* Error Message */}

          {error && (
            <div className="auth-error" role="alert">
              {error}
            </div>
          )}

          {/* Success Message */}

          {success && (
            <div
              className="auth-success"
              role="status"
              aria-live="polite"
            >
              <span className="success-icon">✓</span>
              <span>{success}</span>
            </div>
          )}

          {/* Reset Form */}

          <form onSubmit={handleSubmit}>
            {/* New Password */}

            <div className="premium-input-group">
              <label htmlFor="reset-new-password">
                New Password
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
                  id="reset-new-password"
                  type={showPassword ? "text" : "password"}
                  name="new_password"
                  placeholder="Enter your new password"
                  value={formData.new_password}
                  onChange={handleChange}
                  autoComplete="new-password"
                  required
                  disabled={loading || Boolean(success)}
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

            {/* Confirm Password */}

            <div className="premium-input-group">
              <label htmlFor="reset-confirm-password">
                Confirm New Password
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
                  id="reset-confirm-password"
                  type={showConfirmPassword ? "text" : "password"}
                  name="confirm_password"
                  placeholder="Confirm your new password"
                  value={formData.confirm_password}
                  onChange={handleChange}
                  autoComplete="new-password"
                  required
                  disabled={loading || Boolean(success)}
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

            <p className="auth-password-hint">
              Use at least 8 characters and choose a strong password.
            </p>

            <button
              type="submit"
              className="premium-submit"
              disabled={loading || Boolean(success)}
            >
              {loading ? "Resetting Password..." : "Reset Password"}

              {!loading && (
                <span aria-hidden="true">→</span>
              )}
            </button>
          </form>

          <div className="auth-separator">
            <span />
            <small>REMEMBERED YOUR PASSWORD?</small>
            <span />
          </div>

          <Link to="/login" className="premium-secondary">
            <span>Back to Sign In</span>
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

export default ResetPassword;
