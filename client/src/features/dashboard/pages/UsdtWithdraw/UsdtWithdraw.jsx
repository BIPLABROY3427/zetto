import { useEffect, useState } from 'react';
import {
  FiCheck,
  FiCopy,
  FiDollarSign,
  FiRefreshCw,
  FiSend,
  FiShield,
} from 'react-icons/fi';
import { toast } from 'react-toastify';
import Pagination from '../../../../components/ui/Pagination/Pagination';
import api from '../../../../services/apiClient';
import './UsdtWithdraw.css';

const TRC20_REGEX = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;

const statusClass = (s) => {
  if (s === 'completed') return 'pg-status pg-status-completed';
  if (s === 'pending') return 'pg-status pg-status-pending';
  return 'pg-status pg-status-failed';
};

const formatInr = (val) =>
  Number(val || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

const UsdtWithdraw = () => {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [copiedId, setCopiedId] = useState('');

  const [config, setConfig] = useState({ rateInr: 112, minUsdt: 1000, feePercent: 0, network: 'TRC20' });
  const [wallet, setWallet] = useState({ walletBalance: 0, frozenAmount: 0, availableBalance: 0 });
  const [requests, setRequests] = useState([]);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [pagination, setPagination] = useState(null);

  const [usdtAmount, setUsdtAmount] = useState('');
  const [trc20Address, setTrc20Address] = useState('');

  const fetchWithdrawals = async (targetPage = page, targetLimit = limit) => {
    try {
      setLoading(true);
      const { data } = await api.get('/dashboard/usdt-withdrawals', {
        params: { page: targetPage, limit: targetLimit },
      });
      if (data?.success) {
        setConfig(data.config || { rateInr: 112, minUsdt: 1000, feePercent: 0, network: 'TRC20' });
        setWallet(data.wallet || { walletBalance: 0, frozenAmount: 0, availableBalance: 0 });
        setRequests(data.data || []);
        setPagination(data.pagination || null);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load USDT withdrawals');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWithdrawals(page, limit);
  }, [page, limit]);

  const parsedUsdt = Number(usdtAmount || 0);
  const validUsdt = Number.isFinite(parsedUsdt) && parsedUsdt > 0 ? parsedUsdt : 0;
  const inrDeduction = Math.round(validUsdt * config.rateInr * 100) / 100;
  const maxWithdrawableUsdt = Math.floor((wallet.availableBalance / config.rateInr) * 100) / 100;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    if (!Number.isFinite(parsedUsdt) || parsedUsdt < config.minUsdt) {
      toast.error(`Minimum USDT withdraw is ${config.minUsdt} USDT`);
      return;
    }

    const cleanedAddress = trc20Address.trim();
    if (!TRC20_REGEX.test(cleanedAddress)) {
      toast.error('Please enter a valid USDT TRC20 address (starts with T, 34 characters)');
      return;
    }

    if (inrDeduction > wallet.availableBalance) {
      toast.error(`Insufficient available wallet balance (Need ₹${formatInr(inrDeduction)})`);
      return;
    }

    try {
      setSubmitting(true);
      const { data } = await api.post('/dashboard/usdt-withdrawals', {
        usdtAmount: parsedUsdt,
        trc20Address: cleanedAddress,
      });
      if (data?.success) {
        toast.success(data.message || 'USDT withdraw request submitted!');
        setUsdtAmount('');
        fetchWithdrawals(1, limit);
        if (page !== 1) setPage(1);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit USDT withdrawal');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async (value, id) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(''), 1500);
    } catch {
      toast.error('Failed to copy');
    }
  };

  return (
    <div className="pg-root">
      <div className="pg-toolbar">
        <div>
          <h3 className="sa-heading" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FiDollarSign style={{ color: '#059669' }} /> USDT Withdraw (TRC20)
          </h3>
          <p className="sa-sub">
            Convert your wallet balance directly to USDT TRC20 at ₹{config.rateInr} per USDT with 0% extra fee.
          </p>
        </div>
        <button className="pg-btn pg-btn-secondary" onClick={() => fetchWithdrawals(page, limit)}>
          <FiRefreshCw /> Refresh
        </button>
      </div>

      <div className="uw-grid">
        {/* Form Card */}
        <div className="pg-card">
          <div className="pg-card-header">
            <h4 className="pg-card-title">
              <span className="pg-card-title-icon" style={{ background: '#ecfdf5', color: '#047857' }}><FiSend /></span>
              Request USDT Withdrawal
            </h4>
            <span className="pg-badge pg-badge-green">TRC20 Only</span>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="pg-card-body pg-form">
              <div className="pg-form-row">
                <label className="pg-label" htmlFor="trc20-address">
                  <span className="pg-label-req">*</span> Your USDT TRC20 Wallet Address
                </label>
                <input
                  id="trc20-address"
                  type="text"
                  required
                  className="pg-field"
                  style={{ fontFamily: 'monospace' }}
                  placeholder="Enter TRC20 address (starts with T...)"
                  value={trc20Address}
                  onChange={(e) => setTrc20Address(e.target.value)}
                />
                <span className="pg-help-text">
                  Network: TRON (TRC20). Double-check your USDT ID before submitting.
                </span>
              </div>

              <div className="pg-form-row">
                <label className="pg-label" htmlFor="usdt-amount">
                  <span className="pg-label-req">*</span> Amount (USDT)
                </label>
                <input
                  id="usdt-amount"
                  type="number"
                  step="0.01"
                  min={config.minUsdt}
                  required
                  className="pg-field"
                  placeholder={`Minimum ${config.minUsdt} USDT`}
                  value={usdtAmount}
                  onChange={(e) => setUsdtAmount(e.target.value)}
                />
                <div className="uw-quick-row">
                  {[1000, 1500, 2500, 5000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className="uw-quick-chip"
                      onClick={() => setUsdtAmount(String(preset))}
                    >
                      {preset} USDT
                    </button>
                  ))}
                  {maxWithdrawableUsdt >= config.minUsdt && (
                    <button
                      type="button"
                      className="uw-quick-chip"
                      onClick={() => setUsdtAmount(String(maxWithdrawableUsdt))}
                    >
                      Max ({maxWithdrawableUsdt} USDT)
                    </button>
                  )}
                </div>
              </div>

              <div className="uw-summary-box">
                <div className="uw-summary-line">
                  <span>USDT Rate</span>
                  <strong>1 USDT = ₹{config.rateInr}</strong>
                </div>
                <div className="uw-summary-line">
                  <span>Withdrawal Fee</span>
                  <strong style={{ color: '#16a34a' }}>₹0 (0% Fee)</strong>
                </div>
                <div className="uw-summary-line">
                  <span>Wallet Balance Deduction</span>
                  <strong style={{ color: '#dc2626', fontSize: '0.95rem' }}>
                    ₹{formatInr(inrDeduction)}
                  </strong>
                </div>
              </div>

              <button
                type="submit"
                className="pg-btn pg-btn-primary"
                style={{ width: '100%', justifyContent: 'center', marginTop: 4 }}
                disabled={submitting}
              >
                {submitting ? 'Submitting Request...' : `Submit Withdraw (${validUsdt || 0} USDT)`}
              </button>
            </div>
          </form>
        </div>

        {/* Info & Wallet Summary */}
        <div className="uw-info-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, color: '#065f46', fontSize: '0.95rem' }}>
            <FiShield /> Wallet &amp; Conversion Summary
          </div>

          <div className="uw-rate-row">
            <div className="uw-rate-box">
              <div className="uw-rate-label">Available Balance</div>
              <div className="uw-rate-val">₹{formatInr(wallet.availableBalance)}</div>
              <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: 2 }}>
                Total: ₹{formatInr(wallet.walletBalance)} {wallet.frozenAmount > 0 ? `(₹${formatInr(wallet.frozenAmount)} frozen)` : ''}
              </div>
            </div>
            <div className="uw-rate-box">
              <div className="uw-rate-label">Max USDT Available</div>
              <div className="uw-rate-val">{maxWithdrawableUsdt} USDT</div>
              <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: 2 }}>
                @ ₹{config.rateInr} per USDT
              </div>
            </div>
            <div className="uw-rate-box">
              <div className="uw-rate-label">Minimum Withdraw</div>
              <div className="uw-rate-val">{config.minUsdt} USDT</div>
              <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: 2 }}>
                ₹{formatInr(config.minUsdt * config.rateInr)} equivalent
              </div>
            </div>
            <div className="uw-rate-box">
              <div className="uw-rate-label">USDT Withdraw Fee</div>
              <div className="uw-rate-val" style={{ color: '#16a34a' }}>0% (Free)</div>
              <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: 2 }}>
                Rate: ₹{config.rateInr} / USDT
              </div>
            </div>
          </div>

          <div style={{ fontSize: '0.8rem', color: '#334155', lineHeight: 1.55, background: '#ffffff', padding: '0.75rem 0.9rem', borderRadius: 10, border: '1px solid #d1fae5' }}>
            • Wallet balance (₹{config.rateInr} × USDT) is deducted immediately when you submit a request.<br />
            • Superadmin verifies &amp; sends USDT to your <strong>TRC20</strong> address.<br />
            • If rejected, the deducted INR amount is automatically refunded back to your wallet.
          </div>
        </div>
      </div>

      {/* History Table */}
      <div className="pg-card">
        <div className="pg-card-header">
          <h4 className="pg-card-title">
            <span className="pg-card-title-icon"><FiDollarSign /></span>
            My USDT Withdrawal Requests
          </h4>
          <span className="tk-count">{pagination?.totalRecords || requests.length} requests</span>
        </div>
        <div className="pg-table-wrap">
          {loading ? (
            <div className="pg-loading">Loading USDT requests...</div>
          ) : requests.length === 0 ? (
            <div className="pg-empty"><p>No USDT withdrawal requests yet</p></div>
          ) : (
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Request ID</th>
                  <th>USDT</th>
                  <th>INR Deducted</th>
                  <th>TRC20 Address</th>
                  <th>Status</th>
                  <th>TX Hash / Note</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((item) => (
                  <tr key={item._id}>
                    <td style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: 'var(--primary)' }}>
                      {item.requestId}
                    </td>
                    <td style={{ fontWeight: 700, color: '#047857' }}>{item.usdtAmount} USDT</td>
                    <td style={{ fontWeight: 600 }}>₹{formatInr(item.inrAmount)}</td>
                    <td>
                      <div className="uw-address-cell">
                        <span>{item.trc20Address}</span>
                        <button
                          type="button"
                          className="pg-btn pg-btn-secondary pg-btn-sm"
                          style={{ padding: '2px 6px' }}
                          onClick={() => handleCopy(item.trc20Address, item._id)}
                          title="Copy TRC20 address"
                        >
                          {copiedId === item._id ? <FiCheck /> : <FiCopy />}
                        </button>
                      </div>
                    </td>
                    <td><span className={statusClass(item.status)}>{item.status}</span></td>
                    <td style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', maxWidth: 220, wordBreak: 'break-all' }}>
                      {item.txHash && <div><strong>TX:</strong> {item.txHash}</div>}
                      {item.adminNote && <div>{item.adminNote}</div>}
                      {!item.txHash && !item.adminNote && '—'}
                    </td>
                    <td style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                      {new Date(item.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {pagination && (
            <Pagination
              pagination={pagination}
              onPageChange={setPage}
              onLimitChange={(newLimit) => { setLimit(newLimit); setPage(1); }}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default UsdtWithdraw;
