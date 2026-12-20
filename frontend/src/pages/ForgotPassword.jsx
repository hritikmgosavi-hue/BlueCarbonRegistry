
import { useState } from "react";
import { Link } from "react-router-dom";
import { authAPI } from "../services/api";

function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();

    setError("");
    setSuccess("");

    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail) {
      setError("Please enter your registered email address.");
      return;
    }

    setLoading(true);

    try {
      const response = await authAPI.forgotPassword(normalizedEmail);

      setSuccess(
        response?.message ||
        "If an account exists with this email address, a password reset link has been generated. Please check your email."
      );

      setEmail("");
    } catch (err) {
      setError(
        err.message || "Unable to process your request. Please try again."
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
            ACCOUNT RECOVERY
          </span>

          <h1>
            Secure Access.
            <br />
            <span>Peace of Mind.</span>
          </h1>

          <p className="visual-tagline">
            Recover
            <i />
            Restore
            <i />
            Continue
          </p>

          <div className="visual-divider" />

          <p className="visual-description">
            Your blue carbon journey matters.
            Recover access to your account and
            continue contributing towards healthier
            coastal ecosystems.
          </p>

          <div className="auth-feature-grid">
            <div className="auth-feature">
              <span>🔐</span>
              <strong>Secure</strong>
              <small>Access</small>
            </div>

            <div className="auth-feature">
              <span>✉️</span>
              <strong>Email</strong>
              <small>Recovery</small>
            </div>

            <div className="auth-feature">
              <span>✓</span>
              <strong>Verify</strong>
              <small>Identity</small>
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

      {/* RIGHT FORM SECTION */}

      <section className="auth-form-side">
        <div className="auth-form-card">
          <div className="form-top-label">
            <span className="status-dot" />
            BLUE CARBON REGISTRY
          </div>

          <div className="auth-heading">
            <h2>Forgot Password?</h2>
            <p>
              Don't worry. Enter your registered email
              to recover your account.
            </p>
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

          {/* Email Form */}

          <form onSubmit={handleSubmit}>
            <div className="premium-input-group">
              <label htmlFor="forgot-email">
                Registered Email Address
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
                      x="3"
                      y="5"
                      width="18"
                      height="14"
                      rx="2"
                    />
                    <path d="m3 7 9 6 9-6" />
                  </svg>
                </span>

                <input
                  id="forgot-email"
                  type="email"
                  name="email"
                  placeholder="Enter your registered email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  autoFocus
                  required
                  disabled={loading}
                />
              </div>
            </div>

            <button
              type="submit"
              className="premium-submit"
              disabled={loading}
            >
              {loading ? "Processing..." : "Send Reset Link"}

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

export default ForgotPassword;
