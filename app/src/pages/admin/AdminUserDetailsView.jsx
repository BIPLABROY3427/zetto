import { useRef, useState } from "react";
import {
  FiArrowLeft,
  FiCheckCircle,
  FiEdit2,
  FiEye,
  FiLock,
  FiRefreshCw,
  FiUnlock,
  FiXCircle,
} from "react-icons/fi";
import { formatInr } from "./adminUtils";

const AdminUserDetailsView = ({
  userDetails,
  currentAdminId,
  loadingUserDetails,
  userDetailTab,
  setUserDetailTab,
  blockReasonInput,
  setBlockReasonInput,
  holdForm,
  setHoldForm,
  unfreezeInput,
  setUnfreezeInput,
  busyUserId,
  busyHoldId,
  onBack,
  onRefreshUser,
  onUserAction,
  onPreviewProof,
}) => {
  const targetUser = userDetails?.user;
  const walletBalance = Number(targetUser?.walletBalance || 0);
  const [balanceMode, setBalanceMode] = useState("set");
  const [balanceAmountInput, setBalanceAmountInput] = useState(() =>
    String(walletBalance)
  );
  const [balanceReasonInput, setBalanceReasonInput] = useState("");
  const balanceInputRef = useRef(null);

  if (!targetUser) return null;

  const isSelf = String(targetUser._id) === String(currentAdminId);
  const frozenAmount = Number(targetUser.frozenAmount || 0);
  const availableBalance = Math.max(0, walletBalance - frozenAmount);
  const payoutAccess = targetUser.payoutAccess || "auto";
  const isPayoutActiveEffective =
    payoutAccess === "activated"
      ? true
      : payoutAccess === "deactivated"
        ? false
        : availableBalance >= 10000;
  const holds = Array.isArray(targetUser.frozenHolds) ? targetUser.frozenHolds : [];
  const activeHolds = holds.filter((h) => h.status === "active");

  const parsedBalanceAmount = Number(balanceAmountInput);
  const hasValidBalanceInput =
    balanceAmountInput !== "" && Number.isFinite(parsedBalanceAmount);
  const previewNextBalance = (() => {
    if (!hasValidBalanceInput) return walletBalance;
    if (balanceMode === "add") return Math.max(0, walletBalance + parsedBalanceAmount);
    if (balanceMode === "deduct") return Math.max(0, walletBalance - parsedBalanceAmount);
    return Math.max(0, parsedBalanceAmount);
  })();

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <section className="adm-panel-card">
        <div className="adm-panel-head" style={{ flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <button type="button" className="adm-btn-secondary" onClick={onBack}>
              <FiArrowLeft size={14} />
              <span>Back to Users</span>
            </button>
            <div>
              <h2
                className="adm-panel-title"
                style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}
              >
                <span>{targetUser.name}</span>
                <span
                  className={`adm-badge ${targetUser.isActive === false ? "failed" : "completed"
                    }`}
                >
                  {targetUser.isActive === false ? "Account Deactivated" : "Account Active"}
                </span>
                <span
                  className={`adm-badge ${isPayoutActiveEffective ? "completed" : "pending"
                    }`}
                >
                  {payoutAccess === "activated"
                    ? "Payout ID Active (Admin)"
                    : payoutAccess === "deactivated"
                      ? "Payout ID Deactivated"
                      : availableBalance >= 10000
                        ? "Payout ID Active (≥₹10k)"
                        : "Payout ID Locked (<₹10k)"}
                </span>
                {targetUser.isBlocked && <span className="adm-badge failed">Blocked</span>}
              </h2>
              <p className="adm-panel-sub">
                {targetUser.email} · {targetUser.phoneNumber || "No Mobile"} · Joined{" "}
                {targetUser.createdAt
                  ? new Date(targetUser.createdAt).toLocaleDateString("en-IN")
                  : "—"}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="adm-btn-secondary"
            disabled={loadingUserDetails}
            onClick={() => onRefreshUser(targetUser._id)}
          >
            <FiRefreshCw size={14} />
            <span>{loadingUserDetails ? "Refreshing..." : "Refresh User"}</span>
          </button>
        </div>

        {targetUser.isBlocked && targetUser.blockReason && (
          <div className="adm-alert error" style={{ marginBottom: 14 }}>
            <span>
              <strong>Block Reason:</strong> {targetUser.blockReason}
            </span>
          </div>
        )}

        <div className="adm-stats-grid" style={{ marginBottom: 18 }}>
          <div className="adm-stat-card">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <div className="adm-stat-label">Total Wallet Balance</div>
              <button
                type="button"
                className="adm-link-btn"
                style={{ fontSize: "0.74rem" }}
                onClick={() => {
                  setBalanceMode("set");
                  setBalanceAmountInput(String(walletBalance));
                  balanceInputRef.current?.focus();
                }}
              >
                <FiEdit2 size={12} />
                <span>Edit</span>
              </button>
            </div>
            <div className="adm-stat-val">₹{formatInr(walletBalance)}</div>
            <div className="adm-stat-sub">
              Payin Total: ₹{formatInr(targetUser.totalReceived || 0)}
            </div>
          </div>

          <div className="adm-stat-card">
            <div className="adm-stat-label">Available Balance</div>
            <div className="adm-stat-val" style={{ color: "#15803d" }}>
              ₹{formatInr(availableBalance)}
            </div>
            <div className="adm-stat-sub">
              Payout Total: ₹{formatInr(targetUser.totalPayouts || 0)}
            </div>
          </div>

          <div className="adm-stat-card">
            <div className="adm-stat-label">Frozen / Hold Balance</div>
            <div className="adm-stat-val" style={{ color: "#b45309" }}>
              ₹{formatInr(frozenAmount)}
            </div>
            <div className="adm-stat-sub">
              {targetUser.holdReason || "No active balance hold"}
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

        <div className="adm-overview-grid">
          <div className="adm-subbox">
            <h3 className="adm-panel-title" style={{ fontSize: "0.95rem", marginBottom: 10 }}>
              Account Activation &amp; Block Controls
            </h3>

            <div style={{ marginBottom: 12 }}>
              <div
                style={{
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  color: "#475569",
                  marginBottom: 6,
                }}
              >
                Login Account Status:{" "}
                <span style={{ color: targetUser.isActive === false ? "#b91c1c" : "#15803d" }}>
                  {targetUser.isActive === false ? "Deactivated" : "Active"}
                </span>
                {isSelf && " (Your current admin session)"}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                <button
                  type="button"
                  className="adm-act-btn approve"
                  disabled={
                    busyUserId === targetUser._id || targetUser.isActive !== false
                  }
                  onClick={() => onUserAction(targetUser._id, { action: "activate" })}
                >
                  <FiCheckCircle size={13} />
                  <span>Activate Account</span>
                </button>
                <button
                  type="button"
                  className="adm-act-btn reject"
                  disabled={
                    busyUserId === targetUser._id || isSelf || targetUser.isActive === false
                  }
                  onClick={() => onUserAction(targetUser._id, { action: "deactivate" })}
                >
                  <FiXCircle size={13} />
                  <span>Deactivate Account</span>
                </button>
                {targetUser.isBlocked && (
                  <button
                    type="button"
                    className="adm-act-btn approve"
                    disabled={busyUserId === targetUser._id}
                    onClick={() => onUserAction(targetUser._id, { action: "unblock" })}
                  >
                    <FiUnlock size={13} />
                    <span>Unblock User</span>
                  </button>
                )}
              </div>
            </div>

            <div
              style={{
                marginBottom: 12,
                paddingTop: 10,
                borderTop: "1px dashed #cbd5e1",
              }}
            >
              <div
                style={{
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  color: "#475569",
                  marginBottom: 6,
                }}
              >
                Payout User ID Activation (₹10,000 Gate):{" "}
                <span style={{ color: isPayoutActiveEffective ? "#15803d" : "#b45309" }}>
                  {payoutAccess === "activated"
                    ? "Active (Admin Override — works below ₹10k)"
                    : payoutAccess === "deactivated"
                      ? "Deactivated (Admin Locked)"
                      : availableBalance >= 10000
                        ? "Auto Active (Available ≥ ₹10,000)"
                        : "Auto Locked (Available < ₹10,000)"}
                </span>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                <button
                  type="button"
                  className="adm-act-btn approve"
                  disabled={
                    busyUserId === targetUser._id || payoutAccess === "activated"
                  }
                  onClick={() => onUserAction(targetUser._id, { action: "activate_payout" })}
                >
                  <FiCheckCircle size={13} />
                  <span>Activate Payout ID</span>
                </button>
                <button
                  type="button"
                  className="adm-act-btn reject"
                  disabled={
                    busyUserId === targetUser._id || payoutAccess === "deactivated"
                  }
                  onClick={() => onUserAction(targetUser._id, { action: "deactivate_payout" })}
                >
                  <FiXCircle size={13} />
                  <span>Deactivate Payout ID</span>
                </button>
                {payoutAccess !== "auto" && (
                  <button
                    type="button"
                    className="adm-btn-secondary"
                    style={{ height: 32, padding: "0 10px", fontSize: "0.76rem" }}
                    disabled={busyUserId === targetUser._id}
                    onClick={() => onUserAction(targetUser._id, { action: "auto_payout" })}
                  >
                    <span>Reset to ₹10k Auto</span>
                  </button>
                )}
              </div>
            </div>

            {!targetUser.isBlocked && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onUserAction(targetUser._id, {
                    action: "block",
                    reason: blockReasonInput.trim() || "Blocked by App Admin",
                  });
                }}
                style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
              >
                <input
                  type="text"
                  className="adm-inline-input"
                  style={{ flex: 1, minWidth: 180 }}
                  placeholder="Block reason (optional)"
                  value={blockReasonInput}
                  onChange={(e) => setBlockReasonInput(e.target.value)}
                />
                <button
                  type="submit"
                  className="adm-act-btn reject"
                  disabled={busyUserId === targetUser._id || isSelf}
                >
                  <FiXCircle size={13} />
                  <span>Block User</span>
                </button>
              </form>
            )}

            <div
              style={{
                marginTop: 14,
                paddingTop: 12,
                borderTop: "1px dashed #cbd5e1",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  flexWrap: "wrap",
                  marginBottom: 8,
                }}
              >
                <h4
                  className="adm-panel-title"
                  style={{
                    fontSize: "0.9rem",
                    margin: 0,
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <FiEdit2 size={13} color="#2563eb" />
                  <span>Edit Wallet Balance</span>
                </h4>
                <div className="adm-seg-group" role="tablist" aria-label="Balance edit mode">
                  {[
                    { key: "set", label: "Set Exact" },
                    { key: "add", label: "+ Add" },
                    { key: "deduct", label: "- Deduct" },
                  ].map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      className={`adm-seg-btn ${balanceMode === m.key ? "active" : ""}`}
                      onClick={() => {
                        setBalanceMode(m.key);
                        setBalanceAmountInput(m.key === "set" ? String(walletBalance) : "");
                      }}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await onUserAction(targetUser._id, {
                    action: "set_balance",
                    mode: balanceMode,
                    amount: Number(balanceAmountInput),
                    reason: balanceReasonInput.trim(),
                  });
                  setBalanceReasonInput("");
                }}
                style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}
              >
                <input
                  ref={balanceInputRef}
                  type="number"
                  min={balanceMode === "set" ? "0" : "0.01"}
                  step="0.01"
                  className="adm-inline-input"
                  style={{ width: 145 }}
                  placeholder={
                    balanceMode === "set"
                      ? "New Balance (₹)"
                      : balanceMode === "add"
                        ? "Add ₹ Amount"
                        : "Deduct ₹ Amount"
                  }
                  value={balanceAmountInput}
                  onChange={(e) => setBalanceAmountInput(e.target.value)}
                  required
                />
                <input
                  type="text"
                  className="adm-inline-input"
                  style={{ flex: 1, minWidth: 165 }}
                  placeholder="Reason / note (optional)"
                  value={balanceReasonInput}
                  onChange={(e) => setBalanceReasonInput(e.target.value)}
                />
                <button
                  type="submit"
                  className="adm-act-btn approve"
                  disabled={busyUserId === targetUser._id}
                >
                  <FiCheckCircle size={13} />
                  <span>
                    {busyUserId === targetUser._id ? "Saving..." : "Save Balance"}
                  </span>
                </button>
              </form>

              <div style={{ fontSize: "0.74rem", color: "#64748b", marginTop: 6 }}>
                Current: <strong>₹{formatInr(walletBalance)}</strong> → New:{" "}
                <strong style={{ color: "#0f172a" }}>₹{formatInr(previewNextBalance)}</strong>
                {frozenAmount > 0 && ` (Min ₹${formatInr(frozenAmount)} due to frozen funds)`}
              </div>
            </div>
          </div>

          <div className="adm-subbox">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
                marginBottom: 10,
              }}
            >
              <div>
                <h3
                  className="adm-panel-title"
                  style={{ fontSize: "0.95rem", margin: 0, display: "flex", alignItems: "center", gap: 6 }}
                >
                  <FiLock size={14} color="#b45309" />
                  <span>Frozen Funds (₹{formatInr(frozenAmount)})</span>
                </h3>
                <div style={{ fontSize: "0.74rem", color: "#64748b", marginTop: 2 }}>
                  Available to spend/payout: ₹{formatInr(availableBalance)} · {activeHolds.length} active{" "}
                  {activeHolds.length === 1 ? "hold" : "holds"}
                </div>
              </div>
              {frozenAmount > 0 && (
                <span className="adm-badge pending">
                  {activeHolds.length} Active / {holds.length} Total
                </span>
              )}
            </div>

            {holds.length > 0 ? (
              <div
                className="adm-table-wrap"
                style={{
                  marginBottom: 12,
                  border: "1px solid #e2e8f0",
                  borderRadius: 10,
                  background: "#fff",
                }}
              >
                <table className="adm-table" style={{ fontSize: "0.8rem" }}>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Reason</th>
                      <th>Amount (₹)</th>
                      <th>Status</th>
                      <th style={{ textAlign: "right" }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...holds]
                      .sort((a, b) => {
                        if (a.status === "active" && b.status !== "active") return -1;
                        if (a.status !== "active" && b.status === "active") return 1;
                        return new Date(b.heldAt || 0) - new Date(a.heldAt || 0);
                      })
                      .map((h) => (
                        <tr key={h._id}>
                          <td style={{ whiteSpace: "nowrap", color: "#64748b", fontSize: "0.74rem" }}>
                            {h.heldAt ? new Date(h.heldAt).toLocaleString("en-IN") : "—"}
                          </td>
                          <td>
                            <div style={{ fontWeight: 600, color: "#0f172a" }}>{h.reason}</div>
                            {h.status === "unfrozen" && h.unfreezeNote && (
                              <div style={{ fontSize: "0.72rem", color: "#15803d" }}>
                                {h.unfreezeNote}
                              </div>
                            )}
                          </td>
                          <td style={{ fontWeight: 700, color: h.status === "active" ? "#b45309" : "#64748b" }}>
                            ₹{formatInr(h.amount)}
                          </td>
                          <td>
                            <span
                              className={`adm-badge ${h.status === "active" ? "pending" : "completed"
                                }`}
                            >
                              {h.status === "active" ? "Active Hold" : "Unfrozen"}
                            </span>
                          </td>
                          <td style={{ textAlign: "right" }}>
                            {h.status === "active" ? (
                              <button
                                type="button"
                                className="adm-act-btn approve"
                                disabled={
                                  busyUserId === targetUser._id || busyHoldId === String(h._id)
                                }
                                onClick={() =>
                                  onUserAction(
                                    targetUser._id,
                                    {
                                      action: "unfreeze",
                                      holdId: h._id,
                                      reason: `Resolved: ${h.reason}`,
                                    },
                                    String(h._id)
                                  )
                                }
                              >
                                <FiUnlock size={12} />
                                <span>
                                  {busyHoldId === String(h._id) ? "Unfreezing..." : "Unfreeze"}
                                </span>
                              </button>
                            ) : (
                              <span style={{ fontSize: "0.72rem", color: "#15803d", fontWeight: 600 }}>
                                Resolved
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div
                style={{
                  fontSize: "0.78rem",
                  color: "#64748b",
                  padding: "10px 12px",
                  borderRadius: 8,
                  background: "#f8fafc",
                  border: "1px dashed #cbd5e1",
                  marginBottom: 12,
                }}
              >
                No frozen holds on this account.
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                onUserAction(targetUser._id, {
                  action: "hold",
                  amount: Number(holdForm.amount),
                  reason: holdForm.reason.trim(),
                });
              }}
              style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}
            >
              <input
                type="number"
                min="1"
                step="0.01"
                className="adm-inline-input"
                style={{ width: 145 }}
                placeholder="Freeze Amount (₹)"
                value={holdForm.amount}
                onChange={(e) => setHoldForm((p) => ({ ...p, amount: e.target.value }))}
                required
              />
              <input
                type="text"
                className="adm-inline-input"
                style={{ flex: 1, minWidth: 180 }}
                placeholder="Reason (e.g. Pending UTR check / Dispute)"
                value={holdForm.reason}
                onChange={(e) => setHoldForm((p) => ({ ...p, reason: e.target.value }))}
                required
              />
              <button
                type="submit"
                className="adm-act-btn reject"
                disabled={busyUserId === targetUser._id}
              >
                <FiLock size={13} />
                <span>Add Freeze</span>
              </button>
            </form>

            {frozenAmount > 0 && (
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
                  max={frozenAmount}
                  className="adm-inline-input"
                  style={{ width: 175 }}
                  placeholder={`Partial unfreeze (max ${frozenAmount})`}
                  value={unfreezeInput}
                  onChange={(e) => setUnfreezeInput(e.target.value)}
                />
                <button
                  type="button"
                  className="adm-act-btn approve"
                  disabled={busyUserId === targetUser._id}
                  onClick={() =>
                    onUserAction(targetUser._id, {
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
              Inspect Payin deposits, Payout settlements, full ledger history, holds &amp; linked bank/UPI details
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
              { key: "holds", label: `Frozen Holds (${holds.length})` },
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
                    <td colSpan={6} style={{ textAlign: "center", color: "#64748b", padding: 30 }}>
                      No payin deposits for this user yet.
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
                          className={`adm-method-pill ${dep.method === "usdt_trc20" ? "usdt" : "qr"
                            }`}
                        >
                          {dep.method === "usdt_trc20" ? "USDT TRC20" : "ZettoPay QR"}
                        </span>
                      </td>
                      <td style={{ fontFamily: "monospace", fontSize: "0.75rem" }}>
                        <div>{dep.txHash || dep.gatewayOrderId || "—"}</div>
                        {dep.receiptUrl && (
                          <button
                            type="button"
                            className="adm-receipt-btn"
                            onClick={() => onPreviewProof(dep.receiptUrl)}
                          >
                            <FiEye size={12} />
                            <span>Receipt</span>
                          </button>
                        )}
                      </td>
                      <td style={{ fontWeight: 700 }}>
                        ₹{formatInr(dep.amountInr)}
                        {Number(dep.amountUsdt) > 0 && (
                          <div style={{ fontSize: "0.72rem", color: "#0f766e" }}>
                            {dep.amountUsdt} USDT
                          </div>
                        )}
                      </td>
                      <td>
                        <span className={`adm-badge ${dep.status}`}>{dep.status}</span>
                      </td>
                      <td style={{ fontSize: "0.76rem", color: "#64748b" }}>
                        {dep.createdAt ? new Date(dep.createdAt).toLocaleString("en-IN") : "—"}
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
                  <th>Recipient</th>
                  <th>UTR &amp; Proof</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {(userDetails.payouts || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", color: "#64748b", padding: 30 }}>
                      No payout requests for this user yet.
                    </td>
                  </tr>
                ) : (
                  userDetails.payouts.map((po) => (
                    <tr key={po._id}>
                      <td style={{ fontWeight: 700, fontFamily: "monospace" }}>#{po.payoutId}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{po.holder || "—"}</div>
                        <div style={{ fontSize: "0.74rem", color: "#64748b" }}>
                          {po.maskedAccount || po.upiId || "—"} {po.ifsc ? `· ${po.ifsc}` : ""}
                        </div>
                      </td>
                      <td style={{ fontFamily: "monospace", fontSize: "0.75rem" }}>
                        <div>{po.utr || "Pending UTR"}</div>
                        {po.screenshotUrl && (
                          <button
                            type="button"
                            className="adm-receipt-btn"
                            onClick={() => onPreviewProof(po.screenshotUrl)}
                          >
                            <FiEye size={12} />
                            <span>Proof</span>
                          </button>
                        )}
                      </td>
                      <td style={{ fontWeight: 700 }}>₹{formatInr(po.amount)}</td>
                      <td>
                        <span className={`adm-badge ${po.status}`}>{po.status}</span>
                      </td>
                      <td style={{ fontSize: "0.76rem", color: "#64748b" }}>
                        {po.createdAt ? new Date(po.createdAt).toLocaleString("en-IN") : "—"}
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
                  <th>ID</th>
                  <th>Type</th>
                  <th>Details</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {(userDetails.transactions || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", color: "#64748b", padding: 30 }}>
                      No transactions found.
                    </td>
                  </tr>
                ) : (
                  userDetails.transactions.map((tx) => (
                    <tr key={`${tx.category}-${tx.id}`}>
                      <td style={{ fontWeight: 700, fontFamily: "monospace" }}>#{tx.id}</td>
                      <td>
                        <span
                          className={`adm-method-pill ${tx.category === "usdt" ? "usdt" : "qr"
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
                        {tx.createdAt ? new Date(tx.createdAt).toLocaleString("en-IN") : "—"}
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
                {holds.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: "center", color: "#64748b", padding: 30 }}>
                      No frozen balance holds recorded for this user.
                    </td>
                  </tr>
                ) : (
                  holds.map((h) => (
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
                        <div>{h.heldAt ? new Date(h.heldAt).toLocaleString("en-IN") : "—"}</div>
                        {h.status === "unfrozen" && h.unfrozenAt && (
                          <div style={{ color: "#15803d" }}>
                            Unfrozen: {new Date(h.unfrozenAt).toLocaleString("en-IN")}
                          </div>
                        )}
                      </td>
                      <td>
                        <span
                          className={`adm-badge ${h.status === "active" ? "pending" : "completed"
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
                              busyUserId === targetUser._id || busyHoldId === String(h._id)
                            }
                            onClick={() =>
                              onUserAction(
                                targetUser._id,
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
                        ) : (
                          <span style={{ color: "#94a3b8", fontSize: "0.75rem" }}>Resolved</span>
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
          <div className="adm-overview-grid">
            <div className="adm-subbox">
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
                      borderBottom: "1px solid #e2e8f0",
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

            <div className="adm-subbox">
              <h4 className="adm-panel-title" style={{ fontSize: "0.9rem", marginBottom: 10 }}>
                Linked UPI IDs ({userDetails.profile?.upiIds?.length || 0})
              </h4>
              {(userDetails.profile?.upiIds || []).length === 0 ? (
                <div style={{ color: "#64748b", fontSize: "0.82rem" }}>No UPI IDs linked.</div>
              ) : (
                userDetails.profile.upiIds.map((u) => (
                  <div
                    key={u._id}
                    style={{
                      padding: "8px 0",
                      borderBottom: "1px solid #e2e8f0",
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
  );
};

export default AdminUserDetailsView;
