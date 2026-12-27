import crypto from 'crypto';
import fs from 'fs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import path from 'path';
import { fileURLToPath } from 'url';
import { getAppConfigLean, getOrCreateAppConfig } from '../models/AppConfig.mjs';
import AppDeposit from '../models/AppDeposit.mjs';
import AppNotification from '../models/AppNotification.mjs';
import AppPayout from '../models/AppPayout.mjs';
import AppPayoutProof from '../models/AppPayoutProof.mjs';
import AppProfile from '../models/AppProfile.mjs';
import AppTransaction from '../models/AppTransaction.mjs';
import AppUser from '../models/AppUser.mjs';
import { deleteImageFromPhpServer } from '../utils/appUpload.mjs';

const __adminDir = path.dirname(fileURLToPath(import.meta.url));

const generateAdminTokens = (userId) => {
  if (!process.env.JWT_SECRET || !process.env.JWT_REFRESH_SECRET) {
    throw new Error('JWT_SECRET or JWT_REFRESH_SECRET is missing');
  }
  const token = jwt.sign({ id: userId, scope: 'app_admin' }, process.env.JWT_SECRET, {
    expiresIn: '7d',
  });
  const refreshToken = jwt.sign(
    { id: userId, scope: 'app_admin' },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: '360d' }
  );
  return { token, refreshToken };
};

const formatAdminUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  mobile: user.phoneNumber || '',
  role: user.role,
  balance: Number(user.walletBalance || 0),
});

/**
 * GET /api/app/admin/setup-status
 */
export const getAdminSetupStatus = async (req, res) => {
  try {
    const hasAdmin = Boolean(await AppUser.exists({ role: 'admin' }));
    return res.status(200).json({ status: true, hasAdmin });
  } catch (error) {
    console.error('Admin setup status error:', error);
    return res.status(500).json({ status: false, message: 'Failed to check admin setup status' });
  }
};

/**
 * POST /api/app/admin/setup
 * One-time creation of the first App Admin inside isolated AppUser collection.
 */
export const appAdminSetup = async (req, res) => {
  try {
    const existingAdmin = await AppUser.exists({ role: 'admin' });
    if (existingAdmin) {
      return res.status(403).json({
        status: false,
        message: 'App admin account is already configured. Please sign in.',
      });
    }

    const name = String(req.body.name || req.body.fullName || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const mobile = String(req.body.mobile || req.body.phoneNumber || '').trim();
    const password = req.body.password || '';

    if (!name || !email || !password || password.length < 8) {
      return res.status(400).json({
        status: false,
        message: 'Name, valid email, and password (min 8 characters) are required.',
      });
    }

    const duplicate = await AppUser.findOne({ email });
    if (duplicate) {
      return res.status(400).json({
        status: false,
        message: 'An app account already exists with this email.',
      });
    }

    const adminUser = new AppUser({
      name,
      email,
      phoneNumber: mobile,
      password,
      role: 'admin',
    });

    const { token, refreshToken } = generateAdminTokens(adminUser._id);
    adminUser.refreshTokens.push(refreshToken);
    await adminUser.save();
    await AppProfile.create({ userId: adminUser._id });

    return res.status(201).json({
      status: true,
      message: 'App Admin created successfully',
      user: formatAdminUser(adminUser),
      token,
      refreshToken,
    });
  } catch (error) {
    console.error('App admin setup error:', error);
    return res.status(500).json({ status: false, message: 'Admin setup failed' });
  }
};

/**
 * POST /api/app/admin/login
 */
export const appAdminLogin = async (req, res) => {
  try {
    const identifier = String(req.body.identifier || req.body.email || '').trim();
    const { password } = req.body;

    if (!identifier || !password) {
      return res.status(400).json({
        status: false,
        message: 'Email/mobile and password are required',
      });
    }

    const user = await AppUser.findOne({
      $or: [{ email: identifier.toLowerCase() }, { phoneNumber: identifier }],
    }).select('+password');

    if (!user) {
      return res.status(401).json({ status: false, message: 'Invalid credentials' });
    }

    if (user.isActive === false) {
      return res.status(403).json({
        status: false,
        message: 'Your account has been suspended.',
      });
    }

    if (user.role !== 'admin') {
      return res.status(403).json({
        status: false,
        message: 'Access denied. App admin privileges required.',
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ status: false, message: 'Invalid credentials' });
    }

    const { token, refreshToken } = generateAdminTokens(user._id);
    user.refreshTokens.push(refreshToken);
    if (user.refreshTokens.length > 10) {
      user.refreshTokens = user.refreshTokens.slice(-10);
    }
    await user.save();

    return res.status(200).json({
      status: true,
      message: 'Admin login successful',
      user: formatAdminUser(user),
      token,
      refreshToken,
    });
  } catch (error) {
    console.error('App admin login error:', error);
    return res.status(500).json({ status: false, message: 'Admin login failed' });
  }
};

const USER_ADMIN_FIELDS =
  'name email phoneNumber role walletBalance frozenAmount holdReason heldAt frozenHolds totalReceived totalPayouts isActive payoutAccess isBlocked blockReason createdAt';

const normalizeUserFrozenHolds = (userDoc) => {
  const existingHolds = Array.isArray(userDoc?.frozenHolds) ? [...userDoc.frozenHolds] : [];
  const activeSum = existingHolds
    .filter((h) => h.status === 'active')
    .reduce((sum, h) => sum + Number(h.amount || 0), 0);
  const legacyGap = Number((Number(userDoc?.frozenAmount || 0) - activeSum).toFixed(2));

  if (legacyGap > 0) {
    existingHolds.push({
      _id: `legacy_${userDoc._id}`,
      amount: legacyGap,
      reason: userDoc.holdReason || 'Balance held by admin',
      status: 'active',
      heldAt: userDoc.heldAt || userDoc.updatedAt || userDoc.createdAt || new Date(),
      unfrozenAt: null,
      unfreezeNote: '',
      isLegacy: true,
    });
  }

  return existingHolds.sort(
    (a, b) => new Date(b.heldAt || 0) - new Date(a.heldAt || 0)
  );
};

const syncUserFrozenSummary = (userDoc) => {
  const activeHolds = (userDoc.frozenHolds || []).filter((h) => h.status === 'active');
  const total = Number(
    activeHolds.reduce((sum, h) => sum + Number(h.amount || 0), 0).toFixed(2)
  );
  userDoc.frozenAmount = total;
  if (activeHolds.length === 0) {
    userDoc.holdReason = '';
    userDoc.heldAt = null;
  } else if (activeHolds.length === 1) {
    userDoc.holdReason = activeHolds[0].reason;
    userDoc.heldAt = activeHolds[0].heldAt || new Date();
  } else {
    const reasonSummary = activeHolds.map((h) => h.reason).join(' · ');
    userDoc.holdReason = `${activeHolds.length} active holds (${reasonSummary})`;
    userDoc.heldAt = activeHolds[activeHolds.length - 1].heldAt || new Date();
  }
};

const buildFrozenHoldsFeed = (users) => {
  const feed = [];
  let totalFrozenAmount = 0;
  let activeHoldsCount = 0;
  let frozenUsersCount = 0;

  for (const u of users) {
    const holds = normalizeUserFrozenHolds(u);
    const activeForUser = holds.filter((h) => h.status === 'active');
    if (activeForUser.length > 0) {
      frozenUsersCount += 1;
      activeHoldsCount += activeForUser.length;
      totalFrozenAmount += Number(
        activeForUser.reduce((s, h) => s + Number(h.amount || 0), 0).toFixed(2)
      );
    }

    for (const h of holds) {
      feed.push({
        holdId: String(h._id),
        userId: String(u._id),
        userName: u.name,
        userEmail: u.email,
        userPhone: u.phoneNumber || '',
        walletBalance: Number(u.walletBalance || 0),
        totalUserFrozen: Number(u.frozenAmount || 0),
        amount: Number(h.amount || 0),
        reason: h.reason,
        status: h.status || 'active',
        heldAt: h.heldAt,
        unfrozenAt: h.unfrozenAt || null,
        unfreezeNote: h.unfreezeNote || '',
      });
    }
  }

  feed.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
    return new Date(b.heldAt || 0) - new Date(a.heldAt || 0);
  });

  return {
    holds: feed,
    summary: {
      totalFrozenAmount: Number(totalFrozenAmount.toFixed(2)),
      activeHoldsCount,
      frozenUsersCount,
    },
  };
};

const attachUserSummaries = async (docsList, cachedUsers = []) => {
  const userMap = new Map();
  for (const u of cachedUsers) {
    userMap.set(String(u._id), {
      _id: u._id,
      name: u.name,
      email: u.email,
      phoneNumber: u.phoneNumber || '',
    });
  }

  const missingIds = new Set();
  for (const docs of docsList) {
    for (const d of docs) {
      const uid = d?.userId ? String(d.userId) : '';
      if (uid && !userMap.has(uid)) {
        missingIds.add(uid);
      }
    }
  }

  if (missingIds.size > 0) {
    const extras = await AppUser.find({ _id: { $in: [...missingIds] } })
      .select('name email phoneNumber')
      .lean();
    for (const u of extras) {
      userMap.set(String(u._id), {
        _id: u._id,
        name: u.name,
        email: u.email,
        phoneNumber: u.phoneNumber || '',
      });
    }
  }

  return docsList.map((docs) =>
    docs.map((d) => ({
      ...d,
      userId: d.userId ? userMap.get(String(d.userId)) || d.userId : null,
    }))
  );
};

/**
 * GET /api/app/admin/overview
 */
export const getAdminOverview = async (req, res) => {
  try {
    const [
      config,
      totalUsers,
      depositStatsAgg,
      pendingProofCount,
      payoutStatsAgg,
      rawPriorityDeposits,
      rawQrDeposits,
      rawProofs,
      rawPayouts,
      rawPayins,
      rawNotifications,
      recentUsers,
      frozenUsers,
    ] = await Promise.all([
      getAppConfigLean(),
      AppUser.countDocuments({}),
      AppDeposit.aggregate([
        {
          $group: {
            _id: { method: '$method', status: '$status' },
            count: { $sum: 1 },
            totalUsdt: { $sum: '$amountUsdt' },
            totalInr: { $sum: '$amountInr' },
          },
        },
      ]),
      AppPayoutProof.countDocuments({ status: 'submitted' }),
      AppPayout.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            totalInr: { $sum: '$amount' },
          },
        },
      ]),
      AppDeposit.find({
        $or: [{ method: 'usdt_trc20' }, { status: 'pending' }],
      })
        .sort({ createdAt: -1 })
        .limit(200)
        .lean(),
      AppDeposit.find({ method: 'upi_qr' }).sort({ createdAt: -1 }).limit(200).lean(),
      AppPayoutProof.find({}).sort({ createdAt: -1 }).limit(30).lean(),
      AppPayout.find({}).sort({ createdAt: -1 }).limit(60).lean(),
      AppTransaction.find({ type: { $in: ['payin', 'usdt'] } })
        .sort({ createdAt: -1 })
        .limit(120)
        .lean(),
      AppNotification.find({}).sort({ createdAt: -1 }).limit(30).lean(),
      AppUser.find({})
        .select(USER_ADMIN_FIELDS)
        .sort({ role: 1, createdAt: -1 })
        .limit(100)
        .lean(),
      AppUser.find({
        $or: [{ frozenAmount: { $gt: 0 } }, { 'frozenHolds.0': { $exists: true } }],
      })
        .select(USER_ADMIN_FIELDS)
        .lean(),
    ]);

    const findDepositStat = (method, status) =>
      depositStatsAgg.find((g) => g._id?.method === method && g._id?.status === status) || {};
    const pendingUsdtStat = findDepositStat('usdt_trc20', 'pending');
    const completedUsdtStat = findDepositStat('usdt_trc20', 'completed');
    const pendingQrStat = findDepositStat('upi_qr', 'pending');
    const completedQrStat = findDepositStat('upi_qr', 'completed');

    let pendingPayoutCount = 0;
    let completedPayoutCount = 0;
    let completedPayoutInr = 0;
    for (const pStat of payoutStatsAgg) {
      if (pStat._id === 'pending' || pStat._id === 'processing') {
        pendingPayoutCount += pStat.count || 0;
      } else if (pStat._id === 'completed') {
        completedPayoutCount = pStat.count || 0;
        completedPayoutInr = pStat.totalInr || 0;
      }
    }

    const mergedDepositMap = new Map();
    for (const d of [...rawPriorityDeposits, ...rawQrDeposits]) {
      mergedDepositMap.set(String(d._id), d);
    }
    const rawDeposits = Array.from(mergedDepositMap.values()).sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
    );

    const [
      [recentDeposits, recentProofs, recentPayouts, recentPayins, recentNotifications],
    ] = await Promise.all([
      attachUserSummaries(
        [rawDeposits, rawProofs, rawPayouts, rawPayins, rawNotifications],
        recentUsers
      ),
    ]);

    const frozenFeed = buildFrozenHoldsFeed(frozenUsers);

    return res.status(200).json({
      status: true,
      data: {
        config: {
          usdtRateInr: config.usdtRateInr,
          usdtNetworkFee: config.usdtNetworkFee,
          usdtTrc20Address: config.usdtTrc20Address,
          merchantUpiId: config.merchantUpiId,
          updatedAt: config.updatedAt,
          usdtPriceHistory: config.usdtPriceHistory || [],
        },
        stats: {
          totalUsers,
          pendingUsdtCount: pendingUsdtStat.count || 0,
          pendingUsdtAmount: pendingUsdtStat.totalUsdt || 0,
          completedUsdtCount: completedUsdtStat.count || 0,
          completedUsdtInr: completedUsdtStat.totalInr || 0,
          pendingQrCount: pendingQrStat.count || 0,
          completedQrCount: completedQrStat.count || 0,
          completedQrInr: completedQrStat.totalInr || 0,
          pendingProofCount,
          pendingPayoutCount,
          completedPayoutCount,
          completedPayoutInr,
          totalFrozenAmount: frozenFeed.summary.totalFrozenAmount,
          activeHoldsCount: frozenFeed.summary.activeHoldsCount,
          frozenUsersCount: frozenFeed.summary.frozenUsersCount,
        },
        deposits: recentDeposits,
        payoutProofs: recentProofs,
        payouts: recentPayouts,
        payins: recentPayins,
        notifications: recentNotifications,
        users: recentUsers,
        frozenHolds: frozenFeed.holds,
      },
    });
  } catch (error) {
    console.error('App admin overview error:', error);
    return res.status(500).json({ status: false, message: 'Failed to load admin overview' });
  }
};

/**
 * PUT /api/app/admin/usdt-config
 */
export const updateUsdtConfig = async (req, res) => {
  try {
    const rate = Number(req.body.usdtRateInr);
    const fee =
      req.body.usdtNetworkFee !== undefined ? Number(req.body.usdtNetworkFee) : undefined;
    const address =
      req.body.usdtTrc20Address !== undefined ? String(req.body.usdtTrc20Address).trim() : undefined;
    const upiId =
      req.body.merchantUpiId !== undefined ? String(req.body.merchantUpiId).trim() : undefined;

    if (!Number.isFinite(rate) || rate < 1 || rate > 10000) {
      return res.status(400).json({
        status: false,
        message: 'Please enter a valid USDT price in INR (between ₹1 and ₹10,000).',
      });
    }

    if (fee !== undefined && (!Number.isFinite(fee) || fee < 0 || fee > 500)) {
      return res.status(400).json({
        status: false,
        message: 'Please enter a valid network fee (0 or greater).',
      });
    }

    if (address !== undefined && address.length < 10) {
      return res.status(400).json({
        status: false,
        message: 'Please enter a valid TRC20 deposit address.',
      });
    }

    const config = await getOrCreateAppConfig();

    config.usdtRateInr = Number(rate.toFixed(2));
    if (fee !== undefined) config.usdtNetworkFee = Number(fee.toFixed(2));
    if (address !== undefined) config.usdtTrc20Address = address;
    if (upiId !== undefined && upiId.length > 3) config.merchantUpiId = upiId;
    config.updatedBy = req.appUser._id;

    config.usdtPriceHistory.unshift({
      rateInr: config.usdtRateInr,
      networkFee: config.usdtNetworkFee,
      updatedByName: req.appUser.name,
      updatedByEmail: req.appUser.email,
      updatedAt: new Date(),
    });
    config.usdtPriceHistory = config.usdtPriceHistory.slice(0, 20);

    await config.save();

    return res.status(200).json({
      status: true,
      message: `USDT price updated to ₹${config.usdtRateInr.toFixed(2)}`,
      data: {
        usdtRateInr: config.usdtRateInr,
        usdtNetworkFee: config.usdtNetworkFee,
        usdtTrc20Address: config.usdtTrc20Address,
        merchantUpiId: config.merchantUpiId,
        updatedAt: config.updatedAt,
        usdtPriceHistory: config.usdtPriceHistory,
      },
    });
  } catch (error) {
    console.error('Update USDT config error:', error);
    return res.status(500).json({ status: false, message: 'Failed to update USDT settings' });
  }
};

/**
 * PUT /api/app/admin/deposits/:id/status
 */
export const reviewAppDeposit = async (req, res) => {
  try {
    const { id } = req.params;
    const actionStatus = String(req.body.status || '').toLowerCase();
    const creditInrOverride = req.body.amountInr !== undefined ? Number(req.body.amountInr) : null;
    const creditUsdtOverride =
      req.body.amountUsdt !== undefined ? Number(req.body.amountUsdt) : null;

    if (actionStatus !== 'completed' && actionStatus !== 'failed') {
      return res.status(400).json({
        status: false,
        message: 'Status must be completed or failed',
      });
    }

    const existing = await AppDeposit.findById(id);
    if (!existing) {
      return res.status(404).json({ status: false, message: 'Deposit request not found' });
    }
    if (existing.status === 'completed' || existing.status === 'failed') {
      return res.status(400).json({
        status: false,
        message: `Deposit is already marked as ${existing.status}`,
      });
    }

    const finalUsdt =
      creditUsdtOverride !== null && Number.isFinite(creditUsdtOverride) && creditUsdtOverride > 0
        ? creditUsdtOverride
        : existing.amountUsdt;

    const finalInr =
      creditInrOverride !== null && Number.isFinite(creditInrOverride) && creditInrOverride > 0
        ? creditInrOverride
        : existing.amountInr;

    if (actionStatus === 'completed' && (!Number.isFinite(finalInr) || finalInr <= 0)) {
      return res.status(400).json({
        status: false,
        message: 'Please enter a valid INR credit amount (> 0) before approving.',
      });
    }

    const updated = await AppDeposit.findOneAndUpdate(
      { _id: id, status: { $in: ['pending', 'processing'] } },
      { $set: { status: actionStatus, amountInr: finalInr, amountUsdt: finalUsdt } },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({
        status: false,
        message: 'Deposit status already changed by another request',
      });
    }

    const bonusCredit =
      existing.method === 'upi_qr' && creditInrOverride === null
        ? Number(existing.bonusInr || 0)
        : 0;
    const bonusPercent =
      Number(finalInr || 0) > 0 && bonusCredit > 0
        ? Number(((bonusCredit / Number(finalInr)) * 100).toFixed(2))
        : 6;
    const totalWalletCredit = Number((Number(finalInr || 0) + bonusCredit).toFixed(2));

    await AppTransaction.findOneAndUpdate(
      { transactionId: updated.referenceId, userId: updated.userId },
      { $set: { status: actionStatus, amount: totalWalletCredit, amountUsdt: finalUsdt } }
    );

    if (actionStatus === 'completed' && totalWalletCredit > 0) {
      await AppUser.findByIdAndUpdate(updated.userId, {
        $inc: { walletBalance: totalWalletCredit, totalReceived: totalWalletCredit },
      });
    }

    await AppNotification.create({
      userId: updated.userId,
      title:
        actionStatus === 'completed'
          ? `${updated.method === 'usdt_trc20' ? 'USDT TRC20' : 'QR Deposit'} Credited`
          : `${updated.method === 'usdt_trc20' ? 'USDT TRC20' : 'QR Deposit'} Rejected`,
      body:
        actionStatus === 'completed'
          ? bonusCredit > 0
            ? `₹${totalWalletCredit.toFixed(2)} (incl. +₹${bonusCredit.toFixed(2)} ${bonusPercent}% bonus) has been credited to your Zetto wallet (Ref #${updated.referenceId}).`
            : `₹${totalWalletCredit.toFixed(2)} has been credited to your Zetto wallet (Ref #${updated.referenceId}).`
          : `Deposit request #${updated.referenceId} could not be verified.`,
      type: updated.method === 'usdt_trc20' ? 'usdt' : 'payin',
      targetPath: `/dashboard/transactions/${updated.referenceId}`,
    });

    return res.status(200).json({
      status: true,
      message: `Deposit marked as ${actionStatus}`,
      data: updated,
    });
  } catch (error) {
    console.error('Review app deposit error:', error);
    return res.status(500).json({ status: false, message: 'Failed to update deposit status' });
  }
};

const cleanupUploadedReceiptFile = async (fileUrl) => {
  if (!fileUrl || typeof fileUrl !== 'string') return false;
  const cleanUrl = fileUrl.trim();
  if (!cleanUrl) return false;
  if (cleanUrl.startsWith('http')) {
    const res = await deleteImageFromPhpServer(cleanUrl);
    return Boolean(res?.deleted);
  }
  if (cleanUrl.startsWith('/uploads/')) {
    const localFile = path.resolve(__adminDir, '..', cleanUrl.replace(/^\/+/, ''));
    try {
      await fs.promises.unlink(localFile);
      return true;
    } catch {
      return false;
    }
  }
  return false;
};

/**
 * DELETE /api/app/admin/deposits/:id
 * Deletes a deposit record (and its linked AppTransaction + uploaded screenshot).
 */
export const deleteAppDeposit = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ status: false, message: 'Invalid deposit ID' });
    }

    const existing = await AppDeposit.findByIdAndDelete(id).lean();
    if (!existing) {
      return res.status(404).json({ status: false, message: 'Deposit request not found' });
    }

    const linkedTxs = await AppTransaction.find({
      transactionId: existing.referenceId,
      userId: existing.userId,
    })
      .select('receiptUrl')
      .lean();

    const imageUrls = Array.from(
      new Set([existing.receiptUrl, ...linkedTxs.map((t) => t.receiptUrl)].filter(Boolean))
    );

    await Promise.all([
      AppTransaction.deleteMany({
        transactionId: existing.referenceId,
        userId: existing.userId,
      }),
      AppNotification.deleteMany({
        userId: existing.userId,
        targetPath: `/dashboard/transactions/${existing.referenceId}`,
      }),
    ]);

    const deleteResults = await Promise.all(imageUrls.map((u) => cleanupUploadedReceiptFile(u)));
    const imageDeleted = deleteResults.some(Boolean);

    return res.status(200).json({
      status: true,
      message: imageDeleted
        ? `Deposit #${existing.referenceId} and uploaded screenshot deleted.`
        : `Deposit #${existing.referenceId} deleted.`,
      deletedId: id,
      imageDeleted,
    });
  } catch (error) {
    console.error('Delete app deposit error:', error);
    return res.status(500).json({ status: false, message: 'Failed to delete deposit' });
  }
};

/**
 * GET /api/app/admin/frozen-balances
 * Returns all active & historical frozen balance holds across AppUsers.
 */
export const getAdminFrozenBalances = async (req, res) => {
  try {
    const statusFilter = String(req.query.status || 'all').toLowerCase();
    const search = String(req.query.search || '').trim().toLowerCase();

    const users = await AppUser.find({
      $or: [{ frozenAmount: { $gt: 0 } }, { 'frozenHolds.0': { $exists: true } }],
    })
      .select(USER_ADMIN_FIELDS)
      .lean();

    const { holds, summary } = buildFrozenHoldsFeed(users);

    const filtered = holds.filter((item) => {
      const statusOk = statusFilter === 'all' || item.status === statusFilter;
      if (!statusOk) return false;
      if (!search) return true;
      return (
        String(item.userName || '').toLowerCase().includes(search) ||
        String(item.userEmail || '').toLowerCase().includes(search) ||
        String(item.reason || '').toLowerCase().includes(search)
      );
    });

    return res.status(200).json({
      status: true,
      data: {
        holds: filtered,
        summary,
      },
    });
  } catch (error) {
    console.error('Get admin frozen balances error:', error);
    return res.status(500).json({ status: false, message: 'Failed to load frozen balances' });
  }
};

/**
 * GET /api/app/admin/users
 */
export const getAdminAppUsers = async (req, res) => {
  try {
    const search = String(req.query.search || '').trim();
    const filter = {};
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { phoneNumber: { $regex: search, $options: 'i' } },
      ];
    }

    const users = await AppUser.find(filter)
      .select(USER_ADMIN_FIELDS)
      .sort({ role: 1, createdAt: -1 })
      .limit(100)
      .lean();

    return res.status(200).json({ status: true, data: users });
  } catch (error) {
    console.error('Get admin app users error:', error);
    return res.status(500).json({ status: false, message: 'Failed to load app users' });
  }
};

/**
 * GET /api/app/admin/users/:id
 * Returns full user profile, Payin (AppDeposit), Payout (AppPayout), and unified transaction history.
 */
export const getAdminAppUserDetails = async (req, res) => {
  try {
    const { id } = req.params;
    const userDoc = await AppUser.findById(id).select(USER_ADMIN_FIELDS).lean();
    if (!userDoc) {
      return res.status(404).json({ status: false, message: 'App user not found' });
    }
    userDoc.frozenHolds = normalizeUserFrozenHolds(userDoc);

    const [profile, payins, payouts, payinTxs] = await Promise.all([
      AppProfile.findOne({ userId: id }).lean(),
      AppDeposit.find({ userId: id }).sort({ createdAt: -1 }).limit(100).lean(),
      AppPayout.find({ userId: id }).sort({ createdAt: -1 }).limit(100).lean(),
      AppTransaction.find({ userId: id, type: { $in: ['payin', 'usdt'] } })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
    ]);

    const mappedPayinTxs = payinTxs.map((tx) => ({
      id: tx.transactionId || String(tx._id),
      title: tx.title,
      category: tx.type,
      amount: Number(tx.amount || 0),
      sign: tx.status === 'failed' ? '' : '+',
      status: tx.status || 'pending',
      method: tx.method || 'ZettoPay',
      referenceValue: tx.referenceValue || tx.transactionId,
      receiptUrl: tx.receiptUrl || '',
      createdAt: tx.createdAt,
    }));

    const mappedPayoutTxs = payouts.map((po) => ({
      id: po.payoutId || String(po._id),
      title: `Payout #${po.payoutId}`,
      category: 'payout',
      amount: Number(po.amount || 0),
      sign: po.status === 'failed' ? '' : '-',
      status: po.status || 'pending',
      method: po.method || 'IMPS Bank Settlement',
      referenceValue: po.utr || po.payoutId,
      receiptUrl: po.screenshotUrl || '',
      createdAt: po.createdAt,
    }));

    const transactions = [...mappedPayinTxs, ...mappedPayoutTxs].sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
    );

    return res.status(200).json({
      status: true,
      data: {
        user: userDoc,
        profile: profile || { bankAccounts: [], upiIds: [] },
        payins,
        payouts,
        transactions,
      },
    });
  } catch (error) {
    console.error('Get admin user details error:', error);
    return res.status(500).json({ status: false, message: 'Failed to load user details' });
  }
};

/**
 * PUT /api/app/admin/users/:id/status
 * Supports: activate, deactivate, block, unblock, hold, unfreeze (and legacy isActive boolean).
 */
export const toggleAppUserStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const action = req.body.action
      ? String(req.body.action).toLowerCase()
      : req.body.isActive
      ? 'activate'
      : 'deactivate';
    const reason = String(req.body.reason || '').trim();
    const amount = Number(req.body.amount || 0);

    const existing = await AppUser.findById(id);
    if (!existing) {
      return res.status(404).json({ status: false, message: 'App user not found' });
    }

    const isSelf = String(id) === String(req.appUser._id);
    if (isSelf && (action === 'block' || action === 'deactivate')) {
      return res.status(400).json({
        status: false,
        message: 'You cannot block or deactivate your own active admin account',
      });
    }

    let message = '';

    if (action === 'block') {
      existing.isBlocked = true;
      existing.blockReason = reason || 'Blocked by App Admin';
      existing.refreshTokens = [];
      await existing.save();
      message = `${existing.name} has been blocked`;
    } else if (action === 'unblock') {
      existing.isBlocked = false;
      existing.blockReason = '';
      await existing.save();
      message = `${existing.name} has been unblocked`;
    } else if (action === 'activate') {
      existing.isActive = true;
      await existing.save();
      message = `${existing.name} account activated`;
    } else if (action === 'deactivate') {
      existing.isActive = false;
      existing.refreshTokens = [];
      await existing.save();
      message = `${existing.name} account deactivated`;
    } else if (action === 'activate_payout') {
      existing.payoutAccess = 'activated';
      await existing.save();
      message = `${existing.name} Payout User ID activated (unlocked for payouts)`;
    } else if (action === 'deactivate_payout') {
      existing.payoutAccess = 'deactivated';
      await existing.save();
      message = `${existing.name} Payout User ID deactivated (payouts locked)`;
    } else if (action === 'auto_payout') {
      existing.payoutAccess = 'auto';
      await existing.save();
      message = `${existing.name} Payout ID reset to automatic ₹10,000 balance rule`;
    } else if (action === 'hold') {
      const fixedAmount = Number(amount.toFixed(2));
      if (!Number.isFinite(fixedAmount) || fixedAmount <= 0) {
        return res.status(400).json({
          status: false,
          message: 'Enter a valid hold amount greater than ₹0',
        });
      }
      if (!reason) {
        return res.status(400).json({
          status: false,
          message: 'Please enter a reason for holding/freezing balance',
        });
      }

      // Materialize any legacy scalar hold into frozenHolds before appending new hold
      const activeSum = (existing.frozenHolds || [])
        .filter((h) => h.status === 'active')
        .reduce((s, h) => s + Number(h.amount || 0), 0);
      const legacyGap = Number((Number(existing.frozenAmount || 0) - activeSum).toFixed(2));
      if (legacyGap > 0) {
        existing.frozenHolds.push({
          amount: legacyGap,
          reason: existing.holdReason || 'Balance held by admin',
          status: 'active',
          heldAt: existing.heldAt || existing.createdAt || new Date(),
        });
        await existing.save();
      }

      const currentWallet = Number(existing.walletBalance || 0);
      const currentFrozen = Number(existing.frozenAmount || 0);
      const available = Math.max(0, currentWallet - currentFrozen);
      if (fixedAmount > available) {
        return res.status(400).json({
          status: false,
          message: `Cannot hold ₹${fixedAmount.toFixed(2)}. Available balance is ₹${available.toFixed(2)}.`,
        });
      }

      const now = new Date();
      const activeReasons = (existing.frozenHolds || [])
        .filter((h) => h.status === 'active')
        .map((h) => h.reason);
      const nextReasons = [...activeReasons, reason];
      const summaryReason =
        nextReasons.length === 1
          ? reason
          : `${nextReasons.length} active holds (${nextReasons.join(' · ')})`;

      const updatedHold = await AppUser.findOneAndUpdate(
        {
          _id: id,
          $expr: {
            $lte: [{ $add: [{ $ifNull: ['$frozenAmount', 0] }, fixedAmount] }, '$walletBalance'],
          },
        },
        {
          $inc: { frozenAmount: fixedAmount },
          $set: { holdReason: summaryReason, heldAt: now },
          $push: {
            frozenHolds: {
              amount: fixedAmount,
              reason,
              status: 'active',
              heldBy: req.appUser._id,
              heldAt: now,
            },
          },
        },
        { new: true }
      );

      if (!updatedHold) {
        return res.status(409).json({
          status: false,
          message: 'Balance changed concurrently; please refresh and retry',
        });
      }

      await AppNotification.create({
        userId: existing._id,
        title: `Balance Held: ₹${fixedAmount.toFixed(2)}`,
        body: `Reason: ${reason}`,
        type: 'system',
        targetPath: '/dashboard/notifications',
      });

      const fresh = await AppUser.findById(id).select(USER_ADMIN_FIELDS).lean();
      fresh.frozenHolds = normalizeUserFrozenHolds(fresh);
      return res.status(200).json({
        status: true,
        message: `Held ₹${fixedAmount.toFixed(2)} (${reason})`,
        data: fresh,
      });
    } else if (action === 'unfreeze') {
      const holdId = String(req.body.holdId || '').trim();
      const activeSum = (existing.frozenHolds || [])
        .filter((h) => h.status === 'active')
        .reduce((s, h) => s + Number(h.amount || 0), 0);
      const legacyGap = Number((Number(existing.frozenAmount || 0) - activeSum).toFixed(2));
      let legacyHoldId = '';
      if (legacyGap > 0) {
        existing.frozenHolds.push({
          amount: legacyGap,
          reason: existing.holdReason || 'Balance held by admin',
          status: 'active',
          heldAt: existing.heldAt || existing.createdAt || new Date(),
        });
        const inserted = existing.frozenHolds[existing.frozenHolds.length - 1];
        legacyHoldId = String(inserted._id);
      }

      const activeHolds = (existing.frozenHolds || []).filter((h) => h.status === 'active');
      const currentFrozen = Number(
        activeHolds.reduce((s, h) => s + Number(h.amount || 0), 0).toFixed(2)
      );
      if (currentFrozen <= 0) {
        return res.status(400).json({
          status: false,
          message: 'No frozen balance to unfreeze for this user',
        });
      }

      const now = new Date();
      let releasedAmt = 0;
      let resolvedLabel = '';

      if (holdId) {
        const lookupId = holdId.startsWith('legacy_') && legacyHoldId ? legacyHoldId : holdId;
        const targetHold = existing.frozenHolds.id(lookupId);
        if (!targetHold || targetHold.status !== 'active') {
          return res.status(404).json({
            status: false,
            message: 'Active frozen hold entry not found',
          });
        }

        const holdAmt = Number(targetHold.amount || 0);
        if (Number.isFinite(amount) && amount > 0 && amount < holdAmt) {
          releasedAmt = Number(amount.toFixed(2));
          targetHold.amount = Number((holdAmt - releasedAmt).toFixed(2));
          existing.frozenHolds.push({
            amount: releasedAmt,
            reason: `${targetHold.reason} (Partial release)`,
            status: 'unfrozen',
            heldBy: targetHold.heldBy,
            heldAt: targetHold.heldAt,
            unfrozenAt: now,
            unfreezeNote: reason || 'Partial hold released by Admin',
          });
        } else {
          releasedAmt = holdAmt;
          targetHold.status = 'unfrozen';
          targetHold.unfrozenAt = now;
          targetHold.unfreezeNote = reason || 'Problem resolved by Admin';
        }
        resolvedLabel = targetHold.reason;
      } else if (Number.isFinite(amount) && amount > 0 && amount < currentFrozen) {
        let toRelease = Number(amount.toFixed(2));
        releasedAmt = toRelease;
        for (const h of existing.frozenHolds) {
          if (h.status !== 'active' || toRelease <= 0) continue;
          const hAmt = Number(h.amount || 0);
          if (hAmt <= toRelease) {
            h.status = 'unfrozen';
            h.unfrozenAt = now;
            h.unfreezeNote = reason || 'Partial release by Admin';
            toRelease = Number((toRelease - hAmt).toFixed(2));
          } else {
            h.amount = Number((hAmt - toRelease).toFixed(2));
            existing.frozenHolds.push({
              amount: toRelease,
              reason: `${h.reason} (Partial release)`,
              status: 'unfrozen',
              heldBy: h.heldBy,
              heldAt: h.heldAt,
              unfrozenAt: now,
              unfreezeNote: reason || 'Partial release by Admin',
            });
            toRelease = 0;
          }
        }
      } else {
        releasedAmt = currentFrozen;
        for (const h of existing.frozenHolds) {
          if (h.status === 'active') {
            h.status = 'unfrozen';
            h.unfrozenAt = now;
            h.unfreezeNote = reason || 'Full frozen balance released by Admin';
          }
        }
      }

      syncUserFrozenSummary(existing);
      await existing.save();

      const remaining = Number(existing.frozenAmount || 0);
      await AppNotification.create({
        userId: existing._id,
        title: `Balance Unfrozen: ₹${releasedAmt.toFixed(2)}`,
        body: resolvedLabel
          ? `Hold resolved (${resolvedLabel}). ₹${releasedAmt.toFixed(2)} unfrozen. Remaining held: ₹${remaining.toFixed(2)}.`
          : remaining === 0
          ? 'Your held wallet balance has been fully unfrozen and is available.'
          : `₹${releasedAmt.toFixed(2)} unfrozen. Remaining held balance: ₹${remaining.toFixed(2)}.`,
        type: 'system',
        targetPath: '/dashboard',
      });

      message = resolvedLabel
        ? `Unfrozen ₹${releasedAmt.toFixed(2)} ("${resolvedLabel}"). Remaining held: ₹${remaining.toFixed(2)}`
        : remaining === 0
        ? `Unfrozen ₹${releasedAmt.toFixed(2)} (₹0 frozen remaining)`
        : `Unfrozen ₹${releasedAmt.toFixed(2)} (₹${remaining.toFixed(2)} still held)`;
    } else if (action === 'set_balance') {
      const rawMode = String(req.body.mode || 'set').toLowerCase();
      const mode = ['set', 'add', 'deduct'].includes(rawMode) ? rawMode : 'set';
      const parsedAmount = Number(req.body.amount);

      if (!Number.isFinite(parsedAmount) || (mode === 'set' ? parsedAmount < 0 : parsedAmount <= 0)) {
        return res.status(400).json({
          status: false,
          message:
            mode === 'set'
              ? 'Enter a valid wallet balance of ₹0 or more'
              : 'Enter an adjustment amount greater than ₹0',
        });
      }

      const fixedAmount = Number(parsedAmount.toFixed(2));
      const currentWallet = Number(existing.walletBalance || 0);
      const currentFrozen = Number(existing.frozenAmount || 0);

      let nextWallet = fixedAmount;
      if (mode === 'add') {
        nextWallet = Number((currentWallet + fixedAmount).toFixed(2));
      } else if (mode === 'deduct') {
        nextWallet = Number((currentWallet - fixedAmount).toFixed(2));
      }

      if (nextWallet < 0) {
        return res.status(400).json({
          status: false,
          message: `Cannot deduct ₹${fixedAmount.toFixed(2)}. Wallet balance is ₹${currentWallet.toFixed(2)}.`,
        });
      }

      if (nextWallet < currentFrozen) {
        return res.status(400).json({
          status: false,
          message: `Wallet balance (₹${nextWallet.toFixed(2)}) cannot be less than frozen balance (₹${currentFrozen.toFixed(2)}). Unfreeze funds first.`,
        });
      }

      const delta = Number((nextWallet - currentWallet).toFixed(2));
      const updatedUser = await AppUser.findOneAndUpdate(
        {
          _id: id,
          $expr: {
            $lte: [{ $ifNull: ['$frozenAmount', 0] }, nextWallet],
          },
        },
        { $set: { walletBalance: nextWallet } },
        { new: true }
      );

      if (!updatedUser) {
        return res.status(409).json({
          status: false,
          message: 'Frozen balance changed concurrently; please refresh and retry',
        });
      }

      if (delta !== 0) {
        const adjId = `ADM${Date.now().toString().slice(-6)}${crypto
          .randomBytes(2)
          .toString('hex')
          .toUpperCase()}`;
        const noteText =
          reason ||
          `Balance adjusted from ₹${currentWallet.toFixed(2)} to ₹${nextWallet.toFixed(2)}`;

        await Promise.all([
          AppTransaction.create({
            userId: existing._id,
            transactionId: adjId,
            type: delta > 0 ? 'payin' : 'payout',
            title: delta > 0 ? 'Admin Wallet Credit' : 'Admin Wallet Debit',
            amount: Math.abs(delta),
            fee: '₹0.00',
            status: 'completed',
            method: 'Admin Balance Edit',
            referenceLabel: 'Admin Note',
            referenceValue: noteText,
          }),
          AppNotification.create({
            userId: existing._id,
            title: `Wallet Balance Updated: ₹${nextWallet.toFixed(2)}`,
            body: `${delta > 0 ? '+' : '-'}₹${Math.abs(delta).toFixed(2)} adjusted by Admin (${noteText}).`,
            type: 'system',
            targetPath: '/dashboard/notifications',
          }),
        ]);
      }

      message = `Wallet balance updated to ₹${nextWallet.toFixed(2)} (was ₹${currentWallet.toFixed(2)})`;
    } else {
      return res.status(400).json({ status: false, message: 'Invalid user action' });
    }

    if (
      action === 'block' ||
      action === 'unblock' ||
      action === 'activate' ||
      action === 'deactivate' ||
      action === 'activate_payout' ||
      action === 'deactivate_payout' ||
      action === 'auto_payout'
    ) {
      const titleMap = {
        block: 'Account Blocked',
        unblock: 'Account Unblocked',
        activate: 'Account Activated',
        deactivate: 'Account Deactivated',
        activate_payout: 'Payout User ID Activated',
        deactivate_payout: 'Payout User ID Deactivated',
        auto_payout: 'Payout ID Rule Updated',
      };
      await AppNotification.create({
        userId: existing._id,
        title: titleMap[action] || 'Account Updated',
        body:
          action === 'block'
            ? `Your account was blocked. Reason: ${existing.blockReason}`
            : `Account status updated: ${message}.`,
        type: action.includes('payout') ? 'payout' : 'system',
        targetPath: action.includes('payout') ? '/dashboard/payout' : '/dashboard/notifications',
      });
    }

    const updated = await AppUser.findById(id).select(USER_ADMIN_FIELDS).lean();
    if (updated) {
      updated.frozenHolds = normalizeUserFrozenHolds(updated);
    }
    return res.status(200).json({
      status: true,
      message,
      data: updated,
    });
  } catch (error) {
    console.error('Toggle app user status error:', error);
    return res.status(500).json({ status: false, message: 'Failed to update user status' });
  }
};

/**
 * POST /api/app/admin/payouts
 * Assigns a new payout request to an AppUser so it appears on /dashboard/payout.
 */
export const createAdminPayout = async (req, res) => {
  try {
    const userId = String(req.body.userId || '').trim();
    const amount = Number(req.body.amount);
    const holder = String(req.body.holder || '').trim();
    const accountNumber = String(req.body.accountNumber || '').trim();
    const ifsc = String(req.body.ifsc || '').trim().toUpperCase();
    const upiId = String(req.body.upiId || '').trim();

    if (!userId) {
      return res.status(400).json({ status: false, message: 'Please select an app user' });
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ status: false, message: 'Please enter a valid payout amount' });
    }
    if (!holder) {
      return res.status(400).json({ status: false, message: 'Account holder name is required' });
    }
    if (!accountNumber && !upiId) {
      return res.status(400).json({
        status: false,
        message: 'Bank account number or UPI ID is required',
      });
    }

    const targetUser = await AppUser.findById(userId);
    if (!targetUser) {
      return res.status(404).json({ status: false, message: 'App user not found' });
    }

    const payoutId = `ZT${Date.now().toString().slice(-6)}`;
    const maskedAccount = accountNumber
      ? `BANK ••${accountNumber.slice(-4)}`
      : upiId;

    const created = await AppPayout.create({
      userId: targetUser._id,
      payoutId,
      amount: Number(amount.toFixed(2)),
      fee: '₹0.00',
      status: 'pending',
      method: accountNumber ? 'IMPS Bank Settlement' : 'UPI Settlement',
      holder,
      accountNumber,
      maskedAccount,
      ifsc,
      upiId,
    });

    await AppNotification.create({
      userId: targetUser._id,
      title: `New Payout Request #${payoutId}`,
      body: `Tap PAY to settle ₹${created.amount.toLocaleString('en-IN')} to ${holder}.`,
      type: 'payout',
      targetPath: '/dashboard/payout',
    });

    return res.status(201).json({
      status: true,
      message: `Payout #${payoutId} assigned to ${targetUser.name}`,
      data: created,
    });
  } catch (error) {
    console.error('Create admin payout error:', error);
    return res.status(500).json({ status: false, message: 'Failed to create payout request' });
  }
};

/**
 * PUT /api/app/admin/payouts/:id/status
 */
export const reviewAdminPayout = async (req, res) => {
  try {
    const { id } = req.params;
    const nextStatus = String(req.body.status || '').toLowerCase();

    if (nextStatus !== 'completed' && nextStatus !== 'failed') {
      return res.status(400).json({
        status: false,
        message: 'Status must be completed or failed',
      });
    }

    const existing = await AppPayout.findById(id);
    if (!existing) {
      return res.status(404).json({ status: false, message: 'Payout request not found' });
    }
    if (existing.status === 'completed' || existing.status === 'failed') {
      return res.status(400).json({
        status: false,
        message: `Payout is already marked as ${existing.status}`,
      });
    }

    const updated = await AppPayout.findOneAndUpdate(
      { _id: id, status: { $in: ['pending', 'processing'] } },
      {
        $set: {
          status: nextStatus,
          settledAt: nextStatus === 'completed' ? new Date() : null,
        },
      },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({
        status: false,
        message: 'Payout status already updated',
      });
    }

    const payoutOps = [
      AppPayoutProof.updateMany(
        { payoutId: updated.payoutId, userId: updated.userId },
        { $set: { status: nextStatus === 'completed' ? 'verified' : 'rejected' } }
      ),
      AppNotification.create({
        userId: updated.userId,
        title:
          nextStatus === 'completed'
            ? `Payout #${updated.payoutId} Settled`
            : `Payout #${updated.payoutId} Rejected`,
        body:
          nextStatus === 'completed'
            ? `Payout of ₹${updated.amount.toFixed(2)} is now marked Completed.`
            : `Payout proof for #${updated.payoutId} could not be verified.`,
        type: 'payout',
        targetPath: '/dashboard/payout',
      }),
    ];
    if (nextStatus === 'completed' && updated.amount > 0) {
      payoutOps.push(
        AppUser.findByIdAndUpdate(updated.userId, {
          $inc: { totalPayouts: updated.amount },
        })
      );
    }
    await Promise.all(payoutOps);

    return res.status(200).json({
      status: true,
      message: `Payout #${updated.payoutId} marked as ${nextStatus}`,
      data: updated,
    });
  } catch (error) {
    console.error('Review admin payout error:', error);
    return res.status(500).json({ status: false, message: 'Failed to update payout status' });
  }
};

/**
 * DELETE /api/app/admin/payouts/:id
 * Deletes a payout record along with linked proofs, transaction entry, and uploaded screenshot.
 */
export const deleteAdminPayout = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ status: false, message: 'Invalid payout ID' });
    }

    const existing = await AppPayout.findByIdAndDelete(id).lean();
    if (!existing) {
      return res.status(404).json({ status: false, message: 'Payout request not found' });
    }

    const linkedProofs = await AppPayoutProof.find({
      payoutId: existing.payoutId,
      userId: existing.userId,
    })
      .select('screenshotUrl')
      .lean();

    const payoutImages = Array.from(
      new Set([existing.screenshotUrl, ...linkedProofs.map((p) => p.screenshotUrl)].filter(Boolean))
    );

    await Promise.all([
      AppPayoutProof.deleteMany({
        payoutId: existing.payoutId,
        userId: existing.userId,
      }),
      AppTransaction.deleteMany({
        transactionId: existing.payoutId,
        userId: existing.userId,
      }),
    ]);

    await Promise.all(payoutImages.map((u) => cleanupUploadedReceiptFile(u)));

    return res.status(200).json({
      status: true,
      message: `Payout #${existing.payoutId} deleted.`,
      deletedId: id,
    });
  } catch (error) {
    console.error('Delete admin payout error:', error);
    return res.status(500).json({ status: false, message: 'Failed to delete payout' });
  }
};

/**
 * POST /api/app/admin/notifications
 * Allows admin to send push/in-app notification to all AppUsers or a specific AppUser.
 */
export const sendAdminNotification = async (req, res) => {
  try {
    const target = req.body.target === 'user' ? 'user' : 'all';
    const userId = String(req.body.userId || '').trim();
    const title = String(req.body.title || '').trim();
    const body = String(req.body.body || '').trim();
    const allowedTypes = new Set(['system', 'payout', 'payin', 'usdt']);
    const type = allowedTypes.has(req.body.type) ? req.body.type : 'system';
    const targetPath = String(req.body.targetPath || '/dashboard/notifications').trim() || '/dashboard/notifications';

    if (!title || title.length < 2) {
      return res.status(400).json({ status: false, message: 'Notification title is required' });
    }
    if (!body || body.length < 3) {
      return res.status(400).json({ status: false, message: 'Notification message is required' });
    }

    if (target === 'user') {
      if (!userId) {
        return res.status(400).json({ status: false, message: 'Please select a target app user' });
      }
      const targetUser = await AppUser.findById(userId).select('name email').lean();
      if (!targetUser) {
        return res.status(404).json({ status: false, message: 'Selected user not found' });
      }

      const created = await AppNotification.create({
        userId: targetUser._id,
        title,
        body,
        type,
        targetPath,
        unread: true,
      });

      return res.status(201).json({
        status: true,
        message: `Notification sent to ${targetUser.name}`,
        count: 1,
        data: created,
      });
    }

    const recipients = await AppUser.find({ isActive: { $ne: false } }).select('_id').lean();
    if (recipients.length === 0) {
      return res.status(404).json({ status: false, message: 'No active app users found' });
    }

    const docs = recipients.map((u) => ({
      userId: u._id,
      title,
      body,
      type,
      targetPath,
      unread: true,
    }));

    await AppNotification.insertMany(docs);
    return res.status(201).json({
      status: true,
      message: `Broadcast notification sent to ${recipients.length} user${recipients.length === 1 ? '' : 's'}`,
      count: recipients.length,
    });
  } catch (error) {
    console.error('Send admin notification error:', error);
    return res.status(500).json({ status: false, message: 'Failed to send notification' });
  }
};
