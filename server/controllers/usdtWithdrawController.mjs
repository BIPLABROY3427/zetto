import mongoose from 'mongoose';
import UsdtWithdrawRequest from '../models/UsdtWithdrawRequest.mjs';
import User from '../models/User.mjs';
import { logActivity } from '../services/activityLogger.mjs';

const USDT_WITHDRAW_RATE_INR = 112;
const MIN_USDT_WITHDRAW = 1000;
const TRC20_REGEX = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;

/**
 * GET /api/dashboard/usdt-withdrawals
 * User: fetches wallet balance, rate (₹112/USDT), minimum (100 USDT), and own request history.
 */
export const getMyUsdtWithdrawals = async (req, res) => {
  try {
    const merchantId = req.user._id;
    const { page = 1, limit = 10 } = req.query;
    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const parsedLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 10));
    const skip = (parsedPage - 1) * parsedLimit;

    const [user, requests, totalRecords] = await Promise.all([
      User.findById(merchantId).select('walletBalance frozenAmount').lean(),
      UsdtWithdrawRequest.find({ merchantId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parsedLimit)
        .lean(),
      UsdtWithdrawRequest.countDocuments({ merchantId }),
    ]);

    const walletBalance = Number(user?.walletBalance || 0);
    const frozenAmount = Number(user?.frozenAmount || 0);
    const availableBalance = Math.max(0, Math.round((walletBalance - frozenAmount) * 100) / 100);

    return res.status(200).json({
      success: true,
      config: {
        rateInr: USDT_WITHDRAW_RATE_INR,
        minUsdt: MIN_USDT_WITHDRAW,
        feePercent: 0,
        network: 'TRC20',
      },
      wallet: {
        walletBalance,
        frozenAmount,
        availableBalance,
      },
      data: requests,
      pagination: {
        totalRecords,
        totalPages: Math.max(1, Math.ceil(totalRecords / parsedLimit)),
        currentPage: parsedPage,
        limit: parsedLimit,
      },
    });
  } catch (error) {
    console.error('getMyUsdtWithdrawals error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load USDT withdrawals' });
  }
};

/**
 * POST /api/dashboard/usdt-withdrawals
 * User: submits a USDT TRC20 withdrawal request (min 100 USDT @ ₹112/USDT) & atomically deducts wallet balance.
 */
export const createUsdtWithdrawRequest = async (req, res) => {
  try {
    const merchant = req.user;
    if (merchant.isActive === false) {
      return res.status(403).json({ success: false, message: 'Your account is inactive.' });
    }

    const rawUsdt = Number(req.body?.usdtAmount);
    const usdtAmount = Math.round(rawUsdt * 100) / 100;
    const trc20Address = String(req.body?.trc20Address || '').trim();

    if (!Number.isFinite(usdtAmount) || usdtAmount < MIN_USDT_WITHDRAW) {
      return res.status(400).json({
        success: false,
        message: `Minimum USDT withdraw is ${MIN_USDT_WITHDRAW} USDT`,
      });
    }

    if (!TRC20_REGEX.test(trc20Address)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid USDT TRC20 address (starts with T, 34 characters)',
      });
    }

    const inrAmount = Math.round(usdtAmount * USDT_WITHDRAW_RATE_INR * 100) / 100;
    const frozenAmt = Number(merchant.frozenAmount || 0);

    // Atomic wallet balance deduction preventing negative balance / concurrent overspend
    const updatedUser = await User.findOneAndUpdate(
      { _id: merchant._id, walletBalance: { $gte: inrAmount + frozenAmt } },
      {
        $inc: {
          walletBalance: -inrAmount,
          totalWithdrawals: inrAmount,
        },
      },
      { new: true }
    );

    if (!updatedUser) {
      return res.status(400).json({
        success: false,
        message: `Insufficient available balance. Required ₹${inrAmount.toLocaleString('en-IN')} (${usdtAmount} USDT @ ₹${USDT_WITHDRAW_RATE_INR}).`,
      });
    }

    const requestId = `USDTW_${Date.now()}_${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

    let createdRequest;
    try {
      createdRequest = await UsdtWithdrawRequest.create({
        merchantId: merchant._id,
        requestId,
        usdtAmount,
        rateInr: USDT_WITHDRAW_RATE_INR,
        inrAmount,
        network: 'TRC20',
        trc20Address,
        status: 'pending',
      });
    } catch (createErr) {
      // Revert deduction if DB write fails
      await User.updateOne(
        { _id: merchant._id },
        {
          $inc: {
            walletBalance: inrAmount,
            totalWithdrawals: -inrAmount,
          },
        }
      );
      throw createErr;
    }

    await logActivity(
      merchant._id,
      'usdt_withdraw_request',
      `Requested ${usdtAmount} USDT (₹${inrAmount}) to TRC20 ${trc20Address}`,
      req
    );

    return res.status(201).json({
      success: true,
      message: `USDT withdrawal request submitted (${usdtAmount} USDT / ₹${inrAmount.toLocaleString('en-IN')} deducted).`,
      data: createdRequest,
      walletBalance: updatedUser.walletBalance,
    });
  } catch (error) {
    console.error('createUsdtWithdrawRequest error:', error);
    return res.status(500).json({ success: false, message: 'Failed to submit USDT withdrawal request' });
  }
};

/**
 * GET /api/dashboard/admin/usdt-withdrawals
 * Superadmin-only: lists all users' USDT TRC20 withdrawal requests.
 */
export const getAdminUsdtWithdrawals = async (req, res) => {
  try {
    if (req.user?.role !== 'superadmin') {
      return res.status(403).json({ success: false, message: 'Only superadmin can access USDT withdrawals' });
    }

    const { status = 'all', search = '', page = 1, limit = 15 } = req.query;
    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const parsedLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 15));
    const skip = (parsedPage - 1) * parsedLimit;

    const query = {};
    if (status && status !== 'all') {
      query.status = status;
    }

    const trimmedSearch = String(search || '').trim();
    if (trimmedSearch) {
      const matchingUsers = await User.find({
        $or: [
          { name: { $regex: trimmedSearch, $options: 'i' } },
          { email: { $regex: trimmedSearch, $options: 'i' } },
        ],
      })
        .select('_id')
        .lean();
      const userIds = matchingUsers.map((u) => u._id);

      const orConditions = [
        { requestId: { $regex: trimmedSearch, $options: 'i' } },
        { trc20Address: { $regex: trimmedSearch, $options: 'i' } },
        { txHash: { $regex: trimmedSearch, $options: 'i' } },
      ];
      if (userIds.length > 0) {
        orConditions.push({ merchantId: { $in: userIds } });
      }
      query.$or = orConditions;
    }

    const [requests, totalRecords, statusSummary] = await Promise.all([
      UsdtWithdrawRequest.find(query)
        .populate('merchantId', 'name email businessName')
        .populate('processedBy', 'name email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parsedLimit)
        .lean(),
      UsdtWithdrawRequest.countDocuments(query),
      UsdtWithdrawRequest.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            usdtSum: { $sum: '$usdtAmount' },
            inrSum: { $sum: '$inrAmount' },
          },
        },
      ]),
    ]);

    const summaryMap = new Map(statusSummary.map((s) => [s._id, s]));

    return res.status(200).json({
      success: true,
      data: requests,
      summary: {
        pendingCount: summaryMap.get('pending')?.count || 0,
        pendingUsdt: summaryMap.get('pending')?.usdtSum || 0,
        pendingInr: summaryMap.get('pending')?.inrSum || 0,
        completedCount: summaryMap.get('completed')?.count || 0,
        completedUsdt: summaryMap.get('completed')?.usdtSum || 0,
        completedInr: summaryMap.get('completed')?.inrSum || 0,
        rejectedCount: summaryMap.get('rejected')?.count || 0,
      },
      pagination: {
        totalRecords,
        totalPages: Math.max(1, Math.ceil(totalRecords / parsedLimit)),
        currentPage: parsedPage,
        limit: parsedLimit,
      },
    });
  } catch (error) {
    console.error('getAdminUsdtWithdrawals error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load USDT withdrawal requests' });
  }
};

/**
 * PUT /api/dashboard/admin/usdt-withdrawals/:id
 * Superadmin-only: approve ('completed') or reject ('rejected' + atomic refund to merchant wallet).
 */
export const processAdminUsdtWithdrawal = async (req, res) => {
  try {
    if (req.user?.role !== 'superadmin') {
      return res.status(403).json({ success: false, message: 'Only superadmin can process USDT withdrawals' });
    }

    const { id } = req.params;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid withdrawal request ID' });
    }

    const action = String(req.body?.action || '').trim().toLowerCase();
    const txHash = String(req.body?.txHash || '').trim();
    const adminNote = String(req.body?.adminNote || '').trim();

    if (action !== 'approve' && action !== 'reject') {
      return res.status(400).json({ success: false, message: 'Action must be approve or reject' });
    }

    const nextStatus = action === 'approve' ? 'completed' : 'rejected';

    // Atomically transition from 'pending' ONLY once (prevents double-refund or double-process)
    const updatedRequest = await UsdtWithdrawRequest.findOneAndUpdate(
      { _id: id, status: 'pending' },
      {
        $set: {
          status: nextStatus,
          txHash,
          adminNote,
          processedBy: req.user._id,
          processedAt: new Date(),
        },
      },
      { new: true }
    ).populate('merchantId', 'name email');

    if (!updatedRequest) {
      return res.status(400).json({
        success: false,
        message: 'Withdrawal request not found or already processed.',
      });
    }

    if (action === 'reject') {
      await User.findOneAndUpdate(
        { _id: updatedRequest.merchantId._id || updatedRequest.merchantId },
        {
          $inc: {
            walletBalance: updatedRequest.inrAmount,
            totalWithdrawals: -updatedRequest.inrAmount,
          },
        }
      );
    }

    await logActivity(
      req.user._id,
      'usdt_withdraw_process',
      `${action === 'approve' ? 'Approved' : 'Rejected & refunded'} USDT withdraw ${updatedRequest.requestId} (${updatedRequest.usdtAmount} USDT)`,
      req
    );

    return res.status(200).json({
      success: true,
      message:
        action === 'approve'
          ? `USDT withdrawal ${updatedRequest.requestId} marked completed.`
          : `USDT withdrawal ${updatedRequest.requestId} rejected and ₹${updatedRequest.inrAmount.toLocaleString('en-IN')} refunded to user wallet.`,
      data: updatedRequest,
    });
  } catch (error) {
    console.error('processAdminUsdtWithdrawal error:', error);
    return res.status(500).json({ success: false, message: 'Failed to process USDT withdrawal' });
  }
};
