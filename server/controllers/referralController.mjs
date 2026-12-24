import mongoose from 'mongoose';
import ReferralEarning from '../models/ReferralEarning.mjs';
import { getOrCreateSystemSetting } from '../models/SystemSetting.mjs';
import Transaction from '../models/Transaction.mjs';
import User from '../models/User.mjs';
import { logActivity } from '../services/activityLogger.mjs';
import { ensureUserReferralCode } from '../services/referralService.mjs';

const maskEmail = (email) => {
  const raw = String(email || '').trim();
  const atIdx = raw.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = raw.slice(0, atIdx);
  const domain = raw.slice(atIdx);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***${domain}`;
};

const fetchSuperadminReferralStats = async () => {
  const [platformTotals, topReferrers, recentPlatformDocs] = await Promise.all([
    ReferralEarning.aggregate([
      {
        $group: {
          _id: null,
          totalCommissionPaid: { $sum: '$commissionAmount' },
          totalPayinMatched: { $sum: '$payinAmount' },
          totalTransactions: { $sum: 1 },
        },
      },
    ]),
    ReferralEarning.aggregate([
      {
        $group: {
          _id: '$referrerId',
          totalEarned: { $sum: '$commissionAmount' },
          totalPayinVolume: { $sum: '$payinAmount' },
          txCount: { $sum: 1 },
        },
      },
      { $sort: { totalPayinVolume: -1 } },
      { $limit: 10 },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'referrer',
        },
      },
      { $unwind: '$referrer' },
      {
        $project: {
          _id: 1,
          totalEarned: 1,
          totalPayinVolume: 1,
          txCount: 1,
          'referrer.name': 1,
          'referrer.email': 1,
          'referrer.referralCode': 1,
        },
      },
    ]),
    ReferralEarning.find({})
      .populate('referrerId', 'name email referralCode')
      .populate('referredUserId', 'name email')
      .sort({ createdAt: -1 })
      .limit(30)
      .lean(),
  ]);

  return {
    totalCommissionPaid: Math.round(Number(platformTotals[0]?.totalCommissionPaid || 0) * 100) / 100,
    totalPayinMatched: Number(platformTotals[0]?.totalPayinMatched || 0),
    totalTransactions: Number(platformTotals[0]?.totalTransactions || 0),
    topReferrers,
    recentPlatformEarnings: recentPlatformDocs.map((entry) => ({
      _id: entry._id,
      transactionId: entry.transactionId,
      referrerName: entry.referrerId?.name || 'User',
      referrerEmail: entry.referrerId?.email || '',
      referredUserName: entry.referredUserId?.name || 'User',
      referredUserEmail: entry.referredUserId?.email || '',
      payinAmount: entry.payinAmount,
      commissionPercent: entry.commissionPercent,
      commissionAmount: entry.commissionAmount,
      createdAt: entry.createdAt,
    })),
  };
};

/**
 * GET /api/dashboard/referrals
 * Returns current user's referral code, effective commission %, ranked referred users, and earning ledger.
 */
export const getMyReferrals = async (req, res) => {
  try {
    const userId = req.user._id;
    const { rankBy = 'payin_volume', search = '' } = req.query;

    const [referralCode, currentUserDoc, setting] = await Promise.all([
      ensureUserReferralCode(userId),
      User.findById(userId)
        .select('name email referralCommissionPercent totalReferralEarnings')
        .lean(),
      getOrCreateSystemSetting(),
    ]);

    const globalCommissionRate = Number(setting?.referralPayinPercent ?? 0.2);
    const effectiveCommissionRate =
      currentUserDoc?.referralCommissionPercent !== null &&
      currentUserDoc?.referralCommissionPercent !== undefined
        ? Number(currentUserDoc.referralCommissionPercent)
        : globalCommissionRate;

    const referredDocs = await User.find({ referredBy: userId })
      .select('name email isActive createdAt')
      .lean();

    const referredIds = referredDocs.map((u) => u._id);

    const [payinStats, earningStats, recentEarnings] = await Promise.all([
      referredIds.length > 0
        ? Transaction.aggregate([
            {
              $match: {
                merchantId: { $in: referredIds },
                type: 'payment',
                status: 'completed',
              },
            },
            {
              $group: {
                _id: '$merchantId',
                totalPayinVolume: { $sum: '$amount' },
                payinCount: { $sum: 1 },
              },
            },
          ])
        : [],
      referredIds.length > 0
        ? ReferralEarning.aggregate([
            {
              $match: {
                referrerId: new mongoose.Types.ObjectId(userId),
              },
            },
            {
              $group: {
                _id: '$referredUserId',
                commissionEarned: { $sum: '$commissionAmount' },
                earningCount: { $sum: 1 },
                lastCommissionAt: { $max: '$createdAt' },
              },
            },
          ])
        : [],
      ReferralEarning.find({ referrerId: userId })
        .populate('referredUserId', 'name email')
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
    ]);

    const payinMap = new Map(payinStats.map((item) => [String(item._id), item]));
    const earningMap = new Map(earningStats.map((item) => [String(item._id), item]));

    let totalReferredPayinVolume = 0;
    let totalReferredPayinCount = 0;
    let totalCommissionEarned = 0;

    const combined = referredDocs.map((u) => {
      const p = payinMap.get(String(u._id));
      const e = earningMap.get(String(u._id));
      const totalPayinVolume = Number(p?.totalPayinVolume || 0);
      const payinCount = Number(p?.payinCount || 0);
      const commissionEarned = Math.round(Number(e?.commissionEarned || 0) * 100) / 100;

      totalReferredPayinVolume += totalPayinVolume;
      totalReferredPayinCount += payinCount;
      totalCommissionEarned += commissionEarned;

      return {
        _id: u._id,
        name: u.name,
        email: maskEmail(u.email),
        rawEmail: u.email,
        isActive: u.isActive !== false,
        createdAt: u.createdAt,
        totalPayinVolume,
        payinCount,
        commissionEarned,
        lastCommissionAt: e?.lastCommissionAt || null,
      };
    });

    // Assign PayIn Rank (#1 = highest PayIn volume)
    combined.sort((a, b) => {
      if (b.totalPayinVolume !== a.totalPayinVolume) {
        return b.totalPayinVolume - a.totalPayinVolume;
      }
      return b.commissionEarned - a.commissionEarned;
    });
    const rankedList = combined.map((item, idx) => ({
      ...item,
      payinRank: idx + 1,
    }));

    const searchLower = String(search || '').trim().toLowerCase();
    const filteredList = (searchLower
      ? rankedList.filter(
          (item) =>
            String(item.name || '').toLowerCase().includes(searchLower) ||
            String(item.rawEmail || '').toLowerCase().includes(searchLower) ||
            String(item.email || '').toLowerCase().includes(searchLower)
        )
      : [...rankedList]
    ).map(({ rawEmail: _rawEmail, ...safeItem }) => safeItem);

    if (rankBy === 'commission') {
      filteredList.sort((a, b) => b.commissionEarned - a.commissionEarned);
    } else if (rankBy === 'payin_count') {
      filteredList.sort((a, b) => b.payinCount - a.payinCount);
    } else if (rankBy === 'newest') {
      filteredList.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    } else {
      filteredList.sort((a, b) => a.payinRank - b.payinRank);
    }

    const superadminStats =
      req.user.role === 'superadmin' ? await fetchSuperadminReferralStats() : null;

    return res.status(200).json({
      success: true,
      referralCode,
      commissionRate: effectiveCommissionRate,
      globalCommissionRate,
      summary: {
        totalReferredUsers: referredDocs.length,
        totalReferredPayinVolume,
        totalReferredPayinCount,
        totalCommissionEarned: Math.round(totalCommissionEarned * 100) / 100,
        topPayinUser: rankedList[0]
          ? {
              _id: rankedList[0]._id,
              name: rankedList[0].name,
              email: rankedList[0].email,
              totalPayinVolume: rankedList[0].totalPayinVolume,
              commissionEarned: rankedList[0].commissionEarned,
            }
          : null,
      },
      referredUsers: filteredList,
      recentEarnings: recentEarnings.map((entry) => ({
        _id: entry._id,
        transactionId: entry.transactionId,
        referredUserName: entry.referredUserId?.name || 'User',
        referredUserEmail: maskEmail(entry.referredUserId?.email),
        payinAmount: entry.payinAmount,
        commissionPercent: entry.commissionPercent,
        commissionAmount: entry.commissionAmount,
        createdAt: entry.createdAt,
      })),
      superadminStats,
    });
  } catch (error) {
    console.error('getMyReferrals error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load referral dashboard' });
  }
};

/**
 * GET /api/dashboard/admin/referral-settings
 * Superadmin-only: returns global PayIn referral commission % and platform referral stats.
 */
export const getReferralSettings = async (req, res) => {
  try {
    if (req.user?.role !== 'superadmin') {
      return res.status(403).json({
        success: false,
        message: 'Only superadmin can view referral commission settings',
      });
    }

    const [setting, superadminStats] = await Promise.all([
      getOrCreateSystemSetting(),
      fetchSuperadminReferralStats(),
    ]);

    return res.status(200).json({
      success: true,
      referralPayinPercent: Number(setting?.referralPayinPercent ?? 0.2),
      superadminStats,
    });
  } catch (error) {
    console.error('getReferralSettings error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load referral settings' });
  }
};

/**
 * PUT /api/dashboard/admin/referral-settings
 * Superadmin sets the global PayIn referral commission % (default 0.2%).
 */
export const updateReferralSettings = async (req, res) => {
  try {
    if (req.user?.role !== 'superadmin') {
      return res.status(403).json({
        success: false,
        message: 'Only superadmin can update referral commission settings',
      });
    }

    const parsedRate = Number(req.body?.referralPayinPercent);
    if (!Number.isFinite(parsedRate) || parsedRate < 0 || parsedRate > 50) {
      return res.status(400).json({
        success: false,
        message: 'Referral PayIn commission must be between 0% and 50%',
      });
    }

    const roundedRate = Math.round(parsedRate * 1000) / 1000;
    const setting = await getOrCreateSystemSetting();
    setting.referralPayinPercent = roundedRate;
    setting.updatedBy = req.user._id;
    await setting.save();

    await logActivity(
      req.user._id,
      'settings_update',
      `Updated global PayIn referral commission to ${roundedRate}%`,
      req
    );

    return res.status(200).json({
      success: true,
      message: `Global PayIn referral commission updated to ${roundedRate}%`,
      referralPayinPercent: setting.referralPayinPercent,
    });
  } catch (error) {
    console.error('updateReferralSettings error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update referral settings' });
  }
};
