import { useCallback, useEffect, useState } from "react";
import {
  BrowserProvider,
  getAddress,
} from "ethers";
import {
  Wallet,
  ShieldCheck,
  ShieldAlert,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  LoaderCircle,
  Link2,
  Unlink,
} from "lucide-react";

import { walletAPI } from "../services/api";
import { useToast } from "../context/useToast";

const EXPECTED_CHAIN_ID = 31337;

const WalletConnection = () => {
  const { showToast } = useToast();

  const [walletAvailable, setWalletAvailable] = useState(false);
  const [connectedAddress, setConnectedAddress] = useState("");
  const [connectedChainId, setConnectedChainId] = useState(null);

  const [walletStatus, setWalletStatus] = useState({
    wallet_verified: false,
    wallet_address: null,
    chain_id: null,
    verified_at: null,
  });

  const [loadingStatus, setLoadingStatus] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState("");

  const isCorrectNetwork = connectedChainId === EXPECTED_CHAIN_ID;

  const isVerifiedWalletConnected =
    walletStatus.wallet_verified &&
    connectedAddress &&
    walletStatus.wallet_address &&
    connectedAddress.toLowerCase() ===
      walletStatus.wallet_address.toLowerCase();

  const loadWalletStatus = useCallback(async () => {
    try {
      setLoadingStatus(true);

      const response = await walletAPI.getStatus();
      const data = response?.data ?? response;

      setWalletStatus({
        wallet_verified: Boolean(data?.wallet_verified),
        wallet_address: data?.wallet_address || null,
        chain_id: data?.chain_id ?? null,
        verified_at: data?.verified_at || null,
      });

      setError("");
    } catch (err) {
      console.error("Wallet status error:", err);

      setError(
        err?.message || "Unable to load your wallet verification status."
      );
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  const readConnectedWallet = useCallback(async () => {
    if (!window.ethereum) {
      setWalletAvailable(false);
      setConnectedAddress("");
      setConnectedChainId(null);
      return;
    }

    setWalletAvailable(true);

    try {
      const accounts = await window.ethereum.request({
        method: "eth_accounts",
      });

      const chainIdHex = await window.ethereum.request({
        method: "eth_chainId",
      });

      if (accounts && accounts.length > 0) {
        setConnectedAddress(getAddress(accounts[0]));
      } else {
        setConnectedAddress("");
      }

      setConnectedChainId(Number(BigInt(chainIdHex)));
    } catch (err) {
      console.error("Unable to read MetaMask connection:", err);
      setConnectedAddress("");
      setConnectedChainId(null);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    Promise.resolve().then(() => {
      if (!cancelled) {
        loadWalletStatus();
        readConnectedWallet();
      }
    });
if (!window.ethereum) {
      return undefined;
    }

    const handleAccountsChanged = (accounts) => {
      setError("");

      if (accounts && accounts.length > 0) {
        try {
          setConnectedAddress(getAddress(accounts[0]));
        } catch {
          setConnectedAddress("");
        }
      } else {
        setConnectedAddress("");
      }
    };

    const handleChainChanged = (chainIdHex) => {
      setError("");
      setConnectedChainId(Number(BigInt(chainIdHex)));
    };

    window.ethereum.on("accountsChanged", handleAccountsChanged);
    window.ethereum.on("chainChanged", handleChainChanged);

    return () => {
      if (window.ethereum?.removeListener) {
        window.ethereum.removeListener(
          "accountsChanged",
          handleAccountsChanged
        );

        window.ethereum.removeListener(
          "chainChanged",
          handleChainChanged
        );
      }
    };
  }, [loadWalletStatus, readConnectedWallet]);

  const connectWallet = async () => {
    setError("");

    if (!window.ethereum) {
      setError("MetaMask is not installed. Install MetaMask to continue.");
      return;
    }

    try {
      setConnecting(true);

      const provider = new BrowserProvider(window.ethereum);

      const accounts = await provider.send("eth_requestAccounts", []);

      if (!accounts || accounts.length === 0) {
        throw new Error("No MetaMask account was selected.");
      }

      const address = getAddress(accounts[0]);
      const network = await provider.getNetwork();

      setConnectedAddress(address);
      setConnectedChainId(Number(network.chainId));

      if (Number(network.chainId) !== EXPECTED_CHAIN_ID) {
        setError(
          "MetaMask is connected, but the selected network is incorrect. Switch to the local Hardhat network (Chain ID 31337)."
        );
        return;
      }

      showToast("MetaMask wallet connected successfully.", "success");
    } catch (err) {
      console.error("MetaMask connection error:", err);

      const message =
        err?.code === 4001
          ? "You rejected the MetaMask connection request."
          : err?.message || "Unable to connect MetaMask.";

      setError(message);
      showToast(message, "error");
    } finally {
      setConnecting(false);
    }
  };

  const verifyWallet = async () => {
    setError("");

    if (!window.ethereum) {
      setError("MetaMask is not available.");
      return;
    }

    if (!connectedAddress) {
      setError("Connect your MetaMask wallet before verifying it.");
      return;
    }

    if (!isCorrectNetwork) {
      setError(
        "Please switch MetaMask to the local Hardhat network (Chain ID 31337)."
      );
      return;
    }

    try {
      setVerifying(true);

      const provider = new BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const signerAddress = getAddress(await signer.getAddress());

      if (
        signerAddress.toLowerCase() !== connectedAddress.toLowerCase()
      ) {
        throw new Error(
          "Your selected MetaMask account changed. Reconnect your wallet and try again."
        );
      }

      const network = await provider.getNetwork();
      const chainId = Number(network.chainId);

      if (chainId !== EXPECTED_CHAIN_ID) {
        throw new Error(
          "Your MetaMask network changed. Select the local Hardhat network and try again."
        );
      }

      // STEP 1: Request a backend-generated verification challenge.
      const challengeResponse = await walletAPI.createChallenge(
        signerAddress,
        chainId
      );

      // IMPORTANT FIX:
      // Backend returns challenge fields inside the "data" property.
      const challenge = challengeResponse?.data ?? challengeResponse;

      if (!challenge?.challenge_id || !challenge?.message) {
        console.error(
          "Invalid wallet challenge response:",
          challengeResponse
        );

        throw new Error(
          "The backend returned an invalid wallet verification challenge."
        );
      }

      // Confirm the challenge is for the selected wallet and network.
      if (
        challenge.address &&
        getAddress(challenge.address).toLowerCase() !==
          signerAddress.toLowerCase()
      ) {
        throw new Error(
          "The backend challenge address does not match your selected wallet."
        );
      }

      if (
        challenge.chain_id != null &&
        Number(challenge.chain_id) !== EXPECTED_CHAIN_ID
      ) {
        throw new Error(
          "The backend challenge contains an incorrect network ID."
        );
      }

      // STEP 2: Sign the challenge using MetaMask.
      // This is a personal signature, not a blockchain transaction.
      const signature = await signer.signMessage(challenge.message);

      // STEP 3: Confirm account and network have not changed.
      const currentAccounts = await window.ethereum.request({
        method: "eth_accounts",
      });

      const currentChainId = Number(
        BigInt(
          await window.ethereum.request({
            method: "eth_chainId",
          })
        )
      );

      if (
        !currentAccounts?.length ||
        getAddress(currentAccounts[0]).toLowerCase() !==
          signerAddress.toLowerCase()
      ) {
        throw new Error(
          "The MetaMask account changed during verification. Please try again."
        );
      }

      if (currentChainId !== EXPECTED_CHAIN_ID) {
        throw new Error(
          "The MetaMask network changed during verification. Please try again."
        );
      }

      // STEP 4: Submit signature to backend for independent verification.
      const verificationResponse = await walletAPI.verify(
        challenge.challenge_id,
        signature
      );

      const result = verificationResponse?.data ?? verificationResponse;

      if (
        result?.wallet_verified === false ||
        result?.success === false
      ) {
        throw new Error(
          result?.message || "Wallet verification was unsuccessful."
        );
      }

      // STEP 5: Update local state.
      setWalletStatus({
        wallet_verified: true,
        wallet_address: result?.wallet_address || signerAddress,
        chain_id: result?.chain_id ?? EXPECTED_CHAIN_ID,
        verified_at: result?.verified_at || new Date().toISOString(),
      });

      setConnectedAddress(signerAddress);
      setConnectedChainId(EXPECTED_CHAIN_ID);

      showToast(
        "Your MetaMask wallet has been verified successfully.",
        "success"
      );

      // Reload authoritative backend status.
      await loadWalletStatus();
    } catch (err) {
      console.error("Wallet verification error:", err);

      const message =
        err?.code === 4001
          ? "You rejected the signature request in MetaMask."
          : err?.message || "Wallet verification failed.";

      setError(message);
      showToast(message, "error");
    } finally {
      setVerifying(false);
    }
  };

  const shortenAddress = (address) => {
    if (!address) return "Not connected";

    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  };

  const formatDate = (date) => {
    if (!date) return "Not available";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
      return "Not available";
    }

    return parsedDate.toLocaleString();
  };

  const disconnectWallet = () => {
    // Clears this component's displayed connection only.
    // Does not revoke MetaMask permissions.
    setConnectedAddress("");
    setConnectedChainId(null);
    setError("");

    showToast("Wallet disconnected from this view.", "success");
  };

  return (
    <section className="wallet-connection">
      <style>{`
        .wallet-connection {
          width: 100%;
          margin-top: 24px;
          color: #173d32;
        }

        .wallet-connection * {
          box-sizing: border-box;
        }

        .wallet-connection-card {
          background: #ffffff;
          border: 1px solid #e2ebe6;
          border-radius: 16px;
          overflow: hidden;
          box-shadow: 0 5px 20px rgba(20, 55, 42, 0.045);
        }

        .wallet-connection-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          padding: 22px 24px;
          border-bottom: 1px solid #edf2ef;
        }

        .wallet-connection-heading {
          display: flex;
          align-items: center;
          gap: 13px;
          min-width: 0;
        }

        .wallet-connection-icon {
          width: 44px;
          height: 44px;
          flex-shrink: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 12px;
          background: #e8f5ee;
          color: #087f5b;
        }

        .wallet-connection-heading h3 {
          margin: 0;
          font-size: 16px;
          font-weight: 700;
          color: #173d32;
        }

        .wallet-connection-heading p {
          margin: 5px 0 0;
          color: #82918a;
          font-size: 12px;
          line-height: 1.5;
        }

        .wallet-status-badge {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          flex-shrink: 0;
          padding: 7px 10px;
          border-radius: 30px;
          font-size: 11px;
          font-weight: 700;
        }

        .wallet-status-badge.verified {
          background: #e8f7ef;
          color: #087f5b;
        }

        .wallet-status-badge.unverified {
          background: #f1f3f2;
          color: #75827b;
        }

        .wallet-connection-body {
          padding: 22px 24px 24px;
        }

        .wallet-connection-description {
          margin: 0 0 20px;
          color: #738179;
          font-size: 13px;
          line-height: 1.7;
        }

        .wallet-detail-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
          margin-bottom: 20px;
        }

        .wallet-detail-item {
          min-width: 0;
          padding: 14px;
          border: 1px solid #edf1ee;
          border-radius: 11px;
          background: #fbfcfb;
        }

        .wallet-detail-label {
          display: block;
          margin-bottom: 7px;
          color: #89958e;
          font-size: 11px;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.45px;
        }

        .wallet-detail-value {
          display: block;
          color: #294a3d;
          font-size: 13px;
          font-weight: 650;
          overflow-wrap: anywhere;
        }

        .wallet-network-warning {
          display: flex;
          align-items: flex-start;
          gap: 10px;
          margin: 0 0 17px;
          padding: 12px 14px;
          border: 1px solid #f0dfb6;
          border-radius: 10px;
          background: #fffaf0;
          color: #85621d;
          font-size: 12px;
          line-height: 1.6;
        }

        .wallet-network-warning svg {
          flex-shrink: 0;
          margin-top: 1px;
        }

        .wallet-error {
          display: flex;
          align-items: flex-start;
          gap: 9px;
          margin-bottom: 16px;
          padding: 12px 14px;
          border: 1px solid #f2d2d2;
          border-radius: 10px;
          background: #fff5f5;
          color: #a33c3c;
          font-size: 12px;
          line-height: 1.6;
          overflow-wrap: anywhere;
        }

        .wallet-error svg {
          flex-shrink: 0;
          margin-top: 1px;
        }

        .wallet-connection-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
        }

        .wallet-action-button {
          min-height: 42px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 0 17px;
          border: 1px solid transparent;
          border-radius: 9px;
          background: #087f5b;
          color: #ffffff;
          font-size: 12px;
          font-weight: 650;
          cursor: pointer;
          transition: background 0.2s ease, transform 0.2s ease;
        }

        .wallet-action-button:hover:not(:disabled) {
          background: #066b4d;
          transform: translateY(-1px);
        }

        .wallet-action-button:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }

        .wallet-action-button.secondary {
          color: #315a48;
          background: #ffffff;
          border-color: #dce8e0;
        }

        .wallet-action-button.secondary:hover:not(:disabled) {
          background: #f3f8f5;
        }

        .wallet-security-note {
          display: flex;
          align-items: flex-start;
          gap: 9px;
          margin-top: 19px;
          padding-top: 16px;
          border-top: 1px solid #edf1ee;
          color: #829087;
          font-size: 11px;
          line-height: 1.65;
        }

        .wallet-security-note svg {
          flex-shrink: 0;
          color: #087f5b;
          margin-top: 1px;
        }

        .wallet-connection-loading {
          display: flex;
          align-items: center;
          gap: 10px;
          color: #718078;
          font-size: 13px;
          padding: 12px 0;
        }

        .wallet-connection-link {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          margin-top: 12px;
          color: #087f5b;
          font-size: 12px;
          font-weight: 600;
          text-decoration: none;
        }

        .wallet-connection-link:hover {
          text-decoration: underline;
        }

        @media (max-width: 600px) {
          .wallet-connection-header {
            align-items: flex-start;
            padding: 18px;
          }

          .wallet-connection-body {
            padding: 18px;
          }

          .wallet-detail-grid {
            grid-template-columns: 1fr;
          }

          .wallet-status-badge {
            font-size: 10px;
          }

          .wallet-action-button {
            flex: 1 1 100%;
          }
        }
      `}</style>

      <div className="wallet-connection-card">
        <div className="wallet-connection-header">
          <div className="wallet-connection-heading">
            <div className="wallet-connection-icon">
              <Wallet size={22} />
            </div>

            <div>
              <h3>Blockchain Wallet</h3>
              <p>Connect and verify your Ethereum wallet</p>
            </div>
          </div>

          <span
            className={`wallet-status-badge ${
              walletStatus.wallet_verified ? "verified" : "unverified"
            }`}
          >
            {walletStatus.wallet_verified ? (
              <>
                <CheckCircle2 size={13} />
                Verified
              </>
            ) : (
              <>
                <ShieldAlert size={13} />
                Not Verified
              </>
            )}
          </span>
        </div>

        <div className="wallet-connection-body">
          <p className="wallet-connection-description">
            Associate your MetaMask wallet with your BlueCarbon account.
            Wallet ownership is verified using a secure, single-use signature
            challenge.
          </p>

          {loadingStatus ? (
            <div className="wallet-connection-loading">
              <LoaderCircle size={17} className="wallet-spin" />
              Loading wallet information...
            </div>
          ) : (
            <>
              <div className="wallet-detail-grid">
                <div className="wallet-detail-item">
                  <span className="wallet-detail-label">
                    Connected Wallet
                  </span>
                  <span className="wallet-detail-value">
                    {shortenAddress(connectedAddress)}
                  </span>
                </div>

                <div className="wallet-detail-item">
                  <span className="wallet-detail-label">Network</span>
                  <span className="wallet-detail-value">
                    {!connectedAddress
                      ? "Not connected"
                      : connectedChainId === EXPECTED_CHAIN_ID
                        ? "Hardhat Local (31337)"
                        : `Unsupported network (${connectedChainId ?? "Unknown"})`}
                  </span>
                </div>

                <div className="wallet-detail-item">
                  <span className="wallet-detail-label">
                    Verified Address
                  </span>
                  <span className="wallet-detail-value">
                    {shortenAddress(walletStatus.wallet_address)}
                  </span>
                </div>

                <div className="wallet-detail-item">
                  <span className="wallet-detail-label">
                    Verification Date
                  </span>
                  <span className="wallet-detail-value">
                    {formatDate(walletStatus.verified_at)}
                  </span>
                </div>
              </div>

              {connectedAddress && !isCorrectNetwork && (
                <div className="wallet-network-warning">
                  <AlertCircle size={16} />
                  <span>
                    Select the local Hardhat network in MetaMask. The
                    required Chain ID is <strong>31337</strong> and the
                    local RPC URL is <strong>http://127.0.0.1:8545</strong>.
                  </span>
                </div>
              )}

              {isVerifiedWalletConnected && (
                <div className="wallet-network-warning">
                  <CheckCircle2 size={16} />
                  <span>
                    This connected wallet matches the wallet verified with
                    your BlueCarbon account.
                  </span>
                </div>
              )}

              {walletStatus.wallet_verified &&
                connectedAddress &&
                !isVerifiedWalletConnected && (
                  <div className="wallet-network-warning">
                    <AlertCircle size={16} />
                    <span>
                      The currently connected account does not match your
                      previously verified wallet. Verify this account only
                      if you intend to associate it with your profile.
                    </span>
                  </div>
                )}

              {error && (
                <div className="wallet-error">
                  <AlertCircle size={16} />
                  <span>{error}</span>
                </div>
              )}

              {!walletAvailable && (
                <div className="wallet-error">
                  <AlertCircle size={16} />
                  <span>
                    MetaMask was not detected. Install the MetaMask browser
                    extension to connect your wallet.
                  </span>
                </div>
              )}

              <div className="wallet-connection-actions">
                {!connectedAddress ? (
                  <button
                    type="button"
                    className="wallet-action-button"
                    onClick={connectWallet}
                    disabled={connecting || !walletAvailable}
                  >
                    {connecting ? (
                      <LoaderCircle size={16} />
                    ) : (
                      <Link2 size={16} />
                    )}
                    {connecting ? "Connecting..." : "Connect MetaMask"}
                  </button>
                ) : (
                  <>
                    {!isVerifiedWalletConnected && (
                      <button
                        type="button"
                        className="wallet-action-button"
                        onClick={verifyWallet}
                        disabled={
                          verifying ||
                          connecting ||
                          !isCorrectNetwork
                        }
                      >
                        {verifying ? (
                          <LoaderCircle size={16} />
                        ) : (
                          <ShieldCheck size={16} />
                        )}
                        {verifying
                          ? "Verifying Wallet..."
                          : "Verify Wallet Ownership"}
                      </button>
                    )}

                    <button
                      type="button"
                      className="wallet-action-button secondary"
                      onClick={disconnectWallet}
                      disabled={verifying || connecting}
                    >
                      <Unlink size={15} />
                      Disconnect View
                    </button>
                  </>
                )}

                <button
                  type="button"
                  className="wallet-action-button secondary"
                  onClick={() => {
                    setError("");
                    loadWalletStatus();
                    readConnectedWallet();
                  }}
                  disabled={loadingStatus || verifying || connecting}
                >
                  <RefreshCw size={15} />
                  Refresh Status
                </button>
              </div>

              {!walletAvailable && (
                <a
                  className="wallet-connection-link"
                  href="https://metamask.io/download/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Get MetaMask
                  <ExternalLink size={12} />
                </a>
              )}
            </>
          )}

          <div className="wallet-security-note">
            <ShieldCheck size={16} />
            <span>
              Security: BlueCarbon never requests or stores your private
              key or recovery phrase. Wallet verification uses a signed
              challenge and does not transfer funds.
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};

export default WalletConnection;
