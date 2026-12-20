
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Award,
  FileCheck,
  Download,
  Search,
  RefreshCw,
  Leaf,
  CalendarDays,
  User,
  Hash,
  CheckCircle2,
  X,
  Eye,
  ShieldCheck,
  ArrowUpRight,
  Sprout,
  FileBadge,
  Clock3,
} from "lucide-react";
import { certificateAPI } from "../services/api";
import { useToast } from "../context/useToast";
import "./Certificates.css";

/* =========================================================
   HELPERS
========================================================= */

const formatDate = (value) => {
  if (!value) return "Not available";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not available";

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
};

const formatDateTime = (value) => {
  if (!value) return "Not available";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not available";

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const getCertificateNumber = (certificate) =>
  certificate?.certificate_number ||
  certificate?.certificateNumber ||
  certificate?._id ||
  "Certificate";

const getBeneficiary = (certificate) =>
  certificate?.beneficiary_name ||
  certificate?.beneficiaryName ||
  certificate?.username ||
  "Registry Participant";

const getAmount = (certificate) =>
  Number(
    certificate?.retired_amount ??
      certificate?.retiredAmount ??
      certificate?.amount ??
      0
  );

const getUnit = (certificate) => certificate?.unit || "tCO₂e";

const getPurpose = (certificate) =>
  certificate?.retirement_purpose ||
  certificate?.retirementPurpose ||
  "Carbon credit retirement";

const getStatus = (certificate) => certificate?.status || "Issued";

const getTransactionId = (certificate) =>
  certificate?.transaction_id ||
  certificate?.transactionId ||
  "Not available";

const getCreatedAt = (certificate) =>
  certificate?.created_at || certificate?.createdAt || null;

const getUserName = (certificate) =>
  certificate?.username || "Not available";

const getCertificateId = (certificate) =>
  certificate?._id ||
  certificate?.certificate_id ||
  certificate?.id ||
  "";

const normalizeCertificates = (response) => {
  if (Array.isArray(response)) return response;

  if (Array.isArray(response?.certificates)) {
    return response.certificates;
  }

  if (Array.isArray(response?.results)) {
    return response.results;
  }

  if (Array.isArray(response?.data?.certificates)) {
    return response.data.certificates;
  }

  if (Array.isArray(response?.data)) {
    return response.data;
  }

  return [];
};

/* =========================================================
   PDF DECORATIONS
========================================================= */

const drawLeaf = (
  doc,
  x,
  y,

  scale = 1,
  color = [53, 147, 109]
) => {
  doc.setDrawColor(...color);
  doc.setFillColor(...color);

  doc.ellipse(
    x,
    y,
    3.1 * scale,
    7 * scale,
    "FD"
  );

  doc.setDrawColor(230, 246, 235);
  doc.setLineWidth(0.25);

  doc.line(
    x,
    y - 5.5 * scale,
    x,
    y + 5.5 * scale
  );
};

const drawCornerDecoration = (
  doc,
  x,
  y,
  flipX = 1,
  flipY = 1
) => {
  const green = [53, 147, 109];

  doc.setDrawColor(...green);
  doc.setLineWidth(0.65);

  doc.line(x, y, x + 17 * flipX, y);
  doc.line(x, y, x, y + 17 * flipY);

  drawLeaf(
    doc,
    x + 5 * flipX,
    y + 5 * flipY,
    45 * flipX,
    0.65,
    green
  );

  drawLeaf(
    doc,
    x + 10 * flipX,
    y + 9 * flipY,
    -35 * flipX,
    0.55,
    green
  );

  drawLeaf(
    doc,
    x + 5 * flipX,
    y + 12 * flipY,
    75 * flipX,
    0.5,
    green
  );
};

/* =========================================================
   PREMIUM PDF CERTIFICATE
========================================================= */

const drawCertificatePDF = async (certificate) => {
  const { default: jsPDF } = await import("jspdf");

  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
    compress: true,
  });

  const pageWidth = 297;
  const pageHeight = 210;

  const forest = [18, 61, 48];
  const deepGreen = [25, 83, 62];
  const green = [53, 147, 109];
  const paleGreen = [244, 249, 245];
  const textColor = [39, 62, 49];
  const muted = [104, 126, 111];
  const white = [255, 255, 255];

  const beneficiary = getBeneficiary(certificate);
  const certificateNumber = getCertificateNumber(certificate);
  const amount = getAmount(certificate);
  const unit = getUnit(certificate);
  const purpose = getPurpose(certificate);
  const transactionId = getTransactionId(certificate);
  const createdAt = getCreatedAt(certificate);
  const username = getUserName(certificate);
  const status = getStatus(certificate);

  const drawCentered = (
    text,
    y,
    fontSize,
    color,
    font = "helvetica",
    style = "normal"
  ) => {
    doc.setFont(font, style);
    doc.setFontSize(fontSize);
    doc.setTextColor(...color);

    doc.text(String(text), pageWidth / 2, y, {
      align: "center",
    });
  };

  const drawLabel = (text, x, y) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(...muted);

    doc.text(text.toUpperCase(), x, y);
  };

  const drawValue = (
    text,
    x,
    y,
    maxWidth,
    fontSize = 9
  ) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(fontSize);
    doc.setTextColor(...textColor);

    const lines = doc.splitTextToSize(
      String(text || "Not available"),
      maxWidth
    );

    doc.text(lines.slice(0, 2), x, y);
  };

  /* BACKGROUND */

  doc.setFillColor(...paleGreen);
  doc.rect(0, 0, pageWidth, pageHeight, "F");

  /* MAIN WHITE PANEL */

  doc.setFillColor(...white);
  doc.roundedRect(8, 8, 281, 194, 2, 2, "F");

  /* PREMIUM DOUBLE BORDER */

  doc.setDrawColor(...forest);
  doc.setLineWidth(2.2);
  doc.rect(10, 10, 277, 190);

  doc.setDrawColor(...green);
  doc.setLineWidth(0.45);
  doc.rect(13, 13, 271, 184);

  doc.setDrawColor(190, 221, 199);
  doc.setLineWidth(0.3);
  doc.rect(15, 15, 267, 180);

  /* BOTANICAL CORNERS */

  drawCornerDecoration(doc, 19, 19, 1, 1);
  drawCornerDecoration(doc, 278, 19, -1, 1);
  drawCornerDecoration(doc, 19, 191, 1, -1);
  drawCornerDecoration(doc, 278, 191, -1, -1);

  /* REGISTRY IDENTITY */

  doc.setFillColor(...forest);
  doc.roundedRect(116, 19, 65, 10, 2, 2, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...white);

  doc.text("BCR", pageWidth / 2, 25.5, {
    align: "center",
  });

  drawCentered(
    "BLUE CARBON REGISTRY",
    36,
    10,
    forest,
    "helvetica",
    "bold"
  );

  drawCentered(
    "Verified Carbon Retirement Record",
    41.5,
    7,
    muted
  );

  /* DIVIDER */

  doc.setDrawColor(...green);
  doc.setLineWidth(0.5);
  doc.line(92, 47, 205, 47);

  doc.setFillColor(...green);
  doc.circle(pageWidth / 2, 47, 1.4, "F");

  /* CERTIFICATE TITLE */

  drawCentered(
    "CERTIFICATE OF",
    59,
    11,
    deepGreen,
    "times",
    "bold"
  );

  drawCentered(
    "CARBON CREDIT RETIREMENT",
    70,
    17,
    forest,
    "times",
    "bold"
  );

  drawCentered(
    "This certificate formally records the retirement of verified carbon credits",
    79,
    8,
    muted
  );

  drawCentered(
    "from the Blue Carbon Registry.",
    84,
    8,
    muted
  );

  /* BENEFICIARY PANEL */

  doc.setFillColor(...paleGreen);
  doc.roundedRect(39, 91, 219, 31, 2, 2, "F");

  doc.setDrawColor(207, 229, 211);
  doc.setLineWidth(0.35);
  doc.roundedRect(39, 91, 219, 31, 2, 2, "S");

  drawCentered(
    "CERTIFICATE ISSUED TO",
    99,
    7,
    muted,
    "helvetica",
    "bold"
  );

  const beneficiaryLines = doc.splitTextToSize(
    beneficiary,
    200
  );

  doc.setFont("times", "bold");

  doc.setFontSize(
    beneficiaryLines.length > 1 ? 16 : 20
  );

  doc.setTextColor(...forest);

  doc.text(
    beneficiaryLines.slice(0, 2),
    pageWidth / 2,
    111,
    { align: "center" }
  );

  /* RETIRED AMOUNT PANEL */

  doc.setFillColor(...forest);
  doc.roundedRect(83, 129, 131, 29, 2, 2, "F");

  doc.setTextColor(209, 235, 216);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);

  doc.text(
    "TOTAL CARBON CREDITS RETIRED",
    pageWidth / 2,
    137,
    { align: "center" }
  );

  doc.setTextColor(...white);
  doc.setFont("times", "bold");
  doc.setFontSize(21);

  doc.text(
    `${amount.toLocaleString("en-IN")} ${unit}`,
    pageWidth / 2,
    151,
    { align: "center" }
  );

  /* CERTIFICATE DETAILS */

  const leftX = 43;
  const rightX = 158;
  const firstY = 169;

  drawLabel("Certificate number", leftX, firstY);
  drawValue(certificateNumber, leftX, firstY + 5, 102, 8);

  drawLabel("Retirement date", rightX, firstY);
  drawValue(formatDate(createdAt), rightX, firstY + 5, 95, 8);

  drawLabel("Retirement purpose", leftX, 183);
  drawValue(purpose, leftX, 188, 102, 7);

  drawLabel("Registry status", rightX, 183);
  drawValue(status, rightX, 188, 95, 8);

  /* FOOTER */

  doc.setDrawColor(207, 229, 211);
  doc.setLineWidth(0.3);
  doc.line(42, 194, 255, 194);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(5.8);
  doc.setTextColor(...muted);

  doc.text(
    "Generated by Blue Carbon Registry  |  Digital record of carbon credit retirement",
    pageWidth / 2,
    198,
    { align: "center" }
  );

  /* PDF METADATA */

  doc.setProperties({
    title: `Carbon Credit Retirement Certificate - ${certificateNumber}`,
    subject: `Certificate: ${certificateNumber}; Transaction: ${transactionId}; Account: ${username}`,
    author: "Blue Carbon Registry",
    creator: "Blue Carbon Registry",
    keywords:
      "Blue Carbon, Carbon Credit, Retirement Certificate, tCO2e",
  });

  /* DOWNLOAD */

  const safeName = String(certificateNumber)
    .replace(/[^a-zA-Z0-9-_]/g, "-")
    .slice(0, 80);

  doc.save(`Blue-Carbon-Retirement-${safeName}.pdf`);
};

/* =========================================================
   CERTIFICATES PAGE
========================================================= */

const Certificates = () => {
  const { showToast } = useToast();

  const [certificates, setCertificates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCertificate, setSelectedCertificate] =
    useState(null);
  const [downloadingId, setDownloadingId] = useState(null);

  /* FETCH CERTIFICATES */

  const fetchCertificates = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setError("");

      try {
        const response = await certificateAPI.getAll();

        setCertificates(normalizeCertificates(response));
      } catch (err) {
        console.error("Failed to load certificates:", err);

        const message =
          err?.response?.data?.detail ||
          err?.response?.data?.message ||
          err?.message ||
          "Unable to load retirement certificates. Please try again.";

        setError(message);
        showToast(message, "error");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    let cancelled = false;

    Promise.resolve().then(() => {
      if (!cancelled) {
        fetchCertificates();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [fetchCertificates]);

  /* SEARCH */

  const filteredCertificates = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    if (!query) return certificates;

    return certificates.filter((certificate) => {
      const searchable = [
        getCertificateNumber(certificate),
        getBeneficiary(certificate),
        getUserName(certificate),
        getPurpose(certificate),
        getTransactionId(certificate),
        getStatus(certificate),
      ]
        .join(" ")
        .toLowerCase();

      return searchable.includes(query);
    });
  }, [certificates, searchTerm]);

  /* STATISTICS */

  const totalRetired = useMemo(
    () =>
      certificates.reduce(
        (sum, item) => sum + getAmount(item),
        0
      ),
    [certificates]
  );

  /* DOWNLOAD CERTIFICATE */

  const handleDownload = async (certificate) => {
    const id =
      getCertificateId(certificate) ||
      getCertificateNumber(certificate);

    if (downloadingId !== null) return;

    try {
      setDownloadingId(id);

      await drawCertificatePDF(certificate);

      showToast(
        "Certificate PDF download has been started successfully.",
        "success"
      );
    } catch (err) {
      console.error("Certificate PDF generation failed:", err);

      showToast(
        "Unable to generate the certificate PDF. Please try again.",
        "error"
      );
    } finally {
      setDownloadingId(null);
    }
  };

  /* MODAL */

  const closeModal = () => {
    setSelectedCertificate(null);
  };

  useEffect(() => {
    if (!selectedCertificate) return undefined;

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        closeModal();
      }
    };

    window.addEventListener("keydown", handleEscape);

    return () => {
      window.removeEventListener("keydown", handleEscape);
    };
  }, [selectedCertificate]);

  /* =====================================================
     RENDER
  ===================================================== */

  return (
    <div className="certificates-page">

      {/* HERO */}

      <section className="certificates-hero">
        <div className="certificates-hero-content">

          <div className="certificates-eyebrow">
            <span className="certificates-eyebrow-icon">
              <Leaf size={15} />
            </span>

            BLUE CARBON REGISTRY
          </div>

          <h1>Retirement Certificates</h1>

          <p>
            A permanent record of your contribution to
            carbon reduction and healthier coastal ecosystems.
          </p>

          <div className="certificates-hero-meta">
            <span>
              <ShieldCheck size={15} />
              Verified retirement records
            </span>

            <span>
              <FileCheck size={15} />
              Downloadable PDF certificates
            </span>
          </div>
        </div>

        <div className="certificates-hero-art" aria-hidden="true">
          <div className="hero-art-ring hero-art-ring-one" />
          <div className="hero-art-ring hero-art-ring-two" />

          <div className="hero-art-circle">
            <Sprout size={66} strokeWidth={1.2} />
          </div>

          <span className="hero-art-leaf hero-art-leaf-one">
            <Leaf size={27} />
          </span>

          <span className="hero-art-leaf hero-art-leaf-two">
            <Leaf size={19} />
          </span>
        </div>
      </section>

      {/* STATISTICS */}

      <section className="certificates-stats">

        <div className="certificate-stat-card">
          <div className="certificate-stat-icon">
            <FileBadge size={21} />
          </div>

          <div>
            <span className="certificate-stat-label">
              Total certificates
            </span>

            <strong>{certificates.length}</strong>

            <small>Issued retirement records</small>
          </div>
        </div>

        <div className="certificate-stat-card">
          <div className="certificate-stat-icon">
            <Leaf size={21} />
          </div>

          <div>
            <span className="certificate-stat-label">
              Total credits retired
            </span>

            <strong>
              {totalRetired.toLocaleString("en-IN")}
            </strong>

            <small>tCO₂e permanently retired</small>
          </div>
        </div>

        <div className="certificate-stat-card">
          <div className="certificate-stat-icon">
            <ShieldCheck size={21} />
          </div>

          <div>
            <span className="certificate-stat-label">
              Certificate status
            </span>

            <strong>Recorded</strong>

            <small>Stored in registry records</small>
          </div>
        </div>

      </section>

      {/* CERTIFICATE LIST */}

      <section className="certificates-main">

        <div className="certificates-section-heading">

          <div>
            <span className="certificates-section-kicker">
              YOUR RECORDS
            </span>

            <h2>Issued certificates</h2>

            <p>
              View your retirement records and download
              their certificates.
            </p>
          </div>

          <button
            className="certificates-refresh-button"
            type="button"
            onClick={() => fetchCertificates(true)}
            disabled={refreshing || loading}
          >
            <RefreshCw
              size={16}
              className={
                refreshing ? "certificates-spinning" : ""
              }
            />

            {refreshing ? "Refreshing" : "Refresh"}
          </button>

        </div>

        {/* SEARCH */}

        <div className="certificates-toolbar">

          <div className="certificates-search">
            <Search size={18} />

            <input
              type="text"
              placeholder="Search by certificate number, beneficiary or purpose..."
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              aria-label="Search certificates"
            />

            {searchTerm && (
              <button
                type="button"
                className="certificates-clear-search"
                onClick={() => setSearchTerm("")}
                aria-label="Clear search"
              >
                <X size={16} />
              </button>
            )}
          </div>

          <span className="certificates-result-count">
            {filteredCertificates.length}{" "}
            {filteredCertificates.length === 1 ? "record" : "records"}
          </span>

        </div>

        {/* ERROR */}

        {error && (
          <div className="certificates-error">

            <div className="certificates-error-icon">
              <FileCheck size={19} />
            </div>

            <div>
              <strong>Could not load certificates</strong>
              <p>{error}</p>
            </div>

            <button
              type="button"
              onClick={() => fetchCertificates()}
            >
              Try again
            </button>

          </div>
        )}

        {/* LOADING */}

        {loading ? (
          <div className="certificates-loading">

            <div className="certificates-loader" />

            <strong>Loading your certificates</strong>

            <span>
              Retrieving your retirement records...
            </span>

          </div>

        ) : !error && filteredCertificates.length === 0 ? (

          <div className="certificates-empty">

            <div className="certificates-empty-icon">
              {searchTerm ? <Search size={29} /> : <Award size={32} />}
            </div>

            <h3>
              {searchTerm
                ? "No matching certificates"
                : "No certificates yet"}
            </h3>

            <p>
              {searchTerm
                ? "Try a different search term or clear your search."
                : "When you retire carbon credits, your issued retirement certificates will appear here."}
            </p>

            {searchTerm && (
              <button
                className="certificates-empty-button"
                type="button"
                onClick={() => setSearchTerm("")}
              >
                Clear search
              </button>
            )}

          </div>

        ) : (

          <div className="certificates-list">

            {filteredCertificates.map((certificate, index) => {
              const certificateId =
                getCertificateId(certificate) ||
                getCertificateNumber(certificate);

              const isDownloading =
                downloadingId === certificateId;

              return (
                <article
                  className="certificate-card"
                  key={certificateId || index}
                >

                  <div className="certificate-card-mark">

                    <div className="certificate-card-mark-inner">
                      <Award size={25} />
                    </div>

                    <span>BCR</span>

                  </div>

                  <div className="certificate-card-content">

                    <div className="certificate-card-topline">

                      <span className="certificate-issued-label">
                        <CheckCircle2 size={14} />
                        {getStatus(certificate)}
                      </span>

                      <span className="certificate-card-date">
                        <CalendarDays size={14} />
                        {formatDate(getCreatedAt(certificate))}
                      </span>

                    </div>

                    <h3>
                      Carbon Credit Retirement Certificate
                    </h3>

                    <div className="certificate-number">
                      <Hash size={14} />
                      {getCertificateNumber(certificate)}
                    </div>

                    <div className="certificate-card-details">

                      <div>
                        <span>Issued to</span>

                        <strong>
                          {getBeneficiary(certificate)}
                        </strong>
                      </div>

                      <div>
                        <span>Credits retired</span>

                        <strong className="certificate-card-amount">
                          {getAmount(certificate).toLocaleString("en-IN")}{" "}
                          {getUnit(certificate)}
                        </strong>
                      </div>

                    </div>

                  </div>

                  <div className="certificate-card-actions">

                    <button
                      type="button"
                      className="certificate-view-button"
                      onClick={() => setSelectedCertificate(certificate)}
                    >
                      <Eye size={16} />
                      View
                    </button>

                    <button
                      type="button"
                      className="certificate-download-button"
                      onClick={() => handleDownload(certificate)}
                      disabled={isDownloading || downloadingId !== null}
                    >
                      {isDownloading ? (
                        <RefreshCw
                          size={16}
                          className="certificates-spinning"
                        />
                      ) : (
                        <Download size={16} />
                      )}

                      {isDownloading ? "Preparing" : "Download PDF"}
                    </button>

                  </div>

                </article>
              );
            })}

          </div>
        )}

      </section>

      {/* FOOTER */}

      <div className="certificates-footer-note">

        <ShieldCheck size={17} />

        <p>
          Certificate records are retrieved from your
          Blue Carbon Registry account. Keep downloaded
          copies for your records.
        </p>

        <span>Registry records</span>

      </div>

      {/* DETAILS MODAL */}

      {selectedCertificate && (
        <div
          className="certificate-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeModal();
            }
          }}
        >

          <section
            className="certificate-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="certificate-modal-title"
          >

            <div className="certificate-modal-header">

              <div className="certificate-modal-heading-icon">
                <FileBadge size={22} />
              </div>

              <div>
                <span>BLUE CARBON REGISTRY</span>

                <h2 id="certificate-modal-title">
                  Certificate details
                </h2>
              </div>

              <button
                type="button"
                className="certificate-modal-close"
                onClick={closeModal}
                aria-label="Close certificate details"
              >
                <X size={20} />
              </button>

            </div>

            <div className="certificate-modal-body">

              <div className="certificate-modal-status">
                <CheckCircle2 size={16} />
                {getStatus(selectedCertificate)}
              </div>

              <div className="certificate-modal-number">

                <span>Certificate number</span>

                <strong>
                  {getCertificateNumber(selectedCertificate)}
                </strong>

              </div>

              <div className="certificate-modal-amount">

                <span>Total credits retired</span>

                <strong>
                  {getAmount(selectedCertificate).toLocaleString("en-IN")}{" "}
                  {getUnit(selectedCertificate)}
                </strong>

                <small>
                  Carbon credits recorded as retired
                </small>

              </div>

              <div className="certificate-modal-grid">

                <div className="certificate-modal-field">
                  <User size={16} />

                  <div>
                    <span>Beneficiary</span>

                    <strong>
                      {getBeneficiary(selectedCertificate)}
                    </strong>
                  </div>
                </div>

                <div className="certificate-modal-field">
                  <CalendarDays size={16} />

                  <div>
                    <span>Retirement date</span>

                    <strong>
                      {formatDate(getCreatedAt(selectedCertificate))}
                    </strong>
                  </div>
                </div>

                <div className="certificate-modal-field">
                  <Clock3 size={16} />

                  <div>
                    <span>Recorded on</span>

                    <strong>
                      {formatDateTime(getCreatedAt(selectedCertificate))}
                    </strong>
                  </div>
                </div>

                <div className="certificate-modal-field">
                  <Hash size={16} />

                  <div>
                    <span>Transaction ID</span>

                    <strong className="certificate-modal-long-value">
                      {getTransactionId(selectedCertificate)}
                    </strong>
                  </div>
                </div>

                <div className="certificate-modal-field certificate-modal-field-full">
                  <Leaf size={16} />

                  <div>
                    <span>Retirement purpose</span>

                    <strong>
                      {getPurpose(selectedCertificate)}
                    </strong>
                  </div>
                </div>

              </div>

              <div className="certificate-modal-note">

                <ShieldCheck size={17} />

                <p>
                  This record represents a carbon credit
                  retirement entry returned by the
                  Blue Carbon Registry.
                </p>

              </div>

            </div>

            <div className="certificate-modal-footer">

              <button
                type="button"
                className="certificate-modal-secondary"
                onClick={closeModal}
              >
                Close
              </button>

              <button
                type="button"
                className="certificate-download-button"
                onClick={() => handleDownload(selectedCertificate)}
                disabled={downloadingId !== null}
              >
                <Download size={16} />
                Download certificate
                <ArrowUpRight size={15} />
              </button>

            </div>

          </section>

        </div>
      )}

    </div>
  );
};

export default Certificates;
