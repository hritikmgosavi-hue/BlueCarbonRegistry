
import { useEffect } from "react";
import "../styles/toast.css";

const toastConfig = {
  success: {
    icon: "✓",
    title: "Success",
  },
  error: {
    icon: "✕",
    title: "Error",
  },
  warning: {
    icon: "!",
    title: "Warning",
  },
  info: {
    icon: "i",
    title: "Information",
  },
};

function ToastItem({ toast, onClose }) {
  const config = toastConfig[toast.type] || toastConfig.info;

  useEffect(() => {
    if (!toast.duration || toast.duration <= 0) return;

    const timer = setTimeout(() => {
      onClose(toast.id);
    }, toast.duration);

    return () => clearTimeout(timer);
  }, [toast.id, toast.duration, onClose]);

  return (
    <div
      className={`toast toast-${toast.type}`}
      role={toast.type === "error" ? "alert" : "status"}
    >
      <div className="toast-icon">{config.icon}</div>

      <div className="toast-content">
        <strong>{config.title}</strong>
        <p>{toast.message}</p>
      </div>

      <button
        className="toast-close"
        onClick={() => onClose(toast.id)}
        aria-label="Close notification"
        type="button"
      >
        ×
      </button>
    </div>
  );
}

export default function ToastContainer({ toasts, onClose }) {
  return (
    <div className="toast-container" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <ToastItem
          key={toast.id}
          toast={toast}
          onClose={onClose}
        />
      ))}
    </div>
  );
}
