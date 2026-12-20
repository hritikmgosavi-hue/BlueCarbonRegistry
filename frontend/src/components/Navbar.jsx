
import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  Search,
  UserCircle,
  LogOut,
  X,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  authAPI,
  notificationAPI,
} from "../services/api";

function Navbar() {
  const navigate = useNavigate();

  const [searchValue, setSearchValue] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);

  // Connect navbar search to the Projects page.
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("navbar-project-search", {
        detail: searchValue,
      })
    );
  }, [searchValue]);

  // Fetch unread notification count.
  const loadUnreadCount = useCallback(async () => {
    try {
      const response = await notificationAPI.getUnreadCount();

      setUnreadCount(
        Math.max(0, Number(response?.unread_count ?? 0))
      );
    } catch (error) {
      // Keep the Navbar usable if notification service is unavailable.
      console.error("Unable to fetch unread notification count:", error);
    }
  }, []);

  // Refresh count periodically and when the tab becomes visible.
  useEffect(() => {
    let cancelled = false;

    Promise.resolve().then(() => {
      if (!cancelled) {
        loadUnreadCount();
      }
    });

    const interval = window.setInterval(() => {
      loadUnreadCount();
    }, 30000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        loadUnreadCount();
      }
    };

    window.addEventListener(
      "notifications-updated",
      loadUnreadCount
    );

    document.addEventListener(
      "visibilitychange",
      handleVisibilityChange
    );

    return () => {
      cancelled = true;
      window.clearInterval(interval);

      window.removeEventListener(
        "notifications-updated",
        loadUnreadCount
      );

      document.removeEventListener(
        "visibilitychange",
        handleVisibilityChange
      );
    };
  }, [loadUnreadCount]);

  const handleLogout = () => {
    authAPI.logout();

    navigate("/login", {
      replace: true,
      state: {
        logoutSuccess: "You have been successfully logged out.",
      },
    });
  };

  const handleSearch = (event) => {
    setSearchValue(event.target.value);

    if (window.location.pathname !== "/projects") {
      navigate("/projects");
    }
  };

  const handleNotifications = () => {
    navigate("/notifications");
  };

  return (
    <header className="navbar">
      <div className="navbar-title">
        <h3>Blue Carbon Registry</h3>
        <p>Blockchain-Based Blue Carbon Monitoring System</p>
      </div>

      <div className="navbar-actions">
        {/* Project Search */}
        <div className="search-box">
          <Search size={18} />

          <input
            type="text"
            placeholder="Search projects..."
            aria-label="Search projects"
            value={searchValue}
            onChange={handleSearch}
          />

          {searchValue && (
            <button
              type="button"
              className="icon-button"
              aria-label="Clear search"
              onClick={() => setSearchValue("")}
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* Notifications */}
        <button
          className="icon-button navbar-notification-button"
          type="button"
          aria-label={
            unreadCount > 0
              ? `Notifications, ${unreadCount} unread`
              : "Notifications"
          }
          title={
            unreadCount > 0
              ? `${unreadCount} unread notifications`
              : "Notifications"
          }
          onClick={handleNotifications}
        >
          <Bell size={20} />

          {unreadCount > 0 && (
            <span className="navbar-notification-badge">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>

        {/* Account */}
        <button
          type="button"
          className="user-profile"
          onClick={() => navigate("/profile")}
          title="My account"
        >
          <UserCircle size={28} />
          <span>Account</span>
        </button>

        {/* Logout */}
        <button
          className="icon-button logout-button"
          type="button"
          onClick={handleLogout}
          aria-label="Logout"
          title="Logout"
        >
          <LogOut size={20} />
        </button>
      </div>
    </header>
  );
}

export default Navbar;
