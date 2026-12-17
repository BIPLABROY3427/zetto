import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import apiClient, { getApiErrorMessage } from "../../services/apiClient";
import { UsdtHexIcon, WalletBackButton } from "../wallet/WalletUI";
import "../wallet/Wallet.css";
import "./Profile.css";

const formatRelativeTime = (isoDate) => {
  if (!isoDate) return "";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";

  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins} min${diffMins === 1 ? "" : "s"} ago`;

  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) {
    return `Today, ${date.toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })}`;
  }

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};

const getVisualMeta = (type) => {
  switch (type) {
    case "payout":
      return { tone: "amber", icon: "clock" };
    case "payin":
      return { tone: "green", icon: "check" };
    case "usdt":
      return { tone: "indigo", icon: "usdt" };
    default:
      return { tone: "indigo", icon: "bell" };
  }
};

const NotificationsPage = () => {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    apiClient
      .get("/notifications", { signal: controller.signal })
      .then(({ data }) => {
        if (!active) return;
        setNotifications(Array.isArray(data?.data) ? data.data : []);
        setError("");
      })
      .catch((err) => {
        if (!active || err?.code === "ERR_CANCELED" || err?.name === "CanceledError") {
          return;
        }
        setError(getApiErrorMessage(err, "Failed to load notifications."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
      setNotifications([]);
    };
  }, [user?.id]);

  const handleRetry = async () => {
    setError("");
    setLoading(true);
    try {
      const { data } = await apiClient.get("/notifications");
      setNotifications(Array.isArray(data?.data) ? data.data : []);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load notifications."));
    } finally {
      setLoading(false);
    }
  };

  const handleClearAll = async () => {
    if (clearing || notifications.length === 0) return;
    setClearing(true);
    setError("");
    try {
      await apiClient.delete("/notifications");
      setNotifications([]);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to clear notifications."));
    } finally {
      setClearing(false);
    }
  };

  const markRead = async (id, isUnread) => {
    if (!isUnread) return;
    setNotifications((prev) =>
      prev.map((item) => ((item._id || item.id) === id ? { ...item, unread: false } : item))
    );
    try {
      await apiClient.put(`/notifications/${encodeURIComponent(id)}/read`);
    } catch {
      // ignore background read sync failure
    }
  };

  return (
    <div className="wallet-page">
      <main className="wallet-shell no-bottom-nav">
        <header className="wallet-page-header">
          <WalletBackButton fallbackTo="/dashboard/account-settings" />
          <h1 className="wallet-center-title">Notifications</h1>
          <button
            type="button"
            className="notif-clear-btn"
            onClick={handleClearAll}
            disabled={clearing || notifications.length === 0}
          >
            {clearing ? "Clearing..." : "Clear all"}
          </button>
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

        <section className="wallet-card" aria-label="Notifications List">
          {loading ? (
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
                      style={{ width: 130, height: 13, marginBottom: 6 }}
                    />
                    <div
                      className="wallet-skeleton-bar"
                      style={{ width: 185, height: 10 }}
                    />
                  </div>
                </div>
              </div>
            ))
          ) : notifications.length === 0 ? (
            <div className="wallet-empty-state">
              You&apos;re all caught up! No new notifications.
            </div>
          ) : (
            notifications.map((item) => {
              const id = item._id || item.id;
              const { tone, icon } = getVisualMeta(item.type);
              return (
                <Link
                  key={id}
                  to={item.targetPath || "/dashboard"}
                  className={`notif-item ${item.unread ? "unread" : ""}`}
                  onClick={() => markRead(id, item.unread)}
                >
                  <div className="notif-left">
                    <span className={`wallet-tx-badge ${tone}`} aria-hidden="true">
                      {icon === "clock" && (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
                          <path
                            d="M12 7.5V12L15 14"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                          />
                        </svg>
                      )}
                      {icon === "check" && (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
                          <path
                            d="M8.5 12.5L10.8 14.8L15.5 9.8"
                            stroke="currentColor"
                            strokeWidth="1.9"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      )}
                      {icon === "usdt" && <UsdtHexIcon />}
                      {icon === "bell" && (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                          <path
                            d="M15 17H5.5C6.8 15.6 7.5 13.7 7.5 11.5V10C7.5 7.5 9.5 5.5 12 5.5C14.5 5.5 16.5 7.5 16.5 10V11.5C16.5 13.7 17.2 15.6 18.5 17H15ZM10 17C10 18.1 10.9 19 12 19C13.1 19 14 18.1 14 17"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      )}
                    </span>

                    <div>
                      <div className="notif-title">{item.title}</div>
                      <div className="notif-body">{item.body}</div>
                      <div className="notif-time">
                        {formatRelativeTime(item.createdAt)}
                      </div>
                    </div>
                  </div>

                  {item.unread && <span className="notif-unread-dot" aria-label="Unread" />}
                </Link>
              );
            })
          )}
        </section>
      </main>
    </div>
  );
};

export default NotificationsPage;
