import { useCallback, useState } from "react";
import {
  CheckCircle,
  XCircle,
  AlertTriangle,
  Info,
  X,
} from "lucide-react";
import ToastContext from "./toastContextValue";

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const showToast = useCallback((message, type = "success") => {
    const id = Date.now() + Math.random();

    setToasts((previous) => [
      ...previous,
      { id, message, type },
    ]);

    setTimeout(() => {
      setToasts((previous) =>
        previous.filter((toast) => toast.id !== id)
      );
    }, 4500);
  }, []);

  const removeToast = (id) => {
    setToasts((previous) =>
      previous.filter((toast) => toast.id !== id)
    );
  };

  const icons = {
    success: <CheckCircle size={21} />,
    error: <XCircle size={21} />,
    warning: <AlertTriangle size={21} />,
    info: <Info size={21} />,
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}

      <div className="toast-container">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`toast toast-${toast.type}`}
            role="status"
          >
            <span className="toast-icon">
              {icons[toast.type] || icons.info}
            </span>

            <span className="toast-message">
              {toast.message}
            </span>

            <button
              className="toast-close"
              onClick={() => removeToast(toast.id)}
              aria-label="Close notification"
              type="button"
            >
              <X size={17} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
