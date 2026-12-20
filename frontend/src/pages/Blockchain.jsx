import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertCircle,
  Blocks,
  CheckCircle2,
  Copy,
  FileSearch,
  Fingerprint,
  LoaderCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
  XCircle,
} from "lucide-react";
import "./Blockchain.css";

const API_BASE_URL = "http://127.0.0.1:8000/api";

const blockchainRequest = async (endpoint) => {
  const token = localStorage.getItem("access_token");

  if (!token) {
    throw new Error("Authentication required. Please log in again.");
  }

  let response;

  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    throw new Error(
      "Unable to connect to the backend. Make sure Django is running on port 8000."
    );
  }

  let result;

  try {
    result = await response.json();
  } catch {
    throw new Error("The backend returned an invalid response.");
  }

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("Your session has expired. Please log in again.");
    }

    if (response.status === 403) {
      throw new Error("You do not have permission to access this resource.");
    }

    throw new Error(
      result?.message ||
        result?.detail ||
        `Request failed with status ${response.status}.`
    );
  }

  if (result?.success === false) {
    throw new Error(result.message || "Blockchain request failed.");
  }

  return result;
};

const unwrapResponse = (response) => response?.data ?? response;

const formatNumber = (value) => {
  if (value === null || value === undefined || value === "") {
    return "0";
  }

  const number = Number(value);

  return Number.isFinite(number)
    ? number.toLocaleString("en-IN")
    : String(value);
};

const shortenAddress = (address) => {
  if (!address || typeof address !== "string") {
    return "Not available";
  }

  if (address.length <= 18) {
    return address;
  }

  return `${address.slice(0, 10)}...${address.slice(-8)}`;
};

const copyToClipboard = async (value) => {
  if (!value) return;

  try {
    await navigator.clipboard.writeText(String(value));
  } catch {
    // Clipboard access may be unavailable in an insecure browser context.
  }
};

const Blockchain = () => {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const [lookupType, setLookupType] = useState("project");
  const [lookupValue, setLookupValue] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [lookupResult, setLookupResult] = useState(null);

  const loadStatus = useCallback(async (manual = false) => {
    if (manual) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError("");

    try {
      const response = await blockchainRequest("/blockchain/status/");
      const blockchainData = unwrapResponse(response);

      if (!blockchainData || typeof blockchainData !== "object") {
        throw new Error("Invalid blockchain status received from backend.");
      }

      setStatus(blockchainData);
    } catch (err) {
      setStatus(null);
      setError(err.message || "Unable to load blockchain status.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    Promise.resolve().then(() => {
      if (!cancelled) {
        loadStatus();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [loadStatus]);

  const connection =
    status?.connection ??
    status?.blockchain ??
    status?.status ??
    status;

  const statistics =
    status?.credit_statistics ??
    status?.statistics ??
    status?.credits ??
    {};

  const connected = connection?.connected === true;

  const contractAddress =
    connection?.contract_address ??
    status?.contract_address ??
    "";

  const administrator =
    connection?.administrator ??
    status?.administrator ??
    "";

  const chainId =
    connection?.chain_id ??
    status?.chain_id ??
    "Not available";

  const blockNumber =
    connection?.block_number ??
    status?.block_number ??
    0;

  const contractDeployed =
    connection?.contract_deployed ??
    status?.contract_deployed ??
    false;

  const totalIssued =
    statistics?.total_credits_issued_kg_co2e ??
    statistics?.total_credits_issued ??
    0;

  const totalRetired =
    statistics?.total_credits_retired_kg_co2e ??
    statistics?.total_credits_retired ??
    0;

  const lookupLabels = {
    project: "Project ID",
    record: "Carbon Record ID",
    wallet: "Wallet Address",
    issuer: "Issuer Wallet Address",
    verifier: "Verifier Wallet Address",
  };

  const lookupPlaceholders = {
    project: "Enter project ID (e.g. BC-LOCAL-TEST-002)",
    record: "Enter carbon record ID",
    wallet: "Enter Ethereum wallet address",
    issuer: "Enter issuer Ethereum wallet address",
    verifier: "Enter verifier Ethereum wallet address",
  };

  const handleLookup = async (event) => {
    event.preventDefault();

    const value = lookupValue.trim();

    if (!value) {
      setLookupError(`Please enter a ${lookupLabels[lookupType]}.`);
      setLookupResult(null);
      return;
    }

    let endpoint = "";

    if (lookupType === "project") {
      endpoint = `/blockchain/projects/${encodeURIComponent(value)}/`;
    } else if (lookupType === "record") {
      endpoint = `/blockchain/carbon-records/${encodeURIComponent(value)}/`;
    } else if (lookupType === "wallet") {
      endpoint = `/blockchain/credits/${encodeURIComponent(value)}/`;
    } else if (lookupType === "issuer") {
      endpoint = `/blockchain/issuers/${encodeURIComponent(value)}/`;
    } else if (lookupType === "verifier") {
      endpoint = `/blockchain/verifiers/${encodeURIComponent(value)}/`;
    }

    setLookupLoading(true);
    setLookupError("");
    setLookupResult(null);

    try {
      const response = await blockchainRequest(endpoint);
      let data = unwrapResponse(response);

      // Retrieve available credits along with the carbon record.
      if (lookupType === "record") {
        const availableResponse = await blockchainRequest(
          `/blockchain/carbon-records/${encodeURIComponent(
            value
          )}/available-credits/`
        );

        const availableData = unwrapResponse(availableResponse);

        data = {
          ...data,
          ...availableData,
        };
      }

      setLookupResult({
        type: lookupType,
        data,
      });
    } catch (err) {
      setLookupError(
        err.message || "Unable to retrieve blockchain data."
      );
    } finally {
      setLookupLoading(false);
    }
  };

  const renderResultValue = (value) => {
    if (value === null || value === undefined || value === "") {
      return "Not available";
    }

    if (typeof value === "boolean") {
      return value ? "Yes" : "No";
    }

    if (typeof value === "object") {
      return JSON.stringify(value, null, 2);
    }

    return String(value);
  };

  const renderLookupResult = () => {
    if (!lookupResult) return null;

    const { type, data } = lookupResult;

    let fields = [];

    if (type === "project") {
      fields = [
        ["Project ID", data.project_id],
        ["Ecosystem", data.ecosystem],
        ["Metadata URI", data.metadata_uri],
        ["Owner", data.owner],
        ["Project Exists", data.exists],
        ["Verified", data.verified],
      ];
    } else if (type === "record") {
      fields = [
        ["Record ID", data.record_id],
        ["Project ID", data.project_id],
        ["Calculation ID", data.calculation_id],
        ["Evidence Hash", data.evidence_hash],
        ["Measured Amount (kg CO₂e)", data.measured_amount_kg_co2e],
        ["Issued Amount (kg CO₂e)", data.issued_amount_kg_co2e],
        ["Available Credits (kg CO₂e)", data.available_credits_kg_co2e],
        ["Submitted", data.submitted],
        ["Approved", data.approved],
      ];
    } else if (type === "wallet") {
      fields = [
        ["Wallet Address", data.wallet_address],
        ["Balance (kg CO₂e)", data.balance_kg_co2e],
      ];
    } else if (type === "issuer") {
      fields = [
        ["Issuer Wallet Address", data.wallet_address],
        ["Authorized Issuer", data.authorized],
      ];
    } else if (type === "verifier") {
      fields = [
        ["Verifier Wallet Address", data.wallet_address],
        ["Authorized Verifier", data.authorized],
      ];
    }

    const descriptions = {
      project: "On-chain project information",
      record: "On-chain carbon record and available credit information",
      wallet: "On-chain carbon credit balance",
      issuer: "On-chain issuer authorization status",
      verifier: "On-chain verifier authorization status",
    };

    return (
      <div className="blockchain-result">
        <div className="blockchain-result-header">
          <div>
            <h3>Blockchain Lookup Result</h3>
            <p>{descriptions[type]}</p>
          </div>

          <span className="blockchain-result-badge">
            <CheckCircle2 size={15} />
            Retrieved
          </span>
        </div>

        <div className="blockchain-result-grid">
          {fields.map(([label, value]) => (
            <div className="blockchain-result-item" key={label}>
              <span className="blockchain-result-label">{label}</span>

              <div className="blockchain-result-value">
                <span>{renderResultValue(value)}</span>

                {typeof value === "string" && value.length > 25 && (
                  <button
                    type="button"
                    className="blockchain-copy-button"
                    onClick={() => copyToClipboard(value)}
                    title="Copy value"
                    aria-label={`Copy ${label}`}
                  >
                    <Copy size={14} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <details className="blockchain-raw-data">
          <summary>View complete response</summary>
          <pre>{JSON.stringify(data, null, 2)}</pre>
        </details>
      </div>
    );
  };

  return (
    <div className="blockchain-page">
      <div className="blockchain-page-header">
        <div>
          <div className="blockchain-breadcrumb">
            <span>BlueCarbon</span>
            <span>/</span>
            <span>Blockchain Registry</span>
          </div>

          <h1>Blockchain Registry</h1>

          <p>
            Monitor blockchain connectivity, smart contract deployment,
            carbon records, and on-chain credit statistics.
          </p>
        </div>

        <button
          type="button"
          className="blockchain-refresh-button"
          onClick={() => loadStatus(true)}
          disabled={loading || refreshing}
        >
          <RefreshCw
            size={16}
            className={refreshing ? "blockchain-spin" : ""}
          />
          {refreshing ? "Refreshing..." : "Refresh Status"}
        </button>
      </div>

      {error && (
        <div className="blockchain-alert blockchain-alert-error">
          <AlertCircle size={19} />
          <div>
            <strong>Blockchain Status Error</strong>
            <p>{error}</p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="blockchain-loading">
          <LoaderCircle size={28} className="blockchain-spin" />
          <span>Checking blockchain connection...</span>
        </div>
      ) : (
        <>
          <div className="blockchain-connection-banner">
            <div className="blockchain-connection-icon">
              {connected ? (
                <CheckCircle2 size={25} />
              ) : (
                <XCircle size={25} />
              )}
            </div>

            <div className="blockchain-connection-content">
              <h2>
                {connected
                  ? "Blockchain Connected"
                  : "Blockchain Disconnected"}
              </h2>

              <p>
                {connected
                  ? "The backend successfully connected to the blockchain network."
                  : "The blockchain connection could not be verified. Check the backend and network."}
              </p>
            </div>

            <span
              className={`blockchain-status-pill ${
                connected ? "connected" : "disconnected"
              }`}
            >
              <span className="blockchain-status-dot" />
              {connected ? "Connected" : "Disconnected"}
            </span>
          </div>

          <div className="blockchain-stats-grid">
            <div className="blockchain-stat-card">
              <div className="blockchain-stat-top">
                <div className="blockchain-stat-icon green">
                  <Blocks size={21} />
                </div>
                <span className="blockchain-stat-caption">Network</span>
              </div>

              <h3>{connected ? `Chain ${chainId}` : "Unavailable"}</h3>
              <p>Connected blockchain network</p>
            </div>

            <div className="blockchain-stat-card">
              <div className="blockchain-stat-top">
                <div className="blockchain-stat-icon blue">
                  <Activity size={21} />
                </div>
                <span className="blockchain-stat-caption">Latest Block</span>
              </div>

              <h3>{connected ? formatNumber(blockNumber) : "—"}</h3>
              <p>Current blockchain block number</p>
            </div>

            <div className="blockchain-stat-card">
              <div className="blockchain-stat-top">
                <div className="blockchain-stat-icon purple">
                  <Wallet size={21} />
                </div>
                <span className="blockchain-stat-caption">Credits Issued</span>
              </div>

              <h3>{formatNumber(totalIssued)}</h3>
              <p>Total issued kg CO₂e</p>
            </div>

            <div className="blockchain-stat-card">
              <div className="blockchain-stat-top">
                <div className="blockchain-stat-icon orange">
                  <ShieldCheck size={21} />
                </div>
                <span className="blockchain-stat-caption">Credits Retired</span>
              </div>

              <h3>{formatNumber(totalRetired)}</h3>
              <p>Total retired kg CO₂e</p>
            </div>
          </div>

          <div className="blockchain-section-grid">
            <section className="blockchain-panel">
              <div className="blockchain-panel-header">
                <div className="blockchain-panel-heading-icon">
                  <Fingerprint size={20} />
                </div>

                <div>
                  <h2>Smart Contract Details</h2>
                  <p>Deployed contract and administrator information</p>
                </div>
              </div>

              <div className="blockchain-detail-list">
                <div className="blockchain-detail-row">
                  <span>Connection Status</span>
                  <strong
                    className={
                      connected
                        ? "blockchain-text-success"
                        : "blockchain-text-danger"
                    }
                  >
                    {connected ? "Active" : "Inactive"}
                  </strong>
                </div>

                <div className="blockchain-detail-row">
                  <span>Contract Deployment</span>
                  <strong
                    className={
                      contractDeployed
                        ? "blockchain-text-success"
                        : "blockchain-text-danger"
                    }
                  >
                    {contractDeployed ? "Deployed" : "Not Verified"}
                  </strong>
                </div>

                <div className="blockchain-detail-row">
                  <span>Chain ID</span>
                  <strong>{chainId}</strong>
                </div>

                <div className="blockchain-detail-row">
                  <span>Contract Address</span>
                  <div className="blockchain-address-value">
                    <strong title={contractAddress}>
                      {shortenAddress(contractAddress)}
                    </strong>

                    {contractAddress && (
                      <button
                        type="button"
                        onClick={() => copyToClipboard(contractAddress)}
                        title="Copy contract address"
                        aria-label="Copy contract address"
                      >
                        <Copy size={14} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="blockchain-detail-row">
                  <span>Administrator</span>
                  <div className="blockchain-address-value">
                    <strong title={administrator}>
                      {shortenAddress(administrator)}
                    </strong>

                    {administrator && (
                      <button
                        type="button"
                        onClick={() => copyToClipboard(administrator)}
                        title="Copy administrator address"
                        aria-label="Copy administrator address"
                      >
                        <Copy size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="blockchain-contract-footer">
                <span>
                  <ShieldCheck size={15} />
                  Smart contract verification
                </span>

                <span
                  className={
                    contractDeployed
                      ? "blockchain-text-success"
                      : "blockchain-text-danger"
                  }
                >
                  {contractDeployed ? "Verified" : "Unverified"}
                </span>
              </div>
            </section>

            <section className="blockchain-panel">
              <div className="blockchain-panel-header">
                <div className="blockchain-panel-heading-icon">
                  <FileSearch size={20} />
                </div>

                <div>
                  <h2>On-Chain Explorer</h2>
                  <p>
                    Retrieve projects, records, balances, and authorization
                    information
                  </p>
                </div>
              </div>

              <form
                className="blockchain-lookup-form"
                onSubmit={handleLookup}
              >
                <label htmlFor="blockchain-lookup-type">
                  Select lookup type
                </label>

                <select
                  id="blockchain-lookup-type"
                  value={lookupType}
                  onChange={(event) => {
                    setLookupType(event.target.value);
                    setLookupValue("");
                    setLookupError("");
                    setLookupResult(null);
                  }}
                >
                  <option value="project">Project</option>
                  <option value="record">Carbon Record</option>
                  <option value="wallet">Wallet Balance</option>
                  <option value="issuer">Issuer Authorization</option>
                  <option value="verifier">Verifier Authorization</option>
                </select>

                <label htmlFor="blockchain-lookup-value">
                  {lookupLabels[lookupType]}
                </label>

                <input
                  id="blockchain-lookup-value"
                  type="text"
                  value={lookupValue}
                  onChange={(event) => setLookupValue(event.target.value)}
                  placeholder={lookupPlaceholders[lookupType]}
                  autoComplete="off"
                />

                <button
                  type="submit"
                  className="blockchain-search-button"
                  disabled={lookupLoading}
                >
                  {lookupLoading ? (
                    <>
                      <LoaderCircle
                        size={17}
                        className="blockchain-spin"
                      />
                      Searching...
                    </>
                  ) : (
                    <>
                      <Search size={17} />
                      Search Blockchain
                    </>
                  )}
                </button>
              </form>

              {lookupError && (
                <div className="blockchain-lookup-error">
                  <AlertCircle size={16} />
                  {lookupError}
                </div>
              )}
            </section>
          </div>

          {renderLookupResult()}

          <div className="blockchain-information-note">
            <div className="blockchain-information-icon">
              <ShieldCheck size={19} />
            </div>

            <div>
              <h3>Blockchain Data Integrity</h3>
              <p>
                Blockchain records provide a tamper-resistant verification
                layer for registered blue carbon projects, monitoring
                evidence, carbon calculations, and credit information.
                Information displayed here is retrieved through the
                authenticated backend API.
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default Blockchain;
