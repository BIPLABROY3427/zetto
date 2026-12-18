import { useEffect, useState } from "react";
import apiClient, { getApiErrorMessage } from "../../services/apiClient";
import { QrSmallIcon, WalletBackButton } from "../wallet/WalletUI";
import "../wallet/Wallet.css";
import "./Profile.css";

const UPI_HANDLE_REGEX = /^[a-z0-9._-]{2,}@[a-z0-9.-]{2,}$/i;

const UpiDetails = () => {
  const [upis, setUpis] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newHandle, setNewHandle] = useState("");
  const [copiedId, setCopiedId] = useState("");
  const [busyId, setBusyId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    apiClient
      .get("/upis", { signal: controller.signal })
      .then(({ data }) => {
        if (!active) return;
        setUpis(Array.isArray(data?.data) ? data.data : []);
        setLoadError("");
      })
      .catch((err) => {
        if (!active || err?.code === "ERR_CANCELED" || err?.name === "CanceledError") {
          return;
        }
        setLoadError(getApiErrorMessage(err, "Failed to load linked UPI IDs."));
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
    setLoadError("");
    setLoading(true);
    try {
      const { data } = await apiClient.get("/upis");
      setUpis(Array.isArray(data?.data) ? data.data : []);
    } catch (err) {
      setLoadError(getApiErrorMessage(err, "Failed to load linked UPI IDs."));
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (id, handle) => {
    try {
      await navigator.clipboard.writeText(handle);
    } catch {
      // ignore clipboard errors
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId(""), 1600);
  };

  const handleSetPrimary = async (id) => {
    if (busyId) return;
    setBusyId(id);
    setError("");
    setSuccess("");
    try {
      const { data } = await apiClient.put(`/upis/${encodeURIComponent(id)}/primary`);
      if (Array.isArray(data?.data)) {
        setUpis(data.data);
      }
      setSuccess("Primary UPI ID updated.");
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to update primary UPI ID."));
    } finally {
      setBusyId("");
    }
  };

  const handleRemove = async (id) => {
    if (busyId) return;
    setBusyId(id);
    setError("");
    setSuccess("");
    try {
      const { data } = await apiClient.delete(`/upis/${encodeURIComponent(id)}`);
      if (Array.isArray(data?.data)) {
        setUpis(data.data);
      }
      setSuccess("UPI ID removed.");
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to remove UPI ID."));
    } finally {
      setBusyId("");
    }
  };

  const handleAddUpi = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const cleaned = newHandle.trim().toLowerCase();
    if (!UPI_HANDLE_REGEX.test(cleaned)) {
      setError("Please enter a valid UPI ID (e.g. name@okicici or mobile@ybl).");
      setSuccess("");
      return;
    }

    setError("");
    setSuccess("");
    setSubmitting(true);

    try {
      const { data } = await apiClient.post("/upis", { handle: cleaned });
      if (Array.isArray(data?.data)) {
        setUpis(data.data);
      }
      setNewHandle("");
      setSuccess(data?.message || "UPI ID verified and linked successfully.");
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to link UPI ID."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="wallet-page">
      <main className="wallet-shell no-bottom-nav">
        <header className="wallet-page-header">
          <WalletBackButton fallbackTo="/dashboard/account-settings" />
          <h1 className="wallet-center-title">UPI Details</h1>
          <span style={{ width: 40 }} aria-hidden="true" />
        </header>

        <section className="upi-info-banner">
          <span style={{ color: "#4f40e8", flexShrink: 0, marginTop: 2 }}>
            <QrSmallIcon />
          </span>
          <div>
            <div className="deposit-info-title">Instant UPI Payouts</div>
            <div className="deposit-info-desc">
              Your primary UPI ID is used for instant wallet withdrawals and Pay In
              verification.
            </div>
          </div>
        </section>

        {loadError && (
          <div className="wallet-retry-banner" role="alert">
            <span>{loadError}</span>
            <button
              type="button"
              className="wallet-retry-btn"
              onClick={handleRetry}
            >
              Retry
            </button>
          </div>
        )}

        <div className="upi-section-head">
          <span className="upi-kicker">LINKED UPI IDS</span>
          <span className="wallet-section-count">{upis.length} Active</span>
        </div>

        <div className="wallet-stack-gap">
          {loading ? (
            [1, 2].map((row) => (
              <div key={row} className="upi-card">
                <div className="upi-card-top">
                  <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
                    <div
                      className="wallet-skeleton-bar"
                      style={{ width: 38, height: 38, borderRadius: 12 }}
                    />
                    <div>
                      <div
                        className="wallet-skeleton-bar"
                        style={{ width: 140, height: 14, marginBottom: 6 }}
                      />
                      <div
                        className="wallet-skeleton-bar"
                        style={{ width: 110, height: 10 }}
                      />
                    </div>
                  </div>
                  <div
                    className="wallet-skeleton-bar"
                    style={{ width: 64, height: 22, borderRadius: 999 }}
                  />
                </div>
              </div>
            ))
          ) : upis.length === 0 ? (
            <div className="wallet-card wallet-empty-state">
              No UPI IDs linked yet. Add your primary UPI handle below.
            </div>
          ) : (
            upis.map((item) => {
              const id = item._id || item.id;
              const isPrimary = Boolean(item.isPrimary);
              const isVerified = item.isVerified !== false;
              const isBusy = busyId === id;

              return (
                <article key={id} className="upi-card">
                  <div className="upi-card-top">
                    <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
                      <span className="wallet-action-icon" style={{ fontWeight: 700 }}>
                        @
                      </span>
                      <div>
                        <div className="upi-handle">{item.handle}</div>
                        <div className="upi-bank-sub">
                          {item.bankLabel || "Linked Bank · Verified"}
                        </div>
                      </div>
                    </div>
                    <span className={isPrimary ? "bank-pill-verified" : "upi-pill-secondary"}>
                      {isPrimary ? "Primary" : "Secondary"}
                    </span>
                  </div>

                  <div className="upi-card-actions">
                    <div className="upi-action-group">
                      <button
                        type="button"
                        className="upi-text-btn indigo"
                        onClick={() => handleCopy(id, item.handle)}
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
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
                        <span>
                          {copiedId === id
                            ? "Copied!"
                            : isPrimary
                            ? "Copy UPI ID"
                            : "Copy"}
                        </span>
                      </button>

                      {!isPrimary && (
                        <button
                          type="button"
                          className="upi-text-btn dark"
                          disabled={isBusy}
                          onClick={() => handleSetPrimary(id)}
                        >
                          {isBusy ? "Updating..." : "Set Primary"}
                        </button>
                      )}

                      {isPrimary && (
                        <span className="upi-verified-inline">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                            <circle cx="12" cy="12" r="9" fill="currentColor" />
                            <path
                              d="M8.5 12.5L10.8 14.8L15.5 9.8"
                              stroke="#FFFFFF"
                              strokeWidth="2.1"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                          <span>{isVerified ? "Verified" : "Pending"}</span>
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      className="upi-text-btn danger"
                      disabled={isBusy}
                      onClick={() => handleRemove(id)}
                      aria-label={`Delete ${item.handle}`}
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
                        <path
                          d="M3 6H21M8 6V4C8 3.4 8.4 3 9 3H15C15.6 3 16 3.4 16 4V6M19 6V20C19 20.6 18.6 21 18 21H6C5.4 21 5 20.6 5 20V6M10 11V17M14 11V17"
                          stroke="currentColor"
                          strokeWidth="1.9"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span>{isBusy ? "Deleting..." : "Delete"}</span>
                    </button>
                  </div>
                </article>
              );
            })
          )}

          <section className="wallet-card wallet-card-padded">
            <h2 className="deposit-info-heading">Add New UPI ID</h2>

            <form className="wallet-stack-gap" onSubmit={handleAddUpi} noValidate>
              {error && <div className="auth-alert error">{error}</div>}
              {success && <div className="auth-alert success">{success}</div>}

              <div className="auth-field">
                <label className="auth-label" htmlFor="upi-handle">
                  UPI Handle
                </label>
                <div className="soft-field-input-wrap">
                  <input
                    id="upi-handle"
                    type="text"
                    placeholder="e.g. name@okicici or mobile@paytm"
                    value={newHandle}
                    onChange={(e) => setNewHandle(e.target.value)}
                  />
                </div>
              </div>

              <button
                type="submit"
                className="wallet-btn-primary"
                style={{ borderRadius: 9999 }}
                disabled={submitting}
              >
                {submitting ? "Verifying & Linking..." : "+ Verify & Link UPI ID"}
              </button>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
};

export default UpiDetails;
