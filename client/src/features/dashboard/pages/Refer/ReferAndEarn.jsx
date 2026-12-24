import { useEffect, useState } from 'react';
import {
  FiAward,
  FiCheck,
  FiCopy,
  FiDollarSign,
  FiGift,
  FiLink,
  FiPercent,
  FiRefreshCw,
  FiSearch,
  FiTrendingUp,
  FiUsers,
} from 'react-icons/fi';
import { toast } from 'react-toastify';
import api from '../../../../services/apiClient';
import './ReferAndEarn.css';

const formatInr = (val) =>
  Number(val || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

const maskEmail = (email) => {
  const raw = String(email || '').trim();
  const atIdx = raw.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = raw.slice(0, atIdx);
  const domain = raw.slice(atIdx);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***${domain}`;
};

const rankBadgeClass = (rank) => {
  if (rank === 1) return 'rf-rank-pill top1';
  if (rank === 2) return 'rf-rank-pill top2';
  if (rank === 3) return 'rf-rank-pill top3';
  return 'rf-rank-pill';
};

const ReferAndEarn = () => {
  const [loading, setLoading] = useState(true);
  const [rankBy, setRankBy] = useState('payin_volume');
  const [search, setSearch] = useState('');
  const [copiedType, setCopiedType] = useState('');

  const [referData, setReferData] = useState({
    referralCode: '',
    commissionRate: 0.2,
    summary: {
      totalReferredUsers: 0,
      totalReferredPayinVolume: 0,
      totalReferredPayinCount: 0,
      totalCommissionEarned: 0,
      topPayinUser: null,
    },
    referredUsers: [],
    recentEarnings: [],
  });

  const fetchReferrals = async (selectedRank = rankBy, selectedSearch = search) => {
    try {
      setLoading(true);
      const { data } = await api.get('/dashboard/referrals', {
        params: { rankBy: selectedRank, search: selectedSearch },
      });
      if (data?.success) {
        setReferData({
          referralCode: data.referralCode || '',
          commissionRate: Number(data.commissionRate ?? 0.2),
          summary: data.summary || {
            totalReferredUsers: 0,
            totalReferredPayinVolume: 0,
            totalReferredPayinCount: 0,
            totalCommissionEarned: 0,
            topPayinUser: null,
          },
          referredUsers: data.referredUsers || [],
          recentEarnings: data.recentEarnings || [],
        });
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load referral data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchReferrals(rankBy, search);
    }, 250);
    return () => clearTimeout(timer);
  }, [rankBy, search]);

  const referralLink = referData.referralCode
    ? `${window.location.origin}/signup?ref=${referData.referralCode}`
    : '';

  const handleCopy = async (text, type) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      toast.success(type === 'code' ? 'Refer ID copied!' : 'Refer signup link copied!');
      setTimeout(() => setCopiedType(''), 1800);
    } catch {
      toast.error('Failed to copy');
    }
  };

  return (
    <div className="pg-root">
      {/* Header */}
      <div className="pg-toolbar">
        <div>
          <h3 className="sa-heading" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FiGift style={{ color: 'var(--primary)' }} /> Refer &amp; Earn
          </h3>
          <p className="sa-sub">
            Share your unique Refer ID &amp; earn {referData.commissionRate}% commission on every completed PayIn (0% on Payouts).
          </p>
        </div>
        <button className="pg-btn pg-btn-secondary" onClick={() => fetchReferrals(rankBy, search)}>
          <FiRefreshCw /> Refresh
        </button>
      </div>

      {/* Share Refer ID & Link Card */}
      <div className="rf-hero">
        <div>
          <h4 className="rf-hero-title">
            <FiLink style={{ color: '#4f46e5' }} /> Your Unique Referral Link &amp; Code
          </h4>
          <p className="rf-hero-sub">
            Anyone signing up with your link or Refer ID automatically links to your account, and you earn{' '}
            <strong>{referData.commissionRate}%</strong> on every PayIn they complete.
          </p>
        </div>

        <div className="rf-share-box">
          <div className="rf-code-chip" title="Your Unique Refer ID">
            <span>{referData.referralCode || 'Generating...'}</span>
            <button
              type="button"
              className="pg-btn pg-btn-secondary pg-btn-sm"
              onClick={() => handleCopy(referData.referralCode, 'code')}
              disabled={!referData.referralCode}
            >
              {copiedType === 'code' ? <><FiCheck /> Copied</> : <><FiCopy /> Copy ID</>}
            </button>
          </div>

          <div className="rf-link-preview" title={referralLink}>
            {referralLink || 'Generating invite link...'}
          </div>

          <button
            type="button"
            className="pg-btn pg-btn-primary"
            onClick={() => handleCopy(referralLink, 'link')}
            disabled={!referralLink}
          >
            {copiedType === 'link' ? <><FiCheck /> Link Copied</> : <><FiCopy /> Copy Refer Link</>}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="pg-stats-row">
        <div className="pg-stat-card">
          <div className="sa-stat-icon blue"><FiUsers /></div>
          <div className="pg-stat-label">Total Referred Users</div>
          <div className="pg-stat-val blue">{referData.summary.totalReferredUsers}</div>
          <div className="pg-stat-sub">Registered using your Refer ID</div>
        </div>

        <div className="pg-stat-card">
          <div className="sa-stat-icon purple"><FiTrendingUp /></div>
          <div className="pg-stat-label">Referred PayIn Volume</div>
          <div className="pg-stat-val" style={{ color: '#7c3aed' }}>
            ₹{formatInr(referData.summary.totalReferredPayinVolume)}
          </div>
          <div className="pg-stat-sub">{referData.summary.totalReferredPayinCount} completed payins</div>
        </div>

        <div className="pg-stat-card">
          <div className="sa-stat-icon green"><FiDollarSign /></div>
          <div className="pg-stat-label">Total Commission Earned</div>
          <div className="pg-stat-val green">₹{formatInr(referData.summary.totalCommissionEarned)}</div>
          <div className="pg-stat-sub">Credited directly to wallet</div>
        </div>

        <div className="pg-stat-card">
          <div className="sa-stat-icon amber"><FiPercent /></div>
          <div className="pg-stat-label">PayIn Referral Rate</div>
          <div className="pg-stat-val" style={{ color: '#b45309' }}>{referData.commissionRate}%</div>
          <div className="pg-stat-sub">
            {referData.summary.topPayinUser
              ? `Top Earner: ${referData.summary.topPayinUser.name}`
              : 'Payout Commission: 0%'}
          </div>
        </div>
      </div>

      {/* Referred Users & PayIn Ranking Table */}
      <div className="pg-card" style={{ marginBottom: '1.25rem' }}>
        <div
          className="pg-card-header"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}
        >
          <h4 className="pg-card-title">
            <span className="pg-card-title-icon" style={{ background: '#fffbeb', color: '#b45309' }}><FiAward /></span>
            Referred Users &amp; PayIn Ranking
          </h4>

          <div className="rf-toolbar-controls">
            <div className="um-search-wrap">
              <span className="um-search-icon"><FiSearch /></span>
              <input
                type="text"
                className="pg-input um-search"
                placeholder="Search referred user..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ minWidth: 200 }}
              />
            </div>

            <select
              className="pg-select"
              value={rankBy}
              onChange={(e) => setRankBy(e.target.value)}
              aria-label="Rank filter"
            >
              <option value="payin_volume">Rank: Highest PayIn Volume</option>
              <option value="commission">Rank: Highest Commission Earned</option>
              <option value="payin_count">Rank: Most PayIn Transactions</option>
              <option value="newest">Sort: Newest Joined</option>
            </select>
          </div>
        </div>

        <div className="pg-table-wrap">
          {loading ? (
            <div className="pg-loading">Loading referral details...</div>
          ) : referData.referredUsers.length === 0 ? (
            <div className="pg-empty">
              <p>No referred users yet. Share your Refer Link to invite users and earn {referData.commissionRate}% on their PayIns!</p>
            </div>
          ) : (
            <table className="pg-table">
              <thead>
                <tr>
                  <th>PayIn Rank</th>
                  <th>User</th>
                  <th>Status</th>
                  <th>Joined</th>
                  <th>Total PayIn</th>
                  <th>Commission Earned</th>
                </tr>
              </thead>
              <tbody>
                {referData.referredUsers.map((refUser) => (
                  <tr key={refUser._id}>
                    <td>
                      <span className={rankBadgeClass(refUser.payinRank)}>
                        {refUser.payinRank === 1 ? '🥇 #1' : refUser.payinRank === 2 ? '🥈 #2' : refUser.payinRank === 3 ? '🥉 #3' : `#${refUser.payinRank}`}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{refUser.name}</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{maskEmail(refUser.email)}</div>
                    </td>
                    <td>
                      <span className={`pg-status ${refUser.isActive ? 'pg-status-completed' : 'pg-status-failed'}`}>
                        {refUser.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      {new Date(refUser.createdAt).toLocaleDateString('en-IN')}
                    </td>
                    <td>
                      <div style={{ fontWeight: 700, color: '#2563eb' }}>₹{formatInr(refUser.totalPayinVolume)}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                        {refUser.payinCount} completed payins
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 700, color: '#16a34a' }}>+₹{formatInr(refUser.commissionEarned)}</div>
                      {refUser.lastCommissionAt && (
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                          Last: {new Date(refUser.lastCommissionAt).toLocaleDateString('en-IN')}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Per-Transaction Referral Commission History */}
      <div className="pg-card">
        <div className="pg-card-header">
          <h4 className="pg-card-title">
            <span className="pg-card-title-icon"><FiDollarSign /></span>
            Recent PayIn Referral Commission Credits
          </h4>
          <span className="tk-count">{referData.recentEarnings.length} credits</span>
        </div>

        <div className="pg-table-wrap">
          {loading ? (
            <div className="pg-loading">Loading commission credits...</div>
          ) : referData.recentEarnings.length === 0 ? (
            <div className="pg-empty"><p>No PayIn referral commissions credited yet</p></div>
          ) : (
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Referred User</th>
                  <th>PayIn Amount</th>
                  <th>Rate</th>
                  <th>Commission Credited</th>
                  <th>Date &amp; Time</th>
                </tr>
              </thead>
              <tbody>
                {referData.recentEarnings.map((item) => (
                  <tr key={item._id}>
                    <td style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: 'var(--primary)' }}>
                      {item.transactionId}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{item.referredUserName}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{maskEmail(item.referredUserEmail)}</div>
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

export default ReferAndEarn;
