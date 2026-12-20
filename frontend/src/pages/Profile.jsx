import { Suspense, lazy, useEffect, useState } from "react";
import {

  Mail,
  Phone,
  MapPin,
  Building2,
  Camera,
  Save,
  Pencil,
  X,
  ShieldCheck,
  Bell,
  LockKeyhole,
  User,
  LoaderCircle,
  AlertCircle,
} from "lucide-react";

import { profileAPI } from "../services/api";
import { useToast } from "../context/useToast";
const WalletConnection = lazy(() => import("../components/WalletConnection"));

const STORAGE_KEY = "blue-carbon-registry-profile";

const defaultProfile = {
  first_name: "",
  last_name: "",
  email: "",
  username: "",
  phone: "",
  designation: "",
  organization: "",
  location: "",
  bio: "",
  profile_image: "",
};

const defaultNotifications = {
  projectUpdates: true,
  creditUpdates: true,
  verificationUpdates: true,
};

function Profile() {
  const { showToast } = useToast();

  const [profile, setProfile] = useState(defaultProfile);
  const [form, setForm] = useState(defaultProfile);

  const [editing, setEditing] = useState(false);
  const [photo, setPhoto] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");

const [notifications, setNotifications] = useState(() => {
  try {
    const storedNotifications = localStorage.getItem(
      `${STORAGE_KEY}-notifications`
    );

    if (!storedNotifications) return defaultNotifications;

    const parsed = JSON.parse(storedNotifications);

    return {
      ...defaultNotifications,
      ...(parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {}),
    };
  } catch (err) {
    console.error("Unable to load notification preferences:", err);
    return defaultNotifications;
  }
});

  // ==========================================
  // LOAD PROFILE FROM DJANGO / MONGODB
  // ==========================================

  useEffect(() => {
    let active = true;

    const loadProfile = async () => {
      try {
        setLoading(true);
        setError("");

        const data = await profileAPI.get();

        if (!active) return;

        const fullProfile = {
          ...defaultProfile,
          ...data,
          first_name: data.first_name || "",
          last_name: data.last_name || "",
          email: data.email || "",
          profile_image: data.profile_image || "",
        };

        setProfile(fullProfile);
        setForm(fullProfile);
        setPhoto(fullProfile.profile_image);
      } catch (err) {
        if (active) {
          setError(
            err.message || "Unable to load your profile."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadProfile();

    return () => {
      active = false;
    };
  }, []);

  // ==========================================
  // PROFILE HELPERS
  // ==========================================

  const fullName = [
    profile.first_name,
    profile.last_name,
  ]
    .filter(Boolean)
    .join(" ");

  const initials = fullName
    ? fullName
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0])
        .join("")
        .toUpperCase()
    : "U";

  const getDisplayValue = (value) =>
    value?.trim() || "Not provided";

  // ==========================================
  // INPUT HANDLER
  // ==========================================

  const handleChange = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  // ==========================================
  // SAVE PROFILE TO BACKEND
  // ==========================================

  const handleSave = async (event) => {
    event.preventDefault();

    if (!form.first_name.trim()) {
      setError("Please enter your first name.");
      return;
    }

    if (
      form.email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)
    ) {
      setError("Please enter a valid email address.");
      return;
    }

    try {
      setSaving(true);
      setError("");

      const updateData = {
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        phone: form.phone.trim(),
        designation: form.designation.trim(),
        organization: form.organization.trim(),
        location: form.location.trim(),
        bio: form.bio.trim(),
        profile_image: photo || "",
      };

      const response = await profileAPI.update(updateData);

      const updatedProfile = {
        ...defaultProfile,
        ...response,
        profile_image: response.profile_image || "",
      };

      setProfile(updatedProfile);
      setForm(updatedProfile);
      setPhoto(updatedProfile.profile_image);

      setEditing(false);
      setError("");

      showToast(
        "Profile updated successfully!",
        "success"
      );
    } catch (err) {
      setError("");

      showToast(
        err.message || "Unable to save profile information.",
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  // ==========================================
  // CANCEL EDITING
  // ==========================================

  const handleCancel = () => {
    setForm(profile);
    setPhoto(profile.profile_image || "");
    setEditing(false);
    setError("");
  };

  // ==========================================
  // PROFILE PHOTO HANDLER
  // ==========================================

  const handlePhotoChange = (event) => {
    const file = event.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Please select a valid image.");
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setError("Please select an image smaller than 2 MB.");
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      setPhoto(reader.result);
      setError("");
    };

    reader.onerror = () => {
      setError("Unable to read the selected image.");
    };

    reader.readAsDataURL(file);
    event.target.value = "";
  };

  // ==========================================
  // NOTIFICATION PREFERENCES
  // ==========================================

  const handleNotificationChange = (key) => {
    setNotifications((previous) => {
      const updated = {
        ...previous,
        [key]: !previous[key],
      };

      try {
        localStorage.setItem(
          `${STORAGE_KEY}-notifications`,
          JSON.stringify(updated)
        );
      } catch (err) {
        console.error(
          "Unable to save notification preferences:",
          err
        );
      }

      return updated;
    });
  };

  // ==========================================
  // LOADING SCREEN
  // ==========================================

  if (loading) {
    return (
      <div className="profile-loading">
        <LoaderCircle
          size={30}
          className="profile-spinner"
        />
        <p>Loading your profile...</p>
      </div>
    );
  }

  return (
    <div className="profile-page">

      <style>{`
        .profile-page {
          width: 100%;
          color: #263c30;
        }

        .profile-page-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 15px;
          flex-wrap: wrap;
          margin-bottom: 24px;
        }

        .profile-page-header h2 {
          margin: 0 0 6px;
          color: #173d32;
          font-size: 25px;
        }

        .profile-page-header p {
          margin: 0;
          color: #829087;
          font-size: 13px;
        }

        .profile-action-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 10px 16px;
          border: 1px solid #dce8e0;
          border-radius: 8px;
          background: white;
          color: #315b49;
          font-weight: 600;
          font-size: 13px;
          cursor: pointer;
        }

        .profile-action-primary {
          background: #087f5b;
          border-color: #087f5b;
          color: white;
        }

        .profile-action-btn:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }

        .profile-action-btn:hover:not(:disabled) {
          opacity: 0.88;
        }

        .profile-error {
          display: flex;
          align-items: center;
          gap: 9px;
          padding: 12px 15px;
          margin-bottom: 18px;
          border-radius: 8px;
          font-size: 13px;
          background: #fff0f0;
          border: 1px solid #f1caca;
          color: #bd3535;
        }

        .profile-loading {
          min-height: 300px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 12px;
          color: #087f5b;
        }

        .profile-spinner {
          animation: profileSpin 1s linear infinite;
        }

        @keyframes profileSpin {
          to { transform: rotate(360deg); }
        }

        .profile-layout {
          display: grid;
          grid-template-columns: 300px minmax(0, 1fr);
          gap: 20px;
          align-items: start;
        }

        .profile-card,
        .profile-section {
          background: white;
          border: 1px solid #e7eee9;
          border-radius: 12px;
          box-shadow: 0 2px 8px rgba(0,0,0,0.025);
        }

        .profile-card {
          padding: 24px 20px;
          text-align: center;
        }

        .profile-avatar-wrapper {
          position: relative;
          width: 112px;
          height: 112px;
          margin: 0 auto 16px;
        }

        .profile-avatar {
          width: 112px;
          height: 112px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          background: linear-gradient(135deg, #087f5b, #53a981);
          color: white;
          font-size: 35px;
          font-weight: 700;
          overflow: hidden;
        }

        .profile-avatar img {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }

        .profile-photo-upload {
          position: absolute;
          bottom: 2px;
          right: 0;
          width: 34px;
          height: 34px;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #087f5b;
          color: white;
          border: 3px solid white;
          border-radius: 50%;
          cursor: pointer;
        }

        .profile-card h3 {
          margin: 0 0 5px;
          font-size: 19px;
          color: #234b39;
        }

        .profile-role {
          font-size: 12px;
          color: #839087;
          margin: 0 0 17px;
        }

        .profile-account-badge {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          background: #e7f6ee;
          color: #087f5b;
          padding: 7px 11px;
          border-radius: 20px;
          font-size: 11px;
          font-weight: 600;
        }

        .profile-divider {
          border: 0;
          border-top: 1px solid #edf1ee;
          margin: 21px 0;
        }

        .profile-quick-info {
          text-align: left;
          display: flex;
          flex-direction: column;
          gap: 15px;
        }

        .profile-quick-item {
          display: flex;
          align-items: flex-start;
          gap: 11px;
          color: #758579;
          font-size: 12px;
          overflow-wrap: anywhere;
        }

        .profile-quick-item svg {
          color: #087f5b;
          flex-shrink: 0;
        }

        .profile-quick-item strong {
          display: block;
          color: #385644;
          font-size: 11px;
          margin-bottom: 3px;
        }

        .profile-content {
          display: flex;
          flex-direction: column;
          gap: 19px;
          min-width: 0;
        }

        .profile-section {
          padding: 21px;
        }

        .profile-section-header {
          display: flex;
          align-items: center;
          gap: 11px;
          padding-bottom: 16px;
          margin-bottom: 18px;
          border-bottom: 1px solid #edf1ee;
        }

        .profile-section-icon {
          width: 37px;
          height: 37px;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 9px;
          background: #e8f5ed;
          color: #087f5b;
          flex-shrink: 0;
        }

        .profile-section-header h3 {
          margin: 0 0 4px;
          color: #294b38;
          font-size: 15px;
        }

        .profile-section-header p {
          margin: 0;
          color: #89968d;
          font-size: 11px;
        }

        .profile-fields {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 18px 16px;
        }

        .profile-field {
          display: flex;
          flex-direction: column;
          gap: 7px;
          min-width: 0;
        }

        .profile-field.full-width {
          grid-column: 1 / -1;
        }

        .profile-field label {
          color: #617467;
          font-size: 12px;
          font-weight: 600;
        }

        .profile-field input,
        .profile-field textarea {
          width: 100%;
          box-sizing: border-box;
          padding: 11px 12px;
          border: 1px solid #dfe8e1;
          border-radius: 8px;
          background: white;
          outline: none;
          color: #385644;
          font-size: 13px;
          font-family: inherit;
        }

        .profile-field input:focus,
        .profile-field textarea:focus {
          border-color: #087f5b;
          box-shadow: 0 0 0 3px rgba(8,127,91,0.08);
        }

        .profile-field textarea {
          resize: vertical;
          min-height: 90px;
        }

        .profile-read-value {
          padding: 10px 0;
          color: #385644;
          font-size: 13px;
          overflow-wrap: anywhere;
          min-height: 19px;
        }

        .profile-preference {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 15px;
          padding: 13px 0;
          border-bottom: 1px solid #edf1ee;
        }

        .profile-preference:last-child {
          border-bottom: none;
        }

        .profile-preference strong {
          display: block;
          color: #385644;
          font-size: 12px;
          margin-bottom: 4px;
        }

        .profile-preference span {
          color: #8a968d;
          font-size: 11px;
        }

        .profile-toggle {
          width: 42px;
          height: 23px;
          position: relative;
          flex-shrink: 0;
        }

        .profile-toggle input {
          opacity: 0;
          width: 0;
          height: 0;
        }

        .profile-toggle-slider {
          position: absolute;
          inset: 0;
          cursor: pointer;
          background: #cbd5ce;
          border-radius: 20px;
          transition: 0.2s;
        }

        .profile-toggle-slider::before {
          content: "";
          position: absolute;
          height: 17px;
          width: 17px;
          left: 3px;
          bottom: 3px;
          background: white;
          border-radius: 50%;
          transition: 0.2s;
        }

        .profile-toggle input:checked + .profile-toggle-slider {
          background: #087f5b;
        }

        .profile-toggle input:checked + .profile-toggle-slider::before {
          transform: translateX(19px);
        }

        .profile-security-note {
          display: flex;
          align-items: flex-start;
          gap: 12px;
          background: #f4f8f5;
          border: 1px solid #e4ede6;
          border-radius: 9px;
          padding: 14px;
        }

        .profile-security-note svg {
          color: #087f5b;
          flex-shrink: 0;
        }

        .profile-security-note strong {
          color: #315b49;
          font-size: 12px;
        }

        .profile-security-note p {
          margin: 5px 0 0;
          color: #7f8e83;
          font-size: 11px;
          line-height: 1.6;
        }

        .profile-bottom-actions {
          display: flex;
          justify-content: flex-end;
          gap: 10px;
          flex-wrap: wrap;
        }

        @media(max-width: 1000px) {
          .profile-layout {
            grid-template-columns: 240px minmax(0, 1fr);
          }
        }

        @media(max-width: 750px) {
          .profile-layout {
            grid-template-columns: 1fr;
          }

          .profile-card {
            padding: 20px;
          }

          .profile-quick-info {
            max-width: 400px;
            margin: auto;
          }
        }

        @media(max-width: 520px) {
          .profile-fields {
            grid-template-columns: 1fr;
          }

          .profile-field.full-width {
            grid-column: auto;
          }

          .profile-section {
            padding: 15px;
          }
        }
      `}</style>

      {/* PAGE HEADER */}

      <div className="profile-page-header">
        <div>
          <h2>User Profile</h2>
          <p>Manage your account and profile information.</p>
        </div>

        {!editing ? (
          <button
            className="profile-action-btn profile-action-primary"
            onClick={() => {
              setForm(profile);
              setEditing(true);
              setError("");
            }}
          >
            <Pencil size={15} />
            Edit Profile
          </button>
        ) : (
          <div style={{ display: "flex", gap: 9 }}>
            <button
              className="profile-action-btn"
              onClick={handleCancel}
              disabled={saving}
            >
              <X size={15} />
              Cancel
            </button>

            <button
              className="profile-action-btn profile-action-primary"
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? (
                <LoaderCircle
                  size={15}
                  className="profile-spinner"
                />
              ) : (
                <Save size={15} />
              )}
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        )}
      </div>

      {/* ERROR MESSAGE */}

      {error && (
        <div className="profile-error" role="alert">
          <AlertCircle size={17} />
          {error}
        </div>
      )}

      <div className="profile-layout">

        {/* LEFT PROFILE CARD */}

        <aside className="profile-card">

          <div className="profile-avatar-wrapper">
            <div className="profile-avatar">
              {photo ? (
                <img src={photo} alt="Profile" />
              ) : (
                initials
              )}
            </div>

            {editing && (
              <label
                className="profile-photo-upload"
                title="Upload profile photo"
              >
                <Camera size={16} />
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  hidden
                />
              </label>
            )}
          </div>

          <h3>{fullName || "Your Name"}</h3>

          <p className="profile-role">
            {profile.designation || "Your Designation"}
          </p>

          <div className="profile-account-badge">
            <ShieldCheck size={14} />
            Registry Account
          </div>

          <hr className="profile-divider" />

          <div className="profile-quick-info">

            <div className="profile-quick-item">
              <Mail size={16} />
              <div>
                <strong>Email Address</strong>
                {getDisplayValue(profile.email)}
              </div>
            </div>

            <div className="profile-quick-item">
              <Phone size={16} />
              <div>
                <strong>Phone Number</strong>
                {getDisplayValue(profile.phone)}
              </div>
            </div>

            <div className="profile-quick-item">
              <Building2 size={16} />
              <div>
                <strong>Organization</strong>
                {getDisplayValue(profile.organization)}
              </div>
            </div>

            <div className="profile-quick-item">
              <MapPin size={16} />
              <div>
                <strong>Location</strong>
                {getDisplayValue(profile.location)}
              </div>
            </div>

          </div>
        </aside>

        {/* RIGHT PROFILE CONTENT */}

        <div className="profile-content">

          {/* PERSONAL INFORMATION */}

          <section className="profile-section">

            <div className="profile-section-header">
              <div className="profile-section-icon">
                <User size={19} />
              </div>
              <div>
                <h3>Personal Information</h3>
                <p>Your basic account and contact details.</p>
              </div>
            </div>

            <div className="profile-fields">

              <div className="profile-field">
                <label>First Name *</label>
                {editing ? (
                  <input
                    name="first_name"
                    value={form.first_name}
                    onChange={handleChange}
                    placeholder="Enter your first name"
                    required
                  />
                ) : (
                  <div className="profile-read-value">
                    {getDisplayValue(profile.first_name)}
                  </div>
                )}
              </div>

              <div className="profile-field">
                <label>Last Name</label>
                {editing ? (
                  <input
                    name="last_name"
                    value={form.last_name}
                    onChange={handleChange}
                    placeholder="Enter your last name"
                  />
                ) : (
                  <div className="profile-read-value">
                    {getDisplayValue(profile.last_name)}
                  </div>
                )}
              </div>

              <div className="profile-field">
                <label>Username</label>
                <div className="profile-read-value">
                  {getDisplayValue(profile.username)}
                </div>
              </div>

              <div className="profile-field">
                <label>Email Address</label>
                <div className="profile-read-value">
                  {getDisplayValue(profile.email)}
                </div>
              </div>

              <div className="profile-field">
                <label>Phone Number</label>
                {editing ? (
                  <input
                    type="tel"
                    name="phone"
                    value={form.phone}
                    onChange={handleChange}
                    placeholder="Enter phone number"
                  />
                ) : (
                  <div className="profile-read-value">
                    {getDisplayValue(profile.phone)}
                  </div>
                )}
              </div>

              <div className="profile-field">
                <label>Designation</label>
                {editing ? (
                  <input
                    name="designation"
                    value={form.designation}
                    onChange={handleChange}
                    placeholder="Enter designation"
                  />
                ) : (
                  <div className="profile-read-value">
                    {getDisplayValue(profile.designation)}
                  </div>
                )}
              </div>

              <div className="profile-field full-width">
                <label>About</label>
                {editing ? (
                  <textarea
                    name="bio"
                    value={form.bio}
                    onChange={handleChange}
                    placeholder="Write a short description about yourself..."
                  />
                ) : (
                  <div className="profile-read-value">
                    {getDisplayValue(profile.bio)}
                  </div>
                )}
              </div>

            </div>
          </section>

          {/* ORGANIZATION DETAILS */}

          <section className="profile-section">

            <div className="profile-section-header">
              <div className="profile-section-icon">
                <Building2 size={19} />
              </div>
              <div>
                <h3>Organization Details</h3>
                <p>Information about your organization.</p>
              </div>
            </div>

            <div className="profile-fields">

              <div className="profile-field">
                <label>Organization Name</label>
                {editing ? (
                  <input
                    name="organization"
                    value={form.organization}
                    onChange={handleChange}
                    placeholder="Enter organization name"
                  />
                ) : (
                  <div className="profile-read-value">
                    {getDisplayValue(profile.organization)}
                  </div>
                )}
              </div>

              <div className="profile-field">
                <label>Location</label>
                {editing ? (
                  <input
                    name="location"
                    value={form.location}
                    onChange={handleChange}
                    placeholder="City, State, Country"
                  />
                ) : (
                  <div className="profile-read-value">
                    {getDisplayValue(profile.location)}
                  </div>
                )}
              </div>

            </div>
          </section>

          {/* BLOCKCHAIN WALLET CONNECTION */}

          <Suspense fallback={<section className="profile-section">Loading wallet connection...</section>}>
            <WalletConnection />
          </Suspense>

          {/* NOTIFICATION PREFERENCES */}

          <section className="profile-section">

            <div className="profile-section-header">
              <div className="profile-section-icon">
                <Bell size={19} />
              </div>
              <div>
                <h3>Notification Preferences</h3>
                <p>Choose which updates you want to receive.</p>
              </div>
            </div>

            {[
              {
                key: "projectUpdates",
                title: "Project Updates",
                description: "Updates about blue carbon projects.",
              },
              {
                key: "creditUpdates",
                title: "Carbon Credit Updates",
                description: "Notifications about credit transactions.",
              },
              {
                key: "verificationUpdates",
                title: "Verification Updates",
                description: "Updates about project verification status.",
              },
            ].map((item) => (
              <div
                className="profile-preference"
                key={item.key}
              >
                <div>
                  <strong>{item.title}</strong>
                  <span>{item.description}</span>
                </div>

                <label className="profile-toggle">
                  <input
                    type="checkbox"
                    checked={notifications[item.key]}
                    onChange={() =>
                      handleNotificationChange(item.key)
                    }
                  />
                  <span className="profile-toggle-slider" />
                </label>
              </div>
            ))}

          </section>

          {/* ACCOUNT SECURITY */}

          <section className="profile-section">

            <div className="profile-section-header">
              <div className="profile-section-icon">
                <LockKeyhole size={19} />
              </div>
              <div>
                <h3>Account Security</h3>
                <p>Information about your account protection.</p>
              </div>
            </div>

            <div className="profile-security-note">
              <ShieldCheck size={21} />
              <div>
                <strong>Keep your account secure</strong>
                <p>
                  Your account uses JWT authentication.
                  Never share your password or authentication tokens.
                  Password management can be added as a separate feature.
                </p>
              </div>
            </div>

          </section>

          {/* BOTTOM SAVE BUTTON */}

          {editing && (
            <div className="profile-bottom-actions">

              <button
                className="profile-action-btn"
                onClick={handleCancel}
                disabled={saving}
              >
                Cancel
              </button>

              <button
                className="profile-action-btn profile-action-primary"
                onClick={handleSave}
                disabled={saving}
              >
                {saving ? (
                  <LoaderCircle
                    size={15}
                    className="profile-spinner"
                  />
                ) : (
                  <Save size={15} />
                )}
                {saving ? "Saving..." : "Save Profile"}
              </button>

            </div>
          )}

        </div>
      </div>
    </div>
  );
}

export default Profile;
