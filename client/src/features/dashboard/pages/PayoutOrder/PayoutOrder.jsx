import { useEffect, useState } from 'react';
import {
  FiArrowUpRight,
  FiDownload,
  FiPlus,
  FiRefreshCw,
  FiRotateCw,
  FiSearch,
  FiSend,
  FiX
} from 'react-icons/fi';
import { toast } from 'react-toastify';
import MobileActionGuideBanner, {
  PAYOUT_GUIDE_SEEN_KEY,
  useMobileGuide,
} from '../../../../components/ui/MobileActionGuide/MobileActionGuide';
import Pagination from '../../../../components/ui/Pagination/Pagination';
import api from '../../../../services/apiClient';
import { exportToCsv } from '../../../../utils/exportCsv';
import './PayoutOrder.css';

const PAYOUT_LAST_ACCOUNT_KEY = 'getway_last_payout_account';

const loadSavedPayoutAccount = () => {
  try {
    const raw = localStorage.getItem(PAYOUT_LAST_ACCOUNT_KEY);
    if (!raw) return { accountNumber: '', ifscCode: '', accountName: '' };
    const parsed = JSON.parse(raw);
    return {
      accountNumber: String(parsed?.accountNumber || ''),
      ifscCode: String(parsed?.ifscCode || '').toUpperCase(),
      accountName: String(parsed?.accountName || ''),
    };
  } catch {
    return { accountNumber: '', ifscCode: '', accountName: '' };
  }
};

const savePayoutAccount = (details) => {
  try {
    localStorage.setItem(
      PAYOUT_LAST_ACCOUNT_KEY,
      JSON.stringify({
        accountNumber: String(details.accountNumber || '').trim(),
        ifscCode: String(details.ifscCode || '').trim().toUpperCase(),
        accountName: String(details.accountName || '').trim(),
      })
    );
  } catch {
    // ignore storage errors
  }
};

const statusClass = (s) => {
  if (s === 'completed' || s === 'success' || s === 'sent') return 'pg-status pg-status-completed';
  if (s === 'pending' || s === 'queued' || s === 'pending_retry') return 'pg-status pg-status-pending';
  return 'pg-status pg-status-failed';
};

const PayoutOrder = () => {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [pagination, setPagination] = useState(null);
  const { showGuide, dismissGuide } = useMobileGuide(PAYOUT_GUIDE_SEEN_KEY);

  // Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [accountName, setAccountName] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  const fetchTransactions = async () => {
    try {
      setLoading(true);
      const res = await api.get('/dashboard/transactions', {
        params: { type: 'withdrawal', search, status, page, limit }
      });

      setData(res.data.data || []);
      setPagination(res.data.pagination);
    } catch {
      toast.error('Failed to fetch Payout Orders');
    } finally {
      setLoading(false);
    }
  };

  const handleSyncStatus = async (orderNo) => {
    const toastId = toast.loading('Syncing with gateway...');
    try {
      const res = await api.get('/v1/gateway/payout/query', { params: { orderNo } });
      toast.dismiss(toastId);
      if (res.data.success) {
        toast.success(`Status updated: ${res.data.status}`);
        fetchTransactions();
      }
    } catch (err) {
      toast.dismiss(toastId);
      toast.error(err.response?.data?.message || 'Failed to sync status');
    }
  };

  const handleResendWebhook = async (id) => {
    const toastId = toast.loading('Resending webhook...');
    try {
      const res = await api.post(`/dashboard/transactions/${id}/resend-webhook`);
      toast.dismiss(toastId);
      if (res.data.success) {
        toast.success(res.data.message);
        fetchTransactions();
      }
    } catch (err) {
      toast.dismiss(toastId);
      toast.error(err.response?.data?.message || 'Failed to resend webhook');
    }
  };

  useEffect(() => { fetchTransactions(); }, [status, page, limit]);

  const handleSearch = (e) => { e.preventDefault(); setPage(1); fetchTransactions(); };

  const handleExport = () => {
    const exportData = data.map(tx => ({
      'Order ID': tx.transactionId,
      'Amount': tx.amount,
      'Currency': 'INR',
      'Status': tx.status,
      'Webhook Status': tx.webhookStatus,
      'Date': new Date(tx.createdAt).toLocaleString()
    }));
    exportToCsv(exportData, 'Payouts_Export');
  };

  const resetForm = () => {
    const saved = loadSavedPayoutAccount();
    setAmount('');
    setDescription('');
    setAccountNumber(saved.accountNumber);
    setIfscCode(saved.ifscCode);
    setAccountName(saved.accountName);
  };

  const handleClearSavedAccount = () => {
    try {
      localStorage.removeItem(PAYOUT_LAST_ACCOUNT_KEY);
    } catch {
      // ignore storage errors
    }
    setAccountNumber('');
    setIfscCode('');
    setAccountName('');
  };

  const handleCreatePayout = async (e) => {
    e.preventDefault();
    if (!amount || Number(amount) < 100) return toast.error('Minimum amount is ₹100');
    if (!accountNumber || !ifscCode || !accountName) return toast.error('Please fill all bank details');
    const cleanedDetails = {
      accountNumber: accountNumber.trim(),
      ifscCode: ifscCode.trim().toUpperCase(),
      accountName: accountName.trim(),
    };
    savePayoutAccount(cleanedDetails);
    try {
      setCreating(true);
      const res = await api.post('/v1/gateway/payout', {
        amount: Number(amount),
        description: description || 'Manual Payout Request',
        bankDetails: cleanedDetails
      });
      if (res.data.success) {
        toast.success('Payout request submitted!');
        setIsModalOpen(false);
        resetForm();
        fetchTransactions();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create payout');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="pg-root">
      {/* Toolbar */}
      <div className="pg-toolbar">
        <div className="pg-filters">
          <select className="pg-select" value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}>
            <option value="all">All Status</option>
            <option value="completed">Completed</option>
            <option value="pending">Pending</option>
            <option value="queued">Queued</option>
            <option value="failed">Failed</option>
          </select>
          <form className="pg-search-form" onSubmit={handleSearch} style={{ display: 'flex', gap: '8px' }}>
            <input type="text" className="pg-input pout-search-input" placeholder="Search order ID..." value={search} onChange={e => setSearch(e.target.value)} />
            <button type="submit" className="pg-btn pg-btn-secondary"><FiSearch /></button>
          </form>
        </div>
        <div className="pg-actions" style={{ display: 'flex', gap: '8px' }}>
          <button className="pg-btn pg-btn-secondary" onClick={handleExport}>
            <FiDownload /> Export
          </button>
          <button
            className={`pg-btn pg-btn-primary${showGuide ? ' mobile-guide-focus-btn' : ''}`}
            onClick={() => {
              dismissGuide();
              resetForm();
              setIsModalOpen(true);
            }}
          >
            <FiPlus /> Create Payout Request
          </button>
        </div>
      </div>

      <MobileActionGuideBanner
        show={showGuide}
        title="Create Your First Payout Request"
        description="Tap Create Payout Request above, enter ₹100 or more with your bank details to submit your first payout."
        ctaLabel="Open Request Payout"
        onAction={() => {
          resetForm();
          setIsModalOpen(true);
        }}
        onDismiss={dismissGuide}
      />

      {/* Table Card */}
      <div className="pg-card">
        <div className="pg-card-header">
          <h4 className="pg-card-title">
            <span className="pg-card-title-icon"><FiArrowUpRight /></span>
            Payout Orders
          </h4>
          <span className="pout-count-badge">{data.length} records</span>
        </div>
        <div className="pg-table-wrap">
          {loading ? (
            <div className="pg-loading"><FiRefreshCw className="spin" /> Loading...</div>
          ) : (
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Amount</th>
                  <th>Tax/Fee</th>
                  <th>Account Details</th>
                  <th>Status</th>
                  <th>Webhook</th>
                  <th>Date & Time</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.length === 0 ? (
                  <tr><td colSpan="8">
                    <div className="pg-empty"><p>No payout orders found</p></div>
                  </td></tr>
                ) : data.map(tx => (
                  <tr key={tx._id}>
                    <td className="pout-order-id">
                      <div>{tx.transactionId}</div>
                      {tx.gatewayOrderId && (
                        <div style={{ fontSize: '0.8rem', color: 'var(--primary)', marginTop: '2px', fontFamily: 'monospace' }}>
                          UTR: {tx.gatewayOrderId}
                        </div>
                      )}
                    </td>
                    <td className="pout-amount">₹{Number(tx.amount).toLocaleString('en-IN')}</td>
                    <td className="pout-amount" style={{ color: '#ef4444' }}>₹{Number(tx.commissionAmount || 0).toLocaleString('en-IN')}</td>
                    <td className="pout-details">
                      {tx.customerDetails?.accountNumber ? (
                        <div style={{ fontSize: '0.85rem', lineHeight: '1.2' }}>
                          <div style={{ fontWeight: 600 }}>{tx.customerDetails.accountName || '-'}</div>
                          <div style={{ color: 'var(--text-secondary)' }}>{tx.customerDetails.accountNumber} / {tx.customerDetails.ifscCode}</div>
                        </div>
                      ) : '-'}
                    </td>
                    <td><span className={statusClass(tx.status)}>{tx.status === 'queued' ? 'pending' : tx.status}</span></td>
                    <td>
                      <span className={statusClass(tx.webhookStatus || 'pending')}>
                        {tx.webhookStatus || 'pending'}
                      </span>
                    </td>
                    <td className="pout-date">{new Date(tx.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                    <td style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      {tx.status === 'pending' && (
                        <button
                          className="pg-btn pg-btn-secondary pg-btn-sm"
                          onClick={() => handleSyncStatus(tx.transactionId)}
                          title="Sync with Upstream"
                        >
                          <FiRefreshCw />
                        </button>
                      )}
                      <button
                        className="pg-btn pg-btn-secondary pg-btn-sm"
                        onClick={() => handleResendWebhook(tx._id)}
                        title="Resend Webhook"
                      >
                        <FiRotateCw />
                      </button>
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

      {/* Create Payout Modal */}
      {isModalOpen && (
        <div className="pg-modal-backdrop" onClick={e => e.target === e.currentTarget && setIsModalOpen(false)}>
          <div className="pg-modal">
            <div className="pg-modal-header">
              <h3 className="pg-modal-title">
                <FiSend style={{ marginRight: 8, color: 'var(--primary)' }} />
                Request Payout
              </h3>
              <button className="pg-modal-close" onClick={() => setIsModalOpen(false)}><FiX /></button>
            </div>
            <form onSubmit={handleCreatePayout}>
              <div className="pg-modal-body pg-form">
                <div className="pg-form-row">
                  <label className="pg-label"><span className="pg-label-req">*</span> Amount (INR)</label>
                  <input type="number" min="100" required className="pg-field"
                    placeholder="Minimum ₹100" value={amount} onChange={e => setAmount(e.target.value)} />
                </div>
                <div className="pg-form-row-2">
                  <div className="pg-form-row">
                    <label className="pg-label"><span className="pg-label-req">*</span> Account Number</label>
                    <input type="text" required className="pg-field"
                      placeholder="e.g. 1234567890" value={accountNumber} onChange={e => setAccountNumber(e.target.value)} />
                  </div>
                  <div className="pg-form-row">
                    <label className="pg-label"><span className="pg-label-req">*</span> IFSC Code</label>
                    <input type="text" required className="pg-field"
                      placeholder="e.g. SBIN0001234" value={ifscCode} onChange={e => setIfscCode(e.target.value.toUpperCase())} />
                  </div>
                </div>
                <div className="pg-form-row">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label className="pg-label"><span className="pg-label-req">*</span> Account Holder Name</label>
                    {(accountNumber || ifscCode || accountName) && (
                      <button
                        type="button"
                        onClick={handleClearSavedAccount}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--primary)',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      >
                        Clear Saved Account
                      </button>
                    )}
                  </div>
                  <input type="text" required className="pg-field"
                    placeholder="e.g. John Doe" value={accountName} onChange={e => setAccountName(e.target.value)} />
                </div>
                <div className="pg-form-row">
                  <label className="pg-label">Description (Optional)</label>
                  <input type="text" className="pg-field"
                    placeholder="e.g. Vendor Payment" value={description} onChange={e => setDescription(e.target.value)} />
                </div>
              </div>
              <div className="pg-modal-footer">
                <button type="button" className="pg-btn pg-btn-secondary" onClick={() => setIsModalOpen(false)}>Cancel</button>
                <button type="submit" className="pg-btn pg-btn-primary" disabled={creating}>
                  {creating ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default PayoutOrder;
