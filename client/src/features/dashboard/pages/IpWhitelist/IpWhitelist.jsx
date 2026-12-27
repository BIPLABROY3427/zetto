import { useCallback, useEffect, useState } from 'react';
import {
  FiAlertTriangle,
  FiCheck,
  FiCheckCircle,
  FiCopy,
  FiGlobe,
  FiPlus,
  FiRefreshCw,
  FiShield,
  FiTrash2,
} from 'react-icons/fi';
import { toast } from 'react-toastify';
import ConfirmDialog from '../../../../components/ui/ConfirmDialog/ConfirmDialog';
import useConfirm from '../../../../components/ui/ConfirmDialog/useConfirm';
import api from '../../../../services/apiClient';
import './IpWhitelist.css';

const IPV4_REGEX =
  /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const IPV6_REGEX = /^([0-9a-fA-F]{0,4}:){2,7}[0-9a-fA-F]{0,4}$/;

const cleanIpInput = (val = '') => {
  let s = String(val || '').trim();
  if (s.startsWith('[') && s.includes(']')) s = s.slice(1, s.indexOf(']'));
  if (/^::ffff:/i.test(s)) s = s.slice(7);
  return s;
};

const isValidIp = (val = '') => {
  const s = cleanIpInput(val);
  return IPV4_REGEX.test(s) || (s.includes(':') && IPV6_REGEX.test(s));
};

const IpWhitelist = () => {
  const { confirm, confirmProps } = useConfirm();

  const [loading, setLoading] = useState(true);
  const [ipWhitelistEnabled, setIpWhitelistEnabled] = useState(false);
  const [whitelistedIps, setWhitelistedIps] = useState([]);
  const [currentIp, setCurrentIp] = useState('');
  const [ipVersion, setIpVersion] = useState(4);
  const [lastBlockedApiIp, setLastBlockedApiIp] = useState('');
  const [lastBlockedApiIpAt, setLastBlockedApiIpAt] = useState(null);

  const [ipInput, setIpInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  const fetchWhitelist = useCallback(async () => {
    try {
      setLoading(true);
      const { data } = await api.get('/dashboard/settings/ip-whitelist');
      if (data?.success) {
        setIpWhitelistEnabled(Boolean(data.ipWhitelistEnabled));
        setWhitelistedIps(data.whitelistedIps || []);
        setCurrentIp(data.currentIp || '');
        setIpVersion(data.ipVersion || 4);
        setLastBlockedApiIp(data.lastBlockedApiIp || '');
        setLastBlockedApiIpAt(data.lastBlockedApiIpAt || null);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load IP whitelist');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWhitelist();
  }, [fetchWhitelist]);

  const handleToggle = async () => {
    const nextState = !ipWhitelistEnabled;
    if (nextState && whitelistedIps.length === 0) {
      toast.warning('Add at least one IP address before enabling whitelisting');
      return;
    }

    try {
      setToggling(true);
      const { data } = await api.put('/dashboard/settings/ip-whitelist/toggle', {
        enabled: nextState,
      });
      if (data?.success) {
        setIpWhitelistEnabled(Boolean(data.ipWhitelistEnabled));
        setWhitelistedIps(data.whitelistedIps || []);
        toast.success(data.message);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update whitelist status');
    } finally {
      setToggling(false);
    }
  };

  const addIpRequest = async (ipValue, labelValue) => {
    const cleanIp = cleanIpInput(ipValue);
    if (!isValidIp(cleanIp)) {
      toast.error('Enter a valid IPv4 (e.g. 203.0.113.25) or IPv6 address');
      return false;
    }
    try {
      setSubmitting(true);
      const shouldAutoEnable = whitelistedIps.length === 0 && !ipWhitelistEnabled;
      const { data } = await api.post('/dashboard/settings/ip-whitelist', {
        ip: cleanIp,
        label: String(labelValue || '').trim(),
        enable: shouldAutoEnable,
      });
      if (data?.success) {
        setIpWhitelistEnabled(Boolean(data.ipWhitelistEnabled));
        setWhitelistedIps(data.whitelistedIps || []);
        setLastBlockedApiIp(data.lastBlockedApiIp ?? lastBlockedApiIp);
        setLastBlockedApiIpAt(data.lastBlockedApiIpAt ?? lastBlockedApiIpAt);
        toast.success(data.message || `IP ${cleanIp} whitelisted`);
        return true;
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to whitelist IP');
    } finally {
      setSubmitting(false);
    }
    return false;
  };

  const handleAddIp = async (e) => {
    e.preventDefault();
    if (submitting) return;
    const ok = await addIpRequest(ipInput, labelInput);
    if (ok) {
      setIpInput('');
      setLabelInput('');
    }
  };

  const handleAddCurrentIp = () => {
    if (!currentIp || !isValidIp(currentIp)) {
      toast.error('Could not detect a valid IP address for your current connection');
      return;
    }
    setIpInput(currentIp);
    if (!labelInput.trim()) setLabelInput('My Server / Current IP');
  };

  const handleWhitelistBlockedIp = async () => {
    if (!lastBlockedApiIp || submitting) return;
    await addIpRequest(lastBlockedApiIp, 'Server IP (Auto-detected from API)');
  };

  const handleRemoveIp = async (entry) => {
    const ok = await confirm({
      title: 'Remove Whitelisted IP?',
      message: `API requests from ${entry.ip} will be blocked once removed if IP whitelisting is enabled.`,
      confirmText: 'Remove IP',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      const { data } = await api.delete(`/dashboard/settings/ip-whitelist/${entry._id}`);
      if (data?.success) {
        setIpWhitelistEnabled(Boolean(data.ipWhitelistEnabled));
        setWhitelistedIps(data.whitelistedIps || []);
        toast.success(data.message);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to remove IP');
    }
  };

  const handleCopyIp = (entry) => {
    navigator.clipboard.writeText(entry.ip);
    setCopiedId(entry._id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  if (loading) {
    return (
      <div className="pg-loading">
        <FiRefreshCw className="spin" /> Loading IP Whitelisting...
      </div>
    );
  }

  const isCurrentIpWhitelisted = Boolean(
    currentIp && whitelistedIps.some((item) => item.ip === currentIp)
  );
  const isLastBlockedAlreadyAdded = Boolean(
    lastBlockedApiIp && whitelistedIps.some((item) => item.ip === lastBlockedApiIp)
  );

  return (
    <div className="pg-root">
      {/* Toolbar */}
      <div className="pg-toolbar">
        <div>
          <h3 className="ipw-title">IP Whitelisting (IPv4 &amp; IPv6)</h3>
          <p className="ipw-subtitle">
            Restrict your Gateway API (`x-api-key`) requests so only your trusted server IPv4 / IPv6 addresses are allowed — works seamlessly behind Cloudflare.
          </p>
        </div>
        <div className="ipw-toolbar-right">
          <span className={`pg-status ${ipWhitelistEnabled ? 'pg-status-completed' : 'pg-status-pending'}`}>
            {ipWhitelistEnabled ? 'Whitelist Active' : 'Protection Off'}
          </span>
          <button className="pg-btn pg-btn-secondary" onClick={fetchWhitelist}>
            <FiRefreshCw /> Refresh
          </button>
        </div>
      </div>

      {/* Last Blocked API IP Quick-Add Alert */}
      {lastBlockedApiIp && !isLastBlockedAlreadyAdded && (
        <div className="pg-card" style={{ borderColor: '#f59e0b', background: '#fffbeb' }}>
          <div className="pg-card-body ipw-toggle-card">
            <div>
              <div className="ipw-toggle-title" style={{ color: '#92400e' }}>
                <FiAlertTriangle /> Recent Blocked API Request IP Detected
              </div>
              <p className="ipw-toggle-desc" style={{ color: '#78350f' }}>
                An API request using your key was rejected from{' '}
                <code style={{ background: '#fef3c7', color: '#92400e' }}>{lastBlockedApiIp}</code>
                {lastBlockedApiIpAt
                  ? ` on ${new Date(lastBlockedApiIpAt).toLocaleString('en-IN')}`
                  : ''}
                . If this is your server (including Cloudflare IPv6), click below to allow it right away.
              </p>
            </div>
            <button
              type="button"
              className="pg-btn pg-btn-primary"
              onClick={handleWhitelistBlockedIp}
              disabled={submitting}
              style={{ flexShrink: 0 }}
            >
              <FiPlus /> Whitelist This IP
            </button>
          </div>
        </div>
      )}

      {/* Enforcement Toggle + Current IP Banner */}
      <div className="ipw-top-grid">
        <div className="pg-card">
          <div className="pg-card-body ipw-toggle-card">
            <div className="ipw-toggle-info">
              <div className="ipw-toggle-title">
                <FiShield /> API IP Enforcement
              </div>
              <p className="ipw-toggle-desc">
                When enabled, PayIn, PayOut, Query, Bind UTR, and Balance API calls using your <code>x-api-key</code> are allowed only from your whitelisted IPv4 / IPv6 addresses. When Cloudflare is enabled, dual-stack servers often connect via IPv6 — whitelist that IPv6 or force IPv4 in your client.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={ipWhitelistEnabled}
              disabled={toggling}
              onClick={handleToggle}
              className={`ipw-switch-btn${ipWhitelistEnabled ? ' active' : ''}`}
            >
              <span className="ipw-switch-thumb" />
              <span className="ipw-switch-label">
                {ipWhitelistEnabled ? 'Enabled' : 'Disabled'}
              </span>
            </button>
          </div>
        </div>

        <div className="pg-card">
          <div className="pg-card-body ipw-current-card">
            <div style={{ minWidth: 0 }}>
              <div className="ipw-current-label">
                <FiGlobe /> Your Detected IP {ipVersion ? `(IPv${ipVersion})` : ''}
              </div>
              <div className="ipw-current-value" style={{ wordBreak: 'break-all' }}>
                {currentIp || 'Not detected'}
              </div>
            </div>
            {currentIp && isValidIp(currentIp) && (
              isCurrentIpWhitelisted ? (
                <span className="ipw-whitelisted-pill">
                  <FiCheckCircle /> Whitelisted
                </span>
              ) : (
                <button
                  type="button"
                  className="pg-btn pg-btn-secondary pg-btn-sm"
                  onClick={handleAddCurrentIp}
                  style={{ flexShrink: 0 }}
                >
                  <FiPlus /> Use Current IP
                </button>
              )
            )}
          </div>
        </div>
      </div>

      {/* Add IP Card */}
      <div className="pg-card">
        <div className="pg-card-header">
          <h4 className="pg-card-title">
            <span className="pg-card-title-icon"><FiPlus /></span>
            Add Server IP (IPv4 or IPv6)
          </h4>
        </div>
        <div className="pg-card-body">
          <form onSubmit={handleAddIp} className="ipw-add-form">
            <div className="ipw-field-wrap">
              <label className="pg-label">IPv4 / IPv6 Address *</label>
              <input
                type="text"
                className="pg-field ipw-mono-input"
                placeholder="e.g. 203.0.113.25 or 2a02:4780:..."
                value={ipInput}
                onChange={(e) => setIpInput(e.target.value)}
                required
              />
            </div>
            <div className="ipw-field-wrap">
              <label className="pg-label">Label (Optional)</label>
              <input
                type="text"
                className="pg-field"
                placeholder="e.g. Production Server"
                maxLength={50}
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
              />
            </div>
            <button
              type="submit"
              className="pg-btn pg-btn-primary ipw-submit-btn"
              disabled={submitting}
            >
              <FiPlus /> {submitting ? 'Adding...' : 'Whitelist IP'}
            </button>
          </form>
        </div>
      </div>

      {/* Whitelisted IPs List */}
      <div className="pg-card">
        <div className="pg-card-header">
          <h4 className="pg-card-title">
            <span className="pg-card-title-icon"><FiShield /></span>
            Whitelisted IP Addresses ({whitelistedIps.length} / 25)
          </h4>
        </div>
        <div className="pg-table-wrap">
          {whitelistedIps.length === 0 ? (
            <div className="pg-empty">
              <FiShield size={28} style={{ opacity: 0.45, marginBottom: 8 }} />
              <p>No IP addresses whitelisted yet. Add your server IPv4 or IPv6 above to secure your API.</p>
            </div>
          ) : (
            <table className="pg-table">
              <thead>
                <tr>
                  <th>IP Address</th>
                  <th>Label</th>
                  <th>Added On</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {whitelistedIps.map((entry) => (
                  <tr key={entry._id || entry.ip}>
                    <td>
                      <div className="ipw-ip-cell">
                        <code className="ipw-ip-badge">{entry.ip}</code>
                        <button
                          type="button"
                          className="ipw-copy-btn"
                          title="Copy IP"
                          onClick={() => handleCopyIp(entry)}
                        >
                          {copiedId === entry._id ? <FiCheck /> : <FiCopy />}
                        </button>
                      </div>
                    </td>
                    <td>{entry.label || <span style={{ color: '#94a3b8' }}>—</span>}</td>
                    <td>
                      {entry.addedAt
                        ? new Date(entry.addedAt).toLocaleString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '—'}
                    </td>
                    <td>
                      <span className="pg-status pg-status-completed">Allowed</span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="pg-btn pg-btn-danger pg-btn-sm"
                        onClick={() => handleRemoveIp(entry)}
                      >
                        <FiTrash2 /> Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <ConfirmDialog {...confirmProps} />
    </div>
  );
};

export default IpWhitelist;
