import { useEffect, useState } from 'react';
import {
  FiArrowDownLeft,
  FiArrowLeft,
  FiArrowUpRight,
  FiCheck,
  FiClock,
  FiCopy,
  FiDollarSign,
  FiEye,
  FiEyeOff,
  FiGlobe,
  FiKey,
  FiLogOut,
  FiMonitor,
  FiPlus,
  FiSettings,
  FiShield,
  FiTrash2,
  FiUser
} from 'react-icons/fi';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import ConfirmDialog from '../../../../components/ui/ConfirmDialog/ConfirmDialog';
import useConfirm from '../../../../components/ui/ConfirmDialog/useConfirm';
import Pagination from '../../../../components/ui/Pagination/Pagination';
import { useAuth } from '../../../../context/AuthContext';
import api from '../../../../services/apiClient';
import './UserProfileDetails.css';

const statusClass = (s) => {
  if (s === 'completed' || s === 'success' || s === 'sent') return 'pg-status pg-status-completed';
  if (s === 'pending' || s === 'queued' || s === 'pending_retry') return 'pg-status pg-status-pending';
  return 'pg-status pg-status-failed';
};

const formatUserAgent = (ua) => {
  if (!ua) return 'Browser / API Session';
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = 'Safari';
  else if (/Postman|curl|axios/i.test(ua)) browser = 'API Client';

  let os = '';
  if (/iPhone|iPad/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return os ? `${browser} · ${os}` : browser;
};

const actionBadgeInfo = (action) => {
  if (action === 'login') return { label: 'Login', cls: 'pg-badge pg-badge-green' };
  if (action === 'logout') return { label: 'Logout', cls: 'pg-badge pg-badge-gray' };
  if (action === 'admin_session_revoke') return { label: 'Session Revoked', cls: 'pg-badge pg-badge-red' };
  if (action === 'admin_password_change' || action === 'password_change') {
    return { label: 'Password Updated', cls: 'pg-badge pg-badge-amber' };
  }
  return { label: action || 'Activity', cls: 'pg-badge pg-badge-blue' };
};

const UserProfileDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user: currentUser } = useAuth();
  const { confirm, confirmProps } = useConfirm();
  const [user, setUser] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [pagination, setPagination] = useState(null);

  const [sessionLoading, setSessionLoading] = useState(true);
  const [activeSessions, setActiveSessions] = useState([]);
  const [activeSessionCount, setActiveSessionCount] = useState(0);
  const [lastLoginAt, setLastLoginAt] = useState(null);
  const [lastLoginIp, setLastLoginIp] = useState('');
  const [loginHistory, setLoginHistory] = useState([]);
  const [sessionPage, setSessionPage] = useState(1);
  const [sessionLimit, setSessionLimit] = useState(10);
  const [sessionPagination, setSessionPagination] = useState(null);
  const [revokingKey, setRevokingKey] = useState('');

  // API Key & IP Whitelist state
  const [showApiKey, setShowApiKey] = useState(true);
  const [generatingApiKey, setGeneratingApiKey] = useState(false);
  const [copiedKeyField, setCopiedKeyField] = useState('');
  const [ipWhitelistEnabled, setIpWhitelistEnabled] = useState(false);
  const [whitelistedIps, setWhitelistedIps] = useState([]);
  const [lastBlockedApiIp, setLastBlockedApiIp] = useState('');
  const [lastBlockedApiIpAt, setLastBlockedApiIpAt] = useState(null);
  const [ipInput, setIpInput] = useState('');
  const [ipLabel, setIpLabel] = useState('');
  const [ipSubmitting, setIpSubmitting] = useState(false);
  const [ipToggling, setIpToggling] = useState(false);

  useEffect(() => {
    if (!id) return;
    const load = async () => {
      try {
        setLoading(true);
        // Direct endpoint for specific user
        const res = await api.get(`/users/${id}`);
        if (res.data?.user) {
          setUser(res.data.user);
          setIpWhitelistEnabled(Boolean(res.data.user.ipWhitelistEnabled));
          setWhitelistedIps(res.data.user.whitelistedIps || []);
          setLastBlockedApiIp(res.data.user.lastBlockedApiIp || '');
          setLastBlockedApiIpAt(res.data.user.lastBlockedApiIpAt || null);
          return;
        }
        if (res.data?.data) {
          setUser(res.data.data);
          return;
        }
        toast.error('User not found');
      } catch (err) {
        // Fallback for older server versions or search lookup
        try {
          const usersRes = await api.get('/users', { params: { search: id } });
          const found = usersRes.data?.users?.find(u => u._id === id);
          if (found) {
            setUser(found);
            return;
          }
        } catch {
          // ignore fallback error
        }
        toast.error(err.response?.data?.message || 'Failed to load user details');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id]);

  useEffect(() => {
    if (!id) return;
    const loadTransactions = async () => {
      try {
        const txRes = await api.get(`/users/${id}/transactions`, { params: { page, limit } });
        setTransactions(txRes.data.data || []);
        setPagination(txRes.data.pagination);
      } catch { toast.error('Failed to load user transactions'); }
    };
    loadTransactions();
  }, [id, page, limit]);

  const fetchSessions = async (targetPage = sessionPage, targetLimit = sessionLimit) => {
    if (!id) return;
    try {
      setSessionLoading(true);
      const res = await api.get(`/users/${id}/sessions`, {
        params: { page: targetPage, limit: targetLimit },
      });
      setActiveSessions(res.data.activeSessions || []);
      setActiveSessionCount(res.data.activeSessionCount || 0);
      setLastLoginAt(res.data.lastLoginAt || null);
      setLastLoginIp(res.data.lastLoginIp || '');
      setLoginHistory(res.data.history || []);
      setSessionPagination(res.data.pagination || null);
    } catch (err) {
      if (err?.response?.status !== 404) {
        toast.error(err.response?.data?.message || 'Failed to load login sessions');
      }
    } finally {
      setSessionLoading(false);
    }
  };

  useEffect(() => {
    if (!id) return;
    fetchSessions(sessionPage, sessionLimit);
  }, [id, sessionPage, sessionLimit]);

  const canManageSessions =
    currentUser?.role === 'superadmin' ||
    currentUser?.permissions?.['User Management']?.edit === true;

  const handleRevokeSession = async (fingerprint = '') => {
    if (!user || revokingKey) return;
    const isAll = !fingerprint;
    const ok = await confirm({
      title: isAll ? 'Terminate All Sessions?' : 'Revoke Login Session?',
      message: isAll
        ? `Force logout all active sessions for ${user.name}?`
        : `Revoke session ${fingerprint.slice(0, 8).toUpperCase()} for ${user.name}?`,
      confirmText: isAll ? 'Logout All' : 'Revoke',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      setRevokingKey(fingerprint || 'all');
      const res = await api.delete(`/users/${id}/sessions`, {
        params: fingerprint ? { fingerprint } : undefined,
      });
      toast.success(res.data?.message || 'Session updated');
      fetchSessions(sessionPage, sessionLimit);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to revoke session');
    } finally {
      setRevokingKey('');
    }
  };

  const handleCopySecret = (val, field) => {
    if (!val) return;
    navigator.clipboard.writeText(val);
    setCopiedKeyField(field);
    toast.success('Copied to clipboard');
    setTimeout(() => setCopiedKeyField(''), 1800);
  };

  const handleGenerateUserApiKey = async () => {
    if (!canManageSessions || generatingApiKey) return;
    try {
      setGeneratingApiKey(true);
      const { data } = await api.post(`/users/${id}/apikey/generate`);
      if (data?.activeApiKey) {
        setUser((prev) => (prev ? { ...prev, apiKey: data.activeApiKey } : prev));
        setShowApiKey(true);
        toast.success(data.message || 'Secret API Key generated');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to generate API Key');
    } finally {
      setGeneratingApiKey(false);
    }
  };

  const syncWhitelistState = (data) => {
    setIpWhitelistEnabled(Boolean(data.ipWhitelistEnabled));
    setWhitelistedIps(data.whitelistedIps || []);
    if (data.lastBlockedApiIp !== undefined) setLastBlockedApiIp(data.lastBlockedApiIp || '');
    if (data.lastBlockedApiIpAt !== undefined) setLastBlockedApiIpAt(data.lastBlockedApiIpAt || null);
  };

  const handleToggleUserIpWhitelist = async () => {
    if (!canManageSessions || ipToggling) return;
    try {
      setIpToggling(true);
      const { data } = await api.put(`/users/${id}/ip-whitelist/toggle`, {
        enabled: !ipWhitelistEnabled,
      });
      if (data?.success) {
        syncWhitelistState(data);
        toast.success(data.message);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update IP whitelist status');
    } finally {
      setIpToggling(false);
    }
  };

  const handleAddUserIp = async (ipValue, labelValue) => {
    if (!canManageSessions || ipSubmitting) return false;
    const cleanIp = String(ipValue || '').trim().replace(/^::ffff:/i, '');
    if (!cleanIp) {
      toast.error('Enter a valid IPv4 or IPv6 address');
      return false;
    }
    try {
      setIpSubmitting(true);
      const shouldAutoEnable = whitelistedIps.length === 0 && !ipWhitelistEnabled;
      const { data } = await api.post(`/users/${id}/ip-whitelist`, {
        ip: cleanIp,
        label: String(labelValue || '').trim(),
        enable: shouldAutoEnable,
      });
      if (data?.success) {
        syncWhitelistState(data);
        toast.success(data.message || 'IP whitelisted');
        return true;
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to whitelist IP');
    } finally {
      setIpSubmitting(false);
    }
    return false;
  };

  const handleSubmitUserIpForm = async (e) => {
    e.preventDefault();
    const ok = await handleAddUserIp(ipInput, ipLabel);
    if (ok) {
      setIpInput('');
      setIpLabel('');
    }
  };

  const handleRemoveUserIp = async (entry) => {
    if (!canManageSessions) return;
    const ok = await confirm({
      title: 'Remove Whitelisted IP?',
      message: `API calls from ${entry.ip} for ${user.name} will be blocked if IP whitelisting is active.`,
      confirmText: 'Remove IP',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      const { data } = await api.delete(`/users/${id}/ip-whitelist/${entry._id}`);
      if (data?.success) {
        syncWhitelistState(data);
        toast.success(data.message);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to remove IP');
    }
  };

  if (loading) return <div className="pg-root"><div className="pg-loading">Loading profile...</div></div>;
  if (!user) return <div className="pg-root"><div className="pg-empty"><p>User not found</p></div></div>;

  const initials = (user.name || '?').split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);

  return (
    <div className="pg-root">
      <div className="pg-toolbar">
        <button className="pg-btn pg-btn-secondary" onClick={() => navigate(-1)}>
          <FiArrowLeft /> Back
        </button>
      </div>

      {/* User Header */}
      <div className="pg-card upd-header-card">
        <div className="upd-avatar">{initials}</div>
        <div className="upd-meta">
          <h2 className="upd-name">
            {user.name}
            {user.isVip && <span className="upd-vip-badge">VIP 👑</span>}
          </h2>
          <p className="upd-email">{user.email}</p>
          <div className="upd-tags">
            <span className={`pg-status ${user.isActive ? 'pg-status-completed' : 'pg-status-failed'}`}>
              {user.isActive ? 'Active' : 'Inactive'}
            </span>
            <span className="prf-role-badge">{user.role || 'user'}</span>
          </div>
        </div>
      </div>

      {/* Info Grid */}
      <div className="upd-info-grid">
        {/* Personal */}
        <div className="pg-card">
          <div className="pg-card-header">
            <h4 className="pg-card-title"><span className="pg-card-title-icon"><FiUser /></span> Personal Info</h4>
          </div>
          <div className="pg-card-body">
            {[
              ['Email', user.email],
              ['Phone', user.phoneNumber || 'N/A'],
              ['Business', user.businessName || 'N/A'],
              ['Website', user.website || 'N/A'],
            ].map(([k, v]) => (
              <div key={k} className="pg-info-item">
                <span className="pg-info-label">{k}</span>
                <span className="pg-info-value">{v}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Financials */}
        <div className="pg-card">
          <div className="pg-card-header">
            <h4 className="pg-card-title"><span className="pg-card-title-icon"><FiDollarSign /></span> Financials</h4>
          </div>
          <div className="pg-card-body">
            {[
              ['Wallet Balance', `₹${(user.walletBalance || 0).toLocaleString('en-IN')}`],
              ['Payout Balance', `₹${(user.payoutBalance || 0).toLocaleString('en-IN')}`],
              ['Frozen Amount', `₹${(user.frozenAmount || 0).toLocaleString('en-IN')}`],
            ].map(([k, v]) => (
              <div key={k} className="pg-info-item">
                <span className="pg-info-label">{k}</span>
                <span className="pg-info-value">{v}</span>
              </div>
            ))}

            {user.frozenDetails && user.frozenDetails.length > 0 && (
              <div style={{ marginTop: '16px', borderTop: '1px solid #e2e8f0', paddingTop: '16px' }}>
                <h5 style={{ fontSize: '13px', color: '#64748b', marginBottom: '8px', fontWeight: 600 }}>Active Freezes</h5>
                <table className="pg-table" style={{ fontSize: '12px', width: '100%' }}>
                  <thead>
                    <tr>
                      <th style={{ padding: '6px', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>Date</th>
                      <th style={{ padding: '6px', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>Reason</th>
                      <th style={{ padding: '6px', textAlign: 'right', borderBottom: '1px solid #e2e8f0' }}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {user.frozenDetails.map((f, i) => (
                      <tr key={i}>
                        <td style={{ padding: '6px', borderBottom: '1px solid #e2e8f0' }}>{new Date(f.createdAt).toLocaleDateString('en-IN')}</td>
                        <td style={{ padding: '6px', borderBottom: '1px solid #e2e8f0' }}>{f.reason}</td>
                        <td style={{ padding: '6px', textAlign: 'right', borderBottom: '1px solid #e2e8f0', fontWeight: 500, color: '#ef4444' }}>
                          ₹{Number(f.amount).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Services */}
        <div className="pg-card">
          <div className="pg-card-header">
            <h4 className="pg-card-title"><span className="pg-card-title-icon"><FiSettings /></span> Services & Commission</h4>
          </div>
          <div className="pg-card-body">
            {[
              ['Payin Enabled', user.isPayinEnabled ? 'Yes ✓' : 'No ✗'],
              ['Payout Enabled', user.isPayoutEnabled ? 'Yes ✓' : 'No ✗'],
              ['Payin Commission', `${user.commission?.payin?.percent ?? 4.5}% + ₹${user.commission?.payin?.flat ?? 0}`],
              ['Payout Commission', `${user.commission?.payout?.percent ?? 3}% + ₹${user.commission?.payout?.flat ?? 7}`],
            ].map(([k, v]) => (
              <div key={k} className="pg-info-item">
                <span className="pg-info-label">{k}</span>
                <span className="pg-info-value">{v}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Secret API Key & User IP Whitelisting */}
      <div className="pg-card">
        <div className="pg-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <h4 className="pg-card-title">
            <span className="pg-card-title-icon"><FiKey /></span>
            API Secret Key &amp; IP Whitelisting
          </h4>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className={`pg-status ${ipWhitelistEnabled ? 'pg-status-completed' : 'pg-status-pending'}`}>
              {ipWhitelistEnabled ? 'IP Whitelist Active' : 'IP Protection Off'}
            </span>
            {canManageSessions && (
              <button
                type="button"
                className={`pg-btn pg-btn-sm ${ipWhitelistEnabled ? 'pg-btn-secondary' : 'pg-btn-primary'}`}
                onClick={handleToggleUserIpWhitelist}
                disabled={ipToggling}
              >
                {ipToggling ? 'Updating...' : ipWhitelistEnabled ? 'Disable Whitelist' : 'Enable Whitelist'}
              </button>
            )}
          </div>
        </div>

        <div className="pg-card-body upd-api-body">
          <div className="upd-api-secrets-grid">
            <div className="upd-secret-box">
              <div className="upd-secret-label">Secret API Key (`x-api-key`)</div>
              <div className="upd-secret-row">
                <code className="upd-secret-code">
                  {user.apiKey
                    ? showApiKey
                      ? user.apiKey
                      : '•'.repeat(Math.max(12, user.apiKey.length))
                    : 'Not generated yet'}
                </code>
                {user.apiKey ? (
                  <div className="upd-secret-actions">
                    <button
                      type="button"
                      className="upd-icon-btn"
                      title={showApiKey ? 'Hide API Key' : 'Show API Key'}
                      onClick={() => setShowApiKey((v) => !v)}
                    >
                      {showApiKey ? <FiEyeOff /> : <FiEye />}
                    </button>
                    <button
                      type="button"
                      className="upd-icon-btn"
                      title="Copy API Key"
                      onClick={() => handleCopySecret(user.apiKey, 'apiKey')}
                    >
                      {copiedKeyField === 'apiKey' ? <FiCheck /> : <FiCopy />}
                    </button>
                  </div>
                ) : (
                  canManageSessions && (
                    <button
                      type="button"
                      className="pg-btn pg-btn-primary pg-btn-sm"
                      onClick={handleGenerateUserApiKey}
                      disabled={generatingApiKey}
                    >
                      <FiKey /> {generatingApiKey ? 'Generating...' : 'Generate API Key'}
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="upd-secret-box">
              <div className="upd-secret-label">Webhook Secret &amp; Callback</div>
              <div className="upd-secret-row">
                <code className="upd-secret-code">
                  {user.webhookSecret || 'Not generated'}
                </code>
                {user.webhookSecret && (
                  <button
                    type="button"
                    className="upd-icon-btn"
                    title="Copy Webhook Secret"
                    onClick={() => handleCopySecret(user.webhookSecret, 'webhookSecret')}
                  >
                    {copiedKeyField === 'webhookSecret' ? <FiCheck /> : <FiCopy />}
                  </button>
                )}
              </div>
              <div className="upd-callback-url">
                Callback URL: <span>{user.callbackUrl || 'Not configured'}</span>
              </div>
            </div>
          </div>

          {lastBlockedApiIp && !whitelistedIps.some((w) => w.ip === lastBlockedApiIp) && (
            <div className="upd-blocked-banner">
              <div>
                <strong>Last Blocked API Request IP:</strong>{' '}
                <code>{lastBlockedApiIp}</code>
                {lastBlockedApiIpAt && (
                  <span className="upd-blocked-time">
                    {' '}({new Date(lastBlockedApiIpAt).toLocaleString('en-IN')})
                  </span>
                )}
              </div>
              {canManageSessions && (
                <button
                  type="button"
                  className="pg-btn pg-btn-primary pg-btn-sm"
                  disabled={ipSubmitting}
                  onClick={() => handleAddUserIp(lastBlockedApiIp, 'Auto-detected Blocked IP')}
                >
                  <FiPlus /> Whitelist Blocked IP
                </button>
              )}
            </div>
          )}

          {canManageSessions && (
            <form onSubmit={handleSubmitUserIpForm} className="upd-ip-form">
              <input
                type="text"
                className="pg-field upd-ip-input"
                placeholder="Enter IPv4 / IPv6 (e.g. 203.0.113.25)"
                value={ipInput}
                onChange={(e) => setIpInput(e.target.value)}
                required
              />
              <input
                type="text"
                className="pg-field"
                placeholder="Label (optional, e.g. Game Server)"
                maxLength={50}
                value={ipLabel}
                onChange={(e) => setIpLabel(e.target.value)}
              />
              <button type="submit" className="pg-btn pg-btn-primary" disabled={ipSubmitting}>
                <FiPlus /> {ipSubmitting ? 'Adding...' : 'Add Whitelist IP'}
              </button>
            </form>
          )}
        </div>

        <div className="pg-table-wrap">
          {whitelistedIps.length === 0 ? (
            <div className="pg-empty" style={{ padding: '1.25rem' }}>
              <p>No whitelisted IPs for this user yet.</p>
            </div>
          ) : (
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Whitelisted IP</th>
                  <th>Label</th>
                  <th>Added On</th>
                  <th>Status</th>
                  {canManageSessions && <th>Action</th>}
                </tr>
              </thead>
              <tbody>
                {whitelistedIps.map((entry) => (
                  <tr key={entry._id || entry.ip}>
                    <td>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                        <code className="upd-session-code">{entry.ip}</code>
                        <button
                          type="button"
                          className="upd-icon-btn"
                          title="Copy IP"
                          onClick={() => handleCopySecret(entry.ip, `ip-${entry._id || entry.ip}`)}
                        >
                          {copiedKeyField === `ip-${entry._id || entry.ip}` ? <FiCheck /> : <FiCopy />}
                        </button>
                      </div>
                    </td>
                    <td>{entry.label || '—'}</td>
                    <td style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      {entry.addedAt ? new Date(entry.addedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}
                    </td>
                    <td><span className="pg-status pg-status-completed">Allowed</span></td>
                    {canManageSessions && (
                      <td>
                        <button
                          type="button"
                          className="pg-btn pg-btn-danger pg-btn-sm"
                          onClick={() => handleRemoveUserIp(entry)}
                        >
                          <FiTrash2 /> Remove
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Transactions Table */}
      <div className="pg-card">
        <div className="pg-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h4 className="pg-card-title">
            <span className="pg-card-title-icon"><FiArrowDownLeft /></span>
            Recent Transactions
          </h4>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              className="pg-btn pg-btn-secondary pg-btn-sm"
              onClick={() => navigate(`/dashboard/system-transactions?merchantId=${user._id}`)}
            >
              View in System Transactions ↗
            </button>
            <span className="tk-count">{pagination?.totalRecords || transactions.length} records</span>
          </div>
        </div>
        <div className="pg-table-wrap">
          {transactions.length === 0 ? (
            <div className="pg-empty"><p>No transactions for this user</p></div>
          ) : (
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Amount</th>
                  <th>Tax/Fee</th>
                  <th>Transaction ID</th>
                  <th>Status</th>
                  <th>Webhook</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map(tx => (
                  <tr key={tx._id}>
                    <td>
                      <span className={`pg-badge ${tx.type === 'payment' ? 'pg-badge-blue' : tx.type === 'withdrawal' ? 'pg-badge-amber' : tx.type === 'freeze' ? 'pg-badge-red' : 'pg-badge-green'}`}>
                        {tx.type === 'payment' ? <><FiArrowDownLeft /> Payin</> : tx.type === 'withdrawal' ? <><FiArrowUpRight /> Payout</> : tx.type === 'freeze' ? <><FiArrowUpRight /> Freeze</> : <><FiArrowDownLeft /> Unfreeze</>}
                      </span>
                    </td>
                    <td style={{ fontWeight: 700 }}>₹{Number(tx.amount).toLocaleString('en-IN')}</td>
                    <td style={{ color: '#ef4444' }}>₹{Number(tx.commissionAmount || 0).toLocaleString('en-IN')}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: 'var(--primary)' }}>{tx.transactionId}</td>
                    <td><span className={statusClass(tx.status)}>{tx.status}</span></td>
                    <td><span className={statusClass(tx.webhookStatus || 'pending')}>{tx.webhookStatus || 'pending'}</span></td>
                    <td style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                      {new Date(tx.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <Pagination
            pagination={pagination}
            onPageChange={setPage}
            onLimitChange={(newLimit) => { setLimit(newLimit); setPage(1); }}
          />
        </div>
      </div>

      {/* Active Login Sessions */}
      <div className="pg-card">
        <div className="pg-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <h4 className="pg-card-title">
            <span className="pg-card-title-icon"><FiShield /></span>
            Active Login Sessions
          </h4>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="tk-count">{activeSessionCount} active</span>
            {canManageSessions && activeSessions.length > 0 && (
              <button
                type="button"
                className="pg-btn pg-btn-danger pg-btn-sm"
                disabled={Boolean(revokingKey)}
                onClick={() => handleRevokeSession('')}
              >
                <FiLogOut /> {revokingKey === 'all' ? 'Terminating...' : 'Force Logout All'}
              </button>
            )}
          </div>
        </div>

        <div className="upd-session-summary">
          <span>
            <strong>Last Login:</strong>{' '}
            {lastLoginAt
              ? new Date(lastLoginAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
              : 'Never logged in'}
          </span>
          {lastLoginIp && (
            <span>
              <strong>Last IP:</strong> {lastLoginIp}
            </span>
          )}
        </div>

        {sessionLoading ? (
          <div className="pg-loading">Loading sessions...</div>
        ) : activeSessions.length === 0 ? (
          <div className="pg-empty"><p>No active login sessions for this user</p></div>
        ) : (
          <div className="upd-session-list">
            {activeSessions.map((session) => (
              <div key={session.fingerprint} className="upd-session-item">
                <div className="upd-session-main">
                  <div className="upd-session-title">
                    <FiMonitor />
                    <span>{formatUserAgent(session.userAgent)}</span>
                    <span className="upd-session-code">
                      SES-{session.fingerprint.slice(0, 8).toUpperCase()}
                    </span>
                    <span className={`pg-status ${session.isExpired ? 'pg-status-failed' : 'pg-status-completed'}`}>
                      {session.isExpired ? 'Expired' : 'Active'}
                    </span>
                  </div>
                  <div className="upd-session-meta">
                    <span>
                      <FiGlobe style={{ verticalAlign: 'middle', marginRight: 4 }} />
                      IP: {session.ip || 'Not recorded'}
                    </span>
                    <span>
                      <FiClock style={{ verticalAlign: 'middle', marginRight: 4 }} />
                      Logged in:{' '}
                      {session.loginAt
                        ? new Date(session.loginAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
                        : 'N/A'}
                    </span>
                    {session.expiresAt && (
                      <span>
                        Expires:{' '}
                        {new Date(session.expiresAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
                      </span>
                    )}
                  </div>
                </div>
                {canManageSessions && (
                  <button
                    type="button"
                    className="pg-btn pg-btn-secondary pg-btn-sm"
                    disabled={Boolean(revokingKey)}
                    onClick={() => handleRevokeSession(session.fingerprint)}
                  >
                    {revokingKey === session.fingerprint ? 'Revoking...' : 'Revoke'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Login & Auth History */}
      <div className="pg-card">
        <div className="pg-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h4 className="pg-card-title">
            <span className="pg-card-title-icon"><FiClock /></span>
            Login History
          </h4>
          <span className="tk-count">{sessionPagination?.totalRecords || loginHistory.length} events</span>
        </div>
        <div className="pg-table-wrap">
          {sessionLoading ? (
            <div className="pg-loading">Loading login history...</div>
          ) : loginHistory.length === 0 ? (
            <div className="pg-empty"><p>No login history recorded for this user</p></div>
          ) : (
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Description</th>
                  <th>IP Address</th>
                  <th>Device / Browser</th>
                  <th>Date & Time</th>
                </tr>
              </thead>
              <tbody>
                {loginHistory.map((item) => {
                  const badge = actionBadgeInfo(item.action);
                  return (
                    <tr key={item._id}>
                      <td><span className={badge.cls}>{badge.label}</span></td>
                      <td>{item.description}</td>
                      <td style={{ fontFamily: 'monospace', fontSize: '0.82rem' }}>{item.ip || 'N/A'}</td>
                      <td style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        {formatUserAgent(item.userAgent)}
                      </td>
                      <td style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                        {new Date(item.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <Pagination
            pagination={sessionPagination}
            onPageChange={setSessionPage}
            onLimitChange={(newLimit) => { setSessionLimit(newLimit); setSessionPage(1); }}
          />
        </div>
      </div>

      <ConfirmDialog {...confirmProps} />
    </div>
  );
};

export default UserProfileDetails;
