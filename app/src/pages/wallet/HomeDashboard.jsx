import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import apiClient, {
  getApiErrorMessage,
  SERVER_BASE,
  STORAGE_KEYS,
} from "../../services/apiClient";
import "./Wallet.css";
import { formatInr } from "./walletData";
import {
  QrSmallIcon,
  TransactionBadge,
  UsdtHexIcon,
  WalletBottomNav,
} from "./WalletUI";

const HIDE_BALANCE_KEY = "zetto_hide_balance";

const getGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return "Good Morning!";
  if (hour < 17) return "Good Afternoon!";
  return "Good Evening!";
};

const formatShortDate = (isoDate) => {
  if (!isoDate) return "";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};

const resolveIconType = (tx) => {
  if (tx.iconType) return tx.iconType;
  if (tx.status === "Failed") return "alert";
  if (tx.category === "usdt") return "usdt";
  if (tx.category === "payout") return "up";
  return "down";
};

const resolveAvatarSrc = (avatarUrl) => {
  if (!avatarUrl) return "";
  if (avatarUrl.startsWith("http") || avatarUrl.startsWith("data:")) {
    return avatarUrl;
  }
  return SERVER_BASE ? `${SERVER_BASE}${avatarUrl}` : avatarUrl;
};

const buildPaymentSetup = (banksRes, upisRes) => {
  const banksList = Array.isArray(banksRes?.data?.data) ? banksRes.data.data : [];
  const upisList = Array.isArray(upisRes?.data?.data) ? upisRes.data.data : [];
  return {
    bankAccountsCount: banksList.length,
    upiIdsCount: upisList.length,
    hasBankAccount: banksList.length > 0,
    hasUpiId: upisList.length > 0,
  };
};

const HomeDashboard = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [dismissedSetup, setDismissedSetup] = useState({ bank: false, upi: false });
  const [hideBalance, setHideBalance] = useState(
    () => localStorage.getItem(HIDE_BALANCE_KEY) === "1"
  );
  const [dashboard, setDashboard] = useState(null);
  const [fallbackSetup, setFallbackSetup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const applyDashboardData = (payload) => {
    if (!payload?.status || !payload?.data) return;
    setDashboard(payload.data);
    setError("");
    if (payload.data.user) {
      try {
        const cached = JSON.parse(
          localStorage.getItem(STORAGE_KEYS.USER_KEY) || "{}"
        );
        localStorage.setItem(
          STORAGE_KEYS.USER_KEY,
          JSON.stringify({ ...cached, ...payload.data.user })
        );
      } catch {
        // ignore storage write failure
      }
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    const fetchSetupFallback = (signal) =>
      Promise.all([
        apiClient.get("/banks", { signal }),
        apiClient.get("/upis", { signal }),
      ])
        .then(([banksRes, upisRes]) => {
          if (!active) return;
          setFallbackSetup(buildPaymentSetup(banksRes, upisRes));
        })
        .catch(() => {
          // ignore fallback setup check failure
        });

    apiClient
      .get("/dashboard", { signal: controller.signal })
      .then(({ data }) => {
        if (!active) return;
        applyDashboardData(data);
        if (!data?.data?.paymentSetup) {
          fetchSetupFallback(controller.signal);
        }
      })
      .catch((err) => {
        if (!active || err?.code === "ERR_CANCELED" || err?.name === "CanceledError") {
          return;
        }
        setError(getApiErrorMessage(err, "Failed to load wallet dashboard."));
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
      const { data } = await apiClient.get("/dashboard");
      applyDashboardData(data);
      if (!data?.data?.paymentSetup) {
        try {
          const [banksRes, upisRes] = await Promise.all([
            apiClient.get("/banks"),
            apiClient.get("/upis"),
          ]);
          setFallbackSetup(buildPaymentSetup(banksRes, upisRes));
        } catch {
          // ignore fallback setup check failure
        }
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load wallet dashboard."));
    } finally {
      setLoading(false);
    }
  };

  const toggleHideBalance = () => {
    setHideBalance((prev) => {
      const next = !prev;
      localStorage.setItem(HIDE_BALANCE_KEY, next ? "1" : "0");
      return next;
    });
  };

  const displayName = dashboard?.user?.name || user?.name || "Zetto User";
  const initials =
    displayName
      .split(" ")
      .filter(Boolean)
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "ZU";

  const avatarSrc = resolveAvatarSrc(dashboard?.user?.avatarUrl);
  const balance = Number(dashboard?.user?.balance ?? user?.balance ?? 0);
  const unreadCount = dashboard?.unreadNotificationCount || 0;
  const pendingCount = dashboard?.pendingPayoutCount || 0;
  const latestPending = dashboard?.latestPendingPayout || null;
  const recentTransactions = dashboard?.recentTransactions || [];
  const paymentSetup = dashboard?.paymentSetup || fallbackSetup;
  const needsBankSetup = Boolean(
    paymentSetup && !paymentSetup.hasBankAccount && !dismissedSetup.bank
  );
  const needsUpiSetup = Boolean(
    paymentSetup && !paymentSetup.hasUpiId && !dismissedSetup.upi
  );
  const activeSetupPopup = needsBankSetup ? "bank" : needsUpiSetup ? "upi" : null;

  const handleCloseSetupPopup = () => {
    if (!activeSetupPopup) return;
    setDismissedSetup((prev) => ({
      ...prev,
      [activeSetupPopup]: true,
    }));
  };

  const handleOpenSetupPage = () => {
    if (activeSetupPopup === "bank") {
      navigate("/dashboard/bank-accounts");
      return;
    }
    if (activeSetupPopup === "upi") {
      navigate("/dashboard/upi-details");
    }
  };

  return (
    <div className="wallet-page">
      <main className="wallet-shell">
        <header className="wallet-home-header">
          <div className="wallet-user-info">
            <div className="wallet-avatar">
              {avatarSrc ? <img src={avatarSrc} alt={displayName} /> : initials}
            </div>
            <div>
              <div className="wallet-greeting">{getGreeting()}</div>
              <div className="wallet-username">{displayName}</div>
            </div>
          </div>

          <Link
            to="/dashboard/notifications"
            className="wallet-icon-btn"
            aria-label={
              unreadCount > 0
                ? `${unreadCount} unread notifications`
                : "Notifications"
            }
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none">
              <path
                d="M15 17H5.5C6.8 15.6 7.5 13.7 7.5 11.5V10C7.5 7.5 9.5 5.5 12 5.5C14.5 5.5 16.5 7.5 16.5 10V11.5C16.5 13.7 17.2 15.6 18.5 17H15ZM10 17C10 18.1 10.9 19 12 19C13.1 19 14 18.1 14 17"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            {unreadCount > 0 && <span className="wallet-notif-dot" />}
          </Link>
        </header>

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

        <section className="wallet-hero-card" aria-label="Total Wallet Balance">
          <div className="wallet-hero-top">
            <span className="wallet-hero-label">Total Wallet Balance</span>
            <button
              type="button"
              className="wallet-hero-eye"
              onClick={toggleHideBalance}
              aria-label={hideBalance ? "Show balance" : "Hide balance"}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <path
                  d="M2 12C3.6 8 7.5 5.5 12 5.5C16.5 5.5 20.4 8 22 12C20.4 16 16.5 18.5 12 18.5C7.5 18.5 3.6 16 2 12Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
                <circle cx="12" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.8" />
              </svg>
            </button>
          </div>

          <div className="wallet-hero-bottom">
            <div className="wallet-hero-amount">
              {loading && !dashboard
                ? "₹ ••••.••"
                : hideBalance
                  ? "₹ •••••••"
                  : `₹${formatInr(balance)}`}
            </div>
            <span className="wallet-hero-badge">INR + USDT</span>
          </div>

          {Number(dashboard?.user?.frozenBalance || 0) > 0 && !hideBalance && (
            <div
              style={{
                marginTop: 8,
                fontSize: "0.75rem",
                color: "rgba(255,255,255,0.88)",
                display: "flex",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <span>Avail: ₹{formatInr(dashboard.user.availableBalance ?? balance)}</span>
              <span>
                Held: ₹{formatInr(dashboard.user.frozenBalance)}
                {dashboard.user.holdReason ? ` (${dashboard.user.holdReason})` : ""}
              </span>
            </div>
          )}
        </section>

        <section className="wallet-actions-grid" aria-label="Quick Actions">
          <Link to="/dashboard/deposit" className="wallet-action-card">
            <span className="wallet-action-icon">
              <QrSmallIcon />
            </span>
            <span className="wallet-action-label">Deposit</span>
          </Link>

          <Link to="/dashboard/usdt-deposit" className="wallet-action-card">
            <span className="wallet-action-icon">
              <UsdtHexIcon />
            </span>
            <span className="wallet-action-label">USDT</span>
          </Link>

          <Link to="/dashboard/payout" className="wallet-action-card">
            <span className="wallet-action-icon">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 19V5M12 5L6.5 10.5M12 5L17.5 10.5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span className="wallet-action-label">Payout</span>
          </Link>

          <Link to="/dashboard/payin" className="wallet-action-card">
            <span className="wallet-action-icon">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 5V19M12 19L6.5 13.5M12 19L17.5 13.5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span className="wallet-action-label">Payin</span>
          </Link>
        </section>

        {pendingCount > 0 && latestPending && (
          <Link to="/dashboard/payout" className="wallet-warning-banner">
            <div className="wallet-warning-left">
              <svg
                className="wallet-warning-icon"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
              >
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
                <path
                  d="M12 7.5V12L15 14"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
              <div>
                <div className="wallet-warning-title">
                  {pendingCount} Pending Payout{" "}
                  {pendingCount === 1 ? "Request" : "Requests"}
                </div>
                <div className="wallet-warning-sub">
                  Request #{latestPending.id} · ₹{formatInr(latestPending.amount)}
                </div>
              </div>
            </div>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" color="#b45309">
              <path
                d="M9 6L15 12L9 18"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </Link>
        )}

        <section aria-label="Recent Transactions">
          <div className="wallet-section-row">
            <h2 className="wallet-section-title">Recent Transactions</h2>
            <Link to="/dashboard/transactions" className="wallet-section-link">
              View All
            </Link>
          </div>

          <div className="wallet-card">
            {loading && !dashboard ? (
              [1, 2, 3].map((row) => (
                <div key={row} className="wallet-skeleton-row">
                  <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
                    <div
                      className="wallet-skeleton-bar"
                      style={{ width: 38, height: 38, borderRadius: "50%" }}
                    />
                    <div>
                      <div
                        className="wallet-skeleton-bar"
                        style={{ width: 112, height: 13, marginBottom: 6 }}
                      />
                      <div
                        className="wallet-skeleton-bar"
                        style={{ width: 84, height: 10 }}
                      />
                    </div>
                  </div>
                  <div
                    className="wallet-skeleton-bar"
                    style={{ width: 68, height: 14 }}
                  />
                </div>
              ))
            ) : recentTransactions.length === 0 ? (
              <div className="wallet-empty-state">
                No transactions yet.{" "}
                <Link to="/dashboard/deposit" className="wallet-section-link">
                  Add funds
                </Link>{" "}
                to get started.
              </div>
            ) : (
              recentTransactions.map((tx) => (
                <Link
                  key={tx.id}
                  to={`/dashboard/transactions/${tx.id}`}
                  className="wallet-tx-row"
                >
                  <div className="wallet-tx-left">
                    <TransactionBadge
                      iconType={resolveIconType(tx)}
                      status={tx.status}
                    />
                    <div className="wallet-tx-info">
                      <div className="wallet-tx-title">{tx.title}</div>
                      <div className="wallet-tx-meta">
                        {formatShortDate(tx.createdAt)}
                      </div>
                    </div>
                  </div>

                  <div className="wallet-tx-right">
                    <div
                      className={`wallet-tx-amount ${tx.sign === "+"
                        ? "positive"
                        : tx.status === "Failed"
                          ? "muted"
                          : ""
                        }`}
                    >
                      {tx.sign}₹{formatInr(tx.amount)}
                    </div>
                    <span
                      className={`wallet-status-pill ${String(
                        tx.status || "pending"
                      ).toLowerCase()}`}
                    >
                      {tx.status}
                    </span>
                  </div>
                </Link>
              ))
            )}
          </div>
        </section>

        <WalletBottomNav active="home" />
      </main>

      {activeSetupPopup && (
        <div
          className="setup-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="setup-modal-title"
        >
          <div key={activeSetupPopup} className="setup-modal-card">
            <button
              type="button"
              className="setup-modal-close"
              onClick={handleCloseSetupPopup}
              aria-label="Close popup"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <path
                  d="M18 6L6 18M6 6L18 18"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>

            <span
              className={`setup-modal-step-pill ${activeSetupPopup === "upi" ? "upi" : ""}`}
            >
              {activeSetupPopup === "bank"
                ? "Bank Account Required"
                : "UPI ID Required"}
            </span>

            <div
              className={`setup-modal-icon-ring ${activeSetupPopup === "upi" ? "upi" : ""}`}
            >
              {activeSetupPopup === "bank" ? (
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M3 10H21M5 10V18M9 10V18M15 10V18M19 10V18M2 20H22M12 3L21 7.5V10H3V7.5L12 3Z"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              ) : (
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M7 7H17C18.1 7 19 7.9 19 9V15C19 16.1 18.1 17 17 17H7C5.9 17 5 16.1 5 15V9C5 7.9 5.9 7 7 7ZM8.5 12H11.5M14.5 10.5L16.5 12L14.5 13.5"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </div>

            <h2 id="setup-modal-title" className="setup-modal-title">
              {activeSetupPopup === "bank"
                ? "Add Your Bank Account"
                : "Add Your UPI ID"}
            </h2>

            <p className="setup-modal-desc">
              {activeSetupPopup === "bank"
                ? "To receive payments and settlements smoothly, you must add a bank account first."
                : "Please add your UPI ID to receive instant payments and payouts directly into your account."}
            </p>

            <div className="setup-modal-highlight">
              <span
                className={`setup-modal-highlight-dot ${activeSetupPopup === "upi" ? "upi" : ""}`}
              />
              <span>
                {activeSetupPopup === "bank"
                  ? "Payments will only be received after linking your Bank Account or UPI ID."
                  : "Link a verified UPI handle (e.g. name@okaxis) to start receiving UPI payments."}
              </span>
            </div>

            <div className="setup-modal-actions">
              <button
                type="button"
                className={`setup-modal-primary-btn ${activeSetupPopup === "upi" ? "upi" : ""}`}
                onClick={handleOpenSetupPage}
              >
                <span>
                  {activeSetupPopup === "bank"
                    ? "Add Bank Account Now"
                    : "Add UPI ID Now"}
                </span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M5 12H19M19 12L13 6M19 12L13 18"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>

              <button
                type="button"
                className="setup-modal-later-btn"
                onClick={handleCloseSetupPopup}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default HomeDashboard;
