import { useEffect, useState } from 'react';
import { FiArrowDownLeft, FiCheckCircle, FiLink, FiRefreshCw } from 'react-icons/fi';
import { toast } from 'react-toastify';
import api from '../../../../services/apiClient';
import './PayinOrder.css';

const BindUtr = () => {
  const [orderNo, setOrderNo] = useState('');
  const [utr, setUtr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);

  const [pendingOrders, setPendingOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(true);

  const fetchPendingPayins = async () => {
    try {
      setLoadingOrders(true);
      const { data } = await api.get('/dashboard/transactions', {
        params: { type: 'payment', status: 'pending', page: 1, limit: 15 },
      });
      setPendingOrders(data?.data || []);
    } catch {
      toast.error('Failed to load pending PayIn orders');
    } finally {
      setLoadingOrders(false);
    }
  };

  useEffect(() => {
    fetchPendingPayins();
  }, []);

  const handleBindSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    const cleanOrder = orderNo.trim();
    const cleanUtr = utr.trim();

    if (!cleanOrder || !cleanUtr) {
      toast.warning('Please enter both Order No and UTR number');
      return;
    }

    try {
      setSubmitting(true);
      setResult(null);
      const { data } = await api.post('/v1/gateway/payin/bind', {
        orderNo: cleanOrder,
        utr: cleanUtr,
      });
      toast.success(data?.message || 'UTR bound successfully!');
      setResult(data);
      setUtr('');
      fetchPendingPayins();
    } catch (err) {
      const errMsg = err.response?.data?.message || 'Failed to bind UTR';
      toast.error(errMsg);
      setResult({ success: false, message: errMsg, data: err.response?.data?.data || null });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pg-root">
      <div className="pg-toolbar">
        <div>
          <h3 className="sa-heading" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FiLink style={{ color: 'var(--primary)' }} /> UPI / Bind UTR
          </h3>
          <p className="sa-sub">
            Bind a customer UTR / RRN number to a pending PayIn Order ID via AeroPay (/api/payIn/bind).
          </p>
        </div>
        <button className="pg-btn pg-btn-secondary" onClick={fetchPendingPayins}>
          <FiRefreshCw /> Refresh Pending Orders
        </button>
      </div>

      {/* Bind UTR Form */}
      <div className="pg-card" style={{ marginBottom: '1.25rem' }}>
        <div className="pg-card-header">
          <h4 className="pg-card-title">
            <span className="pg-card-title-icon"><FiLink /></span>
            Bind UTR to Order
          </h4>
        </div>
        <form onSubmit={handleBindSubmit}>
          <div className="pg-card-body pg-form">
            <div className="pg-form-row-2">
              <div className="pg-form-row">
                <label className="pg-label" htmlFor="bind-order-no">
                  <span className="pg-label-req">*</span> Order No (PayIn Order ID)
                </label>
                <input
                  id="bind-order-no"
                  type="text"
                  required
                  className="pg-field"
                  style={{ fontFamily: 'monospace' }}
                  placeholder="e.g. PAY_1796481736003_au2e4"
                  value={orderNo}
                  onChange={(e) => setOrderNo(e.target.value)}
                />
              </div>

              <div className="pg-form-row">
                <label className="pg-label" htmlFor="bind-utr">
                  <span className="pg-label-req">*</span> UTR / RRN Number
                </label>
                <input
                  id="bind-utr"
                  type="text"
                  required
                  className="pg-field"
                  style={{ fontFamily: 'monospace' }}
                  placeholder="e.g. 435812345678"
                  value={utr}
                  onChange={(e) => setUtr(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="pg-btn pg-btn-primary" disabled={submitting}>
                {submitting ? 'Binding UTR...' : 'Bind UTR Now'}
              </button>
            </div>

            {result && (
              <div
                style={{
                  marginTop: '0.5rem',
                  padding: '0.85rem 1rem',
                  borderRadius: '10px',
                  background: result.success ? '#f0fdf4' : '#fef2f2',
                  border: `1px solid ${result.success ? '#bbf7d0' : '#fecaca'}`,
                  color: result.success ? '#166534' : '#b91c1c',
                  fontSize: '0.86rem',
                }}
              >
                <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                  {result.success && <FiCheckCircle />}
                  <span>{result.message}</span>
                </div>
                {result.data && (
                  <pre style={{ marginTop: 8, marginBottom: 0, fontSize: '0.78rem', whiteSpace: 'pre-wrap' }}>
                    {JSON.stringify(result.data, null, 2)}
                  </pre>
                )}
              </div>
            )}
          </div>
        </form>
      </div>

      {/* Pending PayIn Orders Quick Select */}
      <div className="pg-card">
        <div className="pg-card-header">
          <h4 className="pg-card-title">
            <span className="pg-card-title-icon"><FiArrowDownLeft /></span>
            Pending PayIn Orders (Quick Select)
          </h4>
          <span className="po-count-badge">{pendingOrders.length} pending</span>
        </div>
        <div className="pg-table-wrap">
          {loadingOrders ? (
            <div className="pg-loading">Loading pending orders...</div>
          ) : pendingOrders.length === 0 ? (
            <div className="pg-empty"><p>No pending PayIn orders found</p></div>
          ) : (
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Amount</th>
                  <th>Current UTR</th>
                  <th>Created</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {pendingOrders.map((tx) => (
                  <tr key={tx._id}>
                    <td className="po-order-id">{tx.transactionId}</td>
                    <td className="po-amount">₹{Number(tx.amount || 0).toLocaleString('en-IN')}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>
                      {tx.gatewayOrderId || '—'}
                    </td>
                    <td className="po-date">
                      {new Date(tx.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="pg-btn pg-btn-secondary pg-btn-sm"
                        onClick={() => setOrderNo(tx.transactionId)}
                      >
                        Select Order
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

export default BindUtr;
