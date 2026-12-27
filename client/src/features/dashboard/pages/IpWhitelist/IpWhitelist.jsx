import { useCallback, useEffect, useState } from 'react';
import {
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

const IpWhitelist = () => {
  const { confirm, confirmProps } = useConfirm();

  const [loading, setLoading] = useState(true);
  const [ipWhitelistEnabled, setIpWhitelistEnabled] = useState(false);
  const [whitelistedIps, setWhitelistedIps] = useState([]);
  const [currentIp, setCurrentIp] = useState('');
  const [rawDetectedIp, setRawDetectedIp] = useState('');
  const [isIpv6Detected, setIsIpv6Detected] = useState(false);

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
        setRawDetectedIp(data.rawDetectedIp || '');
        setIsIpv6Detected(Boolean(data.isIpv6Detected));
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
      toast.warning('Add at least one IPv4 address before enabling whitelisting');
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

  const handleAddIp = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const cleanIp = ipInput.trim().replace(/^::ffff:/i, '');
    if (!IPV4_REGEX.test(cleanIp)) {
      toast.error('Enter a valid IPv4 address (e.g. 203.0.113.25)');
      return;
    }

    try {
      setSubmitting(true);
      const shouldAutoEnable = whitelistedIps.length === 0 && !ipWhitelistEnabled;
      const { data } = await api.post('/dashboard/settings/ip-whitelist', {
        ip: cleanIp,
        label: labelInput.trim(),
        enable: shouldAutoEnable,
      });
      if (data?.success) {
        setIpWhitelistEnabled(Boolean(data.ipWhitelistEnabled));
        setWhitelistedIps(data.whitelistedIps || []);
        setIpInput('');
        setLabelInput('');
        toast.success(data.message || `IPv4 ${cleanIp} whitelisted`);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to whitelist IPv4');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddCurrentIp = async () => {
    if (!currentIp || !IPV4_REGEX.test(currentIp)) {
      toast.error('Could not detect a valid IPv4 address for your current connection');
      return;
    }
    setIpInput(currentIp);
    if (!labelInput.trim()) setLabelInput('My Server / Current IP');
  };

  const handleRemoveIp = async (entry) => {
    const ok = await confirm({
      title: 'Remove Whitelisted IPv4?',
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
        <FiRefreshCw className="spin" /> Loading IPv4 Whitelisting...
      </div>
    );
  }

  const isCurrentIpWhitelisted = Boolean(
    currentIp && whitelistedIps.some((item) => item.ip === currentIp)
  );

  return (
    <div className="pg-root">
      {/* Toolbar */}
      <div className="pg-toolbar">
        <div>
          <h3 className="ipw-title">IPv4 Whitelisting</h3>
          <p className="ipw-subtitle">
            Restrict your Gateway API (`x-api-key`) requests so only your trusted server IPv4 addresses are allowed.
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

      {/* Enforcement Toggle + Current IP Banner */}
      <div className="ipw-top-grid">
        <div className="pg-card">
          <div className="pg-card-body ipw-toggle-card">
            <div className="ipw-toggle-info">
              <div className="ipw-toggle-title">
                <FiShield /> API IPv4 Enforcement
              </div>
              <p className="ipw-toggle-desc">
                When enabled, PayIn, PayOut, Query, Bind UTR, and Balance API calls using your <code>x-api-key</code> are allowed only from the whitelisted IPv4 addresses below. Your web dashboard login stays accessible.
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
            <div>
              <div className="ipw-current-label"><FiGlobe /> Your Detected IPv4</div>
              <div className="ipw-current-value">
                {currentIp || (isIpv6Detected ? 'Connected via IPv6' : 'Not detected')}
              </div>
              {isIpv6Detected && rawDetectedIp && (
                <div style={{ fontSize: '0.74rem', color: '#b45309', marginTop: 4 }}>
                  Detected IPv6 ({rawDetectedIp}). Add your server&apos;s IPv4 &amp; send API calls via IPv4 (<code>-4</code> / <code>family: 4</code>).
                </div>
              )}
            </div>
            {currentIp && IPV4_REGEX.test(currentIp) && (
              isCurrentIpWhitelisted ? (
                <span className="ipw-whitelisted-pill">
                  <FiCheckCircle /> Whitelisted
                </span>
              ) : (
                <button
                  type="button"
                  className="pg-btn pg-btn-secondary pg-btn-sm"
                  onClick={handleAddCurrentIp}
                >
                  <FiPlus /> Use Current IP
                </button>
              )
            )}
          </div>
        </div>
      </div>

      {/* Add IPv4 Card */}
      <div className="pg-card">
        <div className="pg-card-header">
          <h4 className="pg-card-title">
            <span className="pg-card-title-icon"><FiPlus /></span>
            Add Server IPv4 Address
          </h4>
        </div>
        <div className="pg-card-body">
          <form onSubmit={handleAddIp} className="ipw-add-form">
            <div className="ipw-field-wrap">
              <label className="pg-label">IPv4 Address *</label>
              <input
                type="text"
                className="pg-field ipw-mono-input"
                placeholder="e.g. 203.0.113.25"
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
            Whitelisted IPv4 Addresses ({whitelistedIps.length} / 25)
          </h4>
        </div>
        <div className="pg-table-wrap">
          {whitelistedIps.length === 0 ? (
            <div className="pg-empty">
              <FiShield size={28} style={{ opacity: 0.45, marginBottom: 8 }} />
              <p>No IPv4 addresses whitelisted yet. Add your server IP above to secure your API.</p>
            </div>
          ) : (
            <table className="pg-table">
              <thead>
                <tr>
                  <th>IPv4 Address</th>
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
