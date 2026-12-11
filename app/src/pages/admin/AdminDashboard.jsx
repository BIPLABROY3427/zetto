import { useEffect, useState } from "react";
import {
  FiArrowLeft,
  FiArrowUpRight,
  FiBell,
  FiCheck,
  FiCheckCircle,
  FiClock,
  FiCopy,
  FiDollarSign,
  FiExternalLink,
  FiEye,
  FiLock,
  FiLogOut,
  FiMenu,
  FiRefreshCw,
  FiSearch,
  FiSend,
  FiSliders,
  FiTrendingUp,
  FiUnlock,
  FiUsers,
  FiX,
  FiXCircle,
} from "react-icons/fi";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import apiClient, { getApiErrorMessage, SERVER_BASE } from "../../services/apiClient";
import "./Admin.css";

const formatInr = (val) =>
  new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(val || 0));

const resolveMediaUrl = (url) => {
  if (!url) return "";
  if (url.startsWith("http") || url.startsWith("data:")) return url;
  return SERVER_BASE ? `${SERVER_BASE}${url}` : url;
};

const AdminDashboard = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState("overview");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [overview, setOverview] = useState(null);
  const [usersList, setUsersList] = useState([]);
  const [userSearch, setUserSearch] = useState("");
  const [depositFilter, setDepositFilter] = useState("all");
  const [depositSearch, setDepositSearch] = useState("");

  const [usdtForm, setUsdtForm] = useState({
    usdtRateInr: "84.50",
    usdtNetworkFee: "1",
    usdtTrc20Address: "THvGzaGmsjJx2P6sP7XtMEoNzvBjMoaHyj",
    merchantUpiId: "zetto.pay@icici",
  });

  const [copiedAddress, setCopiedAddress] = useState(false);
  const [reviewModal, setReviewModal] = useState(null);
  const [creditInrInput, setCreditInrInput] = useState("");
  const [proofPreviewUrl, setProofPreviewUrl] = useState("");
  const [payoutForm, setPayoutForm] = useState({
    userId: "",
    amount: "",
    holder: "",
    accountNumber: "",
    ifsc: "",
    upiId: "",
  });
  const [creatingPayout, setCreatingPayout] = useState(false);
  const [busyPayoutId, setBusyPayoutId] = useState("");
  const [notifForm, setNotifForm] = useState({
    target: "all",
    userId: "",
    type: "system",
    targetPath: "/dashboard/notifications",
    title: "",
    body: "",
  });
  const [sendingNotif, setSendingNotif] = useState(false);

  const [loading, setLoading] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [busyDepositId, setBusyDepositId] = useState("");
  const [busyUserId, setBusyUserId] = useState("");
  const [userDetails, setUserDetails] = useState(null);
  const [loadingUserDetails, setLoadingUserDetails] = useState(false);
  const [userDetailTab, setUserDetailTab] = useState("payins");
  const [blockReasonInput, setBlockReasonInput] = useState("");
  const [holdForm, setHoldForm] = useState({ amount: "", reason: "" });
  const [unfreezeInput, setUnfreezeInput] = useState("");
  const [frozenList, setFrozenList] = useState([]);
  const [frozenSummary, setFrozenSummary] = useState({
    totalFrozenAmount: 0,
    activeHoldsCount: 0,
    frozenUsersCount: 0,
  });
  const [frozenFilter, setFrozenFilter] = useState("active");
  const [frozenSearch, setFrozenSearch] = useState("");
  const [quickHoldForm, setQuickHoldForm] = useState({
    userId: "",
    amount: "",
    reason: "",
  });
  const [busyHoldId, setBusyHoldId] = useState("");
  const [alert, setAlert] = useState({ type: "", text: "" });

  const syncFormWithConfig = (cfg) => {
    if (!cfg) return;
    setUsdtForm({
      usdtRateInr: String(cfg.usdtRateInr ?? 84.5),
      usdtNetworkFee: String(cfg.usdtNetworkFee ?? 1),
      usdtTrc20Address: cfg.usdtTrc20Address || "",
      merchantUpiId: cfg.merchantUpiId || "",
    });
  };

  useEffect(() => {
    let active = true;
    apiClient
      .get("/admin/overview")
      .then(({ data }) => {
        if (!active || !data?.data) return;
        setOverview(data.data);
        syncFormWithConfig(data.data.config);
        if (Array.isArray(data.data.users)) {
          setUsersList(data.data.users);
        }
        if (Array.isArray(data.data.frozenHolds)) {
          setFrozenList(data.data.frozenHolds);
        }
        setFrozenSummary({
          totalFrozenAmount: Number(data.data.stats?.totalFrozenAmount || 0),
          activeHoldsCount: Number(data.data.stats?.activeHoldsCount || 0),
          frozenUsersCount: Number(data.data.stats?.frozenUsersCount || 0),
        });
      })
      .catch((err) => {
        if (active) {
          setAlert({
            type: "error",
            text: getApiErrorMessage(err, "Failed to load admin dashboard."),
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const refreshOverview = async () => {
    setLoading(true);
    setAlert({ type: "", text: "" });
    try {
      const { data } = await apiClient.get("/admin/overview");
      if (data?.data) {
        setOverview(data.data);
        syncFormWithConfig(data.data.config);
        if (Array.isArray(data.data.users)) {
          setUsersList(data.data.users);
        }
        if (Array.isArray(data.data.frozenHolds)) {
          setFrozenList(data.data.frozenHolds);
        }
        setFrozenSummary({
          totalFrozenAmount: Number(data.data.stats?.totalFrozenAmount || 0),
          activeHoldsCount: Number(data.data.stats?.activeHoldsCount || 0),
          frozenUsersCount: Number(data.data.stats?.frozenUsersCount || 0),
        });
      }
    } catch (err) {
      setAlert({
        type: "error",
        text: getApiErrorMessage(err, "Failed to refresh dashboard data."),
      });
    } finally {
      setLoading(false);
    }
  };

  const loadUsers = async (search = "") => {
    try {
      const { data } = await apiClient.get("/admin/users", {
        params: search ? { search } : {},
      });
      setUsersList(data?.data || []);
    } catch (err) {
      setAlert({
        type: "error",
        text: getApiErrorMessage(err, "Failed to load app users."),
      });
    }
  };

  const loadFrozenBalances = async () => {
    try {
      const { data } = await apiClient.get("/admin/frozen-balances");
      if (data?.data) {
        setFrozenList(Array.isArray(data.data.holds) ? data.data.holds : []);
        if (data.data.summary) {
          setFrozenSummary(data.data.summary);
        }
      }
    } catch (err) {
      setAlert({
        type: "error",
        text: getApiErrorMessage(err, "Failed to load frozen balances."),
      });
    }
  };

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setUserDetails(null);
    setMobileMenuOpen(false);
    if (
      (tab === "users" || tab === "payouts" || tab === "notifications" || tab === "frozen") &&
      usersList.length === 0
    ) {
      loadUsers(userSearch);
    }
    if (tab === "frozen") {
      loadFrozenBalances();
    }
  };

  const handleStepRate = (delta) => {
    const current = Number(usdtForm.usdtRateInr) || 84.5;
    const next = Math.max(1, Number((current + delta).toFixed(2)));
    setUsdtForm((prev) => ({ ...prev, usdtRateInr: String(next) }));
  };

  const handleCopyAddress = async () => {
    try {
      await navigator.clipboard.writeText(usdtForm.usdtTrc20Address);
    } catch {
      // ignore clipboard errors
    }
    setCopiedAddress(true);
    setTimeout(() => setCopiedAddress(false), 1600);
  };

  const handleSaveUsdtConfig = async (e) => {
    e.preventDefault();
    if (savingConfig) return;

    const rate = Number(usdtForm.usdtRateInr);
    const fee = Number(usdtForm.usdtNetworkFee);
    if (!Number.isFinite(rate) || rate < 1) {
      setAlert({ type: "error", text: "Enter a valid USDT price (>= ₹1)." });
      return;
    }

    setSavingConfig(true);
    setAlert({ type: "", text: "" });

    try {
      const { data } = await apiClient.put("/admin/usdt-config", {
        usdtRateInr: rate,
        usdtNetworkFee: Number.isFinite(fee) ? fee : 1,
        usdtTrc20Address: usdtForm.usdtTrc20Address.trim(),
        merchantUpiId: usdtForm.merchantUpiId.trim(),
      });

      if (data?.data) {
        setOverview((prev) => (prev ? { ...prev, config: data.data } : prev));
        syncFormWithConfig(data.data);
      }
      setAlert({
        type: "success",
        text: data?.message || `Live USDT rate updated to ₹${rate.toFixed(2)}.`,
      });
    } catch (err) {
      setAlert({
        type: "error",
        text: getApiErrorMessage(err, "Failed to update USDT pricing."),
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const openReviewModal = (deposit) => {
    setReviewModal(deposit);
    setCreditInrInput(deposit.amountInr > 0 ? String(deposit.amountInr) : "");
  };

  const handleReviewDeposit = async (depositId, nextStatus, overrideAmount = null) => {
    setBusyDepositId(depositId);
    setAlert({ type: "", text: "" });
    try {
      const body = { status: nextStatus };
      if (overrideAmount !== null && Number(overrideAmount) > 0) {
        body.amountInr = Number(overrideAmount);
      }

      const { data } = await apiClient.put(`/admin/deposits/${depositId}/status`, body);
      setAlert({
        type: "success",
        text: data?.message || `Deposit marked as ${nextStatus}.`,
      });
      setReviewModal(null);
      await refreshOverview();
    } catch (err) {
      setAlert({
        type: "error",
        text: getApiErrorMessage(err, "Failed to update deposit status."),
      });
    } finally {
      setBusyDepositId("");
    }
  };

  const handleCreatePayout = async (e) => {
    e.preventDefault();
    if (creatingPayout) return;
    setAlert({ type: "", text: "" });
    setCreatingPayout(true);

    try {
      const { data } = await apiClient.post("/admin/payouts", {
        userId: payoutForm.userId,
        amount: Number(payoutForm.amount),
        holder: payoutForm.holder.trim(),
        accountNumber: payoutForm.accountNumber.trim(),
        ifsc: payoutForm.ifsc.trim(),
        upiId: payoutForm.upiId.trim(),
      });
      setAlert({
        type: "success",
        text: data?.message || "Payout request created.",
      });
      setPayoutForm({
        userId: payoutForm.userId,
        amount: "",
        holder: "",
        accountNumber: "",
        ifsc: "",
        upiId: "",
      });
      await refreshOverview();
    } catch (err) {
      setAlert({
        type: "error",
        text: getApiErrorMessage(err, "Failed to create payout request."),
      });
    } finally {
      setCreatingPayout(false);
    }
  };

  const handleReviewPayout = async (payoutId, nextStatus) => {
    setBusyPayoutId(payoutId);
    setAlert({ type: "", text: "" });
    try {
      const { data } = await apiClient.put(`/admin/payouts/${payoutId}/status`, {
        status: nextStatus,
      });
      setAlert({
        type: "success",
        text: data?.message || `Payout marked as ${nextStatus}.`,
      });
      await refreshOverview();
    } catch (err) {
      setAlert({
        type: "error",
        text: getApiErrorMessage(err, "Failed to update payout status."),
      });
    } finally {
      setBusyPayoutId("");
    }
  };

  const handleSendNotification = async (e) => {
    e.preventDefault();
    if (sendingNotif) return;
    setAlert({ type: "", text: "" });
    setSendingNotif(true);

    try {
      const { data } = await apiClient.post("/admin/notifications", {
        target: notifForm.target,
        userId: notifForm.target === "user" ? notifForm.userId : undefined,
        type: notifForm.type,
        targetPath: notifForm.targetPath,
        title: notifForm.title.trim(),
        body: notifForm.body.trim(),
      });
      setAlert({
        type: "success",
        text: data?.message || "Notification sent successfully.",
      });
      setNotifForm((p) => ({ ...p, title: "", body: "" }));
      await refreshOverview();
    } catch (err) {
      setAlert({
        type: "error",
        text: getApiErrorMessage(err, "Failed to send notification."),
      });
    } finally {
      setSendingNotif(false);
    }
  };

  const loadUserDetails = async (targetUserId) => {
    setLoadingUserDetails(true);
    setAlert({ type: "", text: "" });
    try {
      const { data } = await apiClient.get(`/admin/users/${targetUserId}`);
      if (data?.data) {
        setUserDetails(data.data);
        setBlockReasonInput(data.data.user?.blockReason || "");
        setHoldForm({ amount: "", reason: "" });
        setUnfreezeInput("");
      }
    } catch (err) {
      setAlert({
        type: "error",
        text: getApiErrorMessage(err, "Failed to load user details."),
      });
    } finally {
      setLoadingUserDetails(false);
    }
  };

  const handleUserAction = async (targetUserId, payload, holdKey = "") => {
    if (busyUserId || busyHoldId) return;
    setBusyUserId(targetUserId);
    if (holdKey) setBusyHoldId(holdKey);
    setAlert({ type: "", text: "" });
    try {
      const { data } = await apiClient.put(`/admin/users/${targetUserId}/status`, payload);
      if (data?.data) {
        setUsersList((prev) =>
          prev.map((u) => (u._id === targetUserId ? data.data : u))
        );
        setUserDetails((prev) =>
          prev && prev.user?._id === targetUserId ? { ...prev, user: data.data } : prev
        );
      }
      if (payload.action === "hold") {
        setHoldForm({ amount: "", reason: "" });
        setQuickHoldForm((p) => ({ ...p, amount: "", reason: "" }));
      }
      if (payload.action === "unfreeze") {
        setUnfreezeInput("");
      }
      setAlert({
        type: "success",
        text: data?.message || "User updated successfully.",
      });
      if (payload.action === "hold" || payload.action === "unfreeze") {
        await loadFrozenBalances();
      }
      if (userDetails?.user?._id === targetUserId) {
        await loadUserDetails(targetUserId);
      }
    } catch (err) {
      setAlert({
        type: "error",
        text: getApiErrorMessage(err, "Failed to update user."),
      });
    } finally {
      setBusyUserId("");
      setBusyHoldId("");
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate("/admin/login", { replace: true });
  };

  const stats = overview?.stats || {};
  const liveConfig = overview?.config || {};
  const liveRate = Number(liveConfig.usdtRateInr ?? usdtForm.usdtRateInr ?? 84.5);
  const previewRate = Number(usdtForm.usdtRateInr) || liveRate;
  const priceHistory = liveConfig.usdtPriceHistory || [];
  const pendingTotal = (stats.pendingUsdtCount || 0) + (stats.pendingQrCount || 0);
  const adminPayouts = overview?.payouts || [];
  const pendingPayoutBadge = adminPayouts.filter(
    (p) => p.status === "pending" || p.status === "processing"
  ).length;
  const activeFrozenCount =
    frozenSummary.activeHoldsCount ??
    frozenList.filter((h) => h.status === "active").length;
  const totalFrozenAmount = Number(
    frozenSummary.totalFrozenAmount ?? stats.totalFrozenAmount ?? 0
  );
  const visibleFrozenHolds = frozenList.filter((item) => {
    const statusOk = frozenFilter === "all" || item.status === frozenFilter;
    const q = frozenSearch.trim().toLowerCase();
    const searchOk =
      !q ||
      String(item.userName || "").toLowerCase().includes(q) ||
      String(item.userEmail || "").toLowerCase().includes(q) ||
      String(item.reason || "").toLowerCase().includes(q);
    return statusOk && searchOk;
  });

  const deposits = (overview?.deposits || []).filter((d) => {
    const statusOk = depositFilter === "all" || d.status === depositFilter;
    const q = depositSearch.trim().toLowerCase();
    const searchOk =
      !q ||
      d.referenceId?.toLowerCase().includes(q) ||
      d.txHash?.toLowerCase().includes(q) ||
      d.userId?.email?.toLowerCase().includes(q) ||
      d.userId?.name?.toLowerCase().includes(q);
    return statusOk && searchOk;
  });

  const adminInitials = (user?.name || "ZA")
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const renderUsdtConfigCard = () => (
    <section className="adm-panel-card">
      <div className="adm-panel-head">
        <div>
          <h2 className="adm-panel-title">USDT Price &amp; Wallet Settings</h2>
          <p className="adm-panel-sub">
            Live conversion rate synced instantly to Zetto App users
          </p>
        </div>
        <span className="adm-stat-icon purple" style={{ width: 34, height: 34 }}>
          <FiSliders size={16} />
        </span>
      </div>

      <div className="adm-usdt-hero">
        <div className="adm-usdt-hero-top">
          <span>Preview Exchange Rate</span>
          <span>TRC20 Network</span>
        </div>
        <div className="adm-usdt-hero-rate">1 USDT = ₹{formatInr(previewRate)}</div>
        <div className="adm-usdt-calc-grid">
          {[10, 50, 100].map((qty) => (
            <div key={qty} className="adm-usdt-calc-item">
              <span>{qty} USDT</span>
              <strong>₹{formatInr(previewRate * qty)}</strong>
            </div>
          ))}
        </div>
      </div>

      <form onSubmit={handleSaveUsdtConfig}>
        <div className="adm-field">
          <label className="adm-label" htmlFor="cfg-usdt-rate">
            1 USDT Rate (INR)
          </label>
          <div className="adm-input-wrap">
            <span style={{ fontWeight: 700, color: "#475569" }}>₹</span>
            <input
              id="cfg-usdt-rate"
              type="number"
              step="0.05"
              min="1"
              className="adm-input"
              value={usdtForm.usdtRateInr}
              onChange={(e) =>
                setUsdtForm((p) => ({ ...p, usdtRateInr: e.target.value }))
              }
            />
          </div>
          <div className="adm-step-row">
            {[-1, -0.25, 0.25, 1].map((delta) => (
              <button
                key={delta}
                type="button"
                className="adm-step-chip"
                onClick={() => handleStepRate(delta)}
              >
                {delta > 0 ? `+₹${delta.toFixed(2)}` : `-₹${Math.abs(delta).toFixed(2)}`}
              </button>
            ))}
          </div>
        </div>

        <div className="adm-two-field-row">
          <div className="adm-field">
            <label className="adm-label" htmlFor="cfg-usdt-fee">
              Network Fee (USDT)
            </label>
            <div className="adm-input-wrap">
              <input
                id="cfg-usdt-fee"
                type="number"
                step="0.1"
                min="0"
                className="adm-input"
                value={usdtForm.usdtNetworkFee}
                onChange={(e) =>
                  setUsdtForm((p) => ({ ...p, usdtNetworkFee: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="adm-field">
            <label className="adm-label" htmlFor="cfg-upi">
              Merchant UPI ID
            </label>
            <div className="adm-input-wrap">
              <input
                id="cfg-upi"
                type="text"
                className="adm-input"
                value={usdtForm.merchantUpiId}
                onChange={(e) =>
                  setUsdtForm((p) => ({ ...p, merchantUpiId: e.target.value }))
                }
              />
            </div>
          </div>
        </div>

        <div className="adm-field">
          <label className="adm-label" htmlFor="cfg-trc20">
            TRC20 Deposit Address
          </label>
          <div className="adm-input-wrap">
            <input
              id="cfg-trc20"
              type="text"
              className="adm-input"
              style={{ fontFamily: "monospace", fontSize: "0.8rem" }}
              value={usdtForm.usdtTrc20Address}
              onChange={(e) =>
                setUsdtForm((p) => ({ ...p, usdtTrc20Address: e.target.value }))
              }
            />
            <button
              type="button"
              onClick={handleCopyAddress}
              title="Copy TRC20 address"
              style={{
                border: "none",
                background: "transparent",
                color: copiedAddress ? "#16a34a" : "#64748b",
                cursor: "pointer",
                display: "inline-flex",
              }}
            >
              {copiedAddress ? <FiCheck size={15} /> : <FiCopy size={15} />}
            </button>
          </div>
        </div>

        <button type="submit" className="adm-submit-btn" disabled={savingConfig}>
          <FiCheckCircle size={16} />
          <span>{savingConfig ? "Updating Live Rate..." : "Update Live USDT Rate"}</span>
        </button>
      </form>
    </section>
  );

  const adminPayins = overview?.payins || [];

  const renderPayoutsCard = (title = "Payout Requests & Proofs") => (
    <section className="adm-panel-card">
      <div className="adm-panel-head">
        <div>
          <h2 className="adm-panel-title">{title}</h2>
          <p className="adm-panel-sub">
            Matches /dashboard/payout — review UTR &amp; transfer proof screenshots
          </p>
        </div>
      </div>

      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th>Request</th>
              <th>Recipient</th>
              <th>UTR &amp; Proof</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {adminPayouts.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  style={{ textAlign: "center", color: "#64748b", padding: 36 }}
                >
                  No payout requests assigned yet.
                </td>
              </tr>
            ) : (
              adminPayouts.map((po) => (
                <tr key={po._id}>
                  <td>
                    <div style={{ fontWeight: 700, fontFamily: "monospace" }}>
                      #{po.payoutId || po.transactionId}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                      {po.userId?.name || "App User"}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>
                      {po.holder || po.recipientDetails?.holder || "—"}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                      {po.maskedAccount ||
                        po.upiId ||
                        po.recipientDetails?.maskedAccount ||
                        po.recipientDetails?.upiId ||
                        "—"}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontFamily: "monospace", fontSize: "0.75rem" }}>
                      {po.utr || po.proofUtr || "No UTR yet"}
                    </div>
                    {(po.screenshotUrl || po.proofScreenshotUrl) && (
                      <button
                        type="button"
                        className="adm-receipt-btn"
                        onClick={() =>
                          setProofPreviewUrl(po.screenshotUrl || po.proofScreenshotUrl)
                        }
                      >
                        <FiEye size={12} />
                        <span>View Proof</span>
                      </button>
                    )}
                  </td>
                  <td style={{ fontWeight: 700 }}>₹{formatInr(po.amount)}</td>
                  <td>
                    <span className={`adm-badge ${po.status}`}>{po.status}</span>
                  </td>
                  <td>
                    {po.status === "pending" || po.status === "processing" ? (
                      <div className="adm-act-group">
                        <button
                          type="button"
                          className="adm-act-btn approve"
                          disabled={busyPayoutId === po._id}
                          onClick={() => handleReviewPayout(po._id, "completed")}
                          title="Mark Settled"
                        >
                          <FiCheck size={13} />
                          <span>Settle</span>
                        </button>
                        <button
                          type="button"
                          className="adm-act-btn reject"
                          disabled={busyPayoutId === po._id}
                          onClick={() => handleReviewPayout(po._id, "failed")}
                          title="Reject Proof"
                        >
                          <FiX size={13} />
                        </button>
                      </div>
                    ) : (
                      <span style={{ color: "#94a3b8", fontSize: "0.76rem" }}>
                        Done
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );

  const renderFrozenBalancesCard = (
    title = "Frozen Balances List",
    compactOverview = false
  ) => (
    <section className="adm-panel-card">
      <div className="adm-panel-head" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 className="adm-panel-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <FiLock size={16} color="#b45309" />
            <span>{title}</span>
          </h2>
          <p className="adm-panel-sub">
            Total Active Frozen: ₹{formatInr(totalFrozenAmount)} across{" "}
            {activeFrozenCount} active {activeFrozenCount === 1 ? "hold" : "holds"}.
            Unfreeze individual holds as each issue is resolved.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div className="adm-seg-group" role="tablist" aria-label="Frozen status filter">
            {[
              { key: "active", label: `Active (${frozenList.filter((h) => h.status === "active").length})` },
              { key: "unfrozen", label: `Unfrozen (${frozenList.filter((h) => h.status === "unfrozen").length})` },
              { key: "all", label: "All" },
            ].map((f) => (
              <button
                key={f.key}
                type="button"
                className={`adm-seg-btn ${frozenFilter === f.key ? "active" : ""}`}
                onClick={() => setFrozenFilter(f.key)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="adm-search-box">
            <FiSearch size={14} color="#64748b" />
            <input
              type="text"
              placeholder="User or freeze reason..."
              value={frozenSearch}
              onChange={(e) => setFrozenSearch(e.target.value)}
            />
          </div>

          {!compactOverview && (
            <button
              type="button"
              className="adm-btn-secondary"
              onClick={loadFrozenBalances}
            >
              <FiRefreshCw size={13} />
              <span>Refresh</span>
            </button>
          )}
        </div>
      </div>

      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th>User</th>
              <th>Hold Amount</th>
              <th>Freeze Reason</th>
              <th>Date &amp; Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {visibleFrozenHolds.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  style={{ textAlign: "center", color: "#64748b", padding: 34 }}
                >
                  {frozenFilter === "active"
                    ? "No active frozen balance holds right now."
                    : "No frozen balance records match this filter."}
                </td>
              </tr>
            ) : (
              visibleFrozenHolds.map((item) => {
                const isBusy = busyHoldId === item.holdId || busyUserId === item.userId;
                return (
                  <tr key={`${item.userId}-${item.holdId}`}>
                    <td>
                      <button
                        type="button"
                        onClick={() => loadUserDetails(item.userId)}
                        style={{
                          border: "none",
                          background: "transparent",
                          padding: 0,
                          textAlign: "left",
                          cursor: "pointer",
                        }}
                      >
                        <div style={{ fontWeight: 700, color: "#4f46e5" }}>
                          {item.userName}
                        </div>
                        <div style={{ fontSize: "0.74rem", color: "#64748b" }}>
                          {item.userEmail}
                        </div>
                      </button>
                    </td>
                    <td>
                      <div style={{ fontWeight: 700, color: "#b45309" }}>
                        ₹{formatInr(item.amount)}
                      </div>
                      <div style={{ fontSize: "0.72rem", color: "#64748b" }}>
                        Total Held: ₹{formatInr(item.totalUserFrozen)} / ₹{formatInr(item.walletBalance)}
                      </div>
                    </td>
                    <td style={{ maxWidth: 260 }}>
                      <div style={{ fontWeight: 600, color: "#0f172a" }}>
                        {item.reason}
                      </div>
                      {item.status === "unfrozen" && item.unfreezeNote && (
                        <div style={{ fontSize: "0.72rem", color: "#15803d", marginTop: 2 }}>
                          Resolved: {item.unfreezeNote}
                        </div>
                      )}
                    </td>
                    <td style={{ fontSize: "0.76rem", color: "#64748b" }}>
                      <div>
                        Held:{" "}
                        {item.heldAt
                          ? new Date(item.heldAt).toLocaleString("en-IN")
                          : "—"}
                      </div>
                      {item.status === "unfrozen" && item.unfrozenAt && (
                        <div style={{ color: "#15803d" }}>
                          Unfrozen: {new Date(item.unfrozenAt).toLocaleString("en-IN")}
                        </div>
                      )}
                      <div style={{ marginTop: 4 }}>
                        <span
                          className={`adm-badge ${
                            item.status === "active" ? "pending" : "completed"
                          }`}
                        >
                          {item.status === "active" ? "Frozen / Active" : "Unfrozen"}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div className="adm-act-group">
                        {item.status === "active" && (
                          <button
                            type="button"
                            className="adm-act-btn approve"
                            disabled={isBusy}
                            onClick={() =>
                              handleUserAction(
                                item.userId,
                                {
                                  action: "unfreeze",
                                  holdId: item.holdId,
                                  reason: `Resolved: ${item.reason}`,
                                },
                                item.holdId
                              )
                            }
                          >
                            <FiUnlock size={13} />
                            <span>
                              {busyHoldId === item.holdId ? "Unfreezing..." : "Unfreeze"}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="adm-act-btn view"
                          onClick={() => loadUserDetails(item.userId)}
                          title="Inspect User Details"
                        >
                          <FiEye size={13} />
                          <span>User</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );

  const renderUsersCard = (title = "Zetto App Users") => (
    <section className="adm-panel-card">
      <div className="adm-panel-head" style={{ flexWrap: "wrap" }}>
        <div>
          <h2 className="adm-panel-title">{title}</h2>
          <p className="adm-panel-sub">
            Accounts registered exclusively in the isolated AppUser collection ({usersList.length})
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <div className="adm-search-box">
            <FiSearch size={14} color="#64748b" />
            <input
              type="text"
              placeholder="Name, email, or phone..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="adm-btn-secondary"
            onClick={() => loadUsers(userSearch)}
          >
            Search
          </button>
        </div>
      </div>

      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th>User</th>
              <th>Mobile</th>
              <th>Role</th>
              <th>Wallet Balance</th>
              <th>Joined</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {usersList.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  style={{ textAlign: "center", color: "#64748b", padding: 36 }}
                >
                  No app users found.
                </td>
              </tr>
            ) : (
              usersList.map((u) => {
                const isSelf = String(u._id) === String(user?.id);
                const frozen = Number(u.frozenAmount || 0);
                return (
                  <tr
                    key={u._id}
                    style={{ cursor: "pointer" }}
                    onClick={() => loadUserDetails(u._id)}
                  >
                    <td>
                      <div style={{ fontWeight: 600, color: "#4f46e5" }}>{u.name}</div>
                      <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                        {u.email}
                      </div>
                    </td>
                    <td>{u.phoneNumber || "—"}</td>
                    <td>
                      <span
                        className={`adm-method-pill ${
                          u.role === "admin" ? "usdt" : "qr"
                        }`}
                      >
                        {u.role || "user"}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 700 }}>₹{formatInr(u.walletBalance)}</div>
                      {frozen > 0 && (
                        <div style={{ fontSize: "0.72rem", fontWeight: 600, color: "#b45309" }}>
                          Held/Frozen: ₹{formatInr(frozen)}
                          {Array.isArray(u.frozenHolds) &&
                            u.frozenHolds.filter((h) => h.status === "active").length > 0 && (
                              <span>
                                {" "}
                                ({u.frozenHolds.filter((h) => h.status === "active").length}{" "}
                                {u.frozenHolds.filter((h) => h.status === "active").length === 1
                                  ? "hold"
                                  : "holds"}
                                )
                              </span>
                            )}
                        </div>
                      )}
                      <div style={{ fontSize: "0.72rem", color: "#64748b" }}>
                        In: ₹{formatInr(u.totalReceived || 0)} · Out: ₹{formatInr(u.totalPayouts || 0)}
                      </div>
                    </td>
                    <td style={{ fontSize: "0.78rem", color: "#64748b" }}>
                      {u.createdAt
                        ? new Date(u.createdAt).toLocaleDateString("en-IN")
                        : "—"}
                    </td>
                    <td>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                        <span
                          className={`adm-badge ${
                            u.isActive === false ? "failed" : "completed"
                          }`}
                        >
                          {u.isActive === false ? "Deactivated" : "Active"}
                        </span>
                        {u.isBlocked && (
                          <span className="adm-badge failed">Blocked</span>
                        )}
                      </div>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <div className="adm-act-group">
                        <button
                          type="button"
                          className="adm-receipt-btn"
                          style={{ marginTop: 0 }}
                          onClick={() => loadUserDetails(u._id)}
                        >
                          <FiEye size={12} />
                          <span>Details</span>
                        </button>
                        {!isSelf && (
                          <button
                            type="button"
                            className={`adm-act-btn ${
                              u.isActive === false ? "approve" : "reject"
                            }`}
                            disabled={busyUserId === u._id}
                            onClick={() =>
                              handleUserAction(u._id, {
                                action: u.isActive === false ? "activate" : "deactivate",
                              })
                            }
                          >
                            {u.isActive === false ? "Activate" : "Deactivate"}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );

  const renderPayinLedgerCard = () => (
    <section className="adm-panel-card">
      <div className="adm-panel-head">
        <div>
          <h2 className="adm-panel-title">App Payin Ledger</h2>
          <p className="adm-panel-sub">
            All UPI QR &amp; USDT Payin transactions recorded on the mobile app
          </p>
        </div>
      </div>

      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th>Ref ID</th>
              <th>User</th>
              <th>Method</th>
              <th>Reference</th>
              <th>Amount</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {adminPayins.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  style={{ textAlign: "center", color: "#64748b", padding: 36 }}
                >
                  No payin transactions recorded yet.
                </td>
              </tr>
            ) : (
              adminPayins.map((tx) => (
                <tr key={tx._id}>
                  <td style={{ fontWeight: 700, fontFamily: "monospace" }}>
                    #{tx.transactionId}
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{tx.userId?.name || "App User"}</div>
                    <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                      {tx.userId?.email || ""}
                    </div>
                  </td>
                  <td>
                    <span
                      className={`adm-method-pill ${
                        tx.type === "usdt" ? "usdt" : "qr"
                      }`}
                    >
                      {tx.type === "usdt" ? "USDT TRC20" : "UPI Payin"}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontFamily: "monospace", fontSize: "0.75rem" }}>
                      {tx.referenceValue || "—"}
                    </div>
                    {tx.receiptUrl && (
                      <button
                        type="button"
                        className="adm-receipt-btn"
                        onClick={() => setProofPreviewUrl(tx.receiptUrl)}
                      >
                        <FiEye size={12} />
                        <span>View Receipt</span>
                      </button>
                    )}
                  </td>
                  <td style={{ fontWeight: 700 }}>
                    <div>₹{formatInr(tx.amount)}</div>
                    {Number(tx.amountUsdt) > 0 && (
                      <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "#0f766e" }}>
                        {tx.amountUsdt} USDT
                      </div>
                    )}
                  </td>
                  <td>
                    <span className={`adm-badge ${tx.status}`}>{tx.status}</span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );

  const renderDepositsPanel = (title = "Payin & Deposit Verification Queue") => (
    <section className="adm-panel-card">
      <div className="adm-panel-head" style={{ flexWrap: "wrap" }}>
        <div>
          <h2 className="adm-panel-title">{title}</h2>
          <p className="adm-panel-sub">
            Inspect user transfer receipts and approve or reject balance credits
          </p>
        </div>

        <div className="adm-filter-bar">
          <div className="adm-search-box">
            <FiSearch size={14} color="#64748b" />
            <input
              type="text"
              placeholder="Ref, TxHash, or email..."
              value={depositSearch}
              onChange={(e) => setDepositSearch(e.target.value)}
            />
          </div>

          <div className="adm-seg-group" role="tablist" aria-label="Filter deposits">
            {["all", "pending", "completed", "failed"].map((st) => (
              <button
                key={st}
                type="button"
                className={`adm-seg-btn ${depositFilter === st ? "active" : ""}`}
                onClick={() => setDepositFilter(st)}
              >
                {st.charAt(0).toUpperCase() + st.slice(1)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th>Ref &amp; User</th>
              <th>Type</th>
              <th>TxHash &amp; Receipt</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {deposits.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  style={{ textAlign: "center", color: "#64748b", padding: 36 }}
                >
                  No deposit requests match the selected filter.
                </td>
              </tr>
            ) : (
              deposits.map((dep) => (
                <tr key={dep._id}>
                  <td>
                    <div style={{ fontWeight: 700, fontFamily: "monospace" }}>
                      #{dep.referenceId}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                      {dep.userId?.name || "App User"} · {dep.userId?.email || ""}
                    </div>
                  </td>
                  <td>
                    <span
                      className={`adm-method-pill ${
                        dep.method === "usdt_trc20" ? "usdt" : "qr"
                      }`}
                    >
                      {dep.method === "usdt_trc20" ? "USDT TRC20" : "UPI QR"}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontFamily: "monospace", fontSize: "0.75rem" }}>
                      {dep.txHash || "—"}
                    </div>
                    {dep.receiptUrl && (
                      <button
                        type="button"
                        className="adm-receipt-btn"
                        onClick={() => openReviewModal(dep)}
                      >
                        <FiEye size={12} />
                        <span>View Receipt</span>
                      </button>
                    )}
                  </td>
                  <td style={{ fontWeight: 700 }}>
                    <div>₹{formatInr(dep.amountInr)}</div>
                    {Number(dep.amountUsdt) > 0 && (
                      <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "#0f766e" }}>
                        {dep.amountUsdt} USDT
                      </div>
                    )}
                  </td>
                  <td>
                    <span className={`adm-badge ${dep.status}`}>{dep.status}</span>
                  </td>
                  <td>
                    {dep.status === "pending" ? (
                      <div className="adm-act-group">
                        <button
                          type="button"
                          className="adm-act-btn approve"
                          disabled={busyDepositId === dep._id}
                          onClick={() => openReviewModal(dep)}
                        >
                          <FiCheck size={13} />
                          <span>Review</span>
                        </button>
                        <button
                          type="button"
                          className="adm-act-btn reject"
                          disabled={busyDepositId === dep._id}
                          onClick={() => handleReviewDeposit(dep._id, "failed")}
                        >
                          <FiX size={13} />
                        </button>
                      </div>
                    ) : (
                      <span style={{ color: "#94a3b8", fontSize: "0.76rem" }}>
                        Reviewed
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );

  return (
    <div className="adm-layout">
      <div
        className={`adm-sidebar-overlay ${mobileMenuOpen ? "visible" : ""}`}
        onClick={() => setMobileMenuOpen(false)}
      />

      <aside
        className={`adm-sidebar ${sidebarCollapsed ? "collapsed" : ""} ${
          mobileMenuOpen ? "mobile-open" : ""
        }`}
      >
        <div className="adm-sidebar-brand">
          <div className="adm-sidebar-logo">
            <img src="/fanicon.png" alt="Zetto" />
            {!sidebarCollapsed && (
              <div>
                <div className="adm-sidebar-brand-title">Zetto</div>
                <div className="adm-sidebar-brand-tag">App Admin</div>
              </div>
            )}
          </div>
        </div>

        <nav className="adm-nav-list" aria-label="Admin Navigation">
          {!sidebarCollapsed && <div className="adm-nav-section-label">Main</div>}
          {[
            { key: "overview", label: "Overview", icon: <FiTrendingUp size={17} /> },
            { key: "pricing", label: "USDT Pricing", icon: <FiSliders size={17} /> },
            {
              key: "deposits",
              label: "Payin & Deposits",
              icon: <FiDollarSign size={17} />,
              badge: pendingTotal > 0 ? pendingTotal : null,
            },
            {
              key: "payouts",
              label: "Payout Queue",
              icon: <FiArrowUpRight size={17} />,
              badge: pendingPayoutBadge > 0 ? pendingPayoutBadge : null,
            },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              className={`adm-nav-btn ${activeTab === item.key ? "active" : ""}`}
              onClick={() => handleTabChange(item.key)}
            >
              <span className="adm-nav-btn-inner">
                {item.icon}
                {!sidebarCollapsed && <span>{item.label}</span>}
              </span>
              {!sidebarCollapsed && item.badge && (
                <span className="adm-nav-pill">{item.badge}</span>
              )}
            </button>
          ))}

          {!sidebarCollapsed && (
            <div className="adm-nav-section-label">Management</div>
          )}
          {[
            { key: "notifications", label: "Send Notification", icon: <FiBell size={17} /> },
            { key: "users", label: "App Users", icon: <FiUsers size={17} /> },
            {
              key: "frozen",
              label: "Frozen Balances",
              icon: <FiLock size={17} />,
              badge: activeFrozenCount,
            },
            { key: "history", label: "Rate History", icon: <FiClock size={17} /> },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              className={`adm-nav-btn ${activeTab === item.key ? "active" : ""}`}
              onClick={() => handleTabChange(item.key)}
            >
              <span className="adm-nav-btn-inner">
                {item.icon}
                {!sidebarCollapsed && <span>{item.label}</span>}
              </span>
              {!sidebarCollapsed && item.badge > 0 && (
                <span className="adm-nav-badge">{item.badge}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="adm-sidebar-footer">
          <Link
            to="/dashboard"
            className="adm-nav-btn"
            style={{ textDecoration: "none" }}
          >
            <span className="adm-nav-btn-inner">
              <FiArrowUpRight size={17} />
              {!sidebarCollapsed && <span>Open Wallet App</span>}
            </span>
          </Link>
          <button
            type="button"
            className="adm-nav-btn"
            style={{ color: "#dc2626" }}
            onClick={handleLogout}
          >
            <span className="adm-nav-btn-inner">
              <FiLogOut size={17} />
              {!sidebarCollapsed && <span>Logout</span>}
            </span>
          </button>
        </div>
      </aside>

      <div className="adm-main-wrap">
        <header className="adm-topbar">
          <div className="adm-topbar-left">
            <button
              type="button"
              className="adm-icon-btn"
              onClick={() => {
                if (window.innerWidth <= 900) {
                  setMobileMenuOpen((prev) => !prev);
                } else {
                  setSidebarCollapsed((prev) => !prev);
                }
              }}
              aria-label="Toggle sidebar"
            >
              <FiMenu size={18} />
            </button>
            <div className="adm-breadcrumbs">
              <span>Admin</span>
              <span>/</span>
              <strong>
                {activeTab === "overview"
                  ? "Overview"
                  : activeTab === "pricing"
                  ? "USDT Pricing"
                  : activeTab === "deposits"
                  ? "Deposit Queue"
                  : activeTab === "payouts"
                  ? "Payouts"
                  : activeTab === "notifications"
                  ? "Send Notification"
                  : activeTab === "users"
                  ? "App Users"
                  : activeTab === "frozen"
                  ? "Frozen Balances"
                  : "Rate History"}
              </strong>
            </div>
          </div>

          <div className="adm-topbar-right">
            <div className="adm-live-ticker">
              <span className="adm-live-dot" />
              <span>1 USDT = ₹{formatInr(liveRate)}</span>
            </div>

            <div className="adm-user-pill">
              <span className="adm-user-avatar">{adminInitials}</span>
              <span style={{ fontSize: "0.82rem", fontWeight: 600 }}>
                {user?.name || "Admin"}
              </span>
              <span className="adm-role-chip">{user?.role || "admin"}</span>
            </div>
          </div>
        </header>

        <main className="adm-content">
          <div className="adm-toolbar">
            <div>
              <h1 className="adm-page-title">Zetto App Control Center</h1>
              <p className="adm-page-sub">
                Live USDT/INR rate control, TRC20 deposit verification &amp; app user accounts
              </p>
            </div>
            <button
              type="button"
              className="adm-btn-secondary"
              onClick={refreshOverview}
              disabled={loading}
            >
              <FiRefreshCw size={14} />
              <span>{loading ? "Syncing..." : "Refresh Data"}</span>
            </button>
          </div>

          {alert.text && (
            <div
              role="alert"
              className={`adm-alert ${alert.type === "error" ? "error" : "success"}`}
            >
              <span>{alert.text}</span>
              <button
                type="button"
                onClick={() => setAlert({ type: "", text: "" })}
                style={{
                  border: "none",
                  background: "transparent",
                  color: "inherit",
                  cursor: "pointer",
                  display: "inline-flex",
                }}
                aria-label="Dismiss message"
              >
                <FiX size={16} />
              </button>
            </div>
          )}

          <section className="adm-stats-grid" aria-label="App Metrics">
            <div className="adm-stat-card">
              <div className="adm-stat-head">
                <span className="adm-stat-icon purple">
                  <FiTrendingUp size={18} />
                </span>
                <span className="adm-stat-tag">LIVE RATE</span>
              </div>
              <div className="adm-stat-label">Current USDT Price</div>
              <div className="adm-stat-val">₹{formatInr(liveRate)}</div>
              <div className="adm-stat-sub">
                Network Fee: {liveConfig.usdtNetworkFee ?? 1} USDT
              </div>
            </div>

            <div className="adm-stat-card">
              <div className="adm-stat-head">
                <span className="adm-stat-icon amber">
                  <FiClock size={18} />
                </span>
                <span className="adm-stat-tag">QUEUE</span>
              </div>
              <div className="adm-stat-label">Pending Payins &amp; Payouts</div>
              <div className="adm-stat-val">
                {pendingTotal + (stats.pendingPayoutCount ?? pendingPayoutBadge)}
              </div>
              <div className="adm-stat-sub">
                {pendingTotal} Payin ({stats.pendingUsdtCount || 0} USDT · {stats.pendingQrCount || 0} QR) ·{" "}
                {stats.pendingPayoutCount ?? pendingPayoutBadge} Payout
              </div>
            </div>

            <div className="adm-stat-card">
              <div className="adm-stat-head">
                <span className="adm-stat-icon green">
                  <FiDollarSign size={18} />
                </span>
                <span className="adm-stat-tag">SETTLED</span>
              </div>
              <div className="adm-stat-label">Settled Payin Volume</div>
              <div className="adm-stat-val">
                ₹{formatInr((stats.completedUsdtInr || 0) + (stats.completedQrInr || 0))}
              </div>
              <div className="adm-stat-sub">
                Payout Settled: ₹{formatInr(stats.completedPayoutInr || 0)}
              </div>
            </div>

            <div className="adm-stat-card">
              <div className="adm-stat-head">
                <span className="adm-stat-icon blue">
                  <FiUsers size={18} />
                </span>
                <span className="adm-stat-tag">ISOLATED</span>
              </div>
              <div className="adm-stat-label">App Users</div>
              <div className="adm-stat-val">{stats.totalUsers || 0}</div>
              <div
                className="adm-stat-sub"
                style={{ cursor: "pointer", color: activeFrozenCount > 0 ? "#b45309" : undefined }}
                onClick={() => handleTabChange("frozen")}
              >
                {activeFrozenCount > 0
                  ? `Frozen: ₹${formatInr(totalFrozenAmount)} (${activeFrozenCount} holds)`
                  : "0 active frozen holds"}
              </div>
            </div>
          </section>

          {activeTab === "overview" && !userDetails && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <div className="adm-two-col">
                {renderUsdtConfigCard()}
                {renderDepositsPanel("Payin & Deposit Queue")}
              </div>
              {renderPayoutsCard("Payout Requests & Proofs (/dashboard/payout)")}
              {renderUsersCard("Registered App Users List")}
              {renderFrozenBalancesCard("Active & Historical Frozen Balances", true)}
            </div>
          )}

          {activeTab === "pricing" && (
            <div className="adm-two-col">
              {renderUsdtConfigCard()}
              <section className="adm-panel-card">
                <div className="adm-panel-head">
                  <div>
                    <h2 className="adm-panel-title">Recent Price Updates</h2>
                    <p className="adm-panel-sub">Audit log of USDT price adjustments</p>
                  </div>
                </div>
                <div className="adm-table-wrap">
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th>Updated At</th>
                        <th>Rate (INR)</th>
                        <th>Fee</th>
                        <th>Updated By</th>
                      </tr>
                    </thead>
                    <tbody>
                      {priceHistory.length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            style={{ textAlign: "center", color: "#64748b", padding: 32 }}
                          >
                            No price changes recorded yet.
                          </td>
                        </tr>
                      ) : (
                        priceHistory.map((item, idx) => (
                          <tr key={`${item.updatedAt}-${idx}`}>
                            <td>
                              {item.updatedAt
                                ? new Date(item.updatedAt).toLocaleString("en-IN")
                                : "—"}
                            </td>
                            <td style={{ fontWeight: 700, color: "#16a34a" }}>
                              ₹{formatInr(item.rateInr)}
                            </td>
                            <td>{item.networkFee} USDT</td>
                            <td>{item.updatedByName || item.updatedByEmail || "Admin"}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {activeTab === "deposits" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              {renderDepositsPanel("All App Payin & Deposit Requests")}
              {renderPayinLedgerCard()}
            </div>
          )}

          {activeTab === "payouts" && (
            <div className="adm-two-col">
              <section className="adm-panel-card">
                <div className="adm-panel-head">
                  <div>
                    <h2 className="adm-panel-title">Assign Payout Request</h2>
                    <p className="adm-panel-sub">
                      Create a new bank/UPI payout request visible on the user&apos;s Payout screen
                    </p>
                  </div>
                </div>

                <form onSubmit={handleCreatePayout} className="adm-form-stack">
                  <div className="adm-field">
                    <label className="adm-label" htmlFor="pay-user">
                      Select App User
                    </label>
                    <div className="adm-input-wrap">
                      <select
                        id="pay-user"
                        className="adm-input"
                        value={payoutForm.userId}
                        onChange={(e) =>
                          setPayoutForm((p) => ({ ...p, userId: e.target.value }))
                        }
                        required
                      >
                        <option value="">Choose user...</option>
                        {usersList.map((u) => (
                          <option key={u._id} value={u._id}>
                            {u.name} ({u.email})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="adm-grid-2">
                    <div className="adm-field">
                      <label className="adm-label" htmlFor="pay-amount">
                        Amount (INR)
                      </label>
                      <div className="adm-input-wrap">
                        <span style={{ fontWeight: 700, color: "#475569" }}>₹</span>
                        <input
                          id="pay-amount"
                          type="number"
                          min="1"
                          step="0.01"
                          className="adm-input"
                          placeholder="2000"
                          value={payoutForm.amount}
                          onChange={(e) =>
                            setPayoutForm((p) => ({ ...p, amount: e.target.value }))
                          }
                          required
                        />
                      </div>
                    </div>

                    <div className="adm-field">
                      <label className="adm-label" htmlFor="pay-holder">
                        Account Holder
                      </label>
                      <div className="adm-input-wrap">
                        <input
                          id="pay-holder"
                          type="text"
                          className="adm-input"
                          placeholder="Rohan Verma"
                          value={payoutForm.holder}
                          onChange={(e) =>
                            setPayoutForm((p) => ({ ...p, holder: e.target.value }))
                          }
                          required
                        />
                      </div>
                    </div>
                  </div>

                  <div className="adm-grid-2">
                    <div className="adm-field">
                      <label className="adm-label" htmlFor="pay-acc">
                        Bank Account Number
                      </label>
                      <div className="adm-input-wrap">
                        <input
                          id="pay-acc"
                          type="text"
                          className="adm-input"
                          placeholder="50100482910421"
                          value={payoutForm.accountNumber}
                          onChange={(e) =>
                            setPayoutForm((p) => ({ ...p, accountNumber: e.target.value }))
                          }
                        />
                      </div>
                    </div>

                    <div className="adm-field">
                      <label className="adm-label" htmlFor="pay-ifsc">
                        IFSC Code
                      </label>
                      <div className="adm-input-wrap">
                        <input
                          id="pay-ifsc"
                          type="text"
                          className="adm-input"
                          placeholder="HDFC0001248"
                          value={payoutForm.ifsc}
                          onChange={(e) =>
                            setPayoutForm((p) => ({ ...p, ifsc: e.target.value }))
                          }
                        />
                      </div>
                    </div>
                  </div>

                  <div className="adm-field">
                    <label className="adm-label" htmlFor="pay-upi">
                      UPI ID
                    </label>
                    <div className="adm-input-wrap">
                      <input
                        id="pay-upi"
                        type="text"
                        className="adm-input"
                        placeholder="rohan.verma@okhdfcbank"
                        value={payoutForm.upiId}
                        onChange={(e) =>
                          setPayoutForm((p) => ({ ...p, upiId: e.target.value }))
                        }
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="adm-submit-btn"
                    disabled={creatingPayout}
                  >
                    <FiCheckCircle size={16} />
                    <span>
                      {creatingPayout ? "Assigning Payout..." : "Create Payout Request"}
                    </span>
                  </button>
                </form>
              </section>

              {renderPayoutsCard()}
            </div>
          )}

          {activeTab === "notifications" && (
            <div className="adm-two-col">
              <section className="adm-panel-card">
                <div className="adm-panel-head">
                  <div>
                    <h2 className="adm-panel-title">Send App Notification</h2>
                    <p className="adm-panel-sub">
                      Push live alerts directly to /dashboard/notifications for users
                    </p>
                  </div>
                  <span className="adm-stat-icon purple" style={{ width: 34, height: 34 }}>
                    <FiBell size={16} />
                  </span>
                </div>

                <form onSubmit={handleSendNotification} className="adm-form-stack">
                  <div className="adm-grid-2">
                    <div className="adm-field">
                      <label className="adm-label" htmlFor="notif-target">
                        Audience
                      </label>
                      <div className="adm-input-wrap">
                        <select
                          id="notif-target"
                          className="adm-input"
                          value={notifForm.target}
                          onChange={(e) =>
                            setNotifForm((p) => ({ ...p, target: e.target.value }))
                          }
                        >
                          <option value="all">All App Users (Broadcast)</option>
                          <option value="user">Specific App User</option>
                        </select>
                      </div>
                    </div>

                    <div className="adm-field">
                      <label className="adm-label" htmlFor="notif-type">
                        Notification Type
                      </label>
                      <div className="adm-input-wrap">
                        <select
                          id="notif-type"
                          className="adm-input"
                          value={notifForm.type}
                          onChange={(e) =>
                            setNotifForm((p) => ({ ...p, type: e.target.value }))
                          }
                        >
                          <option value="system">System Alert</option>
                          <option value="payout">Payout Update</option>
                          <option value="payin">Payin / Deposit</option>
                          <option value="usdt">USDT TRC20</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {notifForm.target === "user" && (
                    <div className="adm-field">
                      <label className="adm-label" htmlFor="notif-user">
                        Select User
                      </label>
                      <div className="adm-input-wrap">
                        <select
                          id="notif-user"
                          className="adm-input"
                          value={notifForm.userId}
                          onChange={(e) =>
                            setNotifForm((p) => ({ ...p, userId: e.target.value }))
                          }
                          required
                        >
                          <option value="">Choose user...</option>
                          {usersList.map((u) => (
                            <option key={u._id} value={u._id}>
                              {u.name} ({u.email})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  <div className="adm-field">
                    <label className="adm-label" htmlFor="notif-title">
                      Notification Title
                    </label>
                    <div className="adm-input-wrap">
                      <input
                        id="notif-title"
                        type="text"
                        className="adm-input"
                        placeholder="e.g. USDT Rate Boosted or Payout Ready"
                        value={notifForm.title}
                        onChange={(e) =>
                          setNotifForm((p) => ({ ...p, title: e.target.value }))
                        }
                        required
                      />
                    </div>
                  </div>

                  <div className="adm-field">
                    <label className="adm-label" htmlFor="notif-body">
                      Message Body
                    </label>
                    <div className="adm-input-wrap" style={{ alignItems: "flex-start", paddingTop: 10 }}>
                      <textarea
                        id="notif-body"
                        rows={3}
                        className="adm-input"
                        style={{ resize: "vertical" }}
                        placeholder="Write the message users will see..."
                        value={notifForm.body}
                        onChange={(e) =>
                          setNotifForm((p) => ({ ...p, body: e.target.value }))
                        }
                        required
                      />
                    </div>
                  </div>

                  <div className="adm-field">
                    <label className="adm-label" htmlFor="notif-path">
                      Tap Destination Page
                    </label>
                    <div className="adm-input-wrap">
                      <select
                        id="notif-path"
                        className="adm-input"
                        value={notifForm.targetPath}
                        onChange={(e) =>
                          setNotifForm((p) => ({ ...p, targetPath: e.target.value }))
                        }
                      >
                        <option value="/dashboard/notifications">Notifications</option>
                        <option value="/dashboard">Wallet Home</option>
                        <option value="/dashboard/payout">Payout Page</option>
                        <option value="/dashboard/usdt-deposit">USDT Deposit</option>
                        <option value="/dashboard/transactions">Transactions</option>
                      </select>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="adm-submit-btn"
                    disabled={sendingNotif}
                  >
                    <FiSend size={15} />
                    <span>{sendingNotif ? "Sending Notification..." : "Send Notification"}</span>
                  </button>
                </form>
              </section>

              <section className="adm-panel-card">
                <div className="adm-panel-head">
                  <div>
                    <h2 className="adm-panel-title">Recent Sent Notifications</h2>
                    <p className="adm-panel-sub">
                      Live log of notifications delivered to Zetto App users
                    </p>
                  </div>
                </div>

                <div className="adm-table-wrap">
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th>Notification</th>
                        <th>Recipient</th>
                        <th>Type</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(overview?.notifications || []).length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            style={{ textAlign: "center", color: "#64748b", padding: 36 }}
                          >
                            No notifications sent yet.
                          </td>
                        </tr>
                      ) : (
                        (overview?.notifications || []).map((n) => (
                          <tr key={n._id}>
                            <td>
                              <div style={{ fontWeight: 700 }}>{n.title}</div>
                              <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                                {n.body}
                              </div>
                            </td>
                            <td>
                              <div style={{ fontWeight: 600 }}>
                                {n.userId?.name || "App User"}
                              </div>
                              <div style={{ fontSize: "0.72rem", color: "#64748b" }}>
                                {n.createdAt
                                  ? new Date(n.createdAt).toLocaleString("en-IN")
                                  : ""}
                              </div>
                            </td>
                            <td>
                              <span
                                className={`adm-method-pill ${
                                  n.type === "usdt" ? "usdt" : "qr"
                                }`}
                              >
                                {n.type}
                              </span>
                            </td>
                            <td>
                              <span className={`adm-badge ${n.unread ? "pending" : "completed"}`}>
                                {n.unread ? "Unread" : "Read"}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {activeTab === "users" && !userDetails && renderUsersCard("Zetto App Users")}

          {activeTab === "frozen" && !userDetails && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <section className="adm-panel-card">
                <div className="adm-panel-head">
                  <div>
                    <h2 className="adm-panel-title">Add Balance Hold / Freeze Reason</h2>
                    <p className="adm-panel-sub">
                      Freeze balance on any user wallet with a specific reason (supports multiple independent holds per user)
                    </p>
                  </div>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!quickHoldForm.userId) {
                      setAlert({ type: "error", text: "Please select a user first." });
                      return;
                    }
                    handleUserAction(quickHoldForm.userId, {
                      action: "hold",
                      amount: Number(quickHoldForm.amount),
                      reason: quickHoldForm.reason.trim(),
                    });
                  }}
                  style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}
                >
                  <div className="adm-field" style={{ flex: "1 1 220px", marginBottom: 0 }}>
                    <label className="adm-label" htmlFor="quick-hold-user">
                      Select User
                    </label>
                    <select
                      id="quick-hold-user"
                      className="adm-input"
                      style={{
                        width: "100%",
                        background: "#fff",
                        border: "1px solid #cbd5e1",
                        borderRadius: 10,
                        padding: "9px 10px",
                      }}
                      value={quickHoldForm.userId}
                      onChange={(e) =>
                        setQuickHoldForm((p) => ({ ...p, userId: e.target.value }))
                      }
                      required
                    >
                      <option value="">-- Choose App User --</option>
                      {usersList.map((u) => {
                        const avail = Math.max(
                          0,
                          Number(u.walletBalance || 0) - Number(u.frozenAmount || 0)
                        );
                        return (
                          <option key={u._id} value={u._id}>
                            {u.name} ({u.email}) — Avail ₹{formatInr(avail)}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div className="adm-field" style={{ width: 150, marginBottom: 0 }}>
                    <label className="adm-label" htmlFor="quick-hold-amount">
                      Freeze Amount (₹)
                    </label>
                    <input
                      id="quick-hold-amount"
                      type="number"
                      min="1"
                      step="0.01"
                      className="adm-input"
                      style={{
                        width: "100%",
                        background: "#fff",
                        border: "1px solid #cbd5e1",
                        borderRadius: 10,
                        padding: "9px 10px",
                      }}
                      placeholder="e.g. 2500"
                      value={quickHoldForm.amount}
                      onChange={(e) =>
                        setQuickHoldForm((p) => ({ ...p, amount: e.target.value }))
                      }
                      required
                    />
                  </div>

                  <div className="adm-field" style={{ flex: "2 1 240px", marginBottom: 0 }}>
                    <label className="adm-label" htmlFor="quick-hold-reason">
                      Freeze Reason (Required)
                    </label>
                    <input
                      id="quick-hold-reason"
                      type="text"
                      className="adm-input"
                      style={{
                        width: "100%",
                        background: "#fff",
                        border: "1px solid #cbd5e1",
                        borderRadius: 10,
                        padding: "9px 10px",
                      }}
                      placeholder="e.g. Pending UTR verification / Dispute TXN..."
                      value={quickHoldForm.reason}
                      onChange={(e) =>
                        setQuickHoldForm((p) => ({ ...p, reason: e.target.value }))
                      }
                      required
                    />
                  </div>

                  <button
                    type="submit"
                    className="adm-act-btn reject"
                    style={{ height: 40, padding: "0 16px" }}
                    disabled={Boolean(busyUserId)}
                  >
                    <FiLock size={14} />
                    <span>{busyUserId ? "Freezing..." : "Freeze Balance"}</span>
                  </button>
                </form>
              </section>

              {renderFrozenBalancesCard("Frozen Balance List (Multi-Reason Holds)")}
            </div>
          )}

          {(activeTab === "overview" || activeTab === "users" || activeTab === "frozen") && userDetails && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <section className="adm-panel-card">
                <div className="adm-panel-head" style={{ flexWrap: "wrap", gap: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <button
                      type="button"
                      className="adm-btn-secondary"
                      onClick={() => setUserDetails(null)}
                    >
                      <FiArrowLeft size={14} />
                      <span>Back to Users</span>
                    </button>
                    <div>
                      <h2 className="adm-panel-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span>{userDetails.user.name}</span>
                        <span
                          className={`adm-badge ${
                            userDetails.user.isActive === false ? "failed" : "completed"
                          }`}
                        >
                          {userDetails.user.isActive === false ? "Deactivated" : "Active"}
                        </span>
                        {userDetails.user.isBlocked && (
                          <span className="adm-badge failed">Blocked</span>
                        )}
                      </h2>
                      <p className="adm-panel-sub">
                        {userDetails.user.email} · {userDetails.user.phoneNumber || "No Mobile"} · Joined{" "}
                        {userDetails.user.createdAt
                          ? new Date(userDetails.user.createdAt).toLocaleDateString("en-IN")
                          : "—"}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="adm-btn-secondary"
                    disabled={loadingUserDetails}
                    onClick={() => loadUserDetails(userDetails.user._id)}
                  >
                    <FiRefreshCw size={14} />
                    <span>{loadingUserDetails ? "Refreshing..." : "Refresh User"}</span>
                  </button>
                </div>

                {userDetails.user.isBlocked && userDetails.user.blockReason && (
                  <div className="adm-alert error" style={{ marginBottom: 14 }}>
                    <strong>Block Reason:</strong> {userDetails.user.blockReason}
                  </div>
                )}

                <div className="adm-stats-grid" style={{ marginBottom: 18 }}>
                  <div className="adm-stat-card">
                    <div className="adm-stat-label">Total Wallet Balance</div>
                    <div className="adm-stat-val">
                      ₹{formatInr(userDetails.user.walletBalance)}
                    </div>
                    <div className="adm-stat-sub">Payin Total: ₹{formatInr(userDetails.user.totalReceived || 0)}</div>
                  </div>

                  <div className="adm-stat-card">
                    <div className="adm-stat-label">Available Balance</div>
                    <div className="adm-stat-val" style={{ color: "#15803d" }}>
                      ₹
                      {formatInr(
                        Math.max(
                          0,
                          Number(userDetails.user.walletBalance || 0) -
                            Number(userDetails.user.frozenAmount || 0)
                        )
                      )}
                    </div>
                    <div className="adm-stat-sub">
                      Payout Total: ₹{formatInr(userDetails.user.totalPayouts || 0)}
                    </div>
                  </div>

                  <div className="adm-stat-card">
                    <div className="adm-stat-label">Frozen / Hold Balance</div>
                    <div className="adm-stat-val" style={{ color: "#b45309" }}>
                      ₹{formatInr(userDetails.user.frozenAmount || 0)}
                    </div>
                    <div className="adm-stat-sub">
                      {userDetails.user.holdReason || "No active balance hold"}
                    </div>
                  </div>

                  <div className="adm-stat-card">
                    <div className="adm-stat-label">Activity Summary</div>
                    <div className="adm-stat-val">{userDetails.transactions?.length || 0}</div>
                    <div className="adm-stat-sub">
                      {userDetails.payins?.length || 0} Payins · {userDetails.payouts?.length || 0} Payouts
                    </div>
                  </div>
                </div>

                <div className="adm-two-col">
                  <div
                    style={{
                      border: "1px solid #e2e8f0",
                      borderRadius: 14,
                      padding: 16,
                      background: "#f8fafc",
                    }}
                  >
                    <h3 className="adm-panel-title" style={{ fontSize: "0.95rem", marginBottom: 10 }}>
                      Account Activation &amp; Block Controls
                    </h3>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
                      <button
                        type="button"
                        className={`adm-act-btn ${
                          userDetails.user.isActive === false ? "approve" : "reject"
                        }`}
                        disabled={
                          busyUserId === userDetails.user._id ||
                          String(userDetails.user._id) === String(user?.id)
                        }
                        onClick={() =>
                          handleUserAction(userDetails.user._id, {
                            action:
                              userDetails.user.isActive === false ? "activate" : "deactivate",
                          })
                        }
                      >
                        <FiCheckCircle size={13} />
                        <span>
                          {userDetails.user.isActive === false
                            ? "Activate Account"
                            : "Deactivate Account"}
                        </span>
                      </button>

                      {userDetails.user.isBlocked && (
                        <button
                          type="button"
                          className="adm-act-btn approve"
                          disabled={busyUserId === userDetails.user._id}
                          onClick={() =>
                            handleUserAction(userDetails.user._id, { action: "unblock" })
                          }
                        >
                          <FiUnlock size={13} />
                          <span>Unblock User</span>
                        </button>
                      )}
                    </div>

                    {!userDetails.user.isBlocked && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleUserAction(userDetails.user._id, {
                            action: "block",
                            reason: blockReasonInput.trim() || "Blocked by App Admin",
                          });
                        }}
                        style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
                      >
                        <input
                          type="text"
                          className="adm-input"
                          style={{
                            flex: 1,
                            minWidth: 180,
                            background: "#fff",
                            border: "1px solid #cbd5e1",
                            borderRadius: 8,
                            padding: "7px 10px",
                          }}
                          placeholder="Block reason (optional)"
                          value={blockReasonInput}
                          onChange={(e) => setBlockReasonInput(e.target.value)}
                        />
                        <button
                          type="submit"
                          className="adm-act-btn reject"
                          disabled={
                            busyUserId === userDetails.user._id ||
                            String(userDetails.user._id) === String(user?.id)
                          }
                        >
                          <FiXCircle size={13} />
                          <span>Block User</span>
                        </button>
                      </form>
                    )}
                  </div>

                  <div
                    style={{
                      border: "1px solid #e2e8f0",
                      borderRadius: 14,
                      padding: 16,
                      background: "#f8fafc",
                    }}
                  >
                    <h3 className="adm-panel-title" style={{ fontSize: "0.95rem", marginBottom: 10 }}>
                      Hold / Frozen Balance Control
                    </h3>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleUserAction(userDetails.user._id, {
                          action: "hold",
                          amount: Number(holdForm.amount),
                          reason: holdForm.reason.trim(),
                        });
                      }}
                      style={{ display: "flex", flexDirection: "column", gap: 8 }}
                    >
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        <input
                          type="number"
                          min="1"
                          step="0.01"
                          className="adm-input"
                          style={{
                            width: 130,
                            background: "#fff",
                            border: "1px solid #cbd5e1",
                            borderRadius: 8,
                            padding: "7px 10px",
                          }}
                          placeholder="Hold ₹ Amount"
                          value={holdForm.amount}
                          onChange={(e) =>
                            setHoldForm((p) => ({ ...p, amount: e.target.value }))
                          }
                          required
                        />
                        <input
                          type="text"
                          className="adm-input"
                          style={{
                            flex: 1,
                            minWidth: 180,
                            background: "#fff",
                            border: "1px solid #cbd5e1",
                            borderRadius: 8,
                            padding: "7px 10px",
                          }}
                          placeholder="Reason for hold / freeze (required)"
                          value={holdForm.reason}
                          onChange={(e) =>
                            setHoldForm((p) => ({ ...p, reason: e.target.value }))
                          }
                          required
                        />
                        <button
                          type="submit"
                          className="adm-act-btn reject"
                          disabled={busyUserId === userDetails.user._id}
                        >
                          <FiLock size={13} />
                          <span>Hold Balance</span>
                        </button>
                      </div>
                    </form>

                    {Array.isArray(userDetails.user.frozenHolds) &&
                      userDetails.user.frozenHolds.filter((h) => h.status === "active").length > 0 && (
                        <div
                          style={{
                            marginTop: 12,
                            paddingTop: 10,
                            borderTop: "1px dashed #cbd5e1",
                            display: "flex",
                            flexDirection: "column",
                            gap: 8,
                          }}
                        >
                          <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "#92400e" }}>
                            Active Frozen Holds (
                            {userDetails.user.frozenHolds.filter((h) => h.status === "active").length}
                            ) — Unfreeze solved item:
                          </div>
                          {userDetails.user.frozenHolds
                            .filter((h) => h.status === "active")
                            .map((h) => (
                              <div
                                key={h._id}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: 10,
                                  padding: "8px 10px",
                                  borderRadius: 10,
                                  background: "#fffbeb",
                                  border: "1px solid #fde68a",
                                }}
                              >
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontWeight: 700, fontSize: "0.84rem", color: "#92400e" }}>
                                    ₹{formatInr(h.amount)} · {h.reason}
                                  </div>
                                  <div style={{ fontSize: "0.72rem", color: "#b45309" }}>
                                    Held:{" "}
                                    {h.heldAt
                                      ? new Date(h.heldAt).toLocaleString("en-IN")
                                      : "—"}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className="adm-act-btn approve"
                                  disabled={
                                    busyUserId === userDetails.user._id ||
                                    busyHoldId === String(h._id)
                                  }
                                  onClick={() =>
                                    handleUserAction(
                                      userDetails.user._id,
                                      {
                                        action: "unfreeze",
                                        holdId: h._id,
                                        reason: `Resolved: ${h.reason}`,
                                      },
                                      String(h._id)
                                    )
                                  }
                                >
                                  <FiUnlock size={13} />
                                  <span>
                                    {busyHoldId === String(h._id) ? "Unfreezing..." : "Unfreeze"}
                                  </span>
                                </button>
                              </div>
                            ))}
                        </div>
                      )}

                    {Number(userDetails.user.frozenAmount || 0) > 0 && (
                      <div
                        style={{
                          display: "flex",
                          gap: 8,
                          flexWrap: "wrap",
                          alignItems: "center",
                          marginTop: 10,
                          paddingTop: 10,
                          borderTop: "1px dashed #cbd5e1",
                        }}
                      >
                        <input
                          type="number"
                          min="1"
                          step="0.01"
                          max={userDetails.user.frozenAmount}
                          className="adm-input"
                          style={{
                            width: 165,
                            background: "#fff",
                            border: "1px solid #cbd5e1",
                            borderRadius: 8,
                            padding: "6px 10px",
                          }}
                          placeholder={`Unfreeze ₹ (max ${userDetails.user.frozenAmount})`}
                          value={unfreezeInput}
                          onChange={(e) => setUnfreezeInput(e.target.value)}
                        />
                        <button
                          type="button"
                          className="adm-act-btn approve"
                          disabled={busyUserId === userDetails.user._id}
                          onClick={() =>
                            handleUserAction(userDetails.user._id, {
                              action: "unfreeze",
                              amount: Number(unfreezeInput) > 0 ? Number(unfreezeInput) : 0,
                            })
                          }
                        >
                          <FiUnlock size={13} />
                          <span>
                            {Number(unfreezeInput) > 0
                              ? `Unfreeze ₹${unfreezeInput}`
                              : "Unfreeze All Frozen"}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              <section className="adm-panel-card">
                <div className="adm-panel-head" style={{ flexWrap: "wrap", gap: 10 }}>
                  <div>
                    <h3 className="adm-panel-title">User Financial Activity</h3>
                    <p className="adm-panel-sub">
                      Inspect Payin deposits, Payout settlements, full ledger history, and linked bank/UPI details
                    </p>
                  </div>
                  <div className="adm-seg-group" role="tablist" aria-label="User activity tabs">
                    {[
                      { key: "payins", label: `Payin (${userDetails.payins?.length || 0})` },
                      { key: "payouts", label: `Payout (${userDetails.payouts?.length || 0})` },
                      {
                        key: "history",
                        label: `Transactions (${userDetails.transactions?.length || 0})`,
                      },
                      {
                        key: "holds",
                        label: `Frozen Holds (${(userDetails.user?.frozenHolds || []).length})`,
                      },
                      { key: "accounts", label: "Bank & UPI" },
                    ].map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        className={`adm-seg-btn ${userDetailTab === t.key ? "active" : ""}`}
                        onClick={() => setUserDetailTab(t.key)}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {userDetailTab === "payins" && (
                  <div className="adm-table-wrap">
                    <table className="adm-table">
                      <thead>
                        <tr>
                          <th>Ref ID</th>
                          <th>Method</th>
                          <th>TxID / Order</th>
                          <th>Amount</th>
                          <th>Status</th>
                          <th>Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(userDetails.payins || []).length === 0 ? (
                          <tr>
                            <td colSpan={6} style={{ textAlign: "center", color: "#64748b", padding: 32 }}>
                              No Payin records found for this user.
                            </td>
                          </tr>
                        ) : (
                          userDetails.payins.map((dep) => (
                            <tr key={dep._id}>
                              <td style={{ fontWeight: 700, fontFamily: "monospace" }}>
                                #{dep.referenceId}
                              </td>
                              <td>
                                <span
                                  className={`adm-method-pill ${
                                    dep.method === "usdt_trc20" ? "usdt" : "qr"
                                  }`}
                                >
                                  {dep.method === "usdt_trc20" ? "USDT TRC20" : "ZettoPay QR"}
                                </span>
                              </td>
                              <td>
                                <div style={{ fontFamily: "monospace", fontSize: "0.75rem" }}>
                                  {dep.txHash || dep.gatewayOrderId || "—"}
                                </div>
                                {dep.receiptUrl && (
                                  <button
                                    type="button"
                                    className="adm-receipt-btn"
                                    onClick={() => setProofPreviewUrl(dep.receiptUrl)}
                                  >
                                    <FiEye size={12} />
                                    <span>View Receipt</span>
                                  </button>
                                )}
                              </td>
                              <td style={{ fontWeight: 700 }}>
                                <div>₹{formatInr(dep.amountInr)}</div>
                                {Number(dep.amountUsdt) > 0 && (
                                  <div style={{ fontSize: "0.75rem", color: "#0f766e" }}>
                                    {dep.amountUsdt} USDT
                                  </div>
                                )}
                              </td>
                              <td>
                                <span className={`adm-badge ${dep.status}`}>{dep.status}</span>
                              </td>
                              <td style={{ fontSize: "0.76rem", color: "#64748b" }}>
                                {dep.createdAt
                                  ? new Date(dep.createdAt).toLocaleString("en-IN")
                                  : "—"}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {userDetailTab === "payouts" && (
                  <div className="adm-table-wrap">
                    <table className="adm-table">
                      <thead>
                        <tr>
                          <th>Payout ID</th>
                          <th>Beneficiary</th>
                          <th>UTR &amp; Proof</th>
                          <th>Amount</th>
                          <th>Status</th>
                          <th>Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(userDetails.payouts || []).length === 0 ? (
                          <tr>
                            <td colSpan={6} style={{ textAlign: "center", color: "#64748b", padding: 32 }}>
                              No Payout records found for this user.
                            </td>
                          </tr>
                        ) : (
                          userDetails.payouts.map((po) => (
                            <tr key={po._id}>
                              <td style={{ fontWeight: 700, fontFamily: "monospace" }}>
                                #{po.payoutId}
                              </td>
                              <td>
                                <div style={{ fontWeight: 600 }}>{po.holder || "—"}</div>
                                <div style={{ fontSize: "0.74rem", color: "#64748b" }}>
                                  {po.accountNumber || po.upiId || "—"} {po.ifsc ? `(${po.ifsc})` : ""}
                                </div>
                              </td>
                              <td>
                                <div style={{ fontFamily: "monospace", fontSize: "0.75rem" }}>
                                  {po.utr || "—"}
                                </div>
                                {po.screenshotUrl && (
                                  <button
                                    type="button"
                                    className="adm-receipt-btn"
                                    onClick={() => setProofPreviewUrl(po.screenshotUrl)}
                                  >
                                    <FiEye size={12} />
                                    <span>View Proof</span>
                                  </button>
                                )}
                              </td>
                              <td style={{ fontWeight: 700 }}>₹{formatInr(po.amount)}</td>
                              <td>
                                <span className={`adm-badge ${po.status}`}>{po.status}</span>
                              </td>
                              <td style={{ fontSize: "0.76rem", color: "#64748b" }}>
                                {po.createdAt
                                  ? new Date(po.createdAt).toLocaleString("en-IN")
                                  : "—"}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {userDetailTab === "history" && (
                  <div className="adm-table-wrap">
                    <table className="adm-table">
                      <thead>
                        <tr>
                          <th>Tx ID</th>
                          <th>Type</th>
                          <th>Method &amp; Ref</th>
                          <th>Amount</th>
                          <th>Status</th>
                          <th>Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(userDetails.transactions || []).length === 0 ? (
                          <tr>
                            <td colSpan={6} style={{ textAlign: "center", color: "#64748b", padding: 32 }}>
                              No transactions recorded for this user.
                            </td>
                          </tr>
                        ) : (
                          userDetails.transactions.map((tx) => (
                            <tr key={`${tx.category}-${tx.id}`}>
                              <td style={{ fontWeight: 700, fontFamily: "monospace" }}>
                                #{tx.id}
                              </td>
                              <td>
                                <span
                                  className={`adm-method-pill ${
                                    tx.category === "usdt" ? "usdt" : "qr"
                                  }`}
                                >
                                  {tx.category}
                                </span>
                              </td>
                              <td>
                                <div style={{ fontWeight: 600 }}>{tx.title}</div>
                                <div style={{ fontSize: "0.74rem", color: "#64748b" }}>
                                  {tx.method} · {tx.referenceValue}
                                </div>
                              </td>
                              <td
                                style={{
                                  fontWeight: 700,
                                  color: tx.sign === "+" ? "#15803d" : "#0f172a",
                                }}
                              >
                                {tx.sign}₹{formatInr(tx.amount)}
                              </td>
                              <td>
                                <span className={`adm-badge ${tx.status}`}>{tx.status}</span>
                              </td>
                              <td style={{ fontSize: "0.76rem", color: "#64748b" }}>
                                {tx.createdAt
                                  ? new Date(tx.createdAt).toLocaleString("en-IN")
                                  : "—"}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {userDetailTab === "holds" && (
                  <div className="adm-table-wrap">
                    <table className="adm-table">
                      <thead>
                        <tr>
                          <th>Amount</th>
                          <th>Reason</th>
                          <th>Held Date</th>
                          <th>Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(userDetails.user?.frozenHolds || []).length === 0 ? (
                          <tr>
                            <td
                              colSpan={5}
                              style={{ textAlign: "center", color: "#64748b", padding: 30 }}
                            >
                              No frozen balance holds recorded for this user.
                            </td>
                          </tr>
                        ) : (
                          userDetails.user.frozenHolds.map((h) => (
                            <tr key={h._id}>
                              <td style={{ fontWeight: 700, color: "#b45309" }}>
                                ₹{formatInr(h.amount)}
                              </td>
                              <td>
                                <div style={{ fontWeight: 600 }}>{h.reason}</div>
                                {h.status === "unfrozen" && h.unfreezeNote && (
                                  <div style={{ fontSize: "0.74rem", color: "#15803d" }}>
                                    {h.unfreezeNote}
                                  </div>
                                )}
                              </td>
                              <td style={{ fontSize: "0.76rem", color: "#64748b" }}>
                                <div>
                                  {h.heldAt
                                    ? new Date(h.heldAt).toLocaleString("en-IN")
                                    : "—"}
                                </div>
                                {h.status === "unfrozen" && h.unfrozenAt && (
                                  <div style={{ color: "#15803d" }}>
                                    Unfrozen: {new Date(h.unfrozenAt).toLocaleString("en-IN")}
                                  </div>
                                )}
                              </td>
                              <td>
                                <span
                                  className={`adm-badge ${
                                    h.status === "active" ? "pending" : "completed"
                                  }`}
                                >
                                  {h.status === "active" ? "Active Hold" : "Unfrozen"}
                                </span>
                              </td>
                              <td>
                                {h.status === "active" ? (
                                  <button
                                    type="button"
                                    className="adm-act-btn approve"
                                    disabled={
                                      busyUserId === userDetails.user._id ||
                                      busyHoldId === String(h._id)
                                    }
                                    onClick={() =>
                                      handleUserAction(
                                        userDetails.user._id,
                                        {
                                          action: "unfreeze",
                                          holdId: h._id,
                                          reason: `Resolved: ${h.reason}`,
                                        },
                                        String(h._id)
                                      )
                                    }
                                  >
                                    <FiUnlock size={13} />
                                    <span>
                                      {busyHoldId === String(h._id)
                                        ? "Unfreezing..."
                                        : "Unfreeze"}
                                    </span>
                                  </button>
                                ) : (
                                  <span style={{ color: "#94a3b8", fontSize: "0.75rem" }}>
                                    Resolved
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {userDetailTab === "accounts" && (
                  <div className="adm-two-col">
                    <div style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 14 }}>
                      <h4 className="adm-panel-title" style={{ fontSize: "0.9rem", marginBottom: 10 }}>
                        Linked Bank Accounts ({userDetails.profile?.bankAccounts?.length || 0})
                      </h4>
                      {(userDetails.profile?.bankAccounts || []).length === 0 ? (
                        <div style={{ color: "#64748b", fontSize: "0.82rem" }}>
                          No bank accounts linked.
                        </div>
                      ) : (
                        userDetails.profile.bankAccounts.map((acc) => (
                          <div
                            key={acc._id}
                            style={{
                              padding: "8px 0",
                              borderBottom: "1px solid #f1f5f9",
                              fontSize: "0.82rem",
                            }}
                          >
                            <div style={{ fontWeight: 700 }}>
                              {acc.bankName} {acc.isPrimary ? "(Primary)" : ""}
                            </div>
                            <div style={{ color: "#475569" }}>
                              {acc.holderName} · {acc.accountNumber} · {acc.ifsc}
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    <div style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 14 }}>
                      <h4 className="adm-panel-title" style={{ fontSize: "0.9rem", marginBottom: 10 }}>
                        Linked UPI IDs ({userDetails.profile?.upiIds?.length || 0})
                      </h4>
                      {(userDetails.profile?.upiIds || []).length === 0 ? (
                        <div style={{ color: "#64748b", fontSize: "0.82rem" }}>
                          No UPI IDs linked.
                        </div>
                      ) : (
                        userDetails.profile.upiIds.map((u) => (
                          <div
                            key={u._id}
                            style={{
                              padding: "8px 0",
                              borderBottom: "1px solid #f1f5f9",
                              fontSize: "0.82rem",
                            }}
                          >
                            <div style={{ fontWeight: 700 }}>
                              {u.handle} {u.isPrimary ? "(Primary)" : ""}
                            </div>
                            <div style={{ color: "#475569" }}>{u.bankLabel}</div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}

          {activeTab === "history" && (
            <section className="adm-panel-card">
              <div className="adm-panel-head">
                <div>
                  <h2 className="adm-panel-title">USDT Rate Change History</h2>
                  <p className="adm-panel-sub">
                    Full audit log of live USDT conversion price updates
                  </p>
                </div>
              </div>
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Date &amp; Time</th>
                      <th>USDT Rate (INR)</th>
                      <th>Network Fee</th>
                      <th>Updated By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {priceHistory.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          style={{ textAlign: "center", color: "#64748b", padding: 36 }}
                        >
                          No rate updates recorded yet.
                        </td>
                      </tr>
                    ) : (
                      priceHistory.map((item, idx) => (
                        <tr key={`${item.updatedAt}-${idx}`}>
                          <td>
                            {item.updatedAt
                              ? new Date(item.updatedAt).toLocaleString("en-IN")
                              : "—"}
                          </td>
                          <td style={{ fontWeight: 700, color: "#16a34a" }}>
                            ₹{formatInr(item.rateInr)}
                          </td>
                          <td>{item.networkFee} USDT</td>
                          <td>
                            {item.updatedByName || "Admin"}{" "}
                            <span style={{ color: "#64748b", fontSize: "0.75rem" }}>
                              ({item.updatedByEmail})
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </main>
      </div>

      {proofPreviewUrl && (
        <div
          className="adm-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setProofPreviewUrl("")}
        >
          <div className="adm-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="adm-panel-head" style={{ marginBottom: 14 }}>
              <div>
                <h3 className="adm-panel-title">Payout Transfer Screenshot</h3>
                <p className="adm-panel-sub">Uploaded confirmation receipt</p>
              </div>
              <button
                type="button"
                className="adm-icon-btn"
                onClick={() => setProofPreviewUrl("")}
                aria-label="Close modal"
              >
                <FiX size={16} />
              </button>
            </div>
            <img
              src={resolveMediaUrl(proofPreviewUrl)}
              alt="Payout confirmation proof"
              className="adm-modal-img"
            />
          </div>
        </div>
      )}

      {reviewModal && (
        <div
          className="adm-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setReviewModal(null)}
        >
          <div className="adm-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="adm-panel-head" style={{ marginBottom: 14 }}>
              <div>
                <h3 className="adm-panel-title">
                  Review Deposit #{reviewModal.referenceId}
                </h3>
                <p className="adm-panel-sub">
                  {reviewModal.userId?.name || "User"} ·{" "}
                  {reviewModal.method === "usdt_trc20" ? "USDT TRC20" : "UPI QR"}
                </p>
              </div>
              <button
                type="button"
                className="adm-icon-btn"
                onClick={() => setReviewModal(null)}
                aria-label="Close modal"
              >
                <FiX size={16} />
              </button>
            </div>

            {reviewModal.receiptUrl && (
              <div>
                <img
                  src={resolveMediaUrl(reviewModal.receiptUrl)}
                  alt="Deposit receipt"
                  className="adm-modal-img"
                />
                <div style={{ textAlign: "right", marginTop: -8, marginBottom: 12 }}>
                  <a
                    href={resolveMediaUrl(reviewModal.receiptUrl)}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      fontSize: "0.75rem",
                      color: "#2563eb",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    Open full image <FiExternalLink size={12} />
                  </a>
                </div>
              </div>
            )}

            {Number(reviewModal.amountUsdt) > 0 && (
              <div
                style={{
                  background: "#ecfdf5",
                  border: "1px solid #a7f3d0",
                  borderRadius: 10,
                  padding: "10px 12px",
                  marginBottom: 14,
                  fontSize: "0.82rem",
                  color: "#065f46",
                }}
              >
                <div>
                  <strong>On-chain verified:</strong> {reviewModal.amountUsdt} USDT @ ₹
                  {formatInr(reviewModal.rateInr || liveRate)} = ₹
                  {formatInr(reviewModal.amountInr)}
                </div>
                {reviewModal.note && (
                  <div style={{ fontSize: "0.75rem", marginTop: 2, color: "#047857" }}>
                    {reviewModal.note}
                  </div>
                )}
              </div>
            )}

            <div className="adm-field">
              <label className="adm-label" htmlFor="modal-credit-inr">
                Amount to Credit (INR) — Live Rate ₹{formatInr(liveRate)}/USDT
              </label>
              <div className="adm-input-wrap">
                <span style={{ fontWeight: 700, color: "#475569" }}>₹</span>
                <input
                  id="modal-credit-inr"
                  type="number"
                  min="1"
                  step="0.01"
                  className="adm-input"
                  placeholder="Enter verified INR credit amount"
                  value={creditInrInput}
                  onChange={(e) => setCreditInrInput(e.target.value)}
                  disabled={reviewModal.status !== "pending"}
                />
              </div>
            </div>

            {reviewModal.status === "pending" && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <button
                  type="button"
                  className="adm-act-btn approve"
                  style={{ height: 42, justifyContent: "center", fontSize: "0.85rem" }}
                  disabled={busyDepositId === reviewModal._id}
                  onClick={() =>
                    handleReviewDeposit(reviewModal._id, "completed", creditInrInput)
                  }
                >
                  <FiCheckCircle size={15} />
                  <span>Approve &amp; Credit</span>
                </button>
                <button
                  type="button"
                  className="adm-act-btn reject"
                  style={{ height: 42, justifyContent: "center", fontSize: "0.85rem" }}
                  disabled={busyDepositId === reviewModal._id}
                  onClick={() => handleReviewDeposit(reviewModal._id, "failed")}
                >
                  <FiXCircle size={15} />
                  <span>Reject</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminDashboard;
