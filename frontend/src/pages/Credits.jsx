
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Coins,
  ArrowLeftRight,
  Plus,
  Search,
  Download,
  Copy,
  CheckCircle,
  Wallet,
  RefreshCw,
  Send,
  ShieldCheck,
  XCircle,
  Archive,
} from "lucide-react";
import {
  creditsAPI,
  profileAPI,
  projectAPI,
} from "../services/api";
import { useToast } from "../context/useToast";

const formatNumber = (value) =>
  new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);

const getErrorMessage = (error) =>
  error?.message ||
  error?.error ||
  "Something went wrong. Please try again.";

const getTransactionId = (item) =>
  String(item.transaction_id || item._id || item.id || "N/A");

const getTransactionType = (item) =>
  String(item.transaction_type || item.type || "").toUpperCase();

const getTransactionAmount = (item) =>
  Number(item.amount ?? item.quantity ?? 0);

function Credits() {
  const { showToast } = useToast();

  const handleCopyTransactionId = async (transactionId) => {
    if (!transactionId || transactionId === "N/A") return;

    try {
      await navigator.clipboard.writeText(transactionId);
      showToast("Transaction ID copied to clipboard.", "success");
    } catch (error) {
      console.error("Transaction ID copy failed:", error);
      showToast("Unable to copy transaction ID. Please try again.", "error");
    }
  };

  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState([]);
  const [userId, setUserId] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const [verifiedProjects, setVerifiedProjects] = useState([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectsError, setProjectsError] = useState("");

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("ALL");

  const [showModal, setShowModal] = useState(false);
  const [actionType, setActionType] = useState("TRANSFER");

  const [form, setForm] = useState({
    amount: "",
    recipient_user_id: "",
    project_id: "",
  });

  // ==========================================
  // LOAD CREDIT DATA
  // ==========================================

  const loadCredits = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [
        balanceResponse,
        transactionResponse,
        profileResponse,
      ] = await Promise.allSettled([
        creditsAPI.getBalance(),
        creditsAPI.getTransactions(),
        profileAPI.get(),
      ]);

      if (balanceResponse.status === "rejected") {
        throw balanceResponse.reason;
      }

      if (transactionResponse.status === "rejected") {
        throw transactionResponse.reason;
      }

      const balanceResult = balanceResponse.value;
      const transactionResult = transactionResponse.value;

      setBalance(Number(balanceResult.balance) || 0);
      setUserId(balanceResult.user_id);

      const records = Array.isArray(transactionResult)
        ? transactionResult
        : transactionResult?.transactions ||
          transactionResult?.results ||
          transactionResult?.data ||
          [];

      setTransactions(Array.isArray(records) ? records : []);

      if (profileResponse.status === "fulfilled") {
        const profile = profileResponse.value;

        setIsAdmin(
          profile.is_staff === true ||
          profile.is_superuser === true
        );
      } else {
        setIsAdmin(false);
      }
    } catch (err) {
      setError(getErrorMessage(err));
      setIsAdmin(false);
    } finally {
      setLoading(false);
    }
  }, []);

  // ==========================================
  // LOAD VERIFIED PROJECTS
  // ==========================================

  const loadVerifiedProjects = useCallback(async () => {
    setProjectsLoading(true);
    setProjectsError("");
    setVerifiedProjects([]);

    try {
      const response = await projectAPI.getAll();

      const projects = Array.isArray(response)
        ? response
        : response?.projects ||
          response?.results ||
          response?.data ||
          [];

      if (!Array.isArray(projects)) {
        throw new Error(
          "Unexpected project API response format."
        );
      }

      const verified = projects.filter(
        (project) =>
          String(project.status || "").toLowerCase() === "verified"
      );

      setVerifiedProjects(verified);
    } catch (err) {
      setVerifiedProjects([]);
      setProjectsError(getErrorMessage(err));
    } finally {
      setProjectsLoading(false);
    }
  }, []);

useEffect(() => {
let cancelled = false;

Promise.resolve().then(() => {
if (!cancelled) {
loadCredits();
}
});

return () => {
cancelled = true;
};
}, [loadCredits]);

  // ==========================================
  // TRANSACTION STATISTICS
  // ==========================================

  const totals = useMemo(() => {
    let issued = 0;
    let transferred = 0;
    let retired = 0;

    transactions.forEach((item) => {
      const type = getTransactionType(item);
      const amount = getTransactionAmount(item);

      const fromId = String(item.from_user_id ?? "");
      const toId = String(item.to_user_id ?? "");
      const currentId = String(userId ?? "");

      if (type === "ISSUE" && toId === currentId) {
        issued += amount;
      }

      if (type === "TRANSFER" && fromId === currentId) {
        transferred += amount;
      }

      if (type === "RETIRE" && fromId === currentId) {
        retired += amount;
      }
    });

    return { issued, transferred, retired };
  }, [transactions, userId]);

  // ==========================================
  // TRANSACTION FILTERING
  // ==========================================

  const filteredTransactions = useMemo(() => {
    return transactions.filter((item) => {
      const type = getTransactionType(item);
      const id = getTransactionId(item);
      const searchValue = search.toLowerCase();

      const matchesSearch =
        id.toLowerCase().includes(searchValue) ||
        String(item.project_id || "")
          .toLowerCase()
          .includes(searchValue);

      const matchesType =
        filterType === "ALL" || type === filterType;

      return matchesSearch && matchesType;
    });
  }, [transactions, search, filterType]);

  // ==========================================
  // OPEN CREDIT OPERATION MODAL
  // ==========================================

  const openAction = async (type) => {
    if (type === "ISSUE" && !isAdmin) {
      setError(
        "Only administrators can issue carbon credits."
      );
      return;
    }

    setActionType(type);

    setForm({
      amount: "",
      recipient_user_id: "",
      project_id: "",
    });

    setError("");
    setSuccess("");
    setProjectsError("");
    setShowModal(true);

    if (type === "ISSUE") {
      await loadVerifiedProjects();
    }
  };

  // ==========================================
  // CLOSE MODAL
  // ==========================================

  const closeModal = () => {
    if (submitting) return;

    setShowModal(false);
    setError("");
    setProjectsError("");
  };

  // ==========================================
  // HANDLE CREDIT TRANSACTION
  // ==========================================

  const handleSubmit = async (event) => {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (actionType === "ISSUE" && !isAdmin) {
      setError(
        "Only administrators can issue carbon credits."
      );
      return;
    }

    const amount = Number(form.amount);

    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setError(
        "Enter a positive whole-number credit amount."
      );
      return;
    }

    if (amount > balance && actionType !== "ISSUE") {
      setError("Insufficient carbon credit balance.");
      return;
    }

    const payload = { amount };

    // TRANSFER VALIDATION
    if (actionType === "TRANSFER") {
      const recipientId = Number(form.recipient_user_id);

      if (
        !Number.isSafeInteger(recipientId) ||
        recipientId <= 0
      ) {
        setError("Enter a valid recipient user ID.");
        return;
      }

      if (String(recipientId) === String(userId)) {
        setError("You cannot transfer credits to yourself.");
        return;
      }

      payload.recipient_user_id = recipientId;
    }

    // ISSUE VALIDATION
    if (actionType === "ISSUE") {
      const recipientId = Number(form.recipient_user_id);

      if (
        !Number.isSafeInteger(recipientId) ||
        recipientId <= 0
      ) {
        setError("Enter a valid recipient user ID.");
        return;
      }

      if (!form.project_id) {
        setError("Please select a verified project.");
        return;
      }

      const selectedProject = verifiedProjects.find(
        (project) => {
          const id =
            project.project_id ||
            project._id ||
            project.id;

          return String(id) === String(form.project_id);
        }
      );

      if (!selectedProject) {
        setError(
          "Please select a valid verified project."
        );
        return;
      }

      payload.project_id = form.project_id;
      payload.user_id = recipientId;
    }

    setSubmitting(true);

    try {
      if (actionType === "ISSUE") {
        await creditsAPI.issue(payload);
      } else if (actionType === "TRANSFER") {
        await creditsAPI.transfer(payload);
      } else {
        await creditsAPI.retire(payload);
      }

      const successMessage =
        actionType === "ISSUE"
          ? "Carbon credits issued successfully."
          : actionType === "TRANSFER"
            ? "Carbon credits transferred successfully."
            : "Carbon credits retired successfully.";

      setSuccess(successMessage);
      showToast(successMessage, "success");

      setShowModal(false);

      setForm({
        amount: "",
        recipient_user_id: "",
        project_id: "",
      });

      await loadCredits();
    } catch (err) {
      const errorMessage = getErrorMessage(err);
      setError(errorMessage);
      showToast(errorMessage, "error");
    } finally {
      setSubmitting(false);
    }
  };

  // ==========================================
  // EXPORT TRANSACTIONS TO CSV
  // ==========================================

  const exportCSV = () => {
    let url = null;

    try {
      if (filteredTransactions.length === 0) {
        showToast(
          "There are no transactions matching the current filters to export.",
          "error"
        );
        return;
      }

      const headers = [
        "Transaction ID",
        "Type",
        "Amount (tCO2e)",
        "From User ID",
        "To User ID",
        "Project ID",
        "Date",
      ];

      const escapeCSV = (value) =>
        `"${String(value ?? "").replace(/"/g, '""')}"`;

      const rows = filteredTransactions.map((item) => [
        getTransactionId(item),
        getTransactionType(item),
        getTransactionAmount(item),
        item.from_user_id ?? "",
        item.to_user_id ?? "",
        item.project_id ?? "",
        item.created_at ?? "",
      ]);

      const csv = [headers, ...rows]
        .map((row) => row.map(escapeCSV).join(","))
        .join("\n");

      const blob = new Blob(["\uFEFF" + csv], {
        type: "text/csv;charset=utf-8;",
      });

      url = URL.createObjectURL(blob);

      const link = document.createElement("a");
      link.href = url;
      link.download = "blue-carbon-transactions.csv";

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      showToast(
        "Carbon credit transactions CSV download started successfully.",
        "success"
      );
    } catch (err) {
      console.error("CSV export failed:", err);

      showToast(
        "Unable to export carbon credit transactions. Please try again.",
        "error"
      );
    } finally {
      if (url) {
        window.setTimeout(() => {
          URL.revokeObjectURL(url);
        }, 1000);
      }
    }
  };

  // ==========================================
  // EXPORT TRANSACTIONS TO FORMATTED EXCEL
  // ==========================================

  const exportExcel = async () => {
    let url = null;

    try {
      if (filteredTransactions.length === 0) {
        showToast(
          "There are no transactions matching the current filters to export.",
          "error"
        );
        return;
      }

      const { default: ExcelJS } = await import("exceljs");
      const workbook = new ExcelJS.Workbook();

      workbook.creator = "Blue Carbon Registry";
      workbook.created = new Date();

      const worksheet = workbook.addWorksheet("Credit Transactions");

      worksheet.columns = [
        { header: "Transaction ID", key: "transactionId", width: 25 },
        { header: "Type", key: "type", width: 18 },
        { header: "Amount (tCO2e)", key: "amount", width: 20 },
        { header: "From User ID", key: "fromUser", width: 18 },
        { header: "To User ID", key: "toUser", width: 18 },
        { header: "Project ID", key: "projectId", width: 28 },
        { header: "Date", key: "date", width: 24 },
      ];

      filteredTransactions.forEach((item) => {
        const rawDate = item.created_at ?? "";
        const parsedDate = rawDate ? new Date(rawDate) : null;
        const validDate =
          parsedDate && !Number.isNaN(parsedDate.getTime());

        worksheet.addRow({
          transactionId: getTransactionId(item),
          type: getTransactionType(item),
          amount: getTransactionAmount(item),
          fromUser: item.from_user_id ?? "",
          toUser: item.to_user_id ?? "",
          projectId: item.project_id ?? "",
          date: validDate ? parsedDate : rawDate,
        });
      });

      const header = worksheet.getRow(1);
      header.height = 26;
      header.font = {
        bold: true,
        color: { argb: "FFFFFFFF" },
        size: 11,
      };
      header.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF087F5B" },
      };
      header.alignment = {
        vertical: "middle",
        horizontal: "center",
        wrapText: true,
      };

      worksheet.views = [{ state: "frozen", ySplit: 1 }];
      worksheet.autoFilter = {
        from: "A1",
        to: `G${worksheet.rowCount}`,
      };

      worksheet.eachRow((row, rowNumber) => {
        if (rowNumber > 1) {
          row.alignment = {
            vertical: "middle",
            horizontal: "left",
            wrapText: true,
          };

          row.getCell(3).numFmt = '#,##0.00';

          if (row.getCell(7).value instanceof Date) {
            row.getCell(7).numFmt = "dd-mmm-yyyy hh:mm";
          }
        }
      });

      const buffer = await workbook.xlsx.writeBuffer();

      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });

      url = URL.createObjectURL(blob);

      const link = document.createElement("a");
      link.href = url;
      link.download = `blue-carbon-transactions-${new Date()
        .toISOString()
        .slice(0, 10)}.xlsx`;

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      showToast(
        "Carbon credit transactions Excel download started successfully.",
        "success"
      );
    } catch (err) {
      console.error("Excel export failed:", err);

      showToast(
        "Unable to export carbon credit transactions to Excel. Please try again.",
        "error"
      );
    } finally {
      if (url) {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    }
  };

  // ==========================================
  // TRANSACTION DISPLAY HELPERS
  // ==========================================

  const getTypeClass = (type) => {
    if (type === "ISSUE") return "issued";
    if (type === "TRANSFER") return "transferred";
    return "retired";
  };

  const getDate = (value) => {
    if (!value) return "—";

    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? String(value)
      : date.toLocaleString("en-IN");
  };

  // ==========================================
  // RENDER
  // ==========================================

  return (
    <div className="credits-page">
      <style>{`
        .credits-page { width: 100%; color: #1f2937; }
        .credits-header {
          display: flex; justify-content: space-between;
          align-items: center; flex-wrap: wrap; gap: 16px;
          margin-bottom: 22px;
        }
        .credits-header h2 {
          color: #173d32; font-size: 25px; margin: 0 0 6px;
        }
        .credits-header p {
          color: #718096; margin: 0; font-size: 13px;
        }
        .credits-actions {
          display: flex; flex-wrap: wrap; gap: 9px;
        }
        .credits-btn {
          display: inline-flex; align-items: center;
          justify-content: center; gap: 8px;
          padding: 10px 14px; border: 1px solid #dce8e2;
          border-radius: 8px; background: white;
          color: #315b49; font-weight: 600;
          font-size: 12px; cursor: pointer;
        }
        .credits-btn:disabled { opacity: .5; cursor: not-allowed; }
        .credits-btn-primary {
          background: #087f5b; border-color: #087f5b; color: white;
        }
        .credits-notice {
          padding: 11px 14px; border-radius: 8px;
          background: #edf7f1; border: 1px solid #d8eadd;
          color: #37634b; font-size: 12px; margin-bottom: 18px;
        }
        .credits-message {
          padding: 12px 14px; border-radius: 8px;
          margin-bottom: 16px; font-size: 13px;
        }
        .credits-error {
          background: #fff0f0; border: 1px solid #f5d0d0;
          color: #bd3c3c;
        }
        .credits-success {
          background: #eaf8ef; border: 1px solid #ccebd5;
          color: #167044;
        }
        .credits-balance-panel {
          display: flex; justify-content: space-between;
          align-items: center; gap: 20px; flex-wrap: wrap;
          background: linear-gradient(120deg, #0b5e45, #12815d);
          border-radius: 13px; padding: 25px; color: white;
          margin-bottom: 20px;
          box-shadow: 0 8px 22px rgba(11, 94, 69, .13);
        }
        .credits-balance-panel h3 {
          margin: 0 0 8px; font-size: 14px;
          font-weight: 500; opacity: .9;
        }
        .credits-balance-panel strong { font-size: 34px; }
        .credits-balance-panel p {
          margin: 7px 0 0; font-size: 11px; opacity: .8;
        }
        .credits-stats {
          display: grid; grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 15px; margin-bottom: 23px;
        }
        .credit-stat {
          background: white; border: 1px solid #e7eee9;
          border-radius: 11px; padding: 18px; min-width: 0;
        }
        .credit-stat-top {
          display: flex; justify-content: space-between;
          align-items: center; gap: 10px; margin-bottom: 14px;
        }
        .credit-stat-label { font-size: 12px; color: #758477; }
        .credit-stat-icon {
          width: 37px; height: 37px; border-radius: 9px;
          display: flex; align-items: center; justify-content: center;
        }
        .credit-stat h3 {
          font-size: 23px; margin: 0 0 5px; color: #203d31;
        }
        .credit-stat small { font-size: 11px; color: #8b978e; }
        .credits-section {
          background: white; border: 1px solid #e7eee9;
          border-radius: 12px; padding: 20px; margin-bottom: 22px;
        }
        .credits-section-heading {
          display: flex; align-items: center;
          justify-content: space-between; gap: 12px;
          flex-wrap: wrap; margin-bottom: 18px;
        }
        .credits-section-heading h3 {
          margin: 0; font-size: 17px; color: #244b39;
        }
        .credits-section-heading p {
          margin: 5px 0 0; color: #849087; font-size: 12px;
        }
        .credits-filters {
          display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 17px;
        }
        .credits-search { flex: 1; min-width: 180px; position: relative; }
        .credits-search svg {
          position: absolute; left: 11px; top: 11px; color: #87958b;
        }
        .credits-search input, .credits-filters select {
          width: 100%; box-sizing: border-box; padding: 10px 12px;
          border: 1px solid #e1e9e3; border-radius: 8px;
          outline: none; font-size: 12px; background: white;
        }
        .credits-search input { padding-left: 35px; }
        .credits-filters select { width: auto; min-width: 150px; }
        .credits-table-wrap { width: 100%; overflow-x: auto; }
        .credits-table {
          width: 100%; border-collapse: collapse; min-width: 700px;
        }
        .credits-table th {
          text-align: left; font-size: 10px; color: #849087;
          background: #f7faf8; padding: 13px 11px; white-space: nowrap;
        }
        .credits-table td {
          padding: 14px 11px; border-bottom: 1px solid #edf1ee;
          font-size: 11px; color: #526258; white-space: nowrap;
        }
        .credit-type {
          display: inline-block; padding: 5px 9px;
          border-radius: 20px; font-size: 10px; font-weight: 700;
        }
        .credit-type.issued { color: #087f5b; background: #e4f5ed; }
        .credit-type.transferred { color: #2463a6; background: #e8f1fb; }
        .credit-type.retired { color: #9b5b1c; background: #fff1df; }
        .credits-empty { text-align: center; padding: 42px 15px; color: #8b978e; }
        .credits-empty svg { margin-bottom: 10px; color: #9ab8a5; }
        .credits-empty h4 { color: #45604e; margin: 0 0 7px; font-size: 15px; }
        .credits-empty p { font-size: 12px; margin: 0; }
        .credits-modal-overlay {
          position: fixed; inset: 0; background: rgba(15, 35, 26, .58);
          z-index: 1000; display: flex; align-items: center;
          justify-content: center; padding: 16px;
        }
        .credits-modal {
          background: white; width: 100%; max-width: 460px;
          max-height: 90vh; overflow-y: auto; border-radius: 14px;
          padding: 23px; box-shadow: 0 15px 50px rgba(0,0,0,.2);
        }
        .credits-modal-header {
          display: flex; justify-content: space-between;
          align-items: center; margin-bottom: 19px;
        }
        .credits-modal-header h3 {
          margin: 0; color: #244b39; font-size: 18px;
        }
        .credits-modal-close {
          border: none; background: #f1f5f2;
          border-radius: 7px; padding: 7px; cursor: pointer;
        }
        .credits-form-field {
          display: flex; flex-direction: column;
          gap: 7px; margin-bottom: 15px;
        }
        .credits-form-field label {
          font-size: 12px; font-weight: 600; color: #53685b;
        }
        .credits-form-field input, .credits-form-field select {
          padding: 11px 12px; border: 1px solid #dfe8e1;
          border-radius: 8px; outline: none; font-size: 13px;
          width: 100%; box-sizing: border-box; background: white;
        }
        .credits-form-note {
          color: #829087; font-size: 11px;
          line-height: 1.5; margin: 0 0 15px;
        }
        .credits-modal-actions {
          display: flex; justify-content: flex-end;
          gap: 10px; margin-top: 20px;
        }
        .credits-loading { padding: 45px; text-align: center; color: #718096; }
        @media(max-width: 850px) {
          .credits-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media(max-width: 550px) {
          .credits-stats { grid-template-columns: 1fr 1fr; gap: 9px; }
          .credit-stat { padding: 13px; }
          .credit-stat h3 { font-size: 19px; }
          .credits-section { padding: 14px; }
          .credits-balance-panel { padding: 19px; }
          .credits-balance-panel strong { font-size: 27px; }
        }

/* Premium carbon credit statistics cards */
.credits-stats {
  gap: 18px;
  margin-bottom: 26px;
}

.credit-stat {
  position: relative;
  overflow: hidden;
  min-height: 142px;
  padding: 21px;
  border: 1px solid #e5ede7;
  border-top: 3px solid #087f5b;
  border-radius: 13px;
  background: linear-gradient(145deg, #ffffff 0%, #fbfefc 100%);
  box-shadow: 0 3px 12px rgba(31, 73, 49, 0.045);
  transition: transform 180ms ease, box-shadow 180ms ease,
    border-color 180ms ease;
}

.credit-stat:nth-child(2) {
  border-top-color: #3476b8;
}

.credit-stat:nth-child(3) {
  border-top-color: #c47b27;
}

.credit-stat:hover {
  transform: translateY(-4px);
  box-shadow: 0 10px 24px rgba(31, 73, 49, 0.10);
}

.credit-stat-top {
  margin-bottom: 17px;
}

.credit-stat-label {
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.15px;
  color: #607568;
}

.credit-stat-icon {
  width: 43px;
  height: 43px;
  flex-shrink: 0;
  border-radius: 12px;
  box-shadow: inset 0 0 0 1px rgba(20, 70, 43, 0.045);
}

.credit-stat h3 {
  margin: 0 0 7px;
  color: #203d31;
  font-size: 30px;
  font-weight: 750;
  line-height: 1.15;
  letter-spacing: -0.8px;
  font-variant-numeric: tabular-nums;
}

.credit-stat small {
  display: block;
  color: #829087;
  font-size: 11px;
  line-height: 1.55;
}

@media(max-width: 550px) {
  .credit-stat {
    min-height: 130px;
    padding: 15px;
  }

  .credit-stat-top {
    margin-bottom: 13px;
  }

  .credit-stat-icon {
    width: 36px;
    height: 36px;
  }

  .credit-stat h3 {
    font-size: 22px;
  }
}
      `}</style>

      {/* PAGE HEADER */}
      <div className="credits-header">
        <div>
          <h2>Carbon Credits</h2>
          <p>Manage and track your blue carbon credit transactions.</p>
        </div>

        <div className="credits-actions">
          <button
            className="credits-btn"
            onClick={loadCredits}
            disabled={loading}
          >
            <RefreshCw size={15} />
            Refresh
          </button>

          <button
            className="credits-btn"
            onClick={exportCSV}
            disabled={loading}
          >
            <Download size={15} />
            Export CSV
          </button>
          <button
            className="credits-btn"
            onClick={exportExcel}
            disabled={loading}
          >
            <Download size={15} />
            Export Excel
          </button>
        </div>
      </div>

      {/* SECURITY NOTICE */}
      <div className="credits-notice">
        <ShieldCheck size={15} style={{ verticalAlign: "middle" }} />{" "}
        Your credit balance and transaction records are loaded directly
        from the authenticated backend.
      </div>

      {error && !showModal && (
        <div className="credits-message credits-error">{error}</div>
      )}

      {success && (
        <div className="credits-message credits-success">{success}</div>
      )}

      {/* LOADING */}
      {loading ? (
        <div className="credits-loading">
          <RefreshCw size={24} />
          <p>Loading carbon credit data...</p>
        </div>
      ) : (
        <>
          {/* BALANCE PANEL */}
          <div className="credits-balance-panel">
            <div>
              <h3>Available Carbon Credits</h3>
              <strong>{formatNumber(balance)} tCO₂e</strong>
              <p>Current balance from your carbon credit account</p>
            </div>
            <Wallet size={47} />
          </div>

          {/* STATISTICS */}
          <div className="credits-stats">
            <div className="credit-stat">
              <div className="credit-stat-top">
                <span className="credit-stat-label">Credits Issued</span>
                <div className="credit-stat-icon" style={{ background: "#e5f5ed", color: "#087f5b" }}>
                  <Coins size={19} />
                </div>
              </div>
              <h3>{formatNumber(totals.issued)}</h3>
              <small>tCO₂e issued to your account</small>
            </div>

            <div className="credit-stat">
              <div className="credit-stat-top">
                <span className="credit-stat-label">Credits Transferred</span>
                <div className="credit-stat-icon" style={{ background: "#e8f2fc", color: "#3476b8" }}>
                  <ArrowLeftRight size={19} />
                </div>
              </div>
              <h3>{formatNumber(totals.transferred)}</h3>
              <small>tCO₂e sent to other accounts</small>
            </div>

            <div className="credit-stat">
              <div className="credit-stat-top">
                <span className="credit-stat-label">Credits Retired</span>
                <div className="credit-stat-icon" style={{ background: "#fff2e3", color: "#c47b27" }}>
                  <CheckCircle size={19} />
                </div>
              </div>
              <h3>{formatNumber(totals.retired)}</h3>
              <small>tCO₂e permanently retired</small>
            </div>
          </div>

          {/* CREDIT OPERATIONS */}
          <div className="credits-section">
            <div className="credits-section-heading">
              <div>
                <h3>Credit Operations</h3>
                <p>Perform authorized operations on your credit account.</p>
              </div>
            </div>

            <div className="credits-actions">
              <button
                className="credits-btn credits-btn-primary"
                onClick={() => openAction("TRANSFER")}
              >
                <Send size={15} />
                Transfer Credits
              </button>

              <button
                className="credits-btn"
                onClick={() => openAction("RETIRE")}
              >
                <Archive size={15} />
                Retire Credits
              </button>

              {isAdmin && (
                <button
                  className="credits-btn"
                  onClick={() => openAction("ISSUE")}
                >
                  <Plus size={15} />
                  Issue Credits
                </button>
              )}
            </div>
          </div>

          {/* TRANSACTION HISTORY */}
          <div className="credits-section">
            <div className="credits-section-heading">
              <div>
                <h3>Transaction History</h3>
                <p>Backend-recorded issuance, transfers and retirement.</p>
              </div>

              <span style={{ color: "#829087", fontSize: 12 }}>
                {filteredTransactions.length} records
              </span>
            </div>

            <div className="credits-filters">
              <div className="credits-search">
                <Search size={15} />
                <input
                  placeholder="Search transaction or project ID..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>

              <select
                value={filterType}
                onChange={(event) => setFilterType(event.target.value)}
                aria-label="Filter transactions"
              >
                <option value="ALL">All Transactions</option>
                <option value="ISSUE">Issued</option>
                <option value="TRANSFER">Transferred</option>
                <option value="RETIRE">Retired</option>
              </select>
            </div>

            {filteredTransactions.length === 0 ? (
              <div className="credits-empty">
                <Coins size={37} />
                <h4>
                  {transactions.length === 0
                    ? "No credit transactions yet"
                    : "No matching transactions"}
                </h4>
                <p>
                  {transactions.length === 0
                    ? "Your backend transaction records will appear here."
                    : "Try changing your search or filter."}
                </p>
              </div>
            ) : (
              <div className="credits-table-wrap">
                <table className="credits-table">
                  <thead>
                    <tr>
                      <th>TRANSACTION ID</th>
                      <th>TYPE</th>
                      <th>AMOUNT</th>
                      <th>FROM USER</th>
                      <th>TO USER</th>
                      <th>PROJECT ID</th>
                      <th>DATE</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredTransactions.map((item, index) => {
                      const type = getTransactionType(item);

                      return (
                        <tr key={getTransactionId(item) + index}>
                          <td>
                            <div style={{
                              display: "grid",
                              gridTemplateColumns: "minmax(0, max-content) 22px",
                              alignItems: "center",
                              columnGap: "4px",
                              width: "100%",
                              maxWidth: "260px",
                            }}>
                              <span>{getTransactionId(item)}</span>
                              <button
                                type="button"
                                onClick={() => handleCopyTransactionId(getTransactionId(item))}
                                disabled={getTransactionId(item) === "N/A"}
                                title="Copy Transaction ID"
                                aria-label="Copy Transaction ID"
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  padding: "5px",
                                  border: "1px solid var(--border-color, #dce5e1)",
                                  borderRadius: "6px",
                                  background: "transparent",
                                  color: "var(--text-secondary, #64748b)",
                                  cursor: getTransactionId(item) === "N/A" ? "not-allowed" : "pointer",
                                  opacity: getTransactionId(item) === "N/A" ? 0.45 : 1,
                                }}
                              >
                                <Copy size={14} />
                              </button>
                            </div>
                          </td>
                          <td>
                            <span className={`credit-type ${getTypeClass(type)}`}>
                              {type || "UNKNOWN"}
                            </span>
                          </td>
                          <td style={{ fontWeight: 700 }}>
                            {formatNumber(getTransactionAmount(item))} tCO₂e
                          </td>
                          <td>{item.from_user_id ?? "—"}</td>
                          <td>{item.to_user_id ?? "—"}</td>
                          <td>{item.project_id ?? "—"}</td>
                          <td>{getDate(item.created_at)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* CREDIT OPERATION MODAL */}
      {showModal && (
        <div
          className="credits-modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <div
            className="credits-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="credits-modal-title"
          >
            <div className="credits-modal-header">
              <h3 id="credits-modal-title">
                {actionType === "ISSUE"
                  ? "Issue Carbon Credits"
                  : actionType === "TRANSFER"
                    ? "Transfer Carbon Credits"
                    : "Retire Carbon Credits"}
              </h3>

              <button
                className="credits-modal-close"
                onClick={closeModal}
                disabled={submitting}
                aria-label="Close dialog"
              >
                <XCircle size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              {error && (
                <div className="credits-message credits-error">{error}</div>
              )}

              <div className="credits-form-field">
                <label>Amount (whole tCO₂e) *</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={form.amount}
                  onChange={(event) =>
                    setForm((previous) => ({
                      ...previous,
                      amount: event.target.value,
                    }))
                  }
                  placeholder="Enter credit amount"
                />
              </div>

              {actionType !== "RETIRE" && (
                <div className="credits-form-field">
                  <label>Recipient User ID *</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={form.recipient_user_id}
                    onChange={(event) =>
                      setForm((previous) => ({
                        ...previous,
                        recipient_user_id: event.target.value,
                      }))
                    }
                    placeholder="Enter recipient account ID"
                  />
                </div>
              )}

              {actionType === "ISSUE" && (
                <div className="credits-form-field">
                  <label>Verified Project *</label>

                  {projectsLoading ? (
                    <p className="credits-form-note">
                      <RefreshCw size={13} style={{ verticalAlign: "middle", marginRight: 6 }} />
                      Loading verified projects...
                    </p>
                  ) : projectsError ? (
                    <div className="credits-message credits-error">
                      <p style={{ margin: "0 0 10px" }}>{projectsError}</p>
                      <button
                        type="button"
                        className="credits-btn"
                        onClick={loadVerifiedProjects}
                      >
                        <RefreshCw size={13} />
                        Retry
                      </button>
                    </div>
                  ) : verifiedProjects.length === 0 ? (
                    <p className="credits-form-note">
                      No verified projects are currently available.
                      Please verify a project before issuing credits.
                    </p>
                  ) : (
                    <select
                      required
                      value={form.project_id}
                      onChange={(event) =>
                        setForm((previous) => ({
                          ...previous,
                          project_id: event.target.value,
                        }))
                      }
                    >
                      <option value="">Select a verified project</option>

                      {verifiedProjects.map((project) => {
                        const projectId =
                          project.project_id ||
                          project._id ||
                          project.id;

                        return (
                          <option
                            key={String(projectId)}
                            value={String(projectId)}
                          >
                            {project.name ||
                              project.project_name ||
                              "Unnamed Project"}
                            {" — "}
                            {project.location ||
                              project.state ||
                              "Location unavailable"}
                          </option>
                        );
                      })}
                    </select>
                  )}
                </div>
              )}

              <p className="credits-form-note">
                {actionType === "ISSUE"
                  ? "Issuance is restricted to administrators and verified projects."
                  : actionType === "TRANSFER"
                    ? `Your current balance is ${formatNumber(balance)} tCO₂e.`
                    : "Retired credits are permanently removed from your available balance."}
              </p>

              <div className="credits-modal-actions">
                <button
                  type="button"
                  className="credits-btn"
                  onClick={closeModal}
                  disabled={submitting}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="credits-btn credits-btn-primary"
                  disabled={
                    submitting ||
                    (actionType === "ISSUE" &&
                      (projectsLoading ||
                        Boolean(projectsError) ||
                        verifiedProjects.length === 0))
                  }
                >
                  {submitting ? (
                    "Processing..."
                  ) : (
                    <>
                      <CheckCircle size={15} />
                      Confirm Transaction
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default Credits;
