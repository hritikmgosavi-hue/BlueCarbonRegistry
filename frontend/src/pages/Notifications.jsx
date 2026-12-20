
import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  CheckCheck,
  Check,
  Trash2,
  RefreshCw,
  Inbox,
  AlertCircle,
  FolderKanban,
  Activity,
  ShieldCheck,
  Coins,
  Clock,
} from "lucide-react";

import { notificationAPI } from "../services/api";
import { useToast } from "../context/useToast";

function Notifications() {
  const { showToast } = useToast();

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [processingId, setProcessingId] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [filter, setFilter] = useState("all");

  const loadNotifications = useCallback(async (silent = false) => {
    try {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      const response = await notificationAPI.getAll();

      const items = Array.isArray(response?.notifications)
        ? response.notifications
        : [];

      setNotifications(items);
      setUnreadCount(
        Number(response?.unread_count ?? 0)
      );
    } catch (error) {
      showToast(
        error.message || "Unable to load notifications.",
        "error"
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

useEffect(() => {
let cancelled = false;

Promise.resolve().then(() => {
if (!cancelled) {
loadNotifications();
}
});

return () => {
cancelled = true;
};
}, [loadNotifications]);

  const handleMarkAsRead = async (notification) => {
    if (notification.is_read || processingId) return;

    const id = notification.notification_id;

    try {
      setProcessingId(id);

      await notificationAPI.markAsRead(id);

      setNotifications((previous) =>
        previous.map((item) =>
          item.notification_id === id
            ? { ...item, is_read: true }
            : item
        )
      );

      setUnreadCount((previous) =>
        Math.max(0, previous - 1)
      );

      showToast("Notification marked as read.", "success");
    } catch (error) {
      showToast(
        error.message || "Unable to update notification.",
        "error"
      );
    } finally {
      setProcessingId(null);
    }
  };

  const handleMarkAllAsRead = async () => {
    if (unreadCount === 0 || markingAll) return;

    try {
      setMarkingAll(true);

      await notificationAPI.markAllAsRead();

      setNotifications((previous) =>
        previous.map((item) => ({
          ...item,
          is_read: true,
        }))
      );

      setUnreadCount(0);

      showToast(
        "All notifications marked as read.",
        "success"
      );
    } catch (error) {
      showToast(
        error.message || "Unable to update notifications.",
        "error"
      );
    } finally {
      setMarkingAll(false);
    }
  };

  const handleDelete = async (notification) => {
    const id = notification.notification_id;

    if (deletingId) return;

    try {
      setDeletingId(id);

      await notificationAPI.delete(id);

      setNotifications((previous) =>
        previous.filter(
          (item) => item.notification_id !== id
        )
      );

      if (!notification.is_read) {
        setUnreadCount((previous) =>
          Math.max(0, previous - 1)
        );
      }

      showToast(
        "Notification deleted successfully.",
        "success"
      );
    } catch (error) {
      showToast(
        error.message || "Unable to delete notification.",
        "error"
      );
    } finally {
      setDeletingId(null);
    }
  };

  const getNotificationIcon = (type) => {
    switch ((type || "").toLowerCase()) {
      case "project":
        return <FolderKanban size={20} />;

      case "monitoring":
        return <Activity size={20} />;

      case "verification":
        return <ShieldCheck size={20} />;

      case "credit":
      case "credits":
        return <Coins size={20} />;

      default:
        return <Bell size={20} />;
    }
  };

  const formatDate = (dateValue) => {
    if (!dateValue) return "Date unavailable";

    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) {
      return "Date unavailable";
    }

    return date.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const filteredNotifications = notifications.filter(
    (notification) => {
      if (filter === "unread") {
        return !notification.is_read;
      }

      if (filter === "read") {
        return notification.is_read;
      }

      return true;
    }
  );

  const readCount = notifications.filter(
    (item) => item.is_read
  ).length;

  return (
    <div className="notifications-page">
      <div className="notifications-header">
        <div>
          <h2>Notifications</h2>
          <p>
            Stay updated with project activities, monitoring,
            verification and carbon credit events.
          </p>
        </div>

        <div className="notifications-header-actions">
          <button
            type="button"
            className="notification-action-btn"
            onClick={() => loadNotifications(true)}
            disabled={refreshing || loading}
          >
            <RefreshCw
              size={16}
              className={refreshing ? "notification-spin" : ""}
            />
            Refresh
          </button>

          <button
            type="button"
            className="notification-action-btn primary"
            onClick={handleMarkAllAsRead}
            disabled={unreadCount === 0 || markingAll}
          >
            <CheckCheck size={16} />
            {markingAll ? "Updating..." : "Mark all as read"}
          </button>
        </div>
      </div>

      <div className="notification-stats">
        <div className="notification-stat-card">
          <div className="notification-stat-icon total">
            <Bell size={21} />
          </div>
          <div>
            <span>Total notifications</span>
            <h3>{notifications.length}</h3>
          </div>
        </div>

        <div className="notification-stat-card">
          <div className="notification-stat-icon unread">
            <AlertCircle size={21} />
          </div>
          <div>
            <span>Unread notifications</span>
            <h3>{unreadCount}</h3>
          </div>
        </div>

        <div className="notification-stat-card">
          <div className="notification-stat-icon read">
            <CheckCheck size={21} />
          </div>
          <div>
            <span>Read notifications</span>
            <h3>{readCount}</h3>
          </div>
        </div>
      </div>

      <div className="notifications-content">
        <div className="notifications-toolbar">
          <div className="notification-filters">
            <button
              type="button"
              className={filter === "all" ? "active" : ""}
              onClick={() => setFilter("all")}
            >
              All
              <span>{notifications.length}</span>
            </button>

            <button
              type="button"
              className={filter === "unread" ? "active" : ""}
              onClick={() => setFilter("unread")}
            >
              Unread
              <span>{unreadCount}</span>
            </button>

            <button
              type="button"
              className={filter === "read" ? "active" : ""}
              onClick={() => setFilter("read")}
            >
              Read
              <span>{readCount}</span>
            </button>
          </div>
        </div>

        {loading ? (
          <div className="notifications-state">
            <RefreshCw
              size={30}
              className="notification-spin"
            />
            <p>Loading notifications...</p>
          </div>
        ) : filteredNotifications.length === 0 ? (
          <div className="notifications-state empty">
            <div className="notification-empty-icon">
              <Inbox size={38} />
            </div>

            <h3>
              {notifications.length === 0
                ? "No notifications yet"
                : "No notifications found"}
            </h3>

            <p>
              {notifications.length === 0
                ? "New project, monitoring and verification updates will appear here."
                : "There are no notifications in this filter."}
            </p>
          </div>
        ) : (
          <div className="notification-list">
            {filteredNotifications.map((notification) => (
              <div
                key={notification.notification_id}
                className={`notification-item ${
                  notification.is_read ? "read" : "unread"
                }`}
              >
                <div className="notification-item-icon">
                  {getNotificationIcon(notification.type)}
                </div>

                <div className="notification-item-content">
                  <div className="notification-item-heading">
                    <h4>{notification.title || "Notification"}</h4>

                    {!notification.is_read && (
                      <span className="notification-unread-dot">
                        New
                      </span>
                    )}
                  </div>

                  <p>{notification.message}</p>

                  <div className="notification-item-meta">
                    <span>
                      <Clock size={13} />
                      {formatDate(notification.created_at)}
                    </span>

                    <span className="notification-type">
                      {notification.type || "General"}
                    </span>
                  </div>
                </div>

                <div className="notification-item-actions">
                  {!notification.is_read && (
                    <button
                      type="button"
                      title="Mark as read"
                      aria-label="Mark notification as read"
                      onClick={() =>
                        handleMarkAsRead(notification)
                      }
                      disabled={
                        processingId === notification.notification_id
                      }
                    >
                      <Check size={17} />
                    </button>
                  )}

                  <button
                    type="button"
                    className="delete"
                    title="Delete notification"
                    aria-label="Delete notification"
                    onClick={() => handleDelete(notification)}
                    disabled={
                      deletingId === notification.notification_id
                    }
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default Notifications;
