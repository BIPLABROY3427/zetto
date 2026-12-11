import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import apiClient, { getApiErrorMessage } from "../../services/apiClient";
import { formatInr } from "./walletData";
import { WalletBackButton } from "./WalletUI";
import "./Wallet.css";

const ConfirmPayout = () => {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const initialRequest = location.state?.payoutRequest || null;
  const [request, setRequest] = useState(initialRequest);
  const [loadingReq, setLoadingReq] = useState(!initialRequest);
  const [utr, setUtr] = useState("");
  const [screenshot, setScreenshot] = useState(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (initialRequest) return;
    const controller = new AbortController();
    let active = true;

    apiClient
      .get("/payouts", { signal: controller.signal })
      .then(({ data }) => {
        if (!active) return;
        const list = Array.isArray(data?.data) ? data.data : [];
        const match = list.find((item) => item.id === id) || null;
        setRequest(match);
        if (!match) {
          setError("Payout request not found.");
        }
      })
      .catch((err) => {
        if (!active || err?.code === "ERR_CANCELED" || err?.name === "CanceledError") {
          return;
        }
        setError(getApiErrorMessage(err, "Failed to load payout request."));
      })
      .finally(() => {
        if (active) setLoadingReq(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [id, initialRequest]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!request) {
      setError("Payout request details unavailable.");
      return;
    }
    if (!utr.trim()) {
      setError("Please enter the UTR / UPI Reference ID.");
      return;
    }
    if (!screenshot) {
      setError("Please attach a screenshot of your completed transfer receipt.");
      return;
    }

    setError("");
    setSubmitting(true);

    try {
      const formData = new FormData();
      formData.append("utr", utr.trim());
      formData.append("screenshot", screenshot);

      await apiClient.post(
        `/payouts/${encodeURIComponent(request.id)}/confirm`,
        formData,
        { timeout: 30000 }
      );
      setSubmitted(true);
      setTimeout(() => {
        navigate("/dashboard/payout");
      }, 1200);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to confirm payout payment."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="wallet-page">
      <main className="wallet-shell no-bottom-nav">
        <header className="wallet-page-header">
          <WalletBackButton fallbackTo="/dashboard/payout" />
          <h1 className="wallet-center-title">Confirm Payment</h1>
          <span style={{ width: 40 }} aria-hidden="true" />
        </header>

        <div className="wallet-stack-gap">
          {loadingReq ? (
            <section className="confirm-summary-card">
              <div
                className="wallet-skeleton-bar"
                style={{ width: 150, height: 14, marginBottom: 10 }}
              />
              <div
                className="wallet-skeleton-bar"
                style={{ width: 110, height: 24 }}
              />
            </section>
          ) : request ? (
            <section className="confirm-summary-card">
              <div className="confirm-top-row">
                <span className="confirm-paying-label">
                  Paying Request #{request.id}
                </span>
                <span
                  className={`wallet-status-pill ${String(
                    request.status || "pending"
                  ).toLowerCase()}`}
                >
                  {request.status || "Pending"}
                </span>
              </div>

              <div className="confirm-amount">₹{formatInr(request.amount)}</div>

              <div className="confirm-meta-row">
                <span className="tx-detail-key">Recipient</span>
                <span className="tx-detail-val">
                  {request.holder || "Beneficiary"}
                </span>
              </div>
              <div className="confirm-meta-row">
                <span className="tx-detail-key">Account / UPI</span>
                <span className="tx-detail-val mono">
                  {request.maskedAccount ||
                    request.upiId ||
                    request.accountNumber ||
                    "—"}
                </span>
              </div>
            </section>
          ) : null}

          <section className="wallet-card wallet-card-padded">
            <form onSubmit={handleSubmit} noValidate>
              {error && (
                <div className="auth-alert error" style={{ marginBottom: 12 }}>
                  {error}
                </div>
              )}
              {submitted && (
                <div className="auth-alert success" style={{ marginBottom: 12 }}>
                  Payment confirmation submitted! Returning to Payouts...
                </div>
              )}

              <div className="auth-field" style={{ marginBottom: 14 }}>
                <label className="auth-label" htmlFor="confirm-utr">
                  Enter UTR / UPI Reference ID
                </label>
                <div className="auth-input-wrap">
                  <input
                    id="confirm-utr"
                    type="text"
                    className="auth-input"
                    placeholder="433419882741"
                    value={utr}
                    onChange={(e) => setUtr(e.target.value)}
                  />
                </div>
              </div>

              <div className="usdt-upload-head">
                <span className="auth-label" style={{ marginBottom: 0 }}>
                  Attach Payment Screenshot
                </span>
                <span className="usdt-required-tag">Required</span>
              </div>

              <label className="confirm-upload-box">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/jpg,image/webp"
                  style={{ display: "none" }}
                  onChange={(e) => setScreenshot(e.target.files?.[0] || null)}
                />
                <span className="usdt-upload-icon">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                    <rect
                      x="3"
                      y="5"
                      width="18"
                      height="14"
                      rx="2.5"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    />
                    <circle cx="8.5" cy="10" r="1.5" fill="currentColor" />
                    <path
                      d="M5 17L10 12L13.5 15.5L16.5 12.5L19 16"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <div className="usdt-upload-title">
                  {screenshot
                    ? screenshot.name
                    : "Tap to upload payment screenshot"}
                </div>
                <div className="usdt-upload-sub" style={{ maxWidth: 250 }}>
                  Please attach a clear screenshot of your completed transfer
                  receipt for faster verification (JPG, PNG, WEBP).
                </div>
              </label>

              <button
                type="submit"
                className="wallet-btn-primary"
                disabled={submitting || submitted || !request}
              >
                {submitting ? "Submitting..." : "Confirm Payment Sent"}
              </button>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
};

export default ConfirmPayout;
