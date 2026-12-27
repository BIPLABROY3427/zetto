import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FiAlertTriangle,
  FiCheckCircle,
  FiClock,
  FiMail,
  FiRefreshCw,
  FiSearch,
  FiSend,
  FiShield,
  FiUsers,
} from 'react-icons/fi';
import { toast } from 'react-toastify';
import ConfirmDialog from '../../../../components/ui/ConfirmDialog/ConfirmDialog';
import useConfirm from '../../../../components/ui/ConfirmDialog/useConfirm';
import { useAuth } from '../../../../context/AuthContext';
import api from '../../../../services/apiClient';
import './SuperAdminEmail.css';

const TEMPLATES = [
  {
    id: 'update',
    label: 'Account Update',
    subject: 'Important update regarding your Zetto Pay merchant account',
    message:
      'We have updated important service details on your Zetto Pay merchant dashboard.\n\nPlease log in to your account to review your latest PayIn, PayOut, and API settings.\n\nIf you have any questions, reply to this email or contact our support team.',
  },
  {
    id: 'maintenance',
    label: 'Scheduled Maintenance',
    subject: 'Scheduled payment gateway update notice for {{name}}',
    message:
      'We are performing a brief scheduled upgrade on our payment infrastructure to improve transaction speed and uptime.\n\nExpected window: Tonight from 02:00 AM to 02:30 AM IST.\n\nNo action is required on your side. All pending settlements will continue normally.',
  },
  {
    id: 'settlement',
    label: 'Settlement & Fee Update',
    subject: 'Updated fee structure and instant payout availability on Zetto Pay',
    message:
      'Hi {{name}},\n\nOur updated default PayIn (4.5%) and PayOut (3% + ₹7) rates along with USDT TRC20 withdrawals are active on your Zetto Pay account.\n\nVisit your Dashboard Overview anytime to check live rates and settlement logs.',
  },
];

const SPAM_TRIGGER_REGEX = /\b(free money|urgent!+|act now|click here now|winner|lottery|100% free|guaranteed profit|cash bonus|limited time offer)\b/i;

const formatDateTime = (iso) => {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const SuperAdminEmail = () => {
  const { user: currentUser } = useAuth();
  const { confirm, confirmProps } = useConfirm();

  const [loading, setLoading] = useState(true);
  const [counts, setCounts] = useState({ all_users: 0, active_users: 0, all_accounts: 0 });
  const [smtpInfo, setSmtpInfo] = useState({ configured: true, senderEmail: '', transportMode: 'gmail_pool', throttleMs: 900 });
  const [users, setUsers] = useState([]);
  const [history, setHistory] = useState([]);

  const [audience, setAudience] = useState('all_users');
  const [selectedIds, setSelectedIds] = useState([]);
  const [userSearch, setUserSearch] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [testEmail, setTestEmail] = useState(currentUser?.email || '');

  const [sendingTest, setSendingTest] = useState(false);
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  const fetchAudienceAndHistory = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      const [audRes, histRes] = await Promise.all([
        api.get('/users/email-broadcast/audience'),
        api.get('/users/email-broadcast/history'),
      ]);
      if (audRes.data?.success) {
        setCounts(audRes.data.counts || {});
        setSmtpInfo(audRes.data.smtp || {});
        setUsers(audRes.data.users || []);
      }
      if (histRes.data?.success) {
        setHistory(histRes.data.broadcasts || []);
      }
    } catch (err) {
      if (!silent) toast.error(err.response?.data?.message || 'Failed to load email broadcast panel');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAudienceAndHistory();
  }, [fetchAudienceAndHistory]);

  // Poll live progress while any broadcast job is still sending
  const hasActiveSend = useMemo(
    () => history.some((h) => h.status === 'sending'),
    [history]
  );

  useEffect(() => {
    if (!hasActiveSend) return undefined;
    const timer = setInterval(() => {
      api.get('/users/email-broadcast/history')
        .then(({ data }) => {
          if (data?.success) setHistory(data.broadcasts || []);
        })
        .catch(() => {});
    }, 2000);
    return () => clearInterval(timer);
  }, [hasActiveSend]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      String(u.name || '').toLowerCase().includes(q) ||
      String(u.email || '').toLowerCase().includes(q) ||
      String(u.businessName || '').toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const targetCount = useMemo(() => {
    if (audience === 'selected') return selectedIds.length;
    return Number(counts[audience] || 0);
  }, [audience, counts, selectedIds]);

  const spamWarnings = useMemo(() => {
    const warnings = [];
    const trimmedSub = subject.trim();
    const fullText = `${trimmedSub} ${message}`;

    if (trimmedSub.length >= 6 && trimmedSub === trimmedSub.toUpperCase() && /[A-Z]/.test(trimmedSub)) {
      warnings.push('Avoid ALL CAPS in the subject line (triggers spam filters).');
    }
    if ((trimmedSub.match(/!/g) || []).length > 1) {
      warnings.push('Avoid multiple exclamation marks ("!") in the subject.');
    }
    if (SPAM_TRIGGER_REGEX.test(fullText)) {
      warnings.push('Promotional trigger words detected (e.g. "free money", "urgent!"). Keep wording neutral.');
    }
    const urlCount = (message.match(/https?:\/\//gi) || []).length;
    if (urlCount > 2) {
      warnings.push('Keep links to 1-2 URLs max to stay in the Primary Inbox.');
    }
    return warnings;
  }, [subject, message]);

  const toggleUserSelection = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const applyTemplate = (tpl) => {
    setSubject(tpl.subject);
    setMessage(tpl.message);
  };

  const handleSendTest = async () => {
    if (!testEmail.trim()) return toast.error('Enter a test email address');
    if (subject.trim().length < 3) return toast.error('Subject must be at least 3 characters');
    if (message.trim().length < 5) return toast.error('Message must be at least 5 characters');

    try {
      setSendingTest(true);
      const { data } = await api.post('/users/email-broadcast/test', {
        testEmail: testEmail.trim(),
        subject: subject.trim(),
        message: message.trim(),
      });
      toast.success(data?.message || 'Test email sent! Check your inbox.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send test email');
    } finally {
      setSendingTest(false);
    }
  };

  const handleSendBroadcast = async (e) => {
    e.preventDefault();
    if (subject.trim().length < 3) return toast.error('Subject must be at least 3 characters');
    if (message.trim().length < 5) return toast.error('Message must be at least 5 characters');
    if (targetCount <= 0) return toast.error('No registered users selected for this audience');

    const ok = await confirm({
      title: 'Send Email to Registered Users?',
      message: `This will send individual 1-to-1 emails to ${targetCount} recipient(s) with throttled inbox-safe delivery.`,
      confirmText: `Send to ${targetCount} Users`,
      cancelText: 'Cancel',
    });
    if (!ok) return;

    try {
      setSendingBroadcast(true);
      const { data } = await api.post('/users/email-broadcast/send', {
        audience,
        selectedUserIds: selectedIds,
        subject: subject.trim(),
        message: message.trim(),
      });
      toast.success(data?.message || 'Broadcast started!');
      if (data?.broadcast) {
        setHistory((prev) => [data.broadcast, ...prev]);
      } else {
        fetchAudienceAndHistory({ silent: true });
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send email broadcast');
    } finally {
      setSendingBroadcast(false);
    }
  };

  if (loading) {
    return (
      <div className="pg-loading">
        <FiRefreshCw className="spin" /> Loading Email Broadcast System...
      </div>
    );
  }

  return (
    <div className="pg-root">
      {/* Header Toolbar */}
      <div className="pg-toolbar">
        <div>
          <h3 className="sae-title">Email All Users (Broadcast)</h3>
          <p className="sae-subtitle">
            Superadmin tool — sends personalized 1-to-1 throttled emails with HTML + plain-text MIME for inbox delivery.
          </p>
        </div>
        <button className="pg-btn pg-btn-secondary" onClick={() => fetchAudienceAndHistory()}>
          <FiRefreshCw /> Refresh
        </button>
      </div>

      {/* Stats Strip */}
      <div className="sae-stats-grid">
        <div className="sae-stat-card">
          <div className="sae-stat-label"><FiUsers /> Registered Users</div>
          <div className="sae-stat-value">{counts.all_users || 0}</div>
          <div className="sae-stat-hint">{counts.active_users || 0} active accounts</div>
        </div>
        <div className="sae-stat-card">
          <div className="sae-stat-label"><FiMail /> Sender Address</div>
          <div className="sae-stat-value sae-mono-sm">{smtpInfo.senderEmail || 'Not configured'}</div>
          <div className="sae-stat-hint">
            {smtpInfo.configured ? 'SMTP authenticated & ready' : 'Configure MAIL_USER & MAIL_PASSWORD'}
          </div>
        </div>
        <div className="sae-stat-card">
          <div className="sae-stat-label"><FiShield /> Inbox Protection</div>
          <div className="sae-stat-value" style={{ color: '#16a34a' }}>1-to-1 Queue</div>
          <div className="sae-stat-hint">Throttled ({smtpInfo.throttleMs || 900}ms gap) · Text + HTML</div>
        </div>
        <div className="sae-stat-card">
          <div className="sae-stat-label"><FiSend /> Broadcasts Sent</div>
          <div className="sae-stat-value">{history.length}</div>
          <div className="sae-stat-hint">Recent campaign logs</div>
        </div>
      </div>

      {!smtpInfo.configured && (
        <div className="sae-alert-danger">
          <FiAlertTriangle /> Server SMTP credentials (`MAIL_USER` / `MAIL_PASSWORD`) are missing in `.env`. Configure them before sending emails.
        </div>
      )}

      <div className="sae-main-grid">
        {/* Left: Composer */}
        <div className="pg-card">
          <div className="pg-card-header">
            <h4 className="pg-card-title">
              <span className="pg-card-title-icon"><FiMail /></span>
              Compose Broadcast Email
            </h4>
          </div>
          <div className="pg-card-body">
            <form onSubmit={handleSendBroadcast} className="sae-form">
              {/* Quick Templates */}
              <div className="sae-field-group">
                <label className="pg-label">Quick Inbox-Safe Templates</label>
                <div className="sae-templates">
                  {TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      className="sae-tpl-btn"
                      onClick={() => applyTemplate(tpl)}
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Audience Selector */}
              <div className="sae-field-group">
                <label className="pg-label">Recipients ({targetCount} selected)</label>
                <div className="sae-audience-pills">
                  <button
                    type="button"
                    className={`sae-pill${audience === 'all_users' ? ' active' : ''}`}
                    onClick={() => setAudience('all_users')}
                  >
                    All Registered Users ({counts.all_users || 0})
                  </button>
                  <button
                    type="button"
                    className={`sae-pill${audience === 'active_users' ? ' active' : ''}`}
                    onClick={() => setAudience('active_users')}
                  >
                    Active Users Only ({counts.active_users || 0})
                  </button>
                  <button
                    type="button"
                    className={`sae-pill${audience === 'all_accounts' ? ' active' : ''}`}
                    onClick={() => setAudience('all_accounts')}
                  >
                    All Accounts ({counts.all_accounts || 0})
                  </button>
                  <button
                    type="button"
                    className={`sae-pill${audience === 'selected' ? ' active' : ''}`}
                    onClick={() => setAudience('selected')}
                  >
                    Select Specific ({selectedIds.length})
                  </button>
                </div>

                {audience === 'selected' && (
                  <div className="sae-user-picker">
                    <div className="sae-picker-search">
                      <FiSearch />
                      <input
                        type="text"
                        placeholder="Search user name or email..."
                        value={userSearch}
                        onChange={(e) => setUserSearch(e.target.value)}
                      />
                      {selectedIds.length > 0 && (
                        <button
                          type="button"
                          className="sae-clear-sel"
                          onClick={() => setSelectedIds([])}
                        >
                          Clear ({selectedIds.length})
                        </button>
                      )}
                    </div>
                    <div className="sae-picker-list">
                      {filteredUsers.map((u) => {
                        const checked = selectedIds.includes(u._id);
                        return (
                          <label key={u._id} className={`sae-picker-row${checked ? ' checked' : ''}`}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleUserSelection(u._id)}
                            />
                            <div className="sae-picker-meta">
                              <span className="sae-picker-name">{u.name}</span>
                              <span className="sae-picker-email">{u.email}</span>
                            </div>
                            <span className={`pg-badge ${u.isActive !== false ? 'pg-badge-green' : 'pg-badge-gray'}`}>
                              {u.role}
                            </span>
                          </label>
                        );
                      })}
                      {filteredUsers.length === 0 && (
                        <div className="sae-picker-empty">No matching users found</div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Subject */}
              <div className="sae-field-group">
                <label className="pg-label">
                  Email Subject <span className="sae-label-hint">(supports <code>{'{{name}}'}</code>)</span>
                </label>
                <input
                  type="text"
                  className="pg-field"
                  placeholder="e.g. Important update regarding your Zetto Pay account"
                  value={subject}
                  maxLength={200}
                  onChange={(e) => setSubject(e.target.value)}
                  required
                />
              </div>

              {/* Message */}
              <div className="sae-field-group">
                <label className="pg-label">
                  Message Body <span className="sae-label-hint">(auto-greets user with &quot;Hello {'{{name}}'},&quot; &amp; adds plain-text MIME)</span>
                </label>
                <textarea
                  className="pg-field sae-textarea"
                  rows={8}
                  placeholder="Write your clear announcement here. Keep paragraphs short and avoid spammy promo words..."
                  value={message}
                  maxLength={10000}
                  onChange={(e) => setMessage(e.target.value)}
                  required
                />
              </div>

              {/* Anti-Spam Checklist / Warnings */}
              {spamWarnings.length > 0 ? (
                <div className="sae-spam-warn">
                  <div className="sae-spam-warn-title">
                    <FiAlertTriangle /> Spam Filter Warning
                  </div>
                  <ul>
                    {spamWarnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="sae-deliverability-ok">
                  <FiCheckCircle />
                  <span>
                    <strong>Inbox-Friendly Setup:</strong> Individual 1-to-1 delivery (no BCC blast), plain-text + clean HTML MIME parity, personalized greeting, and throttled queue active.
                  </span>
                </div>
              )}

              {/* Test Send & Broadcast Actions */}
              <div className="sae-actions-footer">
                <div className="sae-test-row">
                  <input
                    type="email"
                    className="pg-field sae-test-input"
                    placeholder="Test email address..."
                    value={testEmail}
                    onChange={(e) => setTestEmail(e.target.value)}
                  />
                  <button
                    type="button"
                    className="pg-btn pg-btn-secondary"
                    onClick={handleSendTest}
                    disabled={sendingTest || !smtpInfo.configured}
                  >
                    {sendingTest ? 'Sending Test...' : 'Send Test Email'}
                  </button>
                </div>

                <button
                  type="submit"
                  className="pg-btn pg-btn-primary sae-send-btn"
                  disabled={sendingBroadcast || targetCount === 0 || !smtpInfo.configured}
                >
                  <FiSend />
                  {sendingBroadcast
                    ? 'Starting Broadcast...'
                    : `Send Email to ${targetCount} User${targetCount === 1 ? '' : 's'}`}
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Right: Campaign Delivery Status & History */}
        <div className="pg-card">
          <div className="pg-card-header">
            <h4 className="pg-card-title">
              <span className="pg-card-title-icon"><FiClock /></span>
              Delivery Logs &amp; Progress
            </h4>
          </div>
          <div className="pg-card-body">
            {history.length === 0 ? (
              <div className="pg-empty">
                <FiMail size={28} style={{ marginBottom: 8, opacity: 0.45 }} />
                <p>No broadcast emails sent yet</p>
              </div>
            ) : (
              <div className="sae-history-list">
                {history.map((item) => {
                  const total = Math.max(1, Number(item.totalRecipients || 1));
                  const processed = Number(item.sentCount || 0) + Number(item.failedCount || 0);
                  const pct = Math.min(100, Math.round((processed / total) * 100));
                  const statusClass =
                    item.status === 'completed'
                      ? 'pg-badge-green'
                      : item.status === 'failed'
                        ? 'pg-badge-red'
                        : item.status === 'partial'
                          ? 'pg-badge-amber'
                          : 'pg-badge-blue';

                  return (
                    <div key={item._id} className="sae-history-item">
                      <div className="sae-history-top">
                        <div className="sae-history-subject">{item.subject}</div>
                        <span className={`pg-badge ${statusClass}`}>{item.status}</span>
                      </div>

                      <div className="sae-history-meta">
                        <span>Sent: <strong>{item.sentCount || 0}</strong> / {item.totalRecipients || 0}</span>
                        {item.failedCount > 0 && (
                          <span style={{ color: '#dc2626' }}>Failed: <strong>{item.failedCount}</strong></span>
                        )}
                        <span>{formatDateTime(item.createdAt)}</span>
                      </div>

                      {item.status === 'sending' && (
                        <div className="sae-progress-wrap">
                          <div className="sae-progress-bar" style={{ width: `${pct}%` }} />
                        </div>
                      )}

                      {item.errorSamples && item.errorSamples.length > 0 && (
                        <div className="sae-error-sample">
                          Last error ({item.errorSamples[0].email}): {item.errorSamples[0].error}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog {...confirmProps} />
    </div>
  );
};

export default SuperAdminEmail;
