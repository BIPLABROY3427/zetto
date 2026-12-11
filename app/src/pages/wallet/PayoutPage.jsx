import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import apiClient, { getApiErrorMessage } from "../../services/apiClient";
import { formatInr } from "./walletData";
import { WalletBottomNav } from "./WalletUI";
import "./Wallet.css";

const formatPayoutDate = (isoDate) => {
  if (!isoDate) return "";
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

const PayoutPage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [payouts, setPayouts] = useState([]);
  const [availableBalance, setAvailableBalance] = useState(
    Number(user?.balance || 0)
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [copiedKey, setCopiedKey] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    apiClient
      .get("/payouts", { signal: controller.signal })
      .then(({ data }) => {
        if (!active || !data?.status) return;
        setPayouts(Array.isArray(data.data) ? data.data : []);
        if (typeof data.availableBalance === "number") {
          setAvailableBalance(data.availableBalance);
        }
        setError("");
      })
      .catch((err) => {
        if (!active || err?.code === "ERR_CANCELED" || err?.name === "CanceledError") {
          return;
        }
        setError(getApiErrorMessage(err, "Failed to load payout requests."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const handleRetry = async () => {
    setError("");
    setLoading(true);
    try {
      const { data } = await apiClient.get("/payouts");
      if (data?.status) {
        setPayouts(Array.isArray(data.data) ? data.data : []);
        if (typeof data.availableBalance === "number") {
          setAvailableBalance(data.availableBalance);
        }
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load payout requests."));
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (key, value) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // ignore clipboard errors
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 1600);
  };

  return (
    <div className="wallet-page">
      <main className="wallet-shell">
        <header className="wallet-page-header" style={{ marginBottom: 10 }}>
          <h1 className="wallet-page-title">Payout</h1>
          <span className="wallet-balance-pill">
            Avail: ₹{formatInr(availableBalance)}
          </span>
        </header>

        <p className="payout-subtitle">
          Tap PAY on a payout request to view bank account &amp; UPI details.
        </p>

        {error && (
          <div className="wallet-retry-banner" role="alert">
            <span>{error}</span>
            <button
              type="button"
              className="wallet-retry-btn"
              onClick={handleRetry}
            >
              Retry
            </button>
          </div>
        )}

        <section className="wallet-stack-gap" aria-label="Payout Requests">
          {loading ? (
            [1, 2, 3].map((row) => (
              <div key={row} className="payout-card">
                <div className="payout-card-top">
                  <div>
                    <div
                      className="wallet-skeleton-bar"
                      style={{ width: 120, height: 14, marginBottom: 6 }}
                    />
                    <div
                      className="wallet-skeleton-bar"
                      style={{ width: 145, height: 10 }}
                    />
                  </div>
                  <div
                    className="wallet-skeleton-bar"
                    style={{ width: 64, height: 22, borderRadius: 999 }}
                  />
                </div>
                <div className="payout-card-bottom">
                  <div
                    className="wallet-skeleton-bar"
                    style={{ width: 92, height: 22 }}
                  />
                  <div
                    className="wallet-skeleton-bar"
                    style={{ width: 72, height: 34, borderRadius: 10 }}
                  />
                </div>
              </div>
            ))
          ) : payouts.length === 0 ? (
            <div className="wallet-card wallet-empty-state">
              No payout requests available right now.
            </div>
          ) : (
            payouts.map((req) => {
              const statusText = req.status || "Pending";
              const statusClass = statusText.toLowerCase();
              return (
                <article key={req.id} className="payout-card">
                  <div className="payout-card-top">
                    <div>
                      <div className="payout-req-id">Payout #{req.id}</div>
                      <div className="payout-req-date">
                        {formatPayoutDate(req.date)}
                      </div>
                    </div>
                    <span className={`wallet-status-pill ${statusClass}`}>
                      {statusText}
                    </span>
                  </div>

                  <div className="payout-card-bottom">
                    <div className="payout-amount">₹{formatInr(req.amount)}</div>
                    {statusText === "Pending" ? (
                      <button
                        type="button"
                        className="payout-pay-btn"
                        onClick={() => setSelectedRequest(req)}
                      >
                        PAY
                      </button>
                    ) : statusText === "Completed" ? (
                      <span className="payout-settled-label">Settled</span>
                    ) : (
                      <span className="payout-settled-label">
                        {req.proofSubmitted ? "Proof Submitted" : statusText}
                      </span>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </section>

        <WalletBottomNav active="transactions" />
      </main>

      {selectedRequest && (
        <div
          className="sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Payout details for request ${selectedRequest.id}`}
          onClick={() => setSelectedRequest(null)}
        >
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />

            <div className="sheet-header">
              <div>
                <div className="sheet-req-kicker">
                  Request #{selectedRequest.id}
                </div>
                <div className="sheet-amount">
                  ₹{formatInr(selectedRequest.amount)}
                </div>
              </div>

              <button
                type="button"
                className="sheet-close-btn"
                onClick={() => setSelectedRequest(null)}
                aria-label="Close sheet"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M18 6L6 18M6 6L18 18"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </div>

            <div className="sheet-details-card">
              {[
                {
                  key: "holder",
                  label: "Account Holder",
                  val: selectedRequest.holder || "Beneficiary",
                },
                {
                  key: "account",
                  label: "Bank Account Number",
                  val: selectedRequest.accountNumber || "Not provided",
                  mono: true,
                },
                {
                  key: "ifsc",
                  label: "IFSC Code",
                  val: selectedRequest.ifsc || "—",
                  mono: true,
                },
                {
                  key: "upi",
                  label: "UPI ID",
                  val: selectedRequest.upiId || "—",
                },
              ].map((item) => (
                <div key={item.key} className="sheet-detail-row">
                  <div>
                    <div className="sheet-detail-label">{item.label}</div>
                    <div
                      className={`sheet-detail-val ${item.mono ? "mono" : ""}`}
                    >
                      {item.val}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="sheet-inline-copy"
                    onClick={() => handleCopy(item.key, item.val)}
                  >
                    {copiedKey === item.key ? "Copied" : "Copy"}
                  </button>
                </div>
              ))}
            </div>

            <div className="sheet-info-note">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                style={{ flexShrink: 0, marginTop: 1, color: "#6b7280" }}
              >
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
                <path
                  d="M12 11V16"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
                <circle cx="12" cy="8" r="1" fill="currentColor" />
              </svg>
              <span>
                Transfer the exact amount of ₹{formatInr(selectedRequest.amount)}{" "}
                via IMPS or UPI, then tap Continue to confirm settlement.
              </span>
            </div>

            <button
              type="button"
              className="wallet-btn-primary"
              onClick={() =>
                navigate(`/dashboard/payout/${selectedRequest.id}/confirm`, {
                  state: { payoutRequest: selectedRequest },
                })
              }
            >
              Continue to Payment
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default PayoutPage;
