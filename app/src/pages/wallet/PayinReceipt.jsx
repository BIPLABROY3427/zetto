import { useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import apiClient, { getApiErrorMessage } from "../../services/apiClient";
import { formatInr } from "./walletData";
import { QrSmallIcon, WalletBackButton } from "./WalletUI";
import "./Wallet.css";

const RECEIPT_COPY = {
  Completed: {
    pillLabel: "Completed",
    pillClass: "completed",
    title: "Money Added Successfully",
    subtitle: "Your Zetto wallet has been credited via ZettoPay Gateway.",
    amountPrefix: "+",
    amountClass: "success",
    creditNote: "Credited to INR Wallet",
  },
  Processing: {
    pillLabel: "Processing",
    pillClass: "processing",
    title: "Verifying Your Payment",
    subtitle: "Waiting for confirmation from ZettoPay UPI gateway.",
    amountPrefix: "+",
    amountClass: "",
    creditNote: "Processing to INR Wallet",
  },
  Pending: {
    pillLabel: "Pending",
    pillClass: "pending",
    title: "Payment Pending",
    subtitle: "Complete the UPI transfer to credit your Zetto wallet.",
    amountPrefix: "+",
    amountClass: "",
    creditNote: "Awaiting ZettoPay Confirmation",
  },
  Failed: {
    pillLabel: "Failed",
    pillClass: "failed",
    title: "Payment Failed",
    subtitle: "No amount was deducted. If debited, it refunds automatically.",
    amountPrefix: "",
    amountClass: "failed",
    creditNote: "Transaction Declined",
  },
};

const formatDateTime = (isoDate) => {
  if (!isoDate) return "—";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return String(isoDate);
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};

const PayinReceipt = () => {
  const { user, updateUser } = useAuth();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const routeRef =
    location.state?.referenceId || searchParams.get("ref") || "";

  const [receipt, setReceipt] = useState(
    location.state?.referenceId ? location.state : null
  );
  const [loading, setLoading] = useState(!location.state?.referenceId && Boolean(routeRef));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!routeRef) return;
    const controller = new AbortController();
    let active = true;

    apiClient
      .get(`/deposit/receipt/${encodeURIComponent(routeRef)}`, {
        signal: controller.signal,
      })
      .then(({ data }) => {
        if (!active || !data?.data) return;
        setReceipt(data.data);
        if (data.data.status === "Completed" && typeof data.data.newBalance === "number") {
          updateUser({ balance: data.data.newBalance });
        }
        setError("");
      })
      .catch((err) => {
        if (!active || err?.code === "ERR_CANCELED" || err?.name === "CanceledError") {
          return;
        }
        setError(getApiErrorMessage(err, "Failed to load payment receipt."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [routeRef, updateUser]);

  const handleRefreshStatus = async () => {
    if (!routeRef || refreshing) return;
    setRefreshing(true);
    setError("");
    try {
      const { data } = await apiClient.get(
        `/deposit/status/${encodeURIComponent(routeRef)}`
      );
      if (data?.data) {
        setReceipt(data.data);
        if (data.data.status === "Completed" && typeof data.data.newBalance === "number") {
          updateUser({ balance: data.data.newBalance });
        }
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to refresh payment status."));
    } finally {
      setRefreshing(false);
    }
  };

  const activeStatus = receipt?.status || "Pending";
  const config = RECEIPT_COPY[activeStatus] || RECEIPT_COPY.Pending;
  const amount = Number(receipt?.amount ?? 0);
  const referenceId = receipt?.referenceId || routeRef || "—";
  const updatedBalance = Number(receipt?.newBalance ?? user?.balance ?? 0);

  const handleCopyRef = async () => {
    if (!referenceId || referenceId === "—") return;
    try {
      await navigator.clipboard.writeText(referenceId);
    } catch {
      // ignore clipboard errors
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="wallet-page">
      <main className="wallet-shell no-bottom-nav">
        <header className="wallet-page-header">
          <WalletBackButton fallbackTo="/dashboard/deposit" />
          <h1 className="wallet-center-title">Payment Receipt</h1>
          <span style={{ width: 40 }} aria-hidden="true" />
        </header>

        {error && (
          <div className="auth-alert error" style={{ marginBottom: 12 }}>
            {error}
          </div>
        )}

        <section className="wallet-card wallet-card-padded" style={{ textAlign: "center" }}>
          {loading && !receipt ? (
            <div className="wallet-empty-state">Loading ZettoPay receipt...</div>
          ) : (
            <>
              <div style={{ display: "flex", justifyContent: "center" }}>
                <span className={`receipt-status-badge ${activeStatus === "Completed" ? "success" : activeStatus.toLowerCase()}`}>
                  {activeStatus === "Completed" && (
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
                      <circle cx="12" cy="12" r="9" fill="currentColor" opacity="0.16" />
                      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
                      <path
                        d="M8.5 12.5L10.8 14.8L15.5 9.8"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                  {(activeStatus === "Processing" || activeStatus === "Pending") && (
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
                      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
                      <path
                        d="M12 7.5V12L15 14"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    </svg>
                  )}
                  {activeStatus === "Failed" && (
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
                      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
                      <path
                        d="M15 9L9 15M9 9L15 15"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    </svg>
                  )}
                </span>
              </div>

              <div>
                <span className={`wallet-status-pill ${config.pillClass}`}>
                  {config.pillLabel}
                </span>
              </div>

              <h2 className="receipt-title">{config.title}</h2>
              <p className="receipt-subtitle">{config.subtitle}</p>

              <div className={`receipt-amount ${config.amountClass}`}>
                {config.amountPrefix}₹{formatInr(amount)}
              </div>
              <div className="receipt-credit-note">{config.creditNote}</div>

              <div style={{ borderTop: "1px solid #f1f5f9", paddingTop: 6 }}>
                <div className="tx-detail-row">
                  <span className="tx-detail-key">Reference ID</span>
                  <span className="receipt-copy-inline">
                    <span className="tx-detail-val mono">#{referenceId}</span>
                    <button
                      type="button"
                      className="receipt-copy-icon-btn"
                      onClick={handleCopyRef}
                      aria-label="Copy Reference ID"
                      title={copied ? "Copied!" : "Copy Reference ID"}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                        <rect
                          x="9"
                          y="9"
                          width="11"
                          height="11"
                          rx="2"
                          stroke="currentColor"
                          strokeWidth="1.9"
                        />
                        <path
                          d="M5 15H4C2.9 15 2 14.1 2 13V4C2 2.9 2.9 2 4 2H13C14.1 2 15 2.9 15 4V5"
                          stroke="currentColor"
                          strokeWidth="1.9"
                        />
                      </svg>
                    </button>
                  </span>
                </div>

                <div className="tx-detail-row">
                  <span className="tx-detail-key">Payment Method</span>
                  <span className="tx-detail-val">
                    {receipt?.method || "ZettoPay Gateway"}
                  </span>
                </div>

                <div className="tx-detail-row">
                  <span className="tx-detail-key">Wallet Balance</span>
                  <span className="tx-detail-val">₹{formatInr(updatedBalance)}</span>
                </div>

                <div className="tx-detail-row">
                  <span className="tx-detail-key">Date &amp; Time</span>
                  <span className="tx-detail-val">
                    {formatDateTime(receipt?.createdAt)}
                  </span>
                </div>
              </div>
            </>
          )}
        </section>

        <footer className="receipt-footer-actions">
          {(activeStatus === "Pending" || activeStatus === "Processing") && routeRef && (
            <button
              type="button"
              className="wallet-btn-soft"
              onClick={handleRefreshStatus}
              disabled={refreshing}
            >
              {refreshing ? "Checking ZettoPay..." : "Refresh Payment Status"}
            </button>
          )}

          <Link
            to="/dashboard"
            className="wallet-btn-primary"
            style={{ textDecoration: "none" }}
          >
            Done — Back to Home
          </Link>

          <div className="receipt-secondary-grid">
            <Link to="/dashboard/transactions" className="wallet-btn-outline">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <path
                  d="M6 3H18V21L15 19L12 21L9 19L6 21V3Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <path
                  d="M9.5 8H14.5M9.5 12H14.5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
              <span>History</span>
            </Link>

            <Link to="/dashboard/deposit" className="wallet-btn-outline">
              <QrSmallIcon />
              <span>New Deposit</span>
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
};

export default PayinReceipt;
