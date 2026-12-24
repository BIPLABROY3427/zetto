import { useEffect, useState } from 'react';
import {
  FiCheck,
  FiCopy,
  FiDollarSign,
  FiRefreshCw,
  FiSearch,
  FiX,
} from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import Pagination from '../../../../components/ui/Pagination/Pagination';
import api from '../../../../services/apiClient';
import '../UsdtWithdraw/UsdtWithdraw.css';

const statusClass = (s) => {
  if (s === 'completed') return 'pg-status pg-status-completed';
  if (s === 'pending') return 'pg-status pg-status-pending';
  return 'pg-status pg-status-failed';
};

const formatInr = (val) =>
  Number(val || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

const SuperAdminUsdt = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [requests, setRequests] = useState([]);
  const [summary, setSummary] = useState({
    pendingCount: 0,
    pendingUsdt: 0,
    pendingInr: 0,
    completedCount: 0,
    completedUsdt: 0,
    completedInr: 0,
    rejectedCount: 0,
  });

  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(15);
  const [pagination, setPagination] = useState(null);
  const [copiedId, setCopiedId] = useState('');

  // Action Modal
  const [actionModal, setActionModal] = useState({
    open: false,
    item: null,
    action: 'approve',
    txHash: '',
    adminNote: '',
    submitting: false,
  });

  const fetchAdminRequests = async () => {
    try {
      setLoading(true);
      const { data } = await api.get('/dashboard/admin/usdt-withdrawals', {
        params: { status, search, page, limit },
      });
      if (data?.success) {
        setRequests(data.data || []);
        setSummary(data.summary || summary);
        setPagination(data.pagination || null);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load USDT withdrawal requests');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchAdminRequests();
    }, 250);
    return () => clearTimeout(timer);
  }, [status, search, page, limit]);

  const handleCopy = async (value, id) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      toast.success('TRC20 address copied!');
      setTimeout(() => setCopiedId(''), 1500);
    } catch {
      toast.error('Failed to copy');
    }
  };

  const openActionModal = (item, action) => {
    setActionModal({
      open: true,
      item,
      action,
      txHash: '',
      adminNote: '',
      submitting: false,
    });
  };

  const closeActionModal = () => {
    setActionModal({
      open: false,
      item: null,
      action: 'approve',
      txHash: '',
      adminNote: '',
      submitting: false,
    });
  };

  const handleProcessRequest = async (e) => {
    e.preventDefault();
    if (!actionModal.item || actionModal.submitting) return;
    try {
      setActionModal((prev) => ({ ...prev, submitting: true }));
      const { data } = await api.put(
        `/dashboard/admin/usdt-withdrawals/${actionModal.item._id}`,
        {
          action: actionModal.action,
          txHash: actionModal.txHash,
          adminNote: actionModal.adminNote,
        }
      );
      toast.success(data?.message || 'USDT withdrawal updated!');
      closeActionModal();
      fetchAdminRequests();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update request');
      setActionModal((prev) => ({ ...prev, submitting: false }));
    }
  };

  return (
    <div className="pg-root">
      <div className="pg-toolbar">
        <div>
          <h3 className="sa-heading" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FiDollarSign style={{ color: '#059669' }} /> Superadmin USDT Withdrawals (TRC20)
          </h3>
          <p className="sa-sub">
            Review user USDT TRC20 withdraw requests (@ ₹112/USDT), mark completed with TX hash, or reject to refund wallet.
          </p>
        </div>
        <button className="pg-btn pg-btn-secondary" onClick={fetchAdminRequests}>
          <FiRefreshCw /> Refresh
        </button>
      </div>

      {/* KPI Summary Cards */}
      <div className="pg-stats-row">
        <div className="pg-stat-card">
          <div className="sa-stat-icon amber"><FiDollarSign /></div>
          <div className="pg-stat-label">Pending Requests</div>
          <div className="pg-stat-val" style={{ color: '#b45309' }}>{summary.pendingCount}</div>
          <div className="pg-stat-sub">
            {summary.pendingUsdt} USDT (₹{formatInr(summary.pendingInr)})
          </div>
        </div>
        <div className="pg-stat-card">
          <div className="sa-stat-icon green"><FiCheck /></div>
          <div className="pg-stat-label">Completed USDT Payouts</div>
          <div className="pg-stat-val green">{summary.completedCount}</div>
          <div className="pg-stat-sub">
            {summary.completedUsdt} USDT (₹{formatInr(summary.completedInr)})
          </div>
        </div>
        <div className="pg-stat-card">
          <div className="sa-stat-icon blue"><FiX /></div>
          <div className="pg-stat-label">Rejected &amp; Refunded</div>
          <div className="pg-stat-val" style={{ color: '#dc2626' }}>{summary.rejectedCount}</div>
          <div className="pg-stat-sub">Rate: ₹112 / USDT · Fee: 0%</div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="pg-card">
        <div
          className="pg-card-header"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}
        >
          <h4 className="pg-card-title">
            <span className="pg-card-title-icon"><FiDollarSign /></span>
            All USDT Withdrawal Requests
          </h4>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div className="um-search-wrap">
              <span className="um-search-icon"><FiSearch /></span>
              <input
                type="text"
                className="pg-input um-search"
                style={{ minWidth: 220 }}
                placeholder="Search ID, TRC20, user..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              />
            </div>
            <select
              className="pg-select"
              value={status}
              onChange={(e) => { setStatus(e.target.value); setPage(1); }}
            >
              <option value="all">All Status</option>
              <option value="pending">Pending</option>
              <option value="completed">Completed</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
        </div>

        <div className="pg-table-wrap">
          {loading ? (
            <div className="pg-loading">Loading USDT requests...</div>
          ) : requests.length === 0 ? (
            <div className="pg-empty"><p>No USDT withdrawal requests found</p></div>
          ) : (
            <table className="pg-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Request ID</th>
                  <th>USDT Amount</th>
                  <th>INR Deducted</th>
                  <th>TRC20 Address</th>
                  <th>Status</th>
                  <th>TX Hash / Note</th>
                  <th>Date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((item) => (
                  <tr key={item._id}>
                    <td>
                      <div
                        className="um-user-name"
                        onClick={() => item.merchantId?._id && navigate(`/dashboard/users/${item.merchantId._id}`)}
                      >
                        {item.merchantId?.name || 'User'}
                      </div>
                      <div className="um-email" style={{ fontSize: '0.75rem' }}>{item.merchantId?.email}</div>
                    </td>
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
                    <td style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', maxWidth: 190, wordBreak: 'break-all' }}>
                      {item.txHash && <div><strong>TX:</strong> {item.txHash}</div>}
                      {item.adminNote && <div>{item.adminNote}</div>}
                      {!item.txHash && !item.adminNote && '—'}
                    </td>
                    <td style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                      {new Date(item.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                    </td>
                    <td>
                      {item.status === 'pending' ? (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="pg-btn pg-btn-primary pg-btn-sm"
                            style={{ background: '#16a34a', borderColor: '#16a34a' }}
                            onClick={() => openActionModal(item, 'approve')}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            className="pg-btn pg-btn-danger pg-btn-sm"
                            onClick={() => openActionModal(item, 'reject')}
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Processed</span>
                      )}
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

      {/* Approve / Reject Modal */}
      {actionModal.open && actionModal.item && (
        <div
          className="pg-modal-backdrop"
          onClick={(e) => e.target === e.currentTarget && closeActionModal()}
        >
          <div className="pg-modal pg-modal-sm">
            <div className="pg-modal-header">
              <h3 className="pg-modal-title">
                {actionModal.action === 'approve'
                  ? `Approve USDT Withdraw (${actionModal.item.usdtAmount} USDT)`
                  : `Reject & Refund (${actionModal.item.usdtAmount} USDT)`}
              </h3>
              <button type="button" className="pg-modal-close" onClick={closeActionModal}>
                <FiX />
              </button>
            </div>
            <form onSubmit={handleProcessRequest}>
              <div className="pg-modal-body pg-form">
                <div className="uw-summary-box">
                  <div className="uw-summary-line">
                    <span>User</span>
                    <strong>{actionModal.item.merchantId?.name}</strong>
                  </div>
                  <div className="uw-summary-line">
                    <span>USDT Amount</span>
                    <strong style={{ color: '#047857' }}>{actionModal.item.usdtAmount} USDT</strong>
                  </div>
                  <div className="uw-summary-line">
                    <span>INR Deducted</span>
                    <strong>₹{formatInr(actionModal.item.inrAmount)}</strong>
                  </div>
                  <div className="uw-summary-line">
                    <span>TRC20 Address</span>
                    <strong style={{ fontFamily: 'monospace', fontSize: '0.76rem', wordBreak: 'break-all' }}>
                      {actionModal.item.trc20Address}
                    </strong>
                  </div>
                </div>

                {actionModal.action === 'approve' && (
                  <div className="pg-form-row">
                    <label className="pg-label">TRON TX Hash (Optional)</label>
                    <input
                      type="text"
                      className="pg-field"
                      placeholder="Paste TRC20 transaction hash"
                      value={actionModal.txHash}
                      onChange={(e) => setActionModal((prev) => ({ ...prev, txHash: e.target.value }))}
                    />
                  </div>
                )}

                <div className="pg-form-row">
                  <label className="pg-label">
                    {actionModal.action === 'approve' ? 'Admin Note (Optional)' : 'Rejection Reason (Optional)'}
                  </label>
                  <input
                    type="text"
                    className="pg-field"
                    placeholder={actionModal.action === 'approve' ? 'e.g. Sent via TRC20' : 'e.g. Invalid TRC20 address'}
                    value={actionModal.adminNote}
                    onChange={(e) => setActionModal((prev) => ({ ...prev, adminNote: e.target.value }))}
                  />
                </div>
              </div>
              <div className="pg-modal-footer">
                <button
                  type="button"
                  className="pg-btn pg-btn-secondary"
                  onClick={closeActionModal}
                  disabled={actionModal.submitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`pg-btn ${actionModal.action === 'approve' ? 'pg-btn-primary' : 'pg-btn-danger'}`}
                  disabled={actionModal.submitting}
                >
                  {actionModal.submitting
                    ? 'Processing...'
                    : actionModal.action === 'approve'
                      ? 'Confirm & Complete'
                      : `Reject & Refund ₹${formatInr(actionModal.item.inrAmount)}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default SuperAdminUsdt;
