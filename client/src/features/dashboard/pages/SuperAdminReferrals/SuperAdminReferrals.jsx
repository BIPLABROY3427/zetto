import { useEffect, useState } from 'react';
import {
  FiAward,
  FiDollarSign,
  FiGift,
  FiPercent,
  FiRefreshCw,
  FiTrendingUp,
} from 'react-icons/fi';
import { toast } from 'react-toastify';
import api from '../../../../services/apiClient';
import '../Refer/ReferAndEarn.css';

const formatInr = (val) =>
  Number(val || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

const rankBadgeClass = (rank) => {
  if (rank === 1) return 'rf-rank-pill top1';
  if (rank === 2) return 'rf-rank-pill top2';
  if (rank === 3) return 'rf-rank-pill top3';
  return 'rf-rank-pill';
};

const SuperAdminReferrals = () => {
  const [loading, setLoading] = useState(true);
  const [referralRate, setReferralRate] = useState('0.2');
  const [savingRate, setSavingRate] = useState(false);
  const [stats, setStats] = useState({
    totalCommissionPaid: 0,
    totalPayinMatched: 0,
    totalTransactions: 0,
    topReferrers: [],
    recentPlatformEarnings: [],
  });

  const fetchSettings = async () => {
    try {
      setLoading(true);
      const { data } = await api.get('/dashboard/admin/referral-settings');
      if (data?.success) {
        setReferralRate(String(data.referralPayinPercent ?? 0.2));
        setStats({
          totalCommissionPaid: Number(data.superadminStats?.totalCommissionPaid || 0),
          totalPayinMatched: Number(data.superadminStats?.totalPayinMatched || 0),
          totalTransactions: Number(data.superadminStats?.totalTransactions || 0),
          topReferrers: data.superadminStats?.topReferrers || [],
          recentPlatformEarnings: data.superadminStats?.recentPlatformEarnings || [],
        });
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load referral settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();
  }, []);

  const handleSaveRate = async (e) => {
    e.preventDefault();
    const numeric = Number(referralRate);
    if (!Number.isFinite(numeric) || numeric < 0 || numeric > 50) {
      toast.error('Referral PayIn commission must be between 0% and 50%');
      return;
    }
    try {
      setSavingRate(true);
      const { data } = await api.put('/dashboard/admin/referral-settings', {
        referralPayinPercent: numeric,
      });
      toast.success(data?.message || 'Referral commission updated!');
      fetchSettings();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update referral commission');
    } finally {
      setSavingRate(false);
    }
  };

  return (
    <div className="pg-root">
      <div className="pg-toolbar">
        <div>
          <h3 className="sa-heading" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FiGift style={{ color: 'var(--primary)' }} /> Referral Commission Settings
          </h3>
          <p className="sa-sub">
            Superadmin control — set referral commission percentage (PayIn only, Payout = 0%).
          </p>
        </div>
        <button className="pg-btn pg-btn-secondary" onClick={fetchSettings}>
          <FiRefreshCw /> Refresh
        </button>
      </div>

      {/* Commission Control Card */}
      <div className="rf-admin-box">
        <div>
          <div style={{ fontWeight: 700, color: '#92400e', fontSize: '0.95rem' }}>
            Global PayIn Referral Commission (%)
          </div>
          <div style={{ fontSize: '0.82rem', color: '#78350f', marginTop: 3 }}>
            Default: <strong>0.2%</strong>. Credited automatically when a referred user completes a PayIn. No commission is given on Payouts.
          </div>
        </div>
        <form className="rf-admin-form" onSubmit={handleSaveRate}>
          <label className="pg-label" htmlFor="sa-ref-rate" style={{ margin: 0, color: '#78350f' }}>
            PayIn Refer (%):
          </label>
          <input
            id="sa-ref-rate"
            type="number"
            step="0.01"
            min="0"
            max="50"
            required
            className="pg-input rf-rate-input"
            value={referralRate}
            onChange={(e) => setReferralRate(e.target.value)}
          />
          <button type="submit" className="pg-btn pg-btn-primary" disabled={savingRate}>
            {savingRate ? 'Saving...' : 'Save Commission %'}
          </button>
        </form>
      </div>

      {/* Platform KPI Cards */}
      <div className="pg-stats-row">
        <div className="pg-stat-card">
          <div className="sa-stat-icon amber"><FiPercent /></div>
          <div className="pg-stat-label">Active PayIn Rate</div>
          <div className="pg-stat-val" style={{ color: '#b45309' }}>{referralRate}%</div>
          <div className="pg-stat-sub">Payout Commission: 0%</div>
        </div>

        <div className="pg-stat-card">
          <div className="sa-stat-icon green"><FiDollarSign /></div>
          <div className="pg-stat-label">Total Referral Commission Paid</div>
          <div className="pg-stat-val green">₹{formatInr(stats.totalCommissionPaid)}</div>
          <div className="pg-stat-sub">Across all referrers</div>
        </div>

        <div className="pg-stat-card">
          <div className="sa-stat-icon blue"><FiTrendingUp /></div>
          <div className="pg-stat-label">Matched PayIn Volume</div>
          <div className="pg-stat-val blue">₹{formatInr(stats.totalPayinMatched)}</div>
          <div className="pg-stat-sub">{stats.totalTransactions} PayIn txns</div>
        </div>
      </div>

      {/* Top Referrers Leaderboard */}
      <div className="pg-card" style={{ marginBottom: '1.25rem' }}>
        <div className="pg-card-header">
          <h4 className="pg-card-title">
            <span className="pg-card-title-icon" style={{ background: '#fffbeb', color: '#b45309' }}><FiAward /></span>
            Top Referrers Leaderboard (By Referred PayIn Volume)
          </h4>
          <span className="tk-count">{stats.topReferrers.length} referrers</span>
        </div>
        <div className="pg-table-wrap">
          {loading ? (
            <div className="pg-loading">Loading leaderboard...</div>
          ) : stats.topReferrers.length === 0 ? (
            <div className="pg-empty"><p>No referral commissions earned yet</p></div>
          ) : (
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Referrer</th>
                  <th>Refer ID</th>
                  <th>Referred PayIn Volume</th>
                  <th>PayIn Txns</th>
                  <th>Commission Earned</th>
                </tr>
              </thead>
              <tbody>
                {stats.topReferrers.map((row, idx) => (
                  <tr key={row._id}>
                    <td>
                      <span className={rankBadgeClass(idx + 1)}>
                        {idx === 0 ? '🥇 #1' : idx === 1 ? '🥈 #2' : idx === 2 ? '🥉 #3' : `#${idx + 1}`}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{row.referrer?.name || 'User'}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{row.referrer?.email}</div>
                    </td>
                    <td style={{ fontFamily: 'monospace', fontWeight: 600, color: '#4338ca' }}>
                      {row.referrer?.referralCode || '—'}
                    </td>
                    <td style={{ fontWeight: 700, color: '#2563eb' }}>₹{formatInr(row.totalPayinVolume)}</td>
                    <td>{row.txCount}</td>
                    <td style={{ fontWeight: 700, color: '#16a34a' }}>+₹{formatInr(row.totalEarned)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Recent Platform Referral Credits */}
      <div className="pg-card">
        <div className="pg-card-header">
          <h4 className="pg-card-title">
            <span className="pg-card-title-icon"><FiDollarSign /></span>
            Recent Platform Referral Commission Credits
          </h4>
          <span className="tk-count">{stats.recentPlatformEarnings.length} records</span>
        </div>
        <div className="pg-table-wrap">
          {loading ? (
            <div className="pg-loading">Loading credits...</div>
          ) : stats.recentPlatformEarnings.length === 0 ? (
            <div className="pg-empty"><p>No referral credits recorded yet</p></div>
          ) : (
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Referrer</th>
                  <th>Referred User</th>
                  <th>PayIn Amount</th>
                  <th>Rate</th>
                  <th>Commission Credited</th>
                  <th>Date &amp; Time</th>
                </tr>
              </thead>
              <tbody>
                {stats.recentPlatformEarnings.map((item) => (
                  <tr key={item._id}>
                    <td style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: 'var(--primary)' }}>
                      {item.transactionId}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{item.referrerName}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{item.referrerEmail}</div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{item.referredUserName}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{item.referredUserEmail}</div>
                    </td>
                    <td style={{ fontWeight: 600 }}>₹{formatInr(item.payinAmount)}</td>
                    <td><span className="pg-badge pg-badge-blue">{item.commissionPercent}%</span></td>
                    <td style={{ fontWeight: 700, color: '#16a34a' }}>+₹{formatInr(item.commissionAmount)}</td>
                    <td style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      {new Date(item.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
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

export default SuperAdminReferrals;
