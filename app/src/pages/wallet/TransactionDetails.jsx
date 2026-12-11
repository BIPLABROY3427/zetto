import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import apiClient, { getApiErrorMessage, SERVER_BASE } from "../../services/apiClient";
import { formatFullDate, formatInr, resolveTxIconType } from "./walletData";
import { TransactionBadge, WalletBackButton } from "./WalletUI";
import "./Wallet.css";

const CATEGORY_LABELS = {
  payin: "Pay In Deposit",
  payout: "Payout Settlement",
  usdt: "USDT TRC20 Deposit",
};

const INTERNAL_BOILERPLATE_NOTES = new Set([
  "zettopay pay-in gateway",
  "upi qr instant deposit",
]);

const resolveMediaUrl = (url) => {
  if (!url) return "";
  if (url.startsWith("http") || url.startsWith("data:")) return url;
  return SERVER_BASE ? `${SERVER_BASE}${url}` : url;
};

const getStatusHelperText = (category, status) => {
  if (status === "Completed") {
    return category === "payout"
      ? "Payout settlement has been verified and completed."
      : "Funds have been credited to your Zetto wallet.";
  }
  if (status === "Failed") {
    return category === "payout"
      ? "This payout request was marked as failed."
      : "Payment was not completed or expired at the gateway. No funds were credited.";
  }
  return category === "payout"
    ? "Payout request is waiting for confirmation."
    : "Awaiting confirmation from payment gateway. Tap Check Status to sync.";
};

const CopyInlineButton = ({ value, label, copiedKey, activeKey, onCopy }) => {
  if (!value) return null;
  const isCopied = copiedKey === activeKey;
  return (
    <button
      type="button"
      onClick={() => onCopy(activeKey, value)}
      title={`Copy ${label}`}
      aria-label={`Copy ${label}`}
      style={{
        border: "none",
        background: "#f1f5f9",
        color: isCopied ? "#0f8a4b" : "#4f40e8",
        borderRadius: 6,
        padding: "2px 7px",
        fontSize: "0.7rem",
        fontWeight: 600,
        cursor: "pointer",
        flexShrink: 0,
      }}
    >
      {isCopied ? "Copied" : "Copy"}
    </button>
  );
};

const TransactionDetails = () => {
  const { id } = useParams();
  const { updateUser } = useAuth();

  const [txState, setTxState] = useState(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [copiedKey, setCopiedKey] = useState("");

  useEffect(() => {
    if (!id) return undefined;

    const controller = new AbortController();
    let active = true;

    apiClient
      .get(`/transactions/${encodeURIComponent(id)}`, {
        signal: controller.signal,
      })
      .then(({ data }) => {
        if (!active) return;
        if (data?.data) {
          setTxState(data.data);
          setError("");
        } else {
          setError("Transaction details not found.");
        }
        if (typeof data?.balance === "number") {
          updateUser({ balance: data.balance });
        }
      })
      .catch((err) => {
        if (!active || err?.code === "ERR_CANCELED" || err?.name === "CanceledError") {
          return;
        }
        setError(getApiErrorMessage(err, "Failed to load transaction details."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [id, updateUser]);

  const tx =
    txState && (txState.id === id || String(txState._id) === id) ? txState : null;

  const handleRefresh = async () => {
    if (!id || refreshing) return;
    setRefreshing(true);
    setError("");
    try {
      const { data } = await apiClient.get(`/transactions/${encodeURIComponent(id)}`);
      if (data?.data) {
        setTxState(data.data);
      }
      if (typeof data?.balance === "number") {
        updateUser({ balance: data.balance });
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to refresh transaction details."));
    } finally {
      setRefreshing(false);
    }
  };

  const handleCopy = async (key, text) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(String(text));
    } catch {
      // ignore clipboard errors on restricted contexts
    }
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? "" : prev));
    }, 1800);
  };

  const statusText = tx?.status || "Pending";
  const statusClass = statusText.toLowerCase();
  const isPendingLike = statusText === "Pending" || statusText === "Processing";
  const isFailed = statusText === "Failed";
  const isCompleted = statusText === "Completed";
  const isUsdt = tx?.category === "usdt";

  const feeText = tx?.fee || "₹0.00";
  const isZeroFee = feeText === "₹0.00" || feeText.toLowerCase() === "free";
  const proofMediaUrl = resolveMediaUrl(tx?.proofScreenshotUrl || tx?.receiptUrl);

  const recipientAccountText = tx?.recipientDetails
    ? tx.recipientDetails.upiId ||
      [tx.recipientDetails.maskedAccount, tx.recipientDetails.ifsc]
        .filter(Boolean)
        .join(" · ")
    : "";

  const displayNote =
    tx?.note && !INTERNAL_BOILERPLATE_NOTES.has(tx.note.trim().toLowerCase())
      ? tx.note
      : "";

  const showReferenceRow =
    Boolean(tx?.referenceValue) &&
    (tx.referenceValue !== tx.id || tx.category !== "payin");

  return (
    <div className="wallet-page">
      <main className="wallet-shell no-bottom-nav">
        <header className="wallet-page-header">
          <WalletBackButton fallbackTo="/dashboard/transactions" />
          <h1 className="wallet-center-title">Transaction Details</h1>
          <span style={{ width: 40 }} aria-hidden="true" />
        </header>

        {(loading || !tx) && !error ? (
          <div className="wallet-stack-gap">
            <section className="tx-detail-hero">
              <div
                className="wallet-skeleton-bar"
                style={{ width: 48, height: 48, borderRadius: "50%", margin: "0 auto 12px" }}
              />
              <div
                className="wallet-skeleton-bar"
                style={{ width: 140, height: 14, margin: "0 auto 10px" }}
              />
              <div
                className="wallet-skeleton-bar"
                style={{ width: 170, height: 30, margin: "0 auto 10px" }}
              />
              <div
                className="wallet-skeleton-bar"
                style={{ width: 84, height: 22, borderRadius: 999, margin: "0 auto" }}
              />
            </section>
            <section className="tx-detail-list">
              {[1, 2, 3, 4, 5].map((row) => (
                <div key={row} className="tx-detail-row">
                  <div className="wallet-skeleton-bar" style={{ width: 96, height: 12 }} />
                  <div className="wallet-skeleton-bar" style={{ width: 132, height: 12 }} />
                </div>
              ))}
            </section>
          </div>
        ) : !tx ? (
          <section className="wallet-card wallet-card-padded" role="alert">
            <div className="auth-alert error" style={{ marginBottom: 14 }}>
              {error || "This transaction could not be found in your account."}
            </div>
            <div className="wallet-stack-gap">
              <button
                type="button"
                className="wallet-btn-primary"
                onClick={handleRefresh}
                disabled={refreshing}
              >
                {refreshing ? "Checking..." : "Retry Loading"}
              </button>
              <Link
                to="/dashboard/transactions"
                className="wallet-btn-soft"
                style={{ textDecoration: "none", textAlign: "center" }}
              >
                Back to Transactions
              </Link>
            </div>
          </section>
        ) : (
          <>
            {error && (
              <div className="wallet-retry-banner" role="alert">
                <span>{error}</span>
                <button
                  type="button"
                  className="wallet-retry-btn"
                  onClick={handleRefresh}
                  disabled={refreshing}
                >
                  {refreshing ? "Refreshing..." : "Retry"}
                </button>
              </div>
            )}

            <section className="tx-detail-hero">
              <TransactionBadge
                iconType={resolveTxIconType(tx)}
                status={statusText}
              />
              <div className="tx-detail-type">{tx.title}</div>
              <div
                className={`tx-detail-amount ${
                  tx.sign === "+" ? "positive" : isFailed ? "failed" : ""
                }`}
              >
                {tx.sign}₹{formatInr(tx.amount)}
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                <span className={`wallet-status-pill ${statusClass}`}>
                  {statusText}
                </span>
                {isPendingLike && (
                  <button
                    type="button"
                    onClick={handleRefresh}
                    disabled={refreshing}
                    style={{
                      border: "1px solid #d1d5db",
                      background: "#ffffff",
                      color: "#374151",
                      borderRadius: 9999,
                      padding: "3px 10px",
                      fontSize: "0.7rem",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {refreshing ? "Checking..." : "Check Status"}
                  </button>
                )}
              </div>

              <div className="tx-status-note">
                {getStatusHelperText(tx.category, statusText)}
              </div>
            </section>

            <section className="tx-detail-list" aria-label="Receipt Information">
              <div className="tx-detail-row">
                <span className="tx-detail-key">Transaction ID</span>
                <span className="tx-detail-val mono">
                  <span>{tx.id}</span>
                  <CopyInlineButton
                    value={tx.id}
                    label="Transaction ID"
                    activeKey="txIdInline"
                    copiedKey={copiedKey}
                    onCopy={handleCopy}
                  />
                </span>
              </div>

              <div className="tx-detail-row">
                <span className="tx-detail-key">Transaction Type</span>
                <span className="tx-detail-val">
                  {CATEGORY_LABELS[tx.category] || "Wallet Transaction"}
                </span>
              </div>

              <div className="tx-detail-row">
                <span className="tx-detail-key">Payment Method</span>
                <span className="tx-detail-val">{tx.method || "Zetto Wallet"}</span>
              </div>

              {showReferenceRow && (
                <div className="tx-detail-row">
                  <span className="tx-detail-key">
                    {tx.referenceLabel || "Reference ID"}
                  </span>
                  <span className="tx-detail-val mono">
                    <span>{tx.referenceValue}</span>
                    <CopyInlineButton
                      value={tx.referenceValue}
                      label={tx.referenceLabel || "Reference ID"}
                      activeKey="refInline"
                      copiedKey={copiedKey}
                      onCopy={handleCopy}
                    />
                  </span>
                </div>
              )}

              {tx.gatewayOrderId &&
                tx.gatewayOrderId !== tx.id &&
                tx.gatewayOrderId !== tx.referenceValue && (
                  <div className="tx-detail-row">
                    <span className="tx-detail-key">Gateway Order ID</span>
                    <span className="tx-detail-val mono">{tx.gatewayOrderId}</span>
                  </div>
                )}

              {isUsdt && Number(tx.amountUsdt) > 0 && (
                <div className="tx-detail-row">
                  <span className="tx-detail-key">USDT Amount</span>
                  <span className="tx-detail-val mono">
                    {Number(tx.amountUsdt).toFixed(2)} USDT
                  </span>
                </div>
              )}

              {isUsdt && Number(tx.rateInr) > 0 && (
                <div className="tx-detail-row">
                  <span className="tx-detail-key">USDT Rate</span>
                  <span className="tx-detail-val">
                    ₹{formatInr(tx.rateInr)} / USDT
                  </span>
                </div>
              )}

              {isUsdt && tx.trc20Address && (
                <div className="tx-detail-row">
                  <span className="tx-detail-key">TRC20 Address</span>
                  <span className="tx-detail-val mono" style={{ fontSize: "0.75rem" }}>
                    {tx.trc20Address}
                  </span>
                </div>
              )}

              {isUsdt && tx.txHash && tx.txHash !== tx.referenceValue && (
                <div className="tx-detail-row">
                  <span className="tx-detail-key">TxID Hash</span>
                  <span className="tx-detail-val mono" style={{ fontSize: "0.75rem" }}>
                    {tx.txHash}
                  </span>
                </div>
              )}

              {tx.recipientDetails?.holder && (
                <div className="tx-detail-row">
                  <span className="tx-detail-key">Recipient</span>
                  <span className="tx-detail-val">{tx.recipientDetails.holder}</span>
                </div>
              )}

              {recipientAccountText && (
                <div className="tx-detail-row">
                  <span className="tx-detail-key">Destination</span>
                  <span className="tx-detail-val mono">{recipientAccountText}</span>
                </div>
              )}

              {tx.proofUtr && tx.proofUtr !== tx.referenceValue && (
                <div className="tx-detail-row">
                  <span className="tx-detail-key">Submitted UTR</span>
                  <span className="tx-detail-val mono">{tx.proofUtr}</span>
                </div>
              )}

              <div className="tx-detail-row">
                <span className="tx-detail-key">Processing Fee</span>
                <span className={`tx-detail-val ${isZeroFee ? "green" : ""}`}>
                  {feeText}
                </span>
              </div>

              <div className="tx-detail-row">
                <span className="tx-detail-key">Created On</span>
                <span className="tx-detail-val">{formatFullDate(tx.createdAt)}</span>
              </div>

              {tx.settledAt ? (
                <div className="tx-detail-row">
                  <span className="tx-detail-key">Settled On</span>
                  <span className="tx-detail-val">{formatFullDate(tx.settledAt)}</span>
                </div>
              ) : (
                tx.updatedAt &&
                tx.updatedAt !== tx.createdAt && (
                  <div className="tx-detail-row">
                    <span className="tx-detail-key">
                      {isFailed ? "Failed On" : isCompleted ? "Completed On" : "Last Updated"}
                    </span>
                    <span className="tx-detail-val">
                      {formatFullDate(tx.updatedAt)}
                    </span>
                  </div>
                )
              )}

              {displayNote && (
                <div className="tx-detail-row">
                  <span className="tx-detail-key">Remarks</span>
                  <span className="tx-detail-val">{displayNote}</span>
                </div>
              )}
            </section>

            {proofMediaUrl && (
              <section
                className="wallet-card wallet-card-padded"
                style={{ marginTop: 14 }}
                aria-label="Payment Proof"
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: 10,
                  }}
                >
                  <span className="tx-detail-key" style={{ fontWeight: 600 }}>
                    Attached Proof / Receipt
                  </span>
                  <a
                    href={proofMediaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="wallet-section-link"
                  >
                    Open Full Size
                  </a>
                </div>
                <img
                  src={proofMediaUrl}
                  alt="Transaction proof"
                  style={{
                    width: "100%",
                    maxHeight: 240,
                    objectFit: "contain",
                    borderRadius: 12,
                    border: "1px solid #e5e7eb",
                    background: "#f8fafc",
                  }}
                />
              </section>
            )}

            <footer className="tx-detail-actions">
              {tx.category === "payin" && isPendingLike && tx.paymentUrl && (
                <a
                  href={tx.paymentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="wallet-btn-primary"
                  style={{ textDecoration: "none", textAlign: "center" }}
                >
                  Open Payment Link
                </a>
              )}

              {tx.category === "payin" && isFailed && (
                <Link
                  to="/dashboard/deposit"
                  className="wallet-btn-primary"
                  style={{ textDecoration: "none", textAlign: "center" }}
                >
                  Try Deposit Again
                </Link>
              )}

              {tx.category === "usdt" && isFailed && (
                <Link
                  to="/dashboard/usdt-deposit"
                  className="wallet-btn-primary"
                  style={{ textDecoration: "none", textAlign: "center" }}
                >
                  New USDT Deposit
                </Link>
              )}

              {tx.category === "payout" && isPendingLike && (
                <Link
                  to={`/dashboard/payout/${encodeURIComponent(tx.id)}/confirm`}
                  className="wallet-btn-primary"
                  style={{ textDecoration: "none", textAlign: "center" }}
                >
                  Submit / Confirm Payout
                </Link>
              )}

              {tx.category === "payin" && tx.gatewayOrderId && isCompleted && (
                <Link
                  to={`/dashboard/payin-receipt?ref=${encodeURIComponent(tx.id)}`}
                  className="wallet-btn-primary"
                  style={{ textDecoration: "none", textAlign: "center" }}
                >
                  View Official Pay-In Receipt
                </Link>
              )}

              <button
                type="button"
                className="wallet-btn-soft"
                onClick={() => handleCopy("footerId", tx.id)}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                  <rect
                    x="9"
                    y="9"
                    width="11"
                    height="11"
                    rx="2"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  />
                  <path
                    d="M5 15H4C2.9 15 2 14.1 2 13V4C2 2.9 2.9 2 4 2H13C14.1 2 15 2.9 15 4V5"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
                <span>
                  {copiedKey === "footerId"
                    ? "Copied Transaction ID!"
                    : "Copy Transaction ID"}
                </span>
              </button>

              <Link to="/dashboard/transactions" className="tx-report-link">
                Back to Wallet History
              </Link>
            </footer>
          </>
        )}
      </main>
    </div>
  );
};

export default TransactionDetails;
