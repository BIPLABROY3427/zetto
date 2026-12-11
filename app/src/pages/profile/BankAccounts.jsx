import { useEffect, useState } from "react";
import apiClient, { getApiErrorMessage } from "../../services/apiClient";
import { WalletBackButton } from "../wallet/WalletUI";
import "../wallet/Wallet.css";
import "./Profile.css";

const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

const BankAccounts = () => {
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingBankId, setEditingBankId] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState("");

  const [holder, setHolder] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifsc, setIfsc] = useState("");
  const [bankName, setBankName] = useState("");
  const [ifscBranchInfo, setIfscBranchInfo] = useState("");
  const [lookingUpIfsc, setLookingUpIfsc] = useState(false);
  const [ifscError, setIfscError] = useState("");

  const [busyId, setBusyId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    apiClient
      .get("/banks", { signal: controller.signal })
      .then(({ data }) => {
        if (!active) return;
        setAccounts(Array.isArray(data?.data) ? data.data : []);
        setLoadError("");
      })
      .catch((err) => {
        if (!active || err?.code === "ERR_CANCELED" || err?.name === "CanceledError") {
          return;
        }
        setLoadError(getApiErrorMessage(err, "Failed to load bank accounts."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  useEffect(() => {
    const code = ifsc.trim().toUpperCase();
    if (!IFSC_REGEX.test(code)) return;

    const controller = new AbortController();
    let active = true;

    const timer = setTimeout(() => {
      setLookingUpIfsc(true);
      setIfscError("");
      apiClient
        .get(`/banks/ifsc/${encodeURIComponent(code)}`, {
          signal: controller.signal,
        })
        .then(({ data }) => {
          if (!active || !data?.data) return;
          setBankName(data.data.bankName || "");
          const branchParts = [data.data.branch, data.data.city, data.data.state].filter(Boolean);
          setIfscBranchInfo(branchParts.join(" · "));
          setIfscError("");
        })
        .catch((err) => {
          if (!active || err?.code === "ERR_CANCELED" || err?.name === "CanceledError") {
            return;
          }
          setBankName("");
          setIfscBranchInfo("");
          setIfscError(getApiErrorMessage(err, "Invalid IFSC code."));
        })
        .finally(() => {
          if (active) setLookingUpIfsc(false);
        });
    }, 250);

    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [ifsc]);

  const handleRetry = async () => {
    setLoadError("");
    setLoading(true);
    try {
      const { data } = await apiClient.get("/banks");
      setAccounts(Array.isArray(data?.data) ? data.data : []);
    } catch (err) {
      setLoadError(getApiErrorMessage(err, "Failed to load bank accounts."));
    } finally {
      setLoading(false);
    }
  };

  const handleIfscChange = (value) => {
    const cleaned = value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 11);
    setIfsc(cleaned);
    if (!IFSC_REGEX.test(cleaned)) {
      setIfscBranchInfo("");
      setIfscError("");
      setLookingUpIfsc(false);
    }
  };

  const resetFormFields = () => {
    setHolder("");
    setAccountNumber("");
    setIfsc("");
    setBankName("");
    setIfscBranchInfo("");
    setIfscError("");
    setLookingUpIfsc(false);
  };

  const openAddForm = () => {
    setError("");
    setSuccess("");
    setEditingBankId("");
    setConfirmDeleteId("");
    resetFormFields();
    setShowForm(true);
  };

  const openEditForm = (acc) => {
    const id = acc._id || acc.id;
    setError("");
    setSuccess("");
    setConfirmDeleteId("");
    setEditingBankId(id);
    setHolder(acc.holderName || acc.holder || "");
    setAccountNumber(String(acc.accountNumber || "").replace(/\D/g, ""));
    setIfsc(String(acc.ifsc || "").toUpperCase());
    setBankName(acc.bankName || "");
    setIfscBranchInfo("");
    setIfscError("");
    setShowForm(true);
  };

  const closeForm = () => {
    setError("");
    setEditingBankId("");
    resetFormFields();
    setShowForm(false);
  };

  const handleSetPrimary = async (id) => {
    if (busyId) return;
    setBusyId(id);
    setConfirmDeleteId("");
    setError("");
    setSuccess("");
    try {
      const { data } = await apiClient.put(`/banks/${encodeURIComponent(id)}/primary`);
      if (Array.isArray(data?.data)) {
        setAccounts(data.data);
      }
      setSuccess("Primary bank account updated.");
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to update primary bank account."));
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
      const { data } = await apiClient.delete(`/banks/${encodeURIComponent(id)}`);
      if (Array.isArray(data?.data)) {
        setAccounts(data.data);
      }
      setConfirmDeleteId("");
      if (editingBankId === id) {
        setEditingBankId("");
        resetFormFields();
        setShowForm(false);
      }
      setSuccess("Bank account removed.");
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to remove bank account."));
    } finally {
      setBusyId("");
    }
  };

  const handleSaveAccount = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const digits = accountNumber.replace(/\D/g, "");
    const cleanedIfsc = ifsc.trim().toUpperCase();

    if (!holder.trim() || digits.length < 9 || digits.length > 18) {
      setError("Please enter account holder name and a valid 9-18 digit account number.");
      setSuccess("");
      return;
    }
    if (!IFSC_REGEX.test(cleanedIfsc)) {
      setError("Please enter a valid 11-character IFSC code (e.g. HDFC0000240).");
      setSuccess("");
      return;
    }
    if (!bankName.trim()) {
      setError("Bank name is required. Enter a valid IFSC code to detect bank name.");
      setSuccess("");
      return;
    }

    setError("");
    setSuccess("");
    setSubmitting(true);

    try {
      const payload = {
        holderName: holder.trim(),
        accountNumber: digits,
        ifsc: cleanedIfsc,
        bankName: bankName.trim(),
      };
      const isEditing = Boolean(editingBankId);
      const { data } = isEditing
        ? await apiClient.put(`/banks/${encodeURIComponent(editingBankId)}`, payload)
        : await apiClient.post("/banks", payload);
      if (Array.isArray(data?.data)) {
        setAccounts(data.data);
      }
      setEditingBankId("");
      resetFormFields();
      setSuccess(
        data?.message ||
          (isEditing ? "Bank account updated successfully." : "Bank account linked successfully.")
      );
      setShowForm(false);
    } catch (err) {
      setError(
        getApiErrorMessage(
          err,
          editingBankId ? "Failed to update bank account." : "Failed to link bank account."
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="wallet-page">
      <main className="wallet-shell no-bottom-nav">
        <header className="wallet-page-header">
          <WalletBackButton fallbackTo="/dashboard/account-settings" />
          <h1 className="wallet-center-title">Bank Accounts</h1>
          <span style={{ width: 40 }} aria-hidden="true" />
        </header>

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

        <div className="wallet-section-row">
          <h2 className="wallet-section-title">Linked Bank Accounts</h2>
          <span className="wallet-section-count">{accounts.length} Linked</span>
        </div>

        <div className="wallet-stack-gap">
          {loading ? (
            [1, 2].map((row) => (
              <div key={row} className="bank-card">
                <div className="bank-card-top">
                  <div className="bank-card-brand">
                    <div
                      className="wallet-skeleton-bar"
                      style={{ width: 38, height: 38, borderRadius: 12 }}
                    />
                    <div>
                      <div
                        className="wallet-skeleton-bar"
                        style={{ width: 120, height: 14, marginBottom: 6 }}
                      />
                      <div
                        className="wallet-skeleton-bar"
                        style={{ width: 90, height: 10 }}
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
          ) : accounts.length === 0 ? (
            <div className="wallet-card wallet-empty-state">
              No bank accounts linked yet. Add your first bank account below.
            </div>
          ) : (
            accounts.map((acc) => {
              const id = acc._id || acc.id;
              const isPrimary = Boolean(acc.isPrimary);
              const isBusy = busyId === id;

              return (
                <article
                  key={id}
                  className={`bank-card ${isPrimary ? "primary" : ""}`}
                >
                  <div className="bank-card-top">
                    <div className="bank-card-brand">
                      <span className="bank-icon-circle">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                          <path
                            d="M3 10H21M5 10V18M10 10V18M14 10V18M19 10V18M3 21H21M12 3L21 8H3L12 3Z"
                            stroke="currentColor"
                            strokeWidth="1.75"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </span>
                      <div>
                        <div className="bank-name">{acc.bankName}</div>
                        <div className="bank-holder">
                          {acc.holderName || acc.holder}
                        </div>
                      </div>
                    </div>
                    <span className={isPrimary ? "bank-pill-primary" : "bank-pill-verified"}>
                      {isPrimary ? "Primary" : "Verified"}
                    </span>
                  </div>

                  <div className="bank-meta-grid">
                    <div>
                      <div className="bank-meta-label">Account No.</div>
                      <div className="bank-meta-value">{acc.maskedAccount}</div>
                    </div>
                    <div>
                      <div className="bank-meta-label">IFSC Code</div>
                      <div className="bank-meta-value">{acc.ifsc}</div>
                    </div>
                  </div>

                  <div className="upi-card-actions" style={{ marginTop: 12 }}>
                    <div className="upi-action-group">
                      {!isPrimary ? (
                        <button
                          type="button"
                          className="upi-text-btn dark"
                          disabled={isBusy}
                          onClick={() => handleSetPrimary(id)}
                        >
                          {isBusy ? "Updating..." : "Set Primary"}
                        </button>
                      ) : (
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
                          <span>Primary Account</span>
                        </span>
                      )}
                    </div>

                    <div className="upi-action-group">
                      <button
                        type="button"
                        className="upi-text-btn indigo"
                        disabled={isBusy}
                        onClick={() => openEditForm(acc)}
                      >
                        Edit
                      </button>

                      {confirmDeleteId === id ? (
                        <>
                          <button
                            type="button"
                            className="upi-text-btn danger"
                            disabled={isBusy}
                            onClick={() => handleRemove(id)}
                          >
                            {isBusy ? "Deleting..." : "Confirm Delete"}
                          </button>
                          <button
                            type="button"
                            className="upi-text-btn dark"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId("")}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="upi-text-btn danger"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(id)}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}

          {error && !showForm && <div className="auth-alert error">{error}</div>}
          {success && !showForm && (
            <div className="auth-alert success">{success}</div>
          )}

          {!showForm ? (
            <button
              type="button"
              className="wallet-btn-primary"
              onClick={openAddForm}
            >
              + Add Bank Account
            </button>
          ) : (
            <section className="wallet-card wallet-card-padded">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 14,
                }}
              >
                <h2
                  className="deposit-info-heading"
                  style={{ display: "flex", alignItems: "center", gap: 8, margin: 0 }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" color="#4f40e8">
                    <rect
                      x="3"
                      y="5"
                      width="18"
                      height="14"
                      rx="2.5"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    />
                    <path d="M3 10H21" stroke="currentColor" strokeWidth="1.8" />
                  </svg>
                  <span>{editingBankId ? "Edit Bank Account" : "Add New Bank Account"}</span>
                </h2>

                <button
                  type="button"
                  className="sheet-close-btn"
                  onClick={closeForm}
                  aria-label="Close form"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                    <path
                      d="M18 6L6 18M6 6L18 18"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </div>

              <form className="wallet-stack-gap" onSubmit={handleSaveAccount} noValidate>
                {error && <div className="auth-alert error">{error}</div>}

                <div className="auth-field">
                  <label className="auth-label" htmlFor="bank-holder">
                    Account Holder Name
                  </label>
                  <div className="soft-field-input-wrap">
                    <input
                      id="bank-holder"
                      type="text"
                      placeholder="e.g. Biplab Roy"
                      value={holder}
                      onChange={(e) => setHolder(e.target.value)}
                    />
                  </div>
                </div>

                <div className="auth-field">
                  <label className="auth-label" htmlFor="bank-acc">
                    Bank Account Number
                  </label>
                  <div className="soft-field-input-wrap">
                    <input
                      id="bank-acc"
                      type="text"
                      inputMode="numeric"
                      placeholder="Enter 9-18 digit account number"
                      value={accountNumber}
                      onChange={(e) =>
                        setAccountNumber(e.target.value.replace(/\D/g, "").slice(0, 18))
                      }
                    />
                  </div>
                </div>

                <div className="two-col-fields">
                  <div className="auth-field">
                    <label className="auth-label" htmlFor="bank-ifsc">
                      IFSC Code
                    </label>
                    <div className="soft-field-input-wrap">
                      <input
                        id="bank-ifsc"
                        type="text"
                        placeholder="e.g. HDFC0000240"
                        maxLength={11}
                        value={ifsc}
                        onChange={(e) => handleIfscChange(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="auth-field">
                    <label className="auth-label" htmlFor="bank-name">
                      Bank Name
                    </label>
                    <div className="soft-field-input-wrap">
                      <input
                        id="bank-name"
                        type="text"
                        placeholder={lookingUpIfsc ? "Detecting..." : "Auto-detected via IFSC"}
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                {lookingUpIfsc && (
                  <div className="profile-user-meta" style={{ fontSize: "0.75rem", color: "#4f40e8" }}>
                    Looking up bank &amp; branch from IFSC...
                  </div>
                )}
                {ifscBranchInfo && !lookingUpIfsc && (
                  <div className="profile-user-meta" style={{ fontSize: "0.75rem", color: "#15803d" }}>
                    {ifscBranchInfo}
                  </div>
                )}
                {ifscError && !lookingUpIfsc && (
                  <div className="profile-user-meta" style={{ fontSize: "0.75rem", color: "#dc2626" }}>
                    {ifscError}
                  </div>
                )}

                <button
                  type="submit"
                  className="wallet-btn-primary"
                  disabled={submitting || lookingUpIfsc}
                >
                  {submitting
                    ? editingBankId
                      ? "Updating Bank Account..."
                      : "Linking Bank Account..."
                    : editingBankId
                    ? "Update Bank Account"
                    : "Save Bank Account"}
                </button>
              </form>
            </section>
          )}
        </div>
      </main>
    </div>
  );
};

export default BankAccounts;
