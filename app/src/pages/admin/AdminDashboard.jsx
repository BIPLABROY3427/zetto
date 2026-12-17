import { useCallback, useEffect, useState } from "react";
import {
  FiArrowLeft,
  FiArrowRight,
  FiArrowUpRight,
  FiAward,
  FiBell,
  FiCheck,
  FiCheckCircle,
  FiClock,
  FiCopy,
  FiDatabase,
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
  FiTrash2,
  FiTrendingUp,
  FiUnlock,
  FiUsers,
  FiX,
  FiXCircle,
} from "react-icons/fi";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import apiClient, { getApiErrorMessage } from "../../services/apiClient";
import "./Admin.css";
import AdminUserDetailsView from "./AdminUserDetailsView";
import { formatInr, resolveMediaUrl } from "./adminUtils";

const ADMIN_TAB_PATHS = {
  overview: "/admin/dashboard",
  pricing: "/admin/pricing",
  deposits: "/admin/deposits",
  payouts: "/admin/payouts",
  notifications: "/admin/notifications",
  users: "/admin/users",
  history: "/admin/rate-history",
};

const TAB_TITLES = {
  overview: "Executive Overview",
  pricing: "USDT Pricing",
  deposits: "Deposit Queue",
  payouts: "Payout Queue",
  notifications: "Send Notification",
  users: "User Management",
  history: "Rate History",
};

const AdminDashboard = ({ section = "overview" }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { userId: routeUserId } = useParams();

  const activeTab = section;
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [overview, setOverview] = useState(null);
  const [usersList, setUsersList] = useState([]);
  const [userSearch, setUserSearch] = useState("");
  const urlUserFilter = new URLSearchParams(location.search).get("filter");
  const userStatusFilter = ["all", "active", "frozen", "blocked", "deactivated"].includes(
    urlUserFilter
  )
    ? urlUserFilter
    : "all";
  const [depositFilter, setDepositFilter] = useState("all");
  const [depositMethodFilter, setDepositMethodFilter] = useState("all");
  const [depositSearch, setDepositSearch] = useState("");

  const [usdtForm, setUsdtForm] = useState({
    usdtRateInr: "84.50",
    usdtNetworkFee: "1",
    usdtTrc20Address: "THvGzaGmsjJx2P6sP7XtMEoNzvBjMoaHyj",
    merchantUpiId: "zetto.pay@icici",
  });

  const [copiedAddress, setCopiedAddress] = useState(false);
  const [reviewModal, setReviewModal] = useState(null);
  const [creditUsdtInput, setCreditUsdtInput] = useState("");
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
  const [autoFillingPayout, setAutoFillingPayout] = useState(false);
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
  const [userDetailsState, setUserDetailsState] = useState(null);
  const [loadingUserDetails, setLoadingUserDetails] = useState(false);
  const [userDetailTab, setUserDetailTab] = useState("payins");
  const [blockReasonInput, setBlockReasonInput] = useState("");
  const [holdForm, setHoldForm] = useState({ amount: "", reason: "" });
  const [unfreezeInput, setUnfreezeInput] = useState("");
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

  const applyOverviewPayload = useCallback((payload) => {
    if (!payload) return;
    setOverview(payload);
    syncFormWithConfig(payload.config);
    if (Array.isArray(payload.users)) {
      setUsersList(payload.users);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiClient
      .get("/admin/overview")
      .then(({ data }) => {
        if (!active || !data?.data) return;
        applyOverviewPayload(data.data);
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
  }, [applyOverviewPayload]);

  const refreshOverview = async () => {
    setLoading(true);
    setAlert({ type: "", text: "" });
    try {
      const { data } = await apiClient.get("/admin/overview");
      if (data?.data) {
        applyOverviewPayload(data.data);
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

  const userDetails =
    routeUserId && userDetailsState?.user?._id === routeUserId ? userDetailsState : null;

  useEffect(() => {
    if (!routeUserId) return undefined;
    let active = true;

    apiClient
      .get(`/admin/users/${routeUserId}`)
      .then(({ data }) => {
        if (!active || !data?.data) return;
        setUserDetailsState(data.data);
        setBlockReasonInput(data.data.user?.blockReason || "");
        setHoldForm({ amount: "", reason: "" });
        setUnfreezeInput("");
      })
      .catch((err) => {
        if (active) {
          setAlert({
            type: "error",
            text: getApiErrorMessage(err, "Failed to load user details."),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [routeUserId]);

  const handleTabChange = (tab, filterOverride = "") => {
    setMobileMenuOpen(false);
    if (tab === "users" && filterOverride && filterOverride !== "all") {
      navigate(`/admin/users?filter=${encodeURIComponent(filterOverride)}`);
    } else {
      navigate(ADMIN_TAB_PATHS[tab] || "/admin/dashboard");
    }
    if (
      (tab === "users" || tab === "payouts" || tab === "notifications") &&
      usersList.length === 0
    ) {
      loadUsers(userSearch);
    }
  };

  const openUserDetails = (targetUserId) => {
    if (!targetUserId) return;
    setAlert({ type: "", text: "" });
    navigate(`/admin/users/${targetUserId}`);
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
    if (!deposit || deposit.method !== "usdt_trc20") return;
    setReviewModal(deposit);
    setCreditUsdtInput(deposit.amountUsdt > 0 ? String(deposit.amountUsdt) : "");
    setCreditInrInput(deposit.amountInr > 0 ? String(deposit.amountInr) : "");
  };

  const handleReviewDeposit = async (
    depositId,
    nextStatus,
    overrideAmount = null,
    overrideUsdt = null
  ) => {
    setBusyDepositId(depositId);
    setAlert({ type: "", text: "" });
    try {
      const body = { status: nextStatus };
      if (overrideAmount !== null && Number(overrideAmount) > 0) {
        body.amountInr = Number(overrideAmount);
      }
      if (overrideUsdt !== null && Number(overrideUsdt) > 0) {
        body.amountUsdt = Number(overrideUsdt);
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

  const handleDeleteDeposit = async (deposit) => {
    if (!deposit?._id || busyDepositId) return;

    setBusyDepositId(deposit._id);
    setAlert({ type: "", text: "" });
    try {
      const { data } = await apiClient.delete(`/admin/deposits/${deposit._id}`);
      if (reviewModal?._id === deposit._id) {
        setReviewModal(null);
      }
      setOverview((prev) =>
        prev
          ? {
            ...prev,
            deposits: (prev.deposits || []).filter((d) => d._id !== deposit._id),
          }
          : prev
      );
      setAlert({
        type: "success",
        text: data?.message || `Deposit #${deposit.referenceId} deleted.`,
      });
      await refreshOverview();
    } catch (err) {
      setAlert({
        type: "error",
        text: getApiErrorMessage(err, "Failed to delete deposit."),
      });
    } finally {
      setBusyDepositId("");
    }
  };

  const handleAutoFillUserBank = async () => {
    if (!payoutForm.userId || autoFillingPayout) return;
    setAutoFillingPayout(true);
    setAlert({ type: "", text: "" });
    try {
      const { data } = await apiClient.get(`/admin/users/${payoutForm.userId}`);
      const details = data?.data;
      if (!details) return;
      const banks = details.profile?.bankAccounts || [];
      const upis = details.profile?.upiIds || [];
      const primaryBank = banks.find((b) => b.isPrimary) || banks[0];
      const primaryUpi = upis.find((u) => u.isPrimary) || upis[0];

      if (!primaryBank && !primaryUpi) {
        setAlert({
          type: "error",
          text: `${details.user?.name || "User"} has not linked any bank account or UPI ID yet.`,
        });
        return;
      }

      setPayoutForm((p) => ({
        ...p,
        holder: primaryBank?.holderName || details.user?.name || p.holder,
        accountNumber: primaryBank?.accountNumber || "",
        ifsc: primaryBank?.ifsc || "",
        upiId: primaryUpi?.handle || "",
      }));
      setAlert({
        type: "success",
        text: `Loaded linked payout details for ${details.user?.name || "user"}.`,
      });
    } catch (err) {
      setAlert({
        type: "error",
        text: getApiErrorMessage(err, "Failed to load user's linked bank/UPI."),
      });
    } finally {
      setAutoFillingPayout(false);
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
      setPayoutForm((p) => ({
        userId: p.userId,
        amount: "",
        holder: "",
        accountNumber: "",
        ifsc: "",
        upiId: "",
      }));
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

  const handleDeletePayout = async (payout) => {
    if (!payout?._id || busyPayoutId) return;
    setBusyPayoutId(payout._id);
    setAlert({ type: "", text: "" });
    try {
      const { data } = await apiClient.delete(`/admin/payouts/${payout._id}`);
      setOverview((prev) =>
        prev
          ? {
            ...prev,
            payouts: (prev.payouts || []).filter((p) => p._id !== payout._id),
          }
          : prev
      );
      setAlert({
        type: "success",
        text: data?.message || `Payout #${payout.payoutId} deleted.`,
      });
      await refreshOverview();
    } catch (err) {
      setAlert({
        type: "error",
        text: getApiErrorMessage(err, "Failed to delete payout."),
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
        setUserDetailsState(data.data);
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
        setUserDetailsState((prev) =>
          prev && prev.user?._id === targetUserId ? { ...prev, user: data.data } : prev
        );
      }
      if (payload.action === "hold") {
        setHoldForm({ amount: "", reason: "" });
      }
      if (payload.action === "unfreeze") {
        setUnfreezeInput("");
      }
      setAlert({
        type: "success",
        text: data?.message || "User updated successfully.",
      });
      if (
        payload.action === "hold" ||
        payload.action === "unfreeze" ||
        payload.action === "set_balance"
      ) {
        await refreshOverview();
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
  const allDeposits = overview?.deposits || [];
  const adminPayouts = overview?.payouts || [];
  const adminPayins = overview?.payins || [];

  const pendingPayoutBadge = adminPayouts.filter(
    (p) => p.status === "pending" || p.status === "processing"
  ).length;
  const urgentDeposits = allDeposits
    .filter((d) => d.method === "usdt_trc20" && d.status === "pending")
    .slice(0, 4);
  const urgentPayouts = adminPayouts
    .filter((p) => p.status === "pending" || p.status === "processing")
    .slice(0, 4);

  const frozenHoldsFeed = Array.isArray(overview?.frozenHolds) ? overview.frozenHolds : [];
  const activeFrozenList = frozenHoldsFeed.filter((h) => h.status === "active");
  const activeFrozenCount = stats.activeHoldsCount ?? activeFrozenList.length;
  const totalFrozenAmount = Number(stats.totalFrozenAmount ?? 0);
  const totalUsersWalletBalance = usersList.reduce(
    (sum, u) => sum + Number(u.walletBalance || 0),
    0
  );
  const topBalanceUsers = [...usersList]
    .sort((a, b) => Number(b.walletBalance || 0) - Number(a.walletBalance || 0))
    .slice(0, 5);

  const mergedDepositLedger = (() => {
    const seenRefs = new Set();
    const list = allDeposits.map((d) => {
      if (d.referenceId) seenRefs.add(String(d.referenceId));
      if (d.gatewayOrderId) seenRefs.add(String(d.gatewayOrderId));
      return { ...d, _source: "deposit" };
    });

    for (const tx of adminPayins) {
      const ref = String(tx.transactionId || tx.referenceValue || "");
      if (ref && seenRefs.has(ref)) continue;
      list.push({
        _id: tx._id,
        _source: "ledger",
        referenceId: tx.transactionId || tx.referenceValue || String(tx._id).slice(-8),
        gatewayOrderId: tx.type !== "usdt" ? tx.referenceValue || tx.transactionId || "" : "",
        method: tx.type === "usdt" ? "usdt_trc20" : "upi_qr",
        amountInr: Number(tx.amount || 0),
        amountUsdt: Number(tx.amountUsdt || 0),
        rateInr: Number(tx.rateInr || 0),
        bonusInr: 0,
        txHash: tx.type === "usdt" ? tx.referenceValue || "" : "",
        paymentUrl: "",
        receiptUrl: tx.receiptUrl || "",
        status: tx.status || "pending",
        userId: tx.userId,
        createdAt: tx.createdAt,
        note: tx.title || "",
      });
    }

    return list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  })();

  const usdtDepositsCount = mergedDepositLedger.filter(
    (d) => d.method === "usdt_trc20"
  ).length;
  const zettoPayinsCount = mergedDepositLedger.filter((d) => d.method === "upi_qr").length;

  const deposits = mergedDepositLedger.filter((d) => {
    const statusOk = depositFilter === "all" || d.status === depositFilter;
    const methodOk =
      depositMethodFilter === "all" || d.method === depositMethodFilter;
    const q = depositSearch.trim().toLowerCase();
    const searchOk =
      !q ||
      d.referenceId?.toLowerCase().includes(q) ||
      d.gatewayOrderId?.toLowerCase().includes(q) ||
      d.txHash?.toLowerCase().includes(q) ||
      d.paymentUrl?.toLowerCase().includes(q) ||
      d.userId?.email?.toLowerCase().includes(q) ||
      d.userId?.name?.toLowerCase().includes(q);
    return statusOk && methodOk && searchOk;
  });

  const filteredUsers = usersList.filter((u) => {
    if (userStatusFilter === "active") return u.isActive !== false && !u.isBlocked;
    if (userStatusFilter === "blocked") return Boolean(u.isBlocked);
    if (userStatusFilter === "deactivated") return u.isActive === false;
    if (userStatusFilter === "frozen") return Number(u.frozenAmount || 0) > 0;
    return true;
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
                <td colSpan={6} style={{ textAlign: "center", color: "#64748b", padding: 36 }}>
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
                      {po.userId?._id ? (
                        <button
                          type="button"
                          className="adm-link-btn"
                          onClick={() => openUserDetails(po.userId._id)}
                        >
                          {po.userId.name || "App User"}
                        </button>
                      ) : (
                        "App User"
                      )}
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
                    <div className="adm-act-group">
                      {po.status === "pending" || po.status === "processing" ? (
                        <>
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
                        </>
                      ) : (
                        <span style={{ color: "#94a3b8", fontSize: "0.76rem", marginRight: 4 }}>
                          Done
                        </span>
                      )}
                      <button
                        type="button"
                        className="adm-act-btn reject"
                        disabled={busyPayoutId === po._id}
                        onClick={() => handleDeletePayout(po)}
                        title="Delete Payout"
                        aria-label={`Delete payout ${po.payoutId}`}
                      >
                        <FiTrash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );

  const renderUsersCard = (title = "User Management") => {
    const frozenUsersCount = usersList.filter((u) => Number(u.frozenAmount || 0) > 0).length;
    return (
      <section className="adm-panel-card">
        <div className="adm-panel-head" style={{ flexWrap: "wrap", gap: 10 }}>
          <div>
            <h2 className="adm-panel-title">{title}</h2>
            <p className="adm-panel-sub">
              Click any user row to manage Payins, Payouts, Frozen Funds &amp; Freeze/Unfreeze controls ({filteredUsers.length} showing of {usersList.length})
            </p>
          </div>

          <div className="adm-filter-bar">
            <div className="adm-seg-group" role="tablist" aria-label="Filter users">
              {[
                { key: "all", label: "All" },
                { key: "active", label: "Active" },
                {
                  key: "frozen",
                  label: frozenUsersCount > 0 ? `Frozen (${frozenUsersCount})` : "Frozen",
                },
                { key: "blocked", label: "Blocked" },
                { key: "deactivated", label: "Deactivated" },
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  className={`adm-seg-btn ${userStatusFilter === f.key ? "active" : ""}`}
                  onClick={() =>
                    navigate(
                      f.key === "all"
                        ? "/admin/users"
                        : `/admin/users?filter=${encodeURIComponent(f.key)}`,
                      { replace: true }
                    )
                  }
                >
                  {f.label}
                </button>
              ))}
            </div>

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
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: "center", color: "#64748b", padding: 36 }}>
                    No app users match the selected filter.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const isSelf = String(u._id) === String(user?.id);
                  const frozen = Number(u.frozenAmount || 0);
                  const activeHoldsForUser = Array.isArray(u.frozenHolds)
                    ? u.frozenHolds.filter((h) => h.status === "active").length
                    : 0;
                  return (
                    <tr
                      key={u._id}
                      style={{ cursor: "pointer" }}
                      onClick={() => openUserDetails(u._id)}
                    >
                      <td>
                        <div style={{ fontWeight: 600, color: "#4f46e5" }}>{u.name}</div>
                        <div style={{ fontSize: "0.75rem", color: "#64748b" }}>{u.email}</div>
                      </td>
                      <td>{u.phoneNumber || "—"}</td>
                      <td>
                        <span
                          className={`adm-method-pill ${u.role === "admin" ? "usdt" : "qr"}`}
                        >
                          {u.role || "user"}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700 }}>₹{formatInr(u.walletBalance)}</div>
                        {frozen > 0 && (
                          <div style={{ fontSize: "0.72rem", fontWeight: 600, color: "#b45309" }}>
                            Held/Frozen: ₹{formatInr(frozen)}
                            {activeHoldsForUser > 0 && (
                              <span>
                                {" "}
                                ({activeHoldsForUser}{" "}
                                {activeHoldsForUser === 1 ? "hold" : "holds"})
                              </span>
                            )}
                          </div>
                        )}
                        <div style={{ fontSize: "0.72rem", color: "#64748b" }}>
                          In: ₹{formatInr(u.totalReceived || 0)} · Out: ₹
                          {formatInr(u.totalPayouts || 0)}
                        </div>
                      </td>
                      <td style={{ fontSize: "0.78rem", color: "#64748b" }}>
                        {u.createdAt ? new Date(u.createdAt).toLocaleDateString("en-IN") : "—"}
                      </td>
                      <td>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                          <span
                            className={`adm-badge ${u.isActive === false ? "failed" : "completed"
                              }`}
                          >
                            {u.isActive === false ? "Deactivated" : "Active"}
                          </span>
                          {u.payoutAccess === "activated" && (
                            <span className="adm-badge completed">Payout Active</span>
                          )}
                          {u.payoutAccess === "deactivated" && (
                            <span className="adm-badge failed">Payout Off</span>
                          )}
                          {u.isBlocked && <span className="adm-badge failed">Blocked</span>}
                        </div>
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <div className="adm-act-group">
                          <button
                            type="button"
                            className="adm-act-btn view"
                            onClick={() => openUserDetails(u._id)}
                          >
                            <FiEye size={12} />
                            <span>Details</span>
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              className={`adm-act-btn ${u.isActive === false ? "approve" : "reject"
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
                          <button
                            type="button"
                            className={`adm-act-btn ${u.payoutAccess === "activated" ? "reject" : "approve"
                              }`}
                            disabled={busyUserId === u._id}
                            onClick={() =>
                              handleUserAction(u._id, {
                                action:
                                  u.payoutAccess === "activated"
                                    ? "deactivate_payout"
                                    : "activate_payout",
                              })
                            }
                            title="Toggle Payout User ID Activation"
                          >
                            {u.payoutAccess === "activated"
                              ? "Payout Off"
                              : "Activate Payout"}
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
  };

  const renderPayinLedgerCard = (maxRows = null) => {
    const visiblePayins = maxRows ? adminPayins.slice(0, maxRows) : adminPayins;
    return (
      <section className="adm-panel-card">
        <div className="adm-panel-head">
          <div>
            <h2 className="adm-panel-title">App Payin Ledger</h2>
            <p className="adm-panel-sub">
              Recent UPI QR &amp; USDT Payin transactions recorded on Zetto App
            </p>
          </div>
          {maxRows && adminPayins.length > maxRows && (
            <button
              type="button"
              className="adm-link-btn"
              onClick={() => handleTabChange("deposits")}
            >
              <span>View Full Ledger</span>
              <FiArrowRight size={13} />
            </button>
          )}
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
              {visiblePayins.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", color: "#64748b", padding: 36 }}>
                    No payin transactions recorded yet.
                  </td>
                </tr>
              ) : (
                visiblePayins.map((tx) => (
                  <tr key={tx._id}>
                    <td style={{ fontWeight: 700, fontFamily: "monospace" }}>
                      #{tx.transactionId}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>
                        {tx.userId?._id ? (
                          <button
                            type="button"
                            className="adm-link-btn"
                            onClick={() => openUserDetails(tx.userId._id)}
                          >
                            {tx.userId.name || "App User"}
                          </button>
                        ) : (
                          "App User"
                        )}
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                        {tx.userId?.email || ""}
                      </div>
                    </td>
                    <td>
                      <span
                        className={`adm-method-pill ${tx.type === "usdt" ? "usdt" : "qr"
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
  };

  const renderDepositsPanel = (title = "App Payin & Deposit Ledger") => (
    <section className="adm-panel-card">
      <div className="adm-panel-head" style={{ flexWrap: "wrap", gap: 12 }}>
        <div>
          <h2 className="adm-panel-title">{title}</h2>
          <p className="adm-panel-sub">
            Merged USDT TRC20 deposits &amp; created ZettoPay Payin links ({deposits.length} showing of{" "}
            {mergedDepositLedger.length})
          </p>
        </div>

        <div className="adm-filter-bar">
          <div className="adm-seg-group" role="tablist" aria-label="Deposit & Payin Type Tabs">
            {[
              { id: "all", label: `All (${mergedDepositLedger.length})` },
              { id: "usdt_trc20", label: `USDT Deposit (${usdtDepositsCount})` },
              { id: "upi_qr", label: `ZettoPay Payin (${zettoPayinsCount})` },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                className={`adm-seg-btn ${depositMethodFilter === m.id ? "active" : ""}`}
                onClick={() => setDepositMethodFilter(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="adm-seg-group" role="tablist" aria-label="Filter deposit status">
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

          <div className="adm-search-box">
            <FiSearch size={14} color="#64748b" />
            <input
              type="text"
              placeholder="Ref, Order ID, TxID, Link, user..."
              value={depositSearch}
              onChange={(e) => setDepositSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th>Ref / Order &amp; User</th>
              <th>Method</th>
              <th>
                {depositMethodFilter === "usdt_trc20"
                  ? "Transaction ID & Screenshot"
                  : depositMethodFilter === "upi_qr"
                    ? "Created ZettoPay Payin Link & Ref"
                    : "TxID / Payin Link & Screenshot"}
              </th>
              <th>
                {depositMethodFilter === "usdt_trc20"
                  ? "Amount (INR & USDT)"
                  : depositMethodFilter === "upi_qr"
                    ? "Amount & 8% Bonus"
                    : "Amount / USDT"}
              </th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {deposits.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", color: "#64748b", padding: 36 }}>
                  No {depositMethodFilter === "usdt_trc20" ? "USDT deposit" : depositMethodFilter === "upi_qr" ? "ZettoPay payin" : "payin / deposit"} records match the selected filter.
                </td>
              </tr>
            ) : (
              deposits.map((dep) => {
                const isUsdt = dep.method === "usdt_trc20";
                const isDepositRow = dep._source !== "ledger";
                const totalPayinCredit =
                  Number(dep.amountInr || 0) + Number(dep.bonusInr || 0);
                return (
                  <tr key={`${dep._source}-${dep._id}`}>
                    <td>
                      <div style={{ fontWeight: 700, fontFamily: "monospace" }}>
                        #{dep.gatewayOrderId || dep.referenceId}
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                        {dep.userId?._id ? (
                          <button
                            type="button"
                            className="adm-link-btn"
                            onClick={() => openUserDetails(dep.userId._id)}
                          >
                            {dep.userId.name || "App User"}
                          </button>
                        ) : (
                          "App User"
                        )}{" "}
                        · {dep.userId?.email || ""}
                      </div>
                      <div style={{ fontSize: "0.7rem", color: "#94a3b8", marginTop: 2 }}>
                        {dep.createdAt ? new Date(dep.createdAt).toLocaleString("en-IN") : "—"}
                      </div>
                    </td>
                    <td>
                      <span className={`adm-method-pill ${isUsdt ? "usdt" : "qr"}`}>
                        {isUsdt ? "USDT Deposit" : "ZettoPay Payin"}
                      </span>
                    </td>
                    <td style={{ maxWidth: 290 }}>
                      {isUsdt ? (
                        <>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <span
                              style={{
                                fontFamily: "monospace",
                                fontSize: "0.74rem",
                                wordBreak: "break-all",
                                color: "#0f172a",
                              }}
                            >
                              {dep.txHash ? `TxID: ${dep.txHash}` : "TxID: —"}
                            </span>
                            {dep.txHash && (
                              <button
                                type="button"
                                className="adm-link-btn"
                                title="Copy Transaction ID"
                                onClick={() => {
                                  navigator.clipboard?.writeText(dep.txHash);
                                  setAlert({
                                    type: "success",
                                    text: `Copied TxID ${dep.txHash}`,
                                  });
                                }}
                              >
                                <FiCopy size={12} />
                              </button>
                            )}
                          </div>
                          {dep.receiptUrl ? (
                            <div className="adm-receipt-inline">
                              <img
                                src={resolveMediaUrl(dep.receiptUrl)}
                                alt={`USDT Receipt ${dep.referenceId}`}
                                referrerPolicy="no-referrer"
                                className="adm-receipt-thumb"
                                onClick={() => setProofPreviewUrl(dep.receiptUrl)}
                              />
                              <button
                                type="button"
                                className="adm-receipt-btn"
                                onClick={() => setProofPreviewUrl(dep.receiptUrl)}
                              >
                                <FiEye size={12} />
                                <span>View Image</span>
                              </button>
                            </div>
                          ) : (
                            <div style={{ fontSize: "0.72rem", color: "#94a3b8", marginTop: 4 }}>
                              No screenshot image
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          {dep.paymentUrl ? (
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 8,
                                flexWrap: "wrap",
                              }}
                            >
                              <a
                                href={dep.paymentUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="adm-receipt-btn"
                                style={{ textDecoration: "none", marginTop: 0 }}
                              >
                                <FiExternalLink size={12} />
                                <span>Open Payin Link</span>
                              </a>
                              <button
                                type="button"
                                className="adm-link-btn"
                                title="Copy Payin Link"
                                onClick={() => {
                                  navigator.clipboard?.writeText(dep.paymentUrl);
                                  setAlert({
                                    type: "success",
                                    text: "ZettoPay payment link copied.",
                                  });
                                }}
                              >
                                <FiCopy size={12} />
                                <span>Copy Link</span>
                              </button>
                            </div>
                          ) : (
                            <div style={{ fontSize: "0.74rem", color: "#64748b" }}>
                              Order #{dep.gatewayOrderId || dep.referenceId}
                            </div>
                          )}
                          {dep.paymentUrl && (
                            <div
                              style={{
                                fontFamily: "monospace",
                                fontSize: "0.7rem",
                                color: "#64748b",
                                marginTop: 4,
                                wordBreak: "break-all",
                              }}
                            >
                              {dep.paymentUrl}
                            </div>
                          )}
                          {dep.txHash && (
                            <div
                              style={{
                                fontFamily: "monospace",
                                fontSize: "0.72rem",
                                color: "#0f172a",
                                marginTop: 3,
                              }}
                            >
                              Txn: {dep.txHash}
                            </div>
                          )}
                          {dep.receiptUrl && (
                            <div className="adm-receipt-inline">
                              <img
                                src={resolveMediaUrl(dep.receiptUrl)}
                                alt={`Receipt ${dep.referenceId}`}
                                referrerPolicy="no-referrer"
                                className="adm-receipt-thumb"
                                onClick={() => setProofPreviewUrl(dep.receiptUrl)}
                              />
                              <button
                                type="button"
                                className="adm-receipt-btn"
                                onClick={() => setProofPreviewUrl(dep.receiptUrl)}
                              >
                                <FiEye size={12} />
                                <span>View Receipt</span>
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </td>
                    <td style={{ fontWeight: 700 }}>
                      <div>₹{formatInr(dep.amountInr)}</div>
                      {isUsdt ? (
                        <>
                          <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "#0f766e" }}>
                            {Number(dep.amountUsdt) > 0
                              ? `${dep.amountUsdt} USDT transferred`
                              : "USDT pending review"}
                          </div>
                          {Number(dep.rateInr) > 0 && (
                            <div style={{ fontSize: "0.7rem", fontWeight: 500, color: "#64748b" }}>
                              @ ₹{formatInr(dep.rateInr)} / USDT
                            </div>
                          )}
                        </>
                      ) : (
                        Number(dep.bonusInr) > 0 && (
                          <div style={{ fontSize: "0.72rem", fontWeight: 600, color: "#15803d" }}>
                            +₹{formatInr(dep.bonusInr)} bonus · Total ₹
                            {formatInr(totalPayinCredit)}
                          </div>
                        )
                      )}
                    </td>
                    <td>
                      <span className={`adm-badge ${dep.status}`}>{dep.status}</span>
                    </td>
                    <td>
                      <div className="adm-act-group">
                        {isDepositRow ? (
                          <>
                            {isUsdt && dep.status === "pending" ? (
                              <>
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
                                  title="Reject USDT Deposit"
                                >
                                  <FiX size={13} />
                                </button>
                              </>
                            ) : (
                              <span style={{ color: "#94a3b8", fontSize: "0.74rem", marginRight: 4 }}>
                                {!isUsdt && dep.status === "pending" ? "Auto Sync" : "Processed"}
                              </span>
                            )}
                            <button
                              type="button"
                              className="adm-act-btn reject"
                              disabled={busyDepositId === dep._id}
                              onClick={() => handleDeleteDeposit(dep)}
                              title="Delete Deposit"
                              aria-label={`Delete deposit ${dep.referenceId}`}
                            >
                              <FiTrash2 size={13} />
                            </button>
                          </>
                        ) : (
                          <span style={{ color: "#94a3b8", fontSize: "0.74rem" }}>Ledger</span>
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

  return (
    <div className="adm-layout">
      <div
        className={`adm-sidebar-overlay ${mobileMenuOpen ? "visible" : ""}`}
        onClick={() => setMobileMenuOpen(false)}
      />

      <aside
        className={`adm-sidebar ${sidebarCollapsed ? "collapsed" : ""} ${mobileMenuOpen ? "mobile-open" : ""
          }`}
      >
        <div className="adm-sidebar-brand">
          <div className="adm-sidebar-logo">
            <img src="/fanicon.png" alt="Zetto" />
            {!sidebarCollapsed && (
              <div>
                <div className="adm-sidebar-brand-title">Zetto App</div>
                <div className="adm-sidebar-brand-tag">Admin Console</div>
              </div>
            )}
          </div>
        </div>

        <nav className="adm-nav-list" aria-label="Admin navigation">
          {!sidebarCollapsed && <div className="adm-nav-section-label">Operations</div>}
          {[
            { key: "overview", label: "Overview", icon: <FiTrendingUp size={17} />, tone: "indigo" },
            { key: "pricing", label: "USDT Pricing", icon: <FiSliders size={17} />, tone: "purple" },
            {
              key: "deposits",
              label: "Payin & Deposits",
              icon: <FiDollarSign size={17} />,
              tone: "emerald",
              badge: pendingTotal > 0 ? pendingTotal : null,
            },
            {
              key: "payouts",
              label: "Payout Queue",
              icon: <FiArrowUpRight size={17} />,
              tone: "amber",
              badge: pendingPayoutBadge > 0 ? pendingPayoutBadge : null,
            },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              title={item.label}
              className={`adm-nav-btn ${activeTab === item.key ? "active" : ""}`}
              onClick={() => handleTabChange(item.key)}
            >
              <span className="adm-nav-btn-inner">
                <span className={`adm-nav-ico ${item.tone}`} style={{ display: "inline-flex" }}>
                  {item.icon}
                </span>
                {!sidebarCollapsed && <span>{item.label}</span>}
              </span>
              {!sidebarCollapsed && item.badge && (
                <span className="adm-nav-pill">{item.badge}</span>
              )}
            </button>
          ))}

          {!sidebarCollapsed && <div className="adm-nav-section-label">Users &amp; Comms</div>}
          {[
            {
              key: "users",
              label: "User Management",
              icon: <FiUsers size={17} />,
              tone: "sky",
              badge: activeFrozenCount,
            },
            { key: "notifications", label: "Send Notification", icon: <FiBell size={17} />, tone: "cyan" },
            { key: "history", label: "Rate History", icon: <FiClock size={17} />, tone: "violet" },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              title={item.label}
              className={`adm-nav-btn ${activeTab === item.key ? "active" : ""}`}
              onClick={() => handleTabChange(item.key)}
            >
              <span className="adm-nav-btn-inner">
                <span className={`adm-nav-ico ${item.tone}`} style={{ display: "inline-flex" }}>
                  {item.icon}
                </span>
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
              <span className="adm-nav-ico emerald" style={{ display: "inline-flex" }}>
                <FiArrowUpRight size={17} />
              </span>
              {!sidebarCollapsed && <span>Open Wallet App</span>}
            </span>
          </Link>
          <button
            type="button"
            className="adm-nav-btn"
            style={{ color: "#fda4af" }}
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
                {routeUserId
                  ? `App Users / ${userDetails?.user?.name || "User Details"}`
                  : TAB_TITLES[activeTab] || "Overview"}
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
              <h1 className="adm-page-title">
                {routeUserId
                  ? userDetails?.user?.name || "App User Account"
                  : TAB_TITLES[activeTab] || "Zetto App Control Center"}
              </h1>
              <p className="adm-page-sub">
                Live USDT/INR rate control, payin/payout verification, user moderation &amp; frozen balance controls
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

          {!routeUserId && (
            <section className="adm-stats-grid" aria-label="App Metrics">
              <div
                className="adm-stat-card"
                style={{ cursor: "pointer" }}
                onClick={() => handleTabChange("pricing")}
              >
                <div className="adm-stat-head">
                  <span className="adm-stat-icon purple">
                    <FiTrendingUp size={18} />
                  </span>
                  <span className="adm-stat-tag">LIVE RATE</span>
                </div>
                <div className="adm-stat-label">Current USDT Price</div>
                <div className="adm-stat-val purple">₹{formatInr(liveRate)}</div>
                <div className="adm-stat-sub">
                  Network Fee: {liveConfig.usdtNetworkFee ?? 1} USDT
                </div>
              </div>

              <div
                className="adm-stat-card"
                style={{ cursor: "pointer" }}
                onClick={() =>
                  handleTabChange(pendingTotal > 0 ? "deposits" : "payouts")
                }
              >
                <div className="adm-stat-head">
                  <span className="adm-stat-icon amber">
                    <FiClock size={18} />
                  </span>
                  <span className="adm-stat-tag">QUEUE</span>
                </div>
                <div className="adm-stat-label">Pending Queue</div>
                <div className="adm-stat-val amber">
                  {pendingTotal + (stats.pendingPayoutCount ?? pendingPayoutBadge)}
                </div>
                <div className="adm-stat-sub">
                  {pendingTotal} Deposits ·{" "}
                  {stats.pendingPayoutCount ?? pendingPayoutBadge} Payouts
                </div>
              </div>

              <div
                className="adm-stat-card"
                style={{ cursor: "pointer" }}
                onClick={() => handleTabChange("deposits")}
              >
                <div className="adm-stat-head">
                  <span className="adm-stat-icon green">
                    <FiDollarSign size={18} />
                  </span>
                  <span className="adm-stat-tag">SETTLED</span>
                </div>
                <div className="adm-stat-label">Settled Payin Volume</div>
                <div className="adm-stat-val green">
                  ₹{formatInr((stats.completedUsdtInr || 0) + (stats.completedQrInr || 0))}
                </div>
                <div className="adm-stat-sub">
                  Payouts: ₹{formatInr(stats.completedPayoutInr || 0)}
                </div>
              </div>

              <div
                className="adm-stat-card"
                style={{ cursor: "pointer" }}
                onClick={() => handleTabChange("users")}
              >
                <div className="adm-stat-head">
                  <span className="adm-stat-icon blue">
                    <FiUsers size={18} />
                  </span>
                  <span className="adm-stat-tag">USERS</span>
                </div>
                <div className="adm-stat-label">Total App Users</div>
                <div className="adm-stat-val blue">{stats.totalUsers || 0}</div>
                <div className="adm-stat-sub">Isolated AppUser accounts</div>
              </div>

              <div
                className="adm-stat-card"
                style={{ cursor: "pointer" }}
                onClick={() =>
                  handleTabChange("users", activeFrozenCount > 0 ? "frozen" : "all")
                }
              >
                <div className="adm-stat-head">
                  <span className="adm-stat-icon rose">
                    <FiDatabase size={18} />
                  </span>
                  <span className="adm-stat-tag">WALLETS</span>
                </div>
                <div className="adm-stat-label">Total Users Balance</div>
                <div className="adm-stat-val rose">
                  ₹{formatInr(totalUsersWalletBalance)}
                </div>
                <div className="adm-stat-sub">
                  {activeFrozenCount > 0
                    ? `Frozen: ₹${formatInr(totalFrozenAmount)} (${activeFrozenCount})`
                    : "Across all wallets"}
                </div>
              </div>
            </section>
          )}

          {activeTab === "overview" && !routeUserId && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <section className="adm-sa-toolbar-card">
                <div>
                  <h2 style={{ margin: 0, fontSize: "1.02rem", fontWeight: 700, color: "#1b2559" }}>
                    {pendingTotal + (stats.pendingPayoutCount ?? pendingPayoutBadge) > 0
                      ? `${pendingTotal} Payins & ${stats.pendingPayoutCount ?? pendingPayoutBadge
                      } Payouts awaiting action`
                      : "All Payin & Payout queues are clear"}
                  </h2>
                  <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "#64748b" }}>
                    {stats.totalUsers || 0} AppUsers ·{" "}
                    {activeFrozenCount > 0
                      ? `₹${formatInr(totalFrozenAmount)} frozen across ${activeFrozenCount} holds`
                      : "Zero frozen balance holds"}
                  </p>
                </div>

                <div className="adm-quick-actions">
                  <button
                    type="button"
                    className="adm-quick-btn primary"
                    onClick={() => handleTabChange("payouts")}
                  >
                    <FiArrowUpRight size={14} />
                    <span>+ Assign Payout</span>
                  </button>
                  <button
                    type="button"
                    className="adm-quick-btn"
                    onClick={() => handleTabChange("deposits")}
                  >
                    <FiDollarSign size={14} />
                    <span>Review Deposits</span>
                  </button>
                  <button
                    type="button"
                    className="adm-quick-btn"
                    onClick={() => handleTabChange("users")}
                  >
                    <FiUsers size={14} />
                    <span>Manage Users</span>
                  </button>
                  <button
                    type="button"
                    className="adm-quick-btn"
                    onClick={() => handleTabChange("users", "frozen")}
                  >
                    <FiLock size={14} />
                    <span>Frozen Users ({activeFrozenCount})</span>
                  </button>
                  <button
                    type="button"
                    className="adm-quick-btn"
                    onClick={() => handleTabChange("notifications")}
                  >
                    <FiBell size={14} />
                    <span>Send Alert</span>
                  </button>
                </div>
              </section>

              <div className="adm-sa-grid">
                <section className="adm-panel-card">
                  <div className="adm-panel-head">
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span className="adm-stat-icon amber" style={{ width: 32, height: 32, borderRadius: 8 }}>
                        <FiAward size={16} />
                      </span>
                      <div>
                        <h2 className="adm-panel-title">Top App Users</h2>
                        <p className="adm-panel-sub">Highest wallet balances</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="adm-link-btn"
                      onClick={() => handleTabChange("users")}
                    >
                      All Users <FiArrowRight size={12} />
                    </button>
                  </div>

                  {topBalanceUsers.length === 0 ? (
                    <div style={{ textAlign: "center", padding: "24px 12px", color: "#64748b", fontSize: "0.84rem" }}>
                      No AppUsers found yet.
                    </div>
                  ) : (
                    <div>
                      {topBalanceUsers.map((u, idx) => (
                        <div
                          key={u._id}
                          className="adm-lb-row"
                          onClick={() => openUserDetails(u._id)}
                        >
                          <div className={`adm-lb-rank ${idx < 3 ? "top" : ""}`}>
                            #{idx + 1}
                          </div>
                          <div className="adm-lb-info">
                            <p className="adm-lb-name">{u.name || "App User"}</p>
                            <span className="adm-lb-sub">{u.email}</span>
                          </div>
                          <div className="adm-lb-vol">
                            ₹{formatInr(u.walletBalance)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="adm-panel-card">
                  <div className="adm-panel-head">
                    <div>
                      <h2 className="adm-panel-title">Action Required &amp; Risk Queue</h2>
                      <p className="adm-panel-sub">
                        Urgent pending deposits, payout proofs &amp; active frozen holds
                      </p>
                    </div>
                    <div style={{ display: "flex", gap: 10 }}>
                      <button
                        type="button"
                        className="adm-link-btn"
                        onClick={() => handleTabChange("deposits")}
                      >
                        Deposits <FiArrowRight size={12} />
                      </button>
                      <button
                        type="button"
                        className="adm-link-btn"
                        onClick={() => handleTabChange("payouts")}
                      >
                        Payouts <FiArrowRight size={12} />
                      </button>
                      <button
                        type="button"
                        className="adm-link-btn"
                        onClick={() => handleTabChange("users", "frozen")}
                      >
                        Frozen <FiArrowRight size={12} />
                      </button>
                    </div>
                  </div>

                  {urgentDeposits.length === 0 &&
                    urgentPayouts.length === 0 &&
                    activeFrozenList.length === 0 ? (
                    <div
                      style={{
                        textAlign: "center",
                        padding: "28px 16px",
                        color: "#64748b",
                        fontSize: "0.84rem",
                        background: "#f8fafc",
                        borderRadius: 12,
                      }}
                    >
                      No pending deposits, payout proofs, or active frozen holds.
                    </div>
                  ) : (
                    <div className="adm-feed-list">
                      {urgentDeposits.map((dep) => (
                        <div key={dep._id} className="adm-feed-item">
                          <div className="adm-feed-meta">
                            <div className="adm-feed-title">
                              <span
                                className={`adm-method-pill ${dep.method === "usdt_trc20" ? "usdt" : "qr"
                                  }`}
                              >
                                {dep.method === "usdt_trc20" ? "USDT" : "QR"}
                              </span>
                              <span>#{dep.referenceId}</span>
                              <span>· ₹{formatInr(dep.amountInr)}</span>
                            </div>
                            <div className="adm-feed-sub">
                              {dep.userId?.name || "App User"} ·{" "}
                              {dep.txHash ? `TxID ${dep.txHash.slice(0, 14)}...` : "Awaiting sync"}
                            </div>
                          </div>
                          <div className="adm-act-group">
                            <button
                              type="button"
                              className="adm-act-btn approve"
                              disabled={busyDepositId === dep._id}
                              onClick={() => openReviewModal(dep)}
                            >
                              <FiCheck size={12} />
                              <span>Review</span>
                            </button>
                          </div>
                        </div>
                      ))}

                      {urgentPayouts.map((po) => (
                        <div key={po._id} className="adm-feed-item">
                          <div className="adm-feed-meta">
                            <div className="adm-feed-title">
                              <span className="adm-badge pending">{po.status}</span>
                              <span>Payout #{po.payoutId}</span>
                              <span>· ₹{formatInr(po.amount)}</span>
                            </div>
                            <div className="adm-feed-sub">
                              {po.holder} · UTR: {po.utr || "Waiting proof"}
                            </div>
                          </div>
                          <div className="adm-act-group">
                            {po.screenshotUrl && (
                              <button
                                type="button"
                                className="adm-act-btn view"
                                onClick={() => setProofPreviewUrl(po.screenshotUrl)}
                                title="View Proof"
                              >
                                <FiEye size={12} />
                              </button>
                            )}
                            <button
                              type="button"
                              className="adm-act-btn approve"
                              disabled={busyPayoutId === po._id}
                              onClick={() => handleReviewPayout(po._id, "completed")}
                            >
                              <FiCheck size={12} />
                              <span>Settle</span>
                            </button>
                          </div>
                        </div>
                      ))}

                      {activeFrozenList.slice(0, 3).map((item) => (
                        <div key={`${item.userId}-${item.holdId}`} className="adm-hold-item">
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 700, fontSize: "0.84rem", color: "#92400e" }}>
                              ₹{formatInr(item.amount)} frozen · {item.userName}
                            </div>
                            <div style={{ fontSize: "0.74rem", color: "#b45309" }}>
                              {item.reason}
                            </div>
                          </div>
                          <div className="adm-act-group">
                            <button
                              type="button"
                              className="adm-act-btn approve"
                              disabled={busyHoldId === item.holdId || busyUserId === item.userId}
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
                              <FiUnlock size={12} />
                              <span>
                                {busyHoldId === item.holdId ? "..." : "Unfreeze"}
                              </span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>

              {renderPayinLedgerCard(6)}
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
            renderDepositsPanel("App Payin & Deposit Ledger")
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
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        marginBottom: 6,
                      }}
                    >
                      <label className="adm-label" htmlFor="pay-user" style={{ marginBottom: 0 }}>
                        Select App User
                      </label>
                      {payoutForm.userId && (
                        <button
                          type="button"
                          className="adm-link-btn"
                          onClick={handleAutoFillUserBank}
                          disabled={autoFillingPayout}
                        >
                          {autoFillingPayout
                            ? "Loading..."
                            : "Auto-fill Linked Bank/UPI"}
                        </button>
                      )}
                    </div>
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
                    <div
                      className="adm-input-wrap"
                      style={{ height: "auto", alignItems: "flex-start", padding: "10px 12px" }}
                    >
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
                              <div style={{ fontSize: "0.74rem", color: "#64748b" }}>
                                {n.userId?.email || ""}
                              </div>
                            </td>
                            <td>
                              <span
                                className={`adm-method-pill ${n.type === "usdt" ? "usdt" : "qr"
                                  }`}
                              >
                                {n.type}
                              </span>
                            </td>
                            <td>
                              <span
                                className={`adm-badge ${n.unread ? "pending" : "completed"}`}
                              >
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

          {activeTab === "users" && !routeUserId && renderUsersCard("User Management")}

          {routeUserId && !userDetails && (
            <section className="adm-panel-card" style={{ textAlign: "center", padding: 36 }}>
              <p style={{ color: "#64748b", marginBottom: 14 }}>
                Loading user account details...
              </p>
              <button
                type="button"
                className="adm-btn-secondary"
                onClick={() => navigate("/admin/users")}
              >
                <FiArrowLeft size={14} />
                <span>Back to Users</span>
              </button>
            </section>
          )}

          {routeUserId && userDetails && (
            <AdminUserDetailsView
              key={routeUserId}
              userDetails={userDetails}
              currentAdminId={user?.id}
              loadingUserDetails={loadingUserDetails}
              userDetailTab={userDetailTab}
              setUserDetailTab={setUserDetailTab}
              blockReasonInput={blockReasonInput}
              setBlockReasonInput={setBlockReasonInput}
              holdForm={holdForm}
              setHoldForm={setHoldForm}
              unfreezeInput={unfreezeInput}
              setUnfreezeInput={setUnfreezeInput}
              busyUserId={busyUserId}
              busyHoldId={busyHoldId}
              onBack={() => navigate("/admin/users")}
              onRefreshUser={loadUserDetails}
              onUserAction={handleUserAction}
              onPreviewProof={setProofPreviewUrl}
            />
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
                <h3 className="adm-panel-title">Transaction Screenshot</h3>
                <p className="adm-panel-sub">Uploaded transfer / deposit receipt image</p>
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
              alt="Uploaded transfer receipt"
              referrerPolicy="no-referrer"
              className="adm-modal-img"
            />
            <div style={{ textAlign: "right", marginTop: -6 }}>
              <a
                href={resolveMediaUrl(proofPreviewUrl)}
                target="_blank"
                rel="noreferrer"
                className="adm-link-btn"
              >
                <span>Open full image</span>
                <FiExternalLink size={12} />
              </a>
            </div>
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

            {reviewModal.receiptUrl ? (
              <div>
                <img
                  src={resolveMediaUrl(reviewModal.receiptUrl)}
                  alt="USDT deposit screenshot"
                  referrerPolicy="no-referrer"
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
            ) : (
              <div
                style={{
                  background: "#f8fafc",
                  border: "1px dashed #cbd5e1",
                  borderRadius: 10,
                  padding: "12px 14px",
                  marginBottom: 14,
                  fontSize: "0.78rem",
                  color: "#64748b",
                  textAlign: "center",
                }}
              >
                No screenshot image uploaded for this deposit.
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

            {reviewModal.method === "usdt_trc20" && (
              <div className="adm-field">
                <label className="adm-label" htmlFor="modal-credit-usdt">
                  USDT Quantity (Auto-calculates INR @ ₹
                  {formatInr(reviewModal.rateInr || liveRate)}/USDT)
                </label>
                <div className="adm-input-wrap">
                  <span style={{ fontWeight: 700, color: "#0f766e" }}>₮</span>
                  <input
                    id="modal-credit-usdt"
                    type="number"
                    min="0"
                    step="0.01"
                    className="adm-input"
                    placeholder="Enter USDT amount from screenshot"
                    value={creditUsdtInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCreditUsdtInput(val);
                      const num = Number(val);
                      const effectiveRate = Number(reviewModal.rateInr || liveRate || 84.5);
                      if (Number.isFinite(num) && num > 0) {
                        setCreditInrInput((num * effectiveRate).toFixed(2));
                      }
                    }}
                    disabled={reviewModal.status !== "pending"}
                  />
                </div>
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
                    handleReviewDeposit(
                      reviewModal._id,
                      "completed",
                      creditInrInput,
                      creditUsdtInput
                    )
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
