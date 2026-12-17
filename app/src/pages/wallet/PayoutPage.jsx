import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import apiClient, {
  getApiErrorMessage,
  STORAGE_KEYS,
} from "../../services/apiClient";
import "./Wallet.css";
import { formatInr } from "./walletData";
import { WalletBottomNav } from "./WalletUI";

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

const maskAccountDisplay = (raw) => {
  if (!raw) return "Not provided";
  const str = String(raw).trim();
  if (str.includes("*")) return str;
  if (str.length <= 6) return `${str.slice(0, 2)}****`;
  return `${str.slice(0, 4)}*****${str.slice(-3)}`;
};

const maskIfscDisplay = (raw) => {
  if (!raw) return "—";
  const str = String(raw).trim();
  if (str.includes("*")) return str;
  if (str.length <= 4) return `${str.slice(0, 2)}****`;
  return `${str.slice(0, 4)}*****${str.slice(-2)}`;
};

const maskUpiDisplay = (raw) => {
  if (!raw) return "—";
  const str = String(raw).trim();
  if (str.includes("*")) return str;
  const [userPart = "", domainPart = ""] = str.split("@");
  const maskedUser = `${userPart.slice(0, 2)}***`;
  const maskedDomain = domainPart ? `${domainPart.slice(0, 2)}***` : "***";
  return `${maskedUser}@${maskedDomain}`;
};

const calcCommission = (amount) =>
  Number((Number(amount || 0) * 0.06).toFixed(2));

const formatCommission = (value) => {
  const num = Number(value || 0);
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(num);
};

const MIN_ACTIVATION_BALANCE = 10000;

const PayoutPage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [realPayouts, setRealPayouts] = useState([]);
  const [liveFeed, setLiveFeed] = useState([]);
  const [exitingMap, setExitingMap] = useState({});
  const [enteringIds, setEnteringIds] = useState({});
  const [pulsingIds, setPulsingIds] = useState({});
  const [streamConnected, setStreamConnected] = useState(false);
  const [availableBalance, setAvailableBalance] = useState(
    Number(user?.balance || 0)
  );
  const [payoutAccess, setPayoutAccess] = useState("auto");
  const [serverPayoutActive, setServerPayoutActive] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [copiedKey, setCopiedKey] = useState("");
  const [simNotice, setSimNotice] = useState("");
  const simTimerRef = useRef(null);
  const knownFeedItemsRef = useRef([]);
  const enterTimersRef = useRef({});
  const exitTimersRef = useRef({});
  const pulseTimersRef = useRef({});

  const applyIncrementalFeed = useCallback((nextRaw, highlightNew = true) => {
    if (!Array.isArray(nextRaw)) return;
    const nextItems = nextRaw.filter((i) => i && i.status !== "Expired");

    const prevItems = knownFeedItemsRef.current;
    const prevById = new Map(prevItems.map((i) => [i.id, i]));
    const nextIds = new Set(nextItems.map((i) => i.id));
    const addedIds = [];
    const statusChangedIds = [];

    if (highlightNew && prevById.size > 0) {
      for (const item of nextItems) {
        if (!item?.id) continue;
        const prevItem = prevById.get(item.id);
        if (!prevItem) {
          addedIds.push(item.id);
        } else if (prevItem.status !== item.status) {
          statusChangedIds.push(item.id);
        }
      }

      // Hold removed cards briefly in place so row count decreases smoothly
      const removedEntries = [];
      prevItems.forEach((prevItem, prevIndex) => {
        if (prevItem?.id && !nextIds.has(prevItem.id)) {
          removedEntries.push({ item: prevItem, prevIndex });
        }
      });

      if (removedEntries.length > 0) {
        setExitingMap((curr) => {
          const updated = { ...curr };
          for (const entry of removedEntries) {
            updated[entry.item.id] = entry;
          }
          return updated;
        });

        for (const entry of removedEntries) {
          const rid = entry.item.id;
          clearTimeout(exitTimersRef.current[rid]);
          exitTimersRef.current[rid] = setTimeout(() => {
            setExitingMap((curr) => {
              if (!curr[rid]) return curr;
              const copy = { ...curr };
              delete copy[rid];
              return copy;
            });
            delete exitTimersRef.current[rid];
          }, 540);
        }
      }
    }

    knownFeedItemsRef.current = nextItems;

    if (addedIds.length > 0) {
      setEnteringIds((curr) => {
        const nextMap = { ...curr };
        for (const aid of addedIds) nextMap[aid] = true;
        return nextMap;
      });
      for (const aid of addedIds) {
        clearTimeout(enterTimersRef.current[aid]);
        enterTimersRef.current[aid] = setTimeout(() => {
          setEnteringIds((curr) => {
            if (!curr[aid]) return curr;
            const copy = { ...curr };
            delete copy[aid];
            return copy;
          });
          delete enterTimersRef.current[aid];
        }, 620);
      }
    }

    if (statusChangedIds.length > 0) {
      setPulsingIds((curr) => {
        const nextMap = { ...curr };
        for (const sid of statusChangedIds) nextMap[sid] = true;
        return nextMap;
      });
      for (const sid of statusChangedIds) {
        clearTimeout(pulseTimersRef.current[sid]);
        pulseTimersRef.current[sid] = setTimeout(() => {
          setPulsingIds((curr) => {
            if (!curr[sid]) return curr;
            const copy = { ...curr };
            delete copy[sid];
            return copy;
          });
          delete pulseTimersRef.current[sid];
        }, 460);
      }
    }

    setLiveFeed(nextItems);
  }, []);

  const applyPayoutSnapshot = useCallback(
    (payload) => {
      const items = Array.isArray(payload?.data) ? payload.data : [];
      setRealPayouts(items.filter((item) => !item.isSimulated));
      applyIncrementalFeed(
        items.filter((item) => Boolean(item.isSimulated)),
        false
      );
      if (typeof payload?.availableBalance === "number") {
        setAvailableBalance(payload.availableBalance);
      }
      if (payload?.payoutAccess) {
        setPayoutAccess(payload.payoutAccess);
      }
      if (typeof payload?.isPayoutAccountActive === "boolean") {
        setServerPayoutActive(payload.isPayoutAccountActive);
      }
    },
    [applyIncrementalFeed]
  );

  useEffect(() => {
    const controller = new AbortController();
    const enterTimers = enterTimersRef.current;
    const exitTimers = exitTimersRef.current;
    const pulseTimers = pulseTimersRef.current;
    let active = true;
    let reconnectTimer = null;

    const loadInitial = async () => {
      try {
        const { data } = await apiClient.get("/payouts", {
          signal: controller.signal,
        });
        if (!active || !data?.status) return;
        applyPayoutSnapshot(data);
        setError("");
      } catch (err) {
        if (
          !active ||
          err?.code === "ERR_CANCELED" ||
          err?.name === "CanceledError"
        ) {
          return;
        }
        setError(getApiErrorMessage(err, "Failed to load payout requests."));
      } finally {
        if (active) setLoading(false);
      }
    };

    const connectStream = async () => {
      const token = localStorage.getItem(STORAGE_KEYS.TOKEN_KEY);
      if (!active || !token) return;

      const base = (apiClient.defaults.baseURL || "/api/app").replace(/\/+$/, "");
      const streamUrl = `${base}/payouts/stream`;

      try {
        const response = await fetch(streamUrl, {
          method: "GET",
          headers: {
            Accept: "text/event-stream",
            Authorization: `Bearer ${token}`,
          },
          credentials: "include",
          signal: controller.signal,
        });

        if (response.status === 401) {
          await loadInitial();
          if (active) {
            reconnectTimer = setTimeout(connectStream, 2000);
          }
          return;
        }

        if (!response.ok || !response.body) {
          throw new Error(`Stream unavailable (${response.status})`);
        }

        if (active) setStreamConnected(true);

        const reader = response.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let buffer = "";

        while (active) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let splitIdx;
          while ((splitIdx = buffer.indexOf("\n\n")) !== -1) {
            const rawFrame = buffer.slice(0, splitIdx);
            buffer = buffer.slice(splitIdx + 2);

            let eventType = "message";
            const dataLines = [];
            for (const line of rawFrame.split("\n")) {
              if (!line || line.startsWith(":")) continue;
              if (line.startsWith("event:")) {
                eventType = line.slice(6).trim();
              } else if (line.startsWith("data:")) {
                dataLines.push(line.slice(5).trim());
              }
            }

            if (eventType === "payout-feed" && dataLines.length > 0) {
              try {
                const parsed = JSON.parse(dataLines.join("\n"));
                if (active && Array.isArray(parsed?.items)) {
                  applyIncrementalFeed(parsed.items, true);
                }
              } catch {
                // ignore malformed chunk
              }
            }
          }
        }
      } catch (err) {
        if (err?.name === "AbortError") return;
      } finally {
        if (active) {
          setStreamConnected(false);
          reconnectTimer = setTimeout(connectStream, 3000);
        }
      }
    };

    loadInitial().then(() => {
      if (active) connectStream();
    });

    return () => {
      active = false;
      clearTimeout(reconnectTimer);
      clearTimeout(simTimerRef.current);
      Object.values(enterTimers).forEach((t) => clearTimeout(t));
      Object.values(exitTimers).forEach((t) => clearTimeout(t));
      Object.values(pulseTimers).forEach((t) => clearTimeout(t));
      controller.abort();
    };
  }, [applyIncrementalFeed, applyPayoutSnapshot]);

  const payouts = useMemo(() => {
    const activeIds = new Set(liveFeed.map((i) => i.id));
    const mergedLive = [...liveFeed];
    const exitingEntries = Object.values(exitingMap)
      .filter((entry) => entry?.item?.id && !activeIds.has(entry.item.id))
      .sort((a, b) => a.prevIndex - b.prevIndex);

    for (const entry of exitingEntries) {
      const insertAt = Math.min(entry.prevIndex, mergedLive.length);
      mergedLive.splice(insertAt, 0, { ...entry.item, _exiting: true });
    }

    const cutoffMs = 15 * 60 * 1000;
    const latestLiveTime = mergedLive.reduce((maxT, item) => {
      const t = new Date(item.date).getTime();
      return Number.isFinite(t) && t > maxT ? t : maxT;
    }, 0);

    const recentReal = [];
    const olderReal = [];
    for (const rp of realPayouts) {
      const t = new Date(rp.date).getTime();
      if (latestLiveTime > 0 && Number.isFinite(t) && latestLiveTime - t <= cutoffMs) {
        recentReal.push(rp);
      } else {
        olderReal.push(rp);
      }
    }

    return [...recentReal, ...mergedLive, ...olderReal];
  }, [realPayouts, liveFeed, exitingMap]);

  const handleRetry = async () => {
    setError("");
    setLoading(true);
    try {
      const { data } = await apiClient.get("/payouts");
      if (data?.status) {
        applyPayoutSnapshot(data);
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load payout requests."));
    } finally {
      setLoading(false);
    }
  };

  const handleOpenSheet = (req) => {
    setSimNotice("");
    setSelectedRequest(req);
  };

  const handleCloseSheet = () => {
    clearTimeout(simTimerRef.current);
    setSimNotice("");
    setSelectedRequest(null);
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

  const handleContinuePayment = () => {
    if (!selectedRequest || !isAccountActive) return;
    if (selectedRequest.isSimulated) {
      setSimNotice(
        "Payout gateway locked this order for settlement verification..."
      );
      clearTimeout(simTimerRef.current);
      simTimerRef.current = setTimeout(() => {
        setSimNotice("");
        setSelectedRequest(null);
      }, 1150);
      return;
    }

    navigate(`/dashboard/payout/${selectedRequest.id}/confirm`, {
      state: { payoutRequest: selectedRequest },
    });
  };

  const renderCardAction = (req, statusText) => {
    if (statusText === "Pending") {
      return (
        <button
          type="button"
          className="payout-pay-btn"
          onClick={() => handleOpenSheet(req)}
        >
          Pay Now
        </button>
      );
    }
    if (statusText === "Processing") {
      return (
        <span className="payout-processing-badge">
          <span className="payout-processing-spinner" aria-hidden="true" />
          Processing...
        </span>
      );
    }
    if (statusText === "Failed") {
      return (
        <button
          type="button"
          className="payout-retry-btn"
          onClick={() => handleOpenSheet(req)}
        >
          Retry Payment
        </button>
      );
    }
    if (statusText === "Successful" || statusText === "Completed") {
      return <span className="payout-paid-badge">Paid ✓</span>;
    }
    return (
      <span className="payout-settled-label">
        {req.proofSubmitted ? "Proof Submitted" : statusText}
      </span>
    );
  };

  const isAccountActive =
    payoutAccess === "activated"
      ? true
      : payoutAccess === "deactivated"
      ? false
      : serverPayoutActive !== null
      ? serverPayoutActive
      : availableBalance >= MIN_ACTIVATION_BALANCE;
  const remainingActivation =
    payoutAccess === "activated"
      ? 0
      : Math.max(
          0,
          Number((MIN_ACTIVATION_BALANCE - availableBalance).toFixed(2))
        );
  const activationPercent = Math.min(
    100,
    Math.max(0, Math.round((availableBalance / MIN_ACTIVATION_BALANCE) * 100))
  );

  return (
    <div className="wallet-page">
      <main className="wallet-shell">
        <header className="wallet-page-header" style={{ marginBottom: 10 }}>
          <h1 className="wallet-page-title">Payout</h1>
          <span className="wallet-balance-pill">
            Avail: ₹{formatInr(availableBalance)}
          </span>
        </header>

        <div className="payout-status-row">
          <div className="payout-live-bar">
            <span className="payout-live-dot" aria-hidden="true" />
            <span>
              {streamConnected
                ? "Live Payout Queue Synced"
                : "Connecting Live Queue..."}
            </span>
          </div>
          <span
            className={`payout-activation-pill ${isAccountActive ? "active" : "locked"
              }`}
          >
            {isAccountActive
              ? "User ID Active"
              : payoutAccess === "deactivated"
              ? "User ID Deactivated"
              : "Deposit ₹10,000 to Activate"}
          </span>
        </div>

        <p className="payout-subtitle">
          Tap Pay Now on a payout request to view beneficiary details.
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
                    style={{ width: 84, height: 34, borderRadius: 10 }}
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
              const isEntering = Boolean(enteringIds[req.id]);
              const isLeaving = Boolean(req._exiting);
              const isPulsing = Boolean(pulsingIds[req.id]);
              const isProcessing = statusText === "Processing";
              const isPaid =
                statusText === "Successful" || statusText === "Completed";

              return (
                <article
                  key={req.id}
                  className={`payout-card${isEntering ? " payout-card-entering" : ""
                    }${isLeaving ? " payout-card-leaving" : ""}${isPulsing ? " payout-card-pulse" : ""
                    }${isProcessing ? " payout-card-processing" : ""
                    }${isPaid ? " payout-card-paid" : ""}`}
                >
                  <div className="payout-card-top">
                    <div>
                      <div className="payout-req-id">Payout #{req.id}</div>
                      {req.holder && (
                        <div className="payout-holder-name">{req.holder}</div>
                      )}
                      <div className="payout-req-date">
                        {formatPayoutDate(req.date)}
                      </div>
                    </div>
                    <span className={`wallet-status-pill ${statusClass}`}>
                      {statusText}
                    </span>
                  </div>

                  <div className="payout-card-bottom">
                    <div>
                      <div className="payout-amount">₹{formatInr(req.amount)}</div>
                      <div className="payout-commission-chip">
                        +₹{formatCommission(
                          typeof req.commissionAmount === "number"
                            ? req.commissionAmount
                            : calcCommission(req.amount)
                        )}{" "}
                        Extra (6% Comm.)
                      </div>
                    </div>
                    {renderCardAction(req, statusText)}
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
          onClick={handleCloseSheet}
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
                onClick={handleCloseSheet}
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

            {(() => {
              const baseAmt = Number(selectedRequest.amount || 0);
              const extraComm =
                typeof selectedRequest.commissionAmount === "number"
                  ? selectedRequest.commissionAmount
                  : calcCommission(baseAmt);
              const totalWalletCredit = Number((baseAmt + extraComm).toFixed(2));
              return (
                <div className="sheet-commission-card">
                  <div className="sheet-commission-row">
                    <span>Pay Amount</span>
                    <strong>₹{formatInr(baseAmt)}</strong>
                  </div>
                  <div className="sheet-commission-row">
                    <span>6% Extra Commission (Wallet Bonus)</span>
                    <strong>+₹{formatCommission(extraComm)}</strong>
                  </div>
                  <div className="sheet-commission-row total">
                    <span>Total Added to Wallet After Pay</span>
                    <span>₹{formatInr(totalWalletCredit)}</span>
                  </div>
                </div>
              );
            })()}

            {!isAccountActive ? (
              <>
                <div className="sheet-activation-card">
                  <div className="sheet-activation-title">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
                      <rect
                        x="5"
                        y="11"
                        width="14"
                        height="10"
                        rx="2"
                        stroke="currentColor"
                        strokeWidth="2"
                      />
                      <path
                        d="M8 11V7a4 4 0 1 1 8 0v4"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    </svg>
                    <span>
                      {payoutAccess === "deactivated"
                        ? "Payout User ID Deactivated by Admin"
                        : "User ID Activation Required (Min ₹10,000)"}
                    </span>
                  </div>
                  <p className="sheet-activation-desc">
                    {payoutAccess === "deactivated"
                      ? "Your Payout User ID has been deactivated by the Admin. Please contact Admin or Support to reactivate your Payout ID and unlock beneficiary details."
                      : "After creating your account, a minimum available wallet balance of ₹10,000 is required to activate your User ID and unlock full beneficiary details & Continue to Payment."}
                  </p>
                  {payoutAccess !== "deactivated" && (
                    <>
                      <div className="sheet-activation-progress-track">
                        <div
                          className="sheet-activation-progress-fill"
                          style={{ width: `${activationPercent}%` }}
                        />
                      </div>
                      <div className="sheet-activation-meta">
                        <span>Current: ₹{formatInr(availableBalance)}</span>
                        <span>Need: ₹{formatInr(remainingActivation)} more</span>
                      </div>
                    </>
                  )}
                </div>

                <div className="sheet-details-card">
                  {[
                    { key: "holder", label: "Account Holder" },
                    { key: "account", label: "Bank Account Number" },
                    { key: "ifsc", label: "IFSC Code" },
                    { key: "upi", label: "UPI ID" },
                  ].map((item) => (
                    <div key={item.key} className="sheet-detail-row">
                      <div>
                        <div className="sheet-detail-label">{item.label}</div>
                        <div className="sheet-detail-val mono">••••••••••••</div>
                      </div>
                      <span className="sheet-hidden-badge">Locked</span>
                    </div>
                  ))}
                </div>

                {payoutAccess === "deactivated" ? (
                  <button
                    type="button"
                    className="wallet-btn-primary"
                    onClick={handleCloseSheet}
                  >
                    Close
                  </button>
                ) : (
                  <button
                    type="button"
                    className="wallet-btn-primary"
                    onClick={() => {
                      handleCloseSheet();
                      navigate("/dashboard/deposit");
                    }}
                  >
                    Deposit ₹{formatCommission(remainingActivation)} to Activate
                  </button>
                )}
              </>
            ) : (
              <>
                <div className="sheet-details-card">
                  {[
                    {
                      key: "holder",
                      label: "Account Holder",
                      val: selectedRequest.holder || "Beneficiary",
                      hidden: false,
                    },
                    {
                      key: "account",
                      label: "Bank Account Number",
                      val: maskAccountDisplay(
                        selectedRequest.maskedAccount ||
                        selectedRequest.accountNumber
                      ),
                      mono: true,
                      hidden: true,
                    },
                    {
                      key: "ifsc",
                      label: "IFSC Code",
                      val: maskIfscDisplay(selectedRequest.ifsc),
                      mono: true,
                      hidden: true,
                    },
                    {
                      key: "upi",
                      label: "UPI ID",
                      val: maskUpiDisplay(selectedRequest.upiId),
                      hidden: true,
                    },
                  ].map((item) => (
                    <div key={item.key} className="sheet-detail-row">
                      <div>
                        <div className="sheet-detail-label">{item.label}</div>
                        <div
                          className={`sheet-detail-val ${item.mono ? "mono" : ""
                            }`}
                        >
                          {item.val}
                        </div>
                      </div>
                      {item.hidden ? (
                        <span className="sheet-hidden-badge">Hidden</span>
                      ) : (
                        <button
                          type="button"
                          className="sheet-inline-copy"
                          onClick={() => handleCopy(item.key, item.val)}
                        >
                          {copiedKey === item.key ? "Copied" : "Copy"}
                        </button>
                      )}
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
                    <circle
                      cx="12"
                      cy="12"
                      r="9"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    />
                    <path
                      d="M12 11V16"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                    <circle cx="12" cy="8" r="1" fill="currentColor" />
                  </svg>
                  <span>
                    Pay ₹{formatInr(selectedRequest.amount)} via IMPS or UPI to
                    earn 6% extra commission (+₹
                    {formatCommission(
                      typeof selectedRequest.commissionAmount === "number"
                        ? selectedRequest.commissionAmount
                        : calcCommission(selectedRequest.amount)
                    )}
                    ) directly in your wallet.
                  </span>
                </div>

                {simNotice && (
                  <div className="payout-sheet-notice" role="status">
                    {simNotice}
                  </div>
                )}

                <button
                  type="button"
                  className="wallet-btn-primary"
                  onClick={handleContinuePayment}
                >
                  {selectedRequest.status === "Failed"
                    ? "Retry Transfer"
                    : "Continue to Payment"}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default PayoutPage;
