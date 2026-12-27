import axios from 'axios';
import cluster from 'cluster';
import crypto from 'crypto';
import http from 'http';
import https from 'https';
import mongoose from 'mongoose';
import QRCode from 'qrcode';
import { getAppConfigLean } from '../models/AppConfig.mjs';
import AppDeposit from '../models/AppDeposit.mjs';
import AppNotification from '../models/AppNotification.mjs';
import AppPayout from '../models/AppPayout.mjs';
import AppPayoutProof from '../models/AppPayoutProof.mjs';
import AppProfile from '../models/AppProfile.mjs';
import AppTransaction from '../models/AppTransaction.mjs';
import AppUser from '../models/AppUser.mjs';
import {
  deleteImageFromPhpServer,
  parseAppMultipartInMemory,
  uploadImageToPhpServer,
} from '../utils/appUpload.mjs';
import { getLivePayoutFeed, registerPayoutFeedClient } from '../services/appPayoutFeedService.mjs';

const USDT_TRC20_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const TRONSCAN_TX_INFO_URL = 'https://apilist.tronscanapi.com/api/transaction-info';
const TRONGRID_BASE_URL = (process.env.TRONGRID_API_BASE || 'https://api.trongrid.io').replace(
  /\/+$/,
  ''
);
const TX_HASH_REGEX = /^[a-fA-F0-9]{64}$/;
const MAX_USDT_TX_AGE_MS =
  Math.max(1, Number(process.env.USDT_MAX_TX_AGE_HOURS || 24)) * 60 * 60 * 1000;
const MIN_USDT_DEPOSIT = Math.max(1, Number(process.env.APP_MIN_USDT_DEPOSIT || 100));

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

const tronBase58ToEvmHex = (base58Addr) => {
  const clean = String(base58Addr || '').trim();
  if (!clean) return '';
  let num = 0n;
  for (const ch of clean) {
    const idx = BASE58_ALPHABET.indexOf(ch);
    if (idx === -1) return '';
    num = num * 58n + BigInt(idx);
  }
  const bytes = [];
  while (num > 0n) {
    bytes.push(Number(num & 0xffn));
    num >>= 8n;
  }
  bytes.reverse();
  let leadingZeros = 0;
  for (const ch of clean) {
    if (ch === '1') leadingZeros += 1;
    else break;
  }
  const decoded = Buffer.concat([Buffer.alloc(leadingZeros), Buffer.from(bytes)]);
  if (decoded.length !== 25 || decoded[0] !== 0x41) return '';
  const payload = decoded.subarray(0, 21);
  const checksum = decoded.subarray(21, 25);
  const h1 = crypto.createHash('sha256').update(payload).digest();
  const h2 = crypto.createHash('sha256').update(h1).digest();
  if (!h2.subarray(0, 4).equals(checksum)) return '';
  return `0x${payload.subarray(1, 21).toString('hex').toLowerCase()}`;
};

const normalizeTronAddressHex = (addr) => {
  const raw = String(addr || '').trim();
  if (!raw) return '';
  if (raw.startsWith('T')) return tronBase58ToEvmHex(raw);
  const lower = raw.toLowerCase();
  if (lower.startsWith('0x') && lower.length === 42) return lower;
  if (lower.startsWith('41') && lower.length === 42) return `0x${lower.slice(2)}`;
  return lower;
};

const verifyUsdtTrc20OnChain = async (txHash, expectedRecipientAddress) => {
  const expectedRecipientHex = normalizeTronAddressHex(expectedRecipientAddress);
  const expectedContractHex = normalizeTronAddressHex(USDT_TRC20_CONTRACT);
  const tronGridHeaders = process.env.TRONGRID_API_KEY
    ? { 'TRON-PRO-API-KEY': process.env.TRONGRID_API_KEY.trim() }
    : {};

  // 1. Primary verification via TronGrid API (fast, no 3 RPS IP lock)
  let tronGridReachable = false;
  try {
    const [txRes, eventsRes] = await Promise.all([
      axios.post(
        `${TRONGRID_BASE_URL}/wallet/gettransactionbyid`,
        { value: txHash },
        { headers: tronGridHeaders, timeout: 8000 }
      ),
      axios.get(`${TRONGRID_BASE_URL}/v1/transactions/${txHash}/events`, {
        headers: tronGridHeaders,
        timeout: 8000,
      }),
    ]);

    tronGridReachable = true;
    const txData = txRes?.data || {};
    const events = Array.isArray(eventsRes?.data?.data) ? eventsRes.data.data : [];
    const hasTx = Boolean(txData?.txID) || events.length > 0;

    if (hasTx) {
      const contractRet = txData?.ret?.[0]?.contractRet;
      if (contractRet && contractRet !== 'SUCCESS') {
        return {
          ok: false,
          statusCode: 400,
          message: `TRON transaction failed on-chain (${contractRet}).`,
        };
      }

      const txTimeMs = Number(events?.[0]?.block_timestamp || txData?.raw_data?.timestamp || 0);
      if (txTimeMs > 0 && Date.now() - txTimeMs > MAX_USDT_TX_AGE_MS) {
        return {
          ok: false,
          statusCode: 400,
          message: 'This Transaction ID is expired (older than allowed window).',
        };
      }

      const matchedTransfers = events.filter((ev) => {
        if (ev?.event_name !== 'Transfer') return false;
        const contractHex = normalizeTronAddressHex(ev?.contract_address);
        const toHex = normalizeTronAddressHex(ev?.result?.to ?? ev?.result?.['1']);
        return (
          (ev?.contract_address === USDT_TRC20_CONTRACT || contractHex === expectedContractHex) &&
          toHex === expectedRecipientHex
        );
      });

      const grossUsdtRaw = matchedTransfers.reduce((sum, ev) => {
        const rawVal = Number(ev?.result?.value ?? ev?.result?.['2'] ?? 0);
        if (!Number.isFinite(rawVal) || rawVal <= 0) return sum;
        return sum + rawVal / 1e6;
      }, 0);
      const grossUsdt = Number(grossUsdtRaw.toFixed(6));

      if (grossUsdt <= 0) {
        return {
          ok: false,
          statusCode: 400,
          message:
            'No USDT (TRC20) transfer to our deposit address was found in this Transaction ID.',
        };
      }

      if (grossUsdt < MIN_USDT_DEPOSIT) {
        return {
          ok: false,
          statusCode: 400,
          message: `Verified on-chain amount is ${grossUsdt} USDT. Minimum USDT deposit is ${MIN_USDT_DEPOSIT} USDT.`,
        };
      }

      return { ok: true, grossUsdt, provider: 'TronGrid' };
    }
  } catch (gridErr) {
    console.warn('TronGrid verification error, trying TronScan fallback:', gridErr.message);
  }

  // 2. Fallback via TronScan API
  try {
    const tronScanHeaders = process.env.TRONSCAN_API_KEY
      ? { 'TRON-PRO-API-KEY': process.env.TRONSCAN_API_KEY.trim() }
      : {};
    const tronRes = await axios.get(TRONSCAN_TX_INFO_URL, {
      params: { hash: txHash },
      headers: tronScanHeaders,
      timeout: 8000,
    });
    const tronData = tronRes?.data || {};
    if (tronData?.Error) {
      if (tronGridReachable) {
        return {
          ok: false,
          statusCode: 400,
          message:
            'Transaction ID not found on TRON network. Please wait 1-2 minutes after sending and retry.',
        };
      }
      return {
        ok: false,
        statusCode: 502,
        message: 'TRON explorer API is temporarily busy. Please retry in a few seconds.',
      };
    }

    if (!tronData?.hash) {
      return {
        ok: false,
        statusCode: 400,
        message:
          'Transaction ID not found on TRON network. Please check your TxID or wait 1-2 minutes after sending.',
      };
    }

    if (tronData?.revert === true || tronData?.contractRet !== 'SUCCESS') {
      return {
        ok: false,
        statusCode: 400,
        message: 'This TRON transaction failed or was reverted on-chain.',
      };
    }

    if (tronData?.confirmed !== true) {
      return {
        ok: false,
        statusCode: 400,
        message: 'Transaction is not yet confirmed on TRON. Please wait a minute and retry.',
      };
    }

    if (Date.now() - Number(tronData?.timestamp || 0) > MAX_USDT_TX_AGE_MS) {
      return {
        ok: false,
        statusCode: 400,
        message: 'This Transaction ID is expired (older than allowed window).',
      };
    }

    const transfers = Array.isArray(tronData?.trc20TransferInfo) ? tronData.trc20TransferInfo : [];
    const matchedTransfers = transfers.filter(
      (item) =>
        item?.contract_address === USDT_TRC20_CONTRACT &&
        String(item?.to_address || '').trim() === expectedRecipientAddress
    );

    const grossUsdtRaw = matchedTransfers.reduce((sum, item) => {
      const decimals = Number(item?.decimals ?? 6);
      const rawAmount = Number(item?.amount_str || 0);
      if (
        !Number.isFinite(decimals) ||
        decimals < 0 ||
        decimals > 18 ||
        !Number.isFinite(rawAmount) ||
        rawAmount <= 0
      ) {
        return sum;
      }
      return sum + rawAmount / Math.pow(10, decimals);
    }, 0);
    const grossUsdt = Number(grossUsdtRaw.toFixed(6));

    if (grossUsdt <= 0) {
      return {
        ok: false,
        statusCode: 400,
        message:
          'No USDT (TRC20) transfer to our deposit address was found in this Transaction ID.',
      };
    }

    if (grossUsdt < MIN_USDT_DEPOSIT) {
      return {
        ok: false,
        statusCode: 400,
        message: `Verified on-chain amount is ${grossUsdt} USDT. Minimum USDT deposit is ${MIN_USDT_DEPOSIT} USDT.`,
      };
    }

    return { ok: true, grossUsdt, provider: 'TronScan' };
  } catch (scanErr) {
    console.warn('TronScan verification error:', scanErr.message);
    if (tronGridReachable) {
      return {
        ok: false,
        statusCode: 400,
        message:
          'Transaction ID not found on TRON network. Please check your TxID or wait 1-2 minutes after sending.',
      };
    }
    return {
      ok: false,
      statusCode: 502,
      message: 'Unable to reach TRON API to verify this Transaction ID. Please try again.',
    };
  }
};

const DEFAULT_TRC20_ADDRESS =
  process.env.APP_USDT_TRC20_ADDRESS || 'THvGzaGmsjJx2P6sP7XtMEoNzvBjMoaHyj';
const DEFAULT_USDT_RATE = Number(process.env.APP_USDT_RATE) || 84.5;

const getZettoPayApiKey = () =>
  String(process.env.ZETTOPAY_API_KEY || '255cf4107c3774d7').trim();
const getZettoPayApiBase = () =>
  (process.env.ZETTOPAY_API_BASE || `http://127.0.0.1:${process.env.PORT || 8459}`).replace(
    /\/+$/,
    ''
  );
const MIN_INR_DEPOSIT = 200;

const zettoHttpClient = axios.create({
  httpAgent: new http.Agent({ keepAlive: true, maxSockets: 32 }),
  httpsAgent: new https.Agent({ keepAlive: true, maxSockets: 32 }),
});

const qrDataUrlCache = new Map();
const getCachedQrDataUrl = async (text) => {
  const key = String(text || '');
  if (qrDataUrlCache.has(key)) {
    return qrDataUrlCache.get(key);
  }
  const dataUrl = await QRCode.toDataURL(key, { width: 260, margin: 1 });
  if (qrDataUrlCache.size >= 20) {
    qrDataUrlCache.clear();
  }
  qrDataUrlCache.set(key, dataUrl);
  return dataUrl;
};

const formatAppStatus = (status) => {
  const s = String(status || 'pending').toLowerCase();
  if (s === 'completed') return 'Completed';
  if (s === 'failed') return 'Failed';
  if (s === 'processing') return 'Processing';
  return 'Pending';
};

const mapAppTransaction = (tx, deposit = null) => {
  const formattedStatus = formatAppStatus(tx.status);
  const isPayout = tx.type === 'payout';
  const isUsdt = tx.type === 'usdt';
  const recipientDetails = tx.recipientDetails &&
    (tx.recipientDetails.holder ||
      tx.recipientDetails.maskedAccount ||
      tx.recipientDetails.upiId)
    ? tx.recipientDetails
    : null;

  return {
    id: tx.transactionId || String(tx._id),
    _id: tx._id,
    title: tx.title,
    category: tx.type,
    iconType:
      formattedStatus === 'Failed'
        ? 'alert'
        : isUsdt
          ? 'usdt'
          : isPayout
            ? 'up'
            : tx.method === 'Dynamic UPI QR' || tx.method === 'ZettoPay Gateway'
              ? 'qr'
              : 'down',
    amount: Number(tx.amount || 0),
    amountUsdt: isUsdt ? Number(tx.amountUsdt || deposit?.amountUsdt || 0) : 0,
    rateInr: isUsdt ? Number(tx.rateInr || deposit?.rateInr || 0) : 0,
    sign: isPayout ? (tx.status === 'failed' ? '' : '-') : tx.status === 'failed' ? '' : '+',
    status: formattedStatus,
    method: tx.method || 'UPI QR Instant',
    referenceLabel: tx.referenceLabel || 'Reference ID',
    referenceValue: tx.referenceValue || tx.transactionId,
    fee: tx.fee || '₹0.00',
    receiptUrl: tx.receiptUrl || deposit?.receiptUrl || '',
    proofUtr: tx.proofUtr || '',
    proofScreenshotUrl: tx.proofScreenshotUrl || '',
    recipientDetails,
    gatewayOrderId: deposit?.gatewayOrderId || '',
    paymentUrl: deposit?.paymentUrl || '',
    txHash: deposit?.txHash || '',
    trc20Address: deposit?.trc20Address || '',
    note: deposit?.note || '',
    createdAt: tx.createdAt,
    updatedAt: deposit?.updatedAt || tx.updatedAt || tx.createdAt,
  };
};

const mapAppDepositToTx = (deposit) => {
  const formattedStatus = formatAppStatus(deposit.status);
  const isUsdt = deposit.method === 'usdt_trc20';
  return {
    id: deposit.referenceId || String(deposit._id),
    _id: deposit._id,
    title: isUsdt ? 'USDT TRC20 Deposit' : 'ZettoPay QR Deposit',
    category: isUsdt ? 'usdt' : 'payin',
    iconType:
      formattedStatus === 'Failed' ? 'alert' : isUsdt ? 'usdt' : 'qr',
    amount: Number(deposit.amountInr || 0),
    amountUsdt: isUsdt ? Number(deposit.amountUsdt || 0) : 0,
    rateInr: isUsdt ? Number(deposit.rateInr || 0) : 0,
    sign: deposit.status === 'failed' ? '' : '+',
    status: formattedStatus,
    method: isUsdt ? 'USDT TRC20' : 'ZettoPay Gateway',
    referenceLabel: isUsdt ? 'TxID Hash' : 'ZettoPay Order ID',
    referenceValue: isUsdt
      ? deposit.txHash || deposit.referenceId
      : deposit.gatewayOrderId || deposit.referenceId,
    fee: '₹0.00',
    receiptUrl: deposit.receiptUrl || '',
    proofUtr: '',
    proofScreenshotUrl: '',
    recipientDetails: null,
    gatewayOrderId: deposit.gatewayOrderId || '',
    paymentUrl: deposit.paymentUrl || '',
    txHash: deposit.txHash || '',
    trc20Address: deposit.trc20Address || '',
    note: deposit.note || '',
    createdAt: deposit.createdAt,
    updatedAt: deposit.updatedAt || deposit.createdAt,
  };
};

const mapAppPayoutToTx = (po, proof = null) => {
  const formattedStatus = formatAppStatus(po.status);
  return {
    id: po.payoutId || String(po._id),
    _id: po._id,
    title: `Payout #${po.payoutId}`,
    category: 'payout',
    iconType: formattedStatus === 'Failed' ? 'alert' : 'up',
    amount: Number(po.amount || 0),
    amountUsdt: 0,
    rateInr: 0,
    sign: po.status === 'failed' ? '' : '-',
    status: formattedStatus,
    method: po.method || 'IMPS Bank Settlement',
    referenceLabel: 'UTR Reference',
    referenceValue: proof?.utr || po.utr || po.payoutId,
    fee: po.fee || '₹0.00',
    receiptUrl: po.screenshotUrl || '',
    proofUtr: proof?.utr || po.utr || '',
    proofScreenshotUrl: proof?.screenshotUrl || po.screenshotUrl || '',
    recipientDetails: {
      holder: po.holder || '',
      accountNumber: po.accountNumber || '',
      maskedAccount: po.maskedAccount || '',
      ifsc: po.ifsc || '',
      upiId: po.upiId || '',
    },
    note: po.note || '',
    settledAt: po.settledAt || null,
    createdAt: po.createdAt,
    updatedAt: po.updatedAt || po.createdAt,
  };
};

const findUserPendingZettoPayDeposits = (userId) => {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  return AppDeposit.find({
    userId,
    method: 'upi_qr',
    gatewayOrderId: { $ne: '' },
    status: { $in: ['pending', 'processing'] },
    createdAt: { $gte: cutoff },
  })
    .sort({ createdAt: -1 })
    .limit(5)
    .lean();
};

const syncPendingZettoPayList = async (appUser, pendingDeposits, timeoutMs = 2500) => {
  const baseBalance = Number(appUser.walletBalance || 0);
  if (!pendingDeposits || pendingDeposits.length === 0) {
    return { balance: baseBalance, changed: false };
  }

  const results = await Promise.allSettled(
    pendingDeposits.map((dep) => syncZettoPayDepositStatus(dep, appUser, timeoutMs))
  );

  let changed = false;
  let credited = false;
  for (const r of results) {
    if (r.status === 'fulfilled' && r.value?.changed) {
      changed = true;
      if (r.value.deposit?.status === 'completed') {
        credited = true;
      }
    }
  }

  if (!credited) {
    return { balance: baseBalance, changed };
  }

  const freshUser = await AppUser.findById(appUser._id).select('walletBalance').lean();
  return {
    balance: Number(freshUser?.walletBalance ?? baseBalance),
    changed: true,
  };
};

/**
 * GET /api/app/dashboard
 */
export const getHomeDashboard = async (req, res) => {
  try {
    const userId = req.appUser._id;
    const [
      pendingDeposits,
      initialRecentPayins,
      recentPayouts,
      pendingPayouts,
      unreadNotificationCount,
      profile,
    ] = await Promise.all([
      findUserPendingZettoPayDeposits(userId),
      AppTransaction.find({ userId, type: { $in: ['payin', 'usdt'] } })
        .sort({ createdAt: -1 })
        .limit(4)
        .lean(),
      AppPayout.find({ userId }).sort({ createdAt: -1 }).limit(4).lean(),
      AppPayout.find({ userId, status: 'pending' })
        .select('payoutId amount createdAt')
        .sort({ createdAt: -1 })
        .lean(),
      AppNotification.countDocuments({ userId, unread: true }),
      AppProfile.findOne({ userId })
        .select('avatarUrl settings.defaultCurrency bankAccounts upiIds')
        .lean(),
    ]);

    const { balance: syncedBalance, changed } = await syncPendingZettoPayList(
      req.appUser,
      pendingDeposits,
      2500
    );

    const recentPayins = changed
      ? await AppTransaction.find({ userId, type: { $in: ['payin', 'usdt'] } })
        .sort({ createdAt: -1 })
        .limit(4)
        .lean()
      : initialRecentPayins;

    const recentMerged = [
      ...recentPayins.map(mapAppTransaction),
      ...recentPayouts.map(mapAppPayoutToTx),
    ]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 4);

    const bankAccountsCount = Array.isArray(profile?.bankAccounts) ? profile.bankAccounts.length : 0;
    const upiIdsCount = Array.isArray(profile?.upiIds) ? profile.upiIds.length : 0;

    return res.status(200).json({
      status: true,
      data: {
        user: {
          name: req.appUser.name,
          email: req.appUser.email,
          balance: syncedBalance,
          frozenBalance: Number(req.appUser.frozenAmount || 0),
          availableBalance: Math.max(
            0,
            Number((syncedBalance - Number(req.appUser.frozenAmount || 0)).toFixed(2))
          ),
          holdReason: req.appUser.holdReason || '',
          avatarUrl: profile?.avatarUrl || '',
          defaultCurrency: profile?.settings?.defaultCurrency || 'INR',
        },
        paymentSetup: {
          bankAccountsCount,
          upiIdsCount,
          hasBankAccount: bankAccountsCount > 0,
          hasUpiId: upiIdsCount > 0,
        },
        unreadNotificationCount,
        pendingPayoutCount: pendingPayouts.length,
        latestPendingPayout: pendingPayouts[0]
          ? {
            id: pendingPayouts[0].payoutId,
            amount: Number(pendingPayouts[0].amount || 0),
          }
          : null,
        recentTransactions: recentMerged,
      },
    });
  } catch (error) {
    console.error('App dashboard error:', error);
    return res.status(500).json({ status: false, message: 'Failed to load dashboard' });
  }
};

/**
 * GET /api/app/transactions
 */
export const getTransactions = async (req, res) => {
  try {
    const userId = req.appUser._id;
    const category = String(req.query.category || 'all').toLowerCase();
    const statusFilter = String(req.query.status || 'all').toLowerCase();
    const page = Math.max(1, parseInt(req.query.page || '1', 10));
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit || '20', 10)));
    const hasStatusFilter = statusFilter !== 'all' && statusFilter !== 'all status';

    if (category === 'payout') {
      const payoutFilter = { userId, ...(hasStatusFilter ? { status: statusFilter } : {}) };
      const [pendingDeposits, items, total] = await Promise.all([
        findUserPendingZettoPayDeposits(userId),
        AppPayout.find(payoutFilter)
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        AppPayout.countDocuments(payoutFilter),
      ]);
      const { balance: syncedBalance } = await syncPendingZettoPayList(
        req.appUser,
        pendingDeposits,
        2500
      );
      return res.status(200).json({
        status: true,
        balance: syncedBalance,
        data: items.map(mapAppPayoutToTx),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
      });
    }

    if (category === 'payin' || category === 'usdt') {
      const txFilter = {
        userId,
        type: category,
        ...(hasStatusFilter ? { status: statusFilter } : {}),
      };
      const [pendingDeposits, initialItems, initialTotal] = await Promise.all([
        findUserPendingZettoPayDeposits(userId),
        AppTransaction.find(txFilter)
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        AppTransaction.countDocuments(txFilter),
      ]);
      const { balance: syncedBalance, changed } = await syncPendingZettoPayList(
        req.appUser,
        pendingDeposits,
        2500
      );
      let items = initialItems;
      let total = initialTotal;
      if (changed && category === 'payin') {
        [items, total] = await Promise.all([
          AppTransaction.find(txFilter)
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .lean(),
          AppTransaction.countDocuments(txFilter),
        ]);
      }
      return res.status(200).json({
        status: true,
        balance: syncedBalance,
        data: items.map(mapAppTransaction),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
      });
    }

    const payinFilter = {
      userId,
      type: { $in: ['payin', 'usdt'] },
      ...(hasStatusFilter ? { status: statusFilter } : {}),
    };
    const payoutFilter = { userId, ...(hasStatusFilter ? { status: statusFilter } : {}) };
    const fetchWindow = Math.min(100, page * limit);

    const [pendingDeposits, initialPayinDocs, payoutDocs] = await Promise.all([
      findUserPendingZettoPayDeposits(userId),
      AppTransaction.find(payinFilter).sort({ createdAt: -1 }).limit(fetchWindow).lean(),
      AppPayout.find(payoutFilter).sort({ createdAt: -1 }).limit(fetchWindow).lean(),
    ]);

    const { balance: syncedBalance, changed } = await syncPendingZettoPayList(
      req.appUser,
      pendingDeposits,
      2500
    );

    const payinDocs = changed
      ? await AppTransaction.find(payinFilter).sort({ createdAt: -1 }).limit(fetchWindow).lean()
      : initialPayinDocs;

    const merged = [...payinDocs.map(mapAppTransaction), ...payoutDocs.map(mapAppPayoutToTx)].sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
    );
    const total = merged.length;
    const paged = merged.slice((page - 1) * limit, page * limit);

    return res.status(200).json({
      status: true,
      balance: syncedBalance,
      data: paged,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
    });
  } catch (error) {
    console.error('App getTransactions error:', error);
    return res.status(500).json({ status: false, message: 'Failed to fetch transactions' });
  }
};

/**
 * GET /api/app/transactions/:id
 */
export const getTransactionById = async (req, res) => {
  try {
    const userId = req.appUser._id;
    const rawId = String(req.params.id || '').trim();
    const isObjectId = mongoose.Types.ObjectId.isValid(rawId) && rawId.length === 24;

    const depositFilter = isObjectId
      ? { userId, $or: [{ _id: rawId }, { referenceId: rawId }, { gatewayOrderId: rawId }] }
      : { userId, $or: [{ referenceId: rawId }, { gatewayOrderId: rawId }] };

    let syncedBalance = Number(req.appUser.walletBalance || 0);
    let depositDoc = await AppDeposit.findOne(depositFilter);

    if (
      depositDoc &&
      depositDoc.method === 'upi_qr' &&
      depositDoc.gatewayOrderId &&
      (depositDoc.status === 'pending' || depositDoc.status === 'processing')
    ) {
      const synced = await syncZettoPayDepositStatus(depositDoc, req.appUser);
      depositDoc = synced.deposit;
      syncedBalance = synced.balance;
    }

    const deposit = depositDoc?.toObject ? depositDoc.toObject() : depositDoc;
    const txFilter = isObjectId
      ? { userId, $or: [{ _id: rawId }, { transactionId: rawId }] }
      : { userId, transactionId: rawId };

    const tx = await AppTransaction.findOne(txFilter).lean();
    if (tx) {
      let matchedDeposit = deposit;
      if (!matchedDeposit && tx.type !== 'payout') {
        let matchedDepositDoc = await AppDeposit.findOne({
          userId,
          $or: [{ referenceId: tx.transactionId }, { gatewayOrderId: tx.transactionId }],
        });
        if (
          matchedDepositDoc &&
          matchedDepositDoc.method === 'upi_qr' &&
          matchedDepositDoc.gatewayOrderId &&
          (matchedDepositDoc.status === 'pending' || matchedDepositDoc.status === 'processing')
        ) {
          const synced = await syncZettoPayDepositStatus(matchedDepositDoc, req.appUser);
          matchedDepositDoc = synced.deposit;
          syncedBalance = synced.balance;
        }
        matchedDeposit = matchedDepositDoc?.toObject
          ? matchedDepositDoc.toObject()
          : matchedDepositDoc;
      }
      const freshTx =
        matchedDeposit && tx.status !== matchedDeposit.status
          ? { ...tx, status: matchedDeposit.status }
          : tx;
      return res.status(200).json({
        status: true,
        balance: syncedBalance,
        data: mapAppTransaction(freshTx, matchedDeposit),
      });
    }

    if (deposit) {
      return res.status(200).json({
        status: true,
        balance: syncedBalance,
        data: mapAppDepositToTx(deposit),
      });
    }

    const payoutFilter = isObjectId
      ? { userId, $or: [{ _id: rawId }, { payoutId: rawId }] }
      : { userId, payoutId: rawId };
    const payout = await AppPayout.findOne(payoutFilter).lean();
    if (payout) {
      const proof = await AppPayoutProof.findOne({
        userId,
        payoutId: payout.payoutId || String(payout._id),
      })
        .sort({ createdAt: -1 })
        .lean();
      return res.status(200).json({
        status: true,
        balance: syncedBalance,
        data: mapAppPayoutToTx(payout, proof),
      });
    }

    return res.status(404).json({ status: false, message: 'Transaction not found' });
  } catch (error) {
    console.error('App getTransactionById error:', error);
    return res.status(500).json({ status: false, message: 'Failed to load transaction details' });
  }
};

async function syncZettoPayDepositStatus(deposit, appUser, timeoutMs = 12000) {
  let latestDeposit = deposit;
  let currentBalance = Number(appUser?.walletBalance || 0);
  let changed = false;

  if (
    latestDeposit.method === 'upi_qr' &&
    latestDeposit.gatewayOrderId &&
    (latestDeposit.status === 'pending' || latestDeposit.status === 'processing')
  ) {
    try {
      const gwRes = await zettoHttpClient.get(`${getZettoPayApiBase()}/api/v1/gateway/payin/query`, {
        params: { orderNo: latestDeposit.gatewayOrderId },
        headers: { 'x-api-key': getZettoPayApiKey() },
        timeout: timeoutMs,
      });

      const gwStatus = String(
        gwRes.data?.status || gwRes.data?.data?.status || ''
      ).toLowerCase();

      if (gwStatus === 'completed' || gwStatus === 'success' || gwStatus === 'paid') {
        const transitioned = await AppDeposit.findOneAndUpdate(
          { _id: latestDeposit._id, status: { $in: ['pending', 'processing'] } },
          { $set: { status: 'completed' } },
          { new: true }
        );

        if (transitioned) {
          changed = true;
          latestDeposit = transitioned;
          const baseInr = Number(latestDeposit.amountInr || 0);
          const bonusInr =
            Number(latestDeposit.bonusInr) > 0
              ? Number(latestDeposit.bonusInr)
              : Number((baseInr * 0.06).toFixed(2));
          const bonusPercent =
            baseInr > 0 ? Number(((bonusInr / baseInr) * 100).toFixed(2)) : 6;
          const creditInr = Number((baseInr + bonusInr).toFixed(2));
          const [updatedUser] = await Promise.all([
            AppUser.findByIdAndUpdate(
              latestDeposit.userId,
              {
                $inc: {
                  walletBalance: creditInr,
                  totalReceived: creditInr,
                },
              },
              { new: true }
            ),
            AppTransaction.findOneAndUpdate(
              { transactionId: latestDeposit.referenceId, userId: latestDeposit.userId },
              { $set: { status: 'completed', amount: creditInr } }
            ),
            AppNotification.create({
              userId: latestDeposit.userId,
              title: 'ZettoPay Deposit Credited',
              body:
                bonusInr > 0
                  ? `₹${creditInr.toFixed(2)} (₹${Number(latestDeposit.amountInr || 0).toFixed(2)} + ₹${bonusInr.toFixed(2)} ${bonusPercent}% commission) added to your Zetto wallet (Ref #${latestDeposit.referenceId}).`
                  : `₹${creditInr.toFixed(2)} added to your Zetto wallet (Ref #${latestDeposit.referenceId}).`,
              type: 'payin',
              targetPath: `/dashboard/payin-receipt?ref=${latestDeposit.referenceId}`,
            }),
          ]);
          if (updatedUser) {
            currentBalance = Number(updatedUser.walletBalance || 0);
          }
        } else {
          latestDeposit = await AppDeposit.findById(latestDeposit._id).lean();
        }
      } else if (gwStatus === 'failed') {
        const transitioned = await AppDeposit.findOneAndUpdate(
          { _id: latestDeposit._id, status: { $in: ['pending', 'processing'] } },
          { $set: { status: 'failed' } },
          { new: true }
        );
        if (transitioned) {
          changed = true;
          latestDeposit = transitioned;
          await Promise.all([
            AppTransaction.findOneAndUpdate(
              { transactionId: latestDeposit.referenceId, userId: latestDeposit.userId },
              { $set: { status: 'failed' } }
            ),
            AppNotification.create({
              userId: latestDeposit.userId,
              title: 'ZettoPay Deposit Failed',
              body: `Deposit #${latestDeposit.referenceId} could not be completed.`,
              type: 'payin',
              targetPath: `/dashboard/payin-receipt?ref=${latestDeposit.referenceId}`,
            }),
          ]);
        }
      }
    } catch (gwErr) {
      console.error('ZettoPay status sync error:', gwErr.message);
    }
  }

  return {
    deposit: latestDeposit,
    balance: currentBalance,
    changed,
  };
};

/**
 * POST /api/app/deposit/qr
 * Initiates a real ZettoPay Pay-In order (/api/v1/gateway/payment) using configured API key.
 */
export const createDepositQr = async (req, res) => {
  try {
    const amount = Number(req.body.amount);
    if (!Number.isFinite(amount) || amount < MIN_INR_DEPOSIT) {
      return res.status(400).json({
        status: false,
        message: `Minimum deposit amount is ₹${MIN_INR_DEPOSIT} via ZettoPay`,
      });
    }

    let gwPayload;
    try {
      const gwRes = await zettoHttpClient.post(
        `${getZettoPayApiBase()}/api/v1/gateway/payment`,
        {
          amount,
          customerDetails: {
            name: req.appUser.name,
            email: req.appUser.email,
            phone: req.appUser.phoneNumber || '9999999999',
          },
          description: `Zetto App Wallet Deposit (${req.appUser.email})`,
        },
        {
          headers: { 'x-api-key': getZettoPayApiKey() },
          timeout: 15000,
        }
      );
      gwPayload = gwRes.data;
    } catch (gwErr) {
      const msg = gwErr.response?.data?.message || gwErr.message || 'ZettoPay gateway error';
      console.error('ZettoPay createDepositQr error:', msg);
      return res.status(gwErr.response?.status || 502).json({
        status: false,
        message: msg,
      });
    }

    const paymentUrl = String(gwPayload?.paymentUrl || '').trim();
    const gatewayOrderId = String(gwPayload?.transactionId || '').trim();

    if (!gwPayload?.success || !paymentUrl || !gatewayOrderId) {
      return res.status(502).json({
        status: false,
        message: gwPayload?.message || 'ZettoPay did not return a payment URL',
      });
    }

    const qrDataUrl = await QRCode.toDataURL(paymentUrl, { width: 260, margin: 1 });
    const baseAmountInr = Number(amount.toFixed(2));
    const bonusInr = Number((baseAmountInr * 0.06).toFixed(2));
    const totalCreditInr = Number((baseAmountInr + bonusInr).toFixed(2));

    const [deposit] = await Promise.all([
      AppDeposit.create({
        userId: req.appUser._id,
        referenceId: gatewayOrderId,
        gatewayOrderId,
        paymentUrl,
        method: 'upi_qr',
        amountInr: baseAmountInr,
        bonusInr,
        status: 'pending',
        note: `ZettoPay Pay-In Gateway (+6% Commission Bonus: +₹${bonusInr.toFixed(2)})`,
      }),
      AppTransaction.create({
        userId: req.appUser._id,
        transactionId: gatewayOrderId,
        type: 'payin',
        title: 'ZettoPay QR Deposit',
        amount: totalCreditInr,
        fee: `+6% Bonus (₹${bonusInr.toFixed(2)})`,
        status: 'pending',
        method: 'ZettoPay Gateway',
        referenceLabel: 'ZettoPay Order ID',
        referenceValue: gatewayOrderId,
      }),
    ]);

    return res.status(201).json({
      status: true,
      message: 'ZettoPay payment QR generated',
      data: {
        referenceId: deposit.referenceId,
        gatewayOrderId,
        amountInr: deposit.amountInr,
        bonusInr,
        commissionRate: 6,
        totalCreditInr,
        paymentUrl,
        upiUri: paymentUrl,
        qrDataUrl,
        status: formatAppStatus(deposit.status),
        createdAt: deposit.createdAt,
      },
    });
  } catch (error) {
    console.error('App createDepositQr error:', error);
    return res.status(500).json({ status: false, message: 'Failed to generate ZettoPay QR' });
  }
};

/**
 * GET /api/app/deposit/status/:referenceId
 */
export const getDepositStatus = async (req, res) => {
  try {
    const { referenceId } = req.params;
    const deposit = await AppDeposit.findOne({
      userId: req.appUser._id,
      referenceId,
    });

    if (!deposit) {
      return res.status(404).json({ status: false, message: 'Deposit order not found' });
    }

    const { deposit: synced, balance } = await syncZettoPayDepositStatus(deposit, req.appUser);

    return res.status(200).json({
      status: true,
      data: {
        referenceId: synced.referenceId,
        gatewayOrderId: synced.gatewayOrderId || synced.referenceId,
        amount: synced.amountInr,
        method: synced.method === 'usdt_trc20' ? 'USDT TRC20' : 'ZettoPay Gateway',
        status: formatAppStatus(synced.status),
        newBalance: balance,
        createdAt: synced.createdAt,
      },
    });
  } catch (error) {
    console.error('App getDepositStatus error:', error);
    return res.status(500).json({ status: false, message: 'Failed to check payment status' });
  }
};

/**
 * GET /api/app/deposit/receipt/:referenceId
 */
export const getDepositReceipt = async (req, res) => {
  try {
    const { referenceId } = req.params;
    const deposit = await AppDeposit.findOne({
      userId: req.appUser._id,
      referenceId,
    });

    if (!deposit) {
      return res.status(404).json({ status: false, message: 'Deposit receipt not found' });
    }

    const { deposit: synced, balance } = await syncZettoPayDepositStatus(deposit, req.appUser);

    return res.status(200).json({
      status: true,
      data: {
        referenceId: synced.referenceId,
        gatewayOrderId: synced.gatewayOrderId || synced.referenceId,
        amount: synced.amountInr,
        method: synced.method === 'usdt_trc20' ? 'USDT TRC20' : 'ZettoPay Gateway',
        status: formatAppStatus(synced.status),
        newBalance: balance,
        createdAt: synced.createdAt,
      },
    });
  } catch (error) {
    console.error('App getDepositReceipt error:', error);
    return res.status(500).json({ status: false, message: 'Failed to load payment receipt' });
  }
};

/**
 * POST /api/app/deposit/webhook
 * Receives ZettoPay merchant webhook, re-queries ZettoPay authoritatively, and credits AppUser wallet.
 */
export const handleZettoPayWebhook = async (req, res) => {
  try {
    const orderId = String(req.body?.transactionId || req.body?.orderNo || '').trim();
    if (!orderId) {
      return res.status(400).json({ status: false, message: 'transactionId is required' });
    }

    const deposit = await AppDeposit.findOne({
      $or: [{ gatewayOrderId: orderId }, { referenceId: orderId }],
    });
    if (!deposit) {
      return res.status(404).json({ status: false, message: 'App deposit order not found' });
    }

    const appUser = await AppUser.findById(deposit.userId).select('walletBalance').lean();
    await syncZettoPayDepositStatus(deposit, appUser || { walletBalance: 0 });
    return res.status(200).json({ status: true, message: 'Webhook processed' });
  } catch (error) {
    console.error('App handleZettoPayWebhook error:', error);
    return res.status(500).json({ status: false, message: 'Webhook processing failed' });
  }
};

let zettoSyncIntervalStarted = false;

/**
 * Starts a lightweight internal loopback sync loop on Worker 1 (zero external callback URL needed).
 * Polls pending ZettoPay AppDeposit orders via 127.0.0.1:<PORT> and credits AppUser wallet automatically.
 */
export const startInternalZettoPaySyncJob = () => {
  if (zettoSyncIntervalStarted) return;
  if (cluster.isWorker && cluster.worker?.id !== 1) return;
  zettoSyncIntervalStarted = true;

  let running = false;
  const timer = setInterval(async () => {
    if (running || mongoose.connection.readyState !== 1) return;
    running = true;
    try {
      const cutoff = new Date(Date.now() - 2 * 60 * 60 * 1000);
      const pending = await AppDeposit.find({
        method: 'upi_qr',
        gatewayOrderId: { $ne: '' },
        status: { $in: ['pending', 'processing'] },
        createdAt: { $gte: cutoff },
      })
        .sort({ createdAt: -1 })
        .limit(20);

      for (const dep of pending) {
        const appUser = await AppUser.findById(dep.userId).select('walletBalance').lean();
        await syncZettoPayDepositStatus(dep, appUser || { walletBalance: 0 });
      }
    } catch {
      // Ignore transient internal poll error
    } finally {
      running = false;
    }
  }, 10000);

  if (typeof timer.unref === 'function') {
    timer.unref();
  }
};

/**
 * GET /api/app/usdt/info
 */
export const getUsdtInfo = async (req, res) => {
  try {
    const config = await getAppConfigLean();
    const address = config.usdtTrc20Address || DEFAULT_TRC20_ADDRESS;
    const rateInr = Number(config.usdtRateInr || DEFAULT_USDT_RATE);
    const networkFeeUsdt = Number(config.usdtNetworkFee ?? 1);

    const qrDataUrl = await getCachedQrDataUrl(address);
    return res.status(200).json({
      status: true,
      data: {
        network: 'TRC20',
        address,
        rateInr,
        networkFeeUsdt,
        minDepositUsdt: MIN_USDT_DEPOSIT,
        qrDataUrl,
        balance: Number(req.appUser.walletBalance || 0),
      },
    });
  } catch (error) {
    console.error('App getUsdtInfo error:', error);
    return res.status(500).json({ status: false, message: 'Failed to load USDT info' });
  }
};

/**
 * POST /api/app/usdt/verify
 * Parses screenshot in memory via formidable (zero Node.js temp files), verifies TRC20 tx on TronScan,
 * and relays the screenshot to https://image.payonixtech.com/app/usdtapp/imgupload.php.
 */
export const submitUsdtDeposit = async (req, res) => {
  let remoteImageUrl = '';
  try {
    const { fields, file } = await parseAppMultipartInMemory(req, 'receipt');
    const rawTxHash = (fields.txId || fields.txHash || '').trim();
    const submittedUsdt = Number(fields.amountUsdt || 0);

    if (!TX_HASH_REGEX.test(rawTxHash)) {
      return res.status(400).json({
        status: false,
        message: 'Please enter a valid 64-character TRC20 Transaction ID (TxID / Hash)',
      });
    }
    const txHash = rawTxHash.toLowerCase();
    if (!file) {
      return res.status(400).json({
        status: false,
        message: 'Payment receipt screenshot is required',
      });
    }
    if (Number.isFinite(submittedUsdt) && submittedUsdt > 0 && submittedUsdt < MIN_USDT_DEPOSIT) {
      return res.status(400).json({
        status: false,
        message: `Minimum USDT deposit is ${MIN_USDT_DEPOSIT} USDT`,
      });
    }

    const existingDeposit = await AppDeposit.findOne({
      txHash: { $in: [txHash, rawTxHash, rawTxHash.toLowerCase(), rawTxHash.toUpperCase()] },
    });
    if (existingDeposit) {
      return res.status(409).json({
        status: false,
        message: 'This Transaction ID has already been submitted',
      });
    }

    const config = await getAppConfigLean();
    const rateInr = Number(config.usdtRateInr || DEFAULT_USDT_RATE);
    const trc20Address = (config.usdtTrc20Address || DEFAULT_TRC20_ADDRESS).trim();

    // Strict on-chain API verification BEFORE uploading receipt or saving deposit
    const verification = await verifyUsdtTrc20OnChain(txHash, trc20Address);
    if (!verification.ok) {
      return res.status(verification.statusCode || 400).json({
        status: false,
        message: verification.message || 'USDT transaction verification failed.',
      });
    }

    const creditedUsdt = verification.grossUsdt;
    const verificationNote = `On-chain verified (${verification.provider}): ${creditedUsdt} USDT @ ₹${rateInr.toFixed(2)}/USDT (0 platform fee)`;
    const titleStatusSuffix = 'Verified On-Chain';

    // Upload receipt screenshot only after blockchain API verification passes
    remoteImageUrl = await uploadImageToPhpServer(file);

    const amountInr = creditedUsdt > 0 ? Number((creditedUsdt * rateInr).toFixed(2)) : 0;
    const referenceId = `USDT${Date.now().toString().slice(-6)}${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

    await Promise.all([
      AppDeposit.create({
        userId: req.appUser._id,
        referenceId,
        method: 'usdt_trc20',
        amountUsdt: creditedUsdt,
        amountInr,
        rateInr,
        txHash,
        trc20Address,
        receiptUrl: remoteImageUrl,
        note: verificationNote,
        status: 'pending',
      }),
      AppTransaction.create({
        userId: req.appUser._id,
        transactionId: referenceId,
        type: 'usdt',
        title: 'USDT TRC20 Deposit',
        amount: amountInr,
        amountUsdt: creditedUsdt,
        rateInr,
        fee: '0 USDT',
        status: 'pending',
        method: 'USDT TRC20 Network',
        referenceLabel: 'TxID Hash',
        referenceValue: txHash,
        receiptUrl: remoteImageUrl,
      }),
      AppNotification.create({
        userId: req.appUser._id,
        title: `USDT Deposit ${titleStatusSuffix}`,
        body:
          creditedUsdt > 0
            ? `${creditedUsdt} USDT (₹${amountInr.toLocaleString('en-IN')}) submitted for admin approval (Ref #${referenceId}).`
            : `USDT deposit request #${referenceId} (TxID ${txHash.slice(0, 14)}...) with screenshot submitted for admin approval.`,
        type: 'usdt',
        targetPath: `/dashboard/transactions/${referenceId}`,
      }),
    ]);

    return res.status(201).json({
      status: true,
      message:
        creditedUsdt > 0
          ? `${creditedUsdt} USDT (₹${amountInr.toLocaleString('en-IN')} @ ₹${rateInr.toFixed(2)}/USDT) submitted for admin approval.`
          : `USDT deposit request & screenshot submitted for admin approval (Ref #${referenceId}).`,
      data: {
        referenceId,
        amountInr,
        amountUsdt: creditedUsdt,
        grossUsdt: creditedUsdt,
        networkFee: 0,
        rateInr,
        txHash,
        receiptUrl: remoteImageUrl,
        status: 'Pending',
      },
    });
  } catch (error) {
    if (remoteImageUrl) {
      await deleteImageFromPhpServer(remoteImageUrl);
    }
    if (error?.code === 11000) {
      return res.status(409).json({
        status: false,
        message: 'This TRC20 Transaction ID has already been submitted',
      });
    }
    console.error('App submitUsdtDeposit error:', error);
    return res.status(400).json({
      status: false,
      message: error.message || 'Failed to submit USDT deposit',
    });
  }
};

/**
 * GET /api/app/payouts
 * Reads strictly from the dedicated AppPayout collection (separate from Payin/AppDeposit).
 */
export const getPayoutRequests = async (req, res) => {
  try {
    const userId = req.appUser._id;
    const [payouts, liveFeed] = await Promise.all([
      AppPayout.find({ userId }).sort({ createdAt: -1 }).limit(50).lean(),
      getLivePayoutFeed(),
    ]);

    const realFormatted = payouts.map((po) => ({
      id: po.payoutId || String(po._id),
      date: po.createdAt,
      amount: Number(po.amount || 0),
      status: formatAppStatus(po.status),
      holder: po.holder || req.appUser.name,
      accountNumber: po.accountNumber || '',
      maskedAccount: po.maskedAccount || '',
      ifsc: po.ifsc || '',
      upiId: po.upiId || '',
      proofSubmitted: Boolean(po.utr || po.screenshotUrl),
      utr: po.utr || '',
      isSimulated: false,
    }));

    const fifteenMinCutoff = Date.now() - 15 * 60 * 1000;
    const recentReal = realFormatted.filter(
      (po) => new Date(po.date).getTime() >= fifteenMinCutoff
    );
    const olderReal = realFormatted.filter(
      (po) => new Date(po.date).getTime() < fifteenMinCutoff
    );

    const availableBalance = Math.max(
      0,
      Number(
        (Number(req.appUser.walletBalance || 0) - Number(req.appUser.frozenAmount || 0)).toFixed(2)
      )
    );
    const minActivationBalance = 10000;
    const payoutAccess = req.appUser.payoutAccess || 'auto';
    const isPayoutAccountActive =
      payoutAccess === 'activated'
        ? true
        : payoutAccess === 'deactivated'
        ? false
        : availableBalance >= minActivationBalance;

    return res.status(200).json({
      status: true,
      availableBalance,
      minActivationBalance,
      payoutAccess,
      isPayoutAccountActive,
      remainingForActivation:
        payoutAccess === 'activated'
          ? 0
          : Math.max(0, Number((minActivationBalance - availableBalance).toFixed(2))),
      realCount: realFormatted.length,
      feedUpdatedAt: Date.now(),
      data: [...recentReal, ...liveFeed, ...olderReal],
    });
  } catch (error) {
    console.error('App getPayoutRequests error:', error);
    return res.status(500).json({ status: false, message: 'Failed to load payouts' });
  }
};

/**
 * GET /api/app/payouts/stream
 * Server-Sent Events stream synced across cluster workers via Redis Pub/Sub.
 */
export const streamPayoutFeed = async (req, res) => {
  if (typeof req.setTimeout === 'function') req.setTimeout(0);
  if (typeof res.setTimeout === 'function') res.setTimeout(0);

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');

  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  let closed = false;
  const unregister = registerPayoutFeedClient(res);

  const heartbeat = setInterval(() => {
    if (closed || res.writableEnded || res.destroyed) return;
    try {
      res.write(': keep-alive\n\n');
      if (typeof res.flush === 'function') res.flush();
    } catch {
      // cleanup handled by close listener
    }
  }, 25000);
  if (typeof heartbeat.unref === 'function') heartbeat.unref();

  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    unregister();
  };

  res.on('close', cleanup);
  res.on('error', cleanup);

  try {
    const initialFeed = await getLivePayoutFeed();
    if (!closed && !res.writableEnded && !res.destroyed) {
      res.write(
        `retry: 3000\nevent: payout-feed\ndata: ${JSON.stringify({
          items: initialFeed,
          updatedAt: Date.now(),
        })}\n\n`
      );
      if (typeof res.flush === 'function') res.flush();
    }
  } catch (error) {
    console.error('App streamPayoutFeed error:', error);
  }
};

/**
 * POST /api/app/payouts/:id/confirm
 */
export const confirmPayoutPayment = async (req, res) => {
  let remoteImageUrl = '';
  try {
    const availableBalance = Math.max(
      0,
      Number(
        (Number(req.appUser.walletBalance || 0) - Number(req.appUser.frozenAmount || 0)).toFixed(2)
      )
    );
    const payoutAccess = req.appUser.payoutAccess || 'auto';
    if (payoutAccess === 'deactivated') {
      return res.status(403).json({
        status: false,
        message: 'Your Payout User ID has been deactivated by Admin. Please contact support.',
      });
    }
    if (payoutAccess !== 'activated' && availableBalance < 10000) {
      return res.status(403).json({
        status: false,
        message: 'Minimum wallet balance of ₹10,000 is required to activate your User ID for payouts.',
      });
    }

    const { id } = req.params;
    const userId = req.appUser._id;
    const { fields, file } = await parseAppMultipartInMemory(req, 'screenshot');
    const utr = (fields.utr || fields.referenceId || '').trim();

    if (!utr) {
      return res.status(400).json({
        status: false,
        message: 'UTR / UPI Reference ID is required',
      });
    }
    if (!file) {
      return res.status(400).json({
        status: false,
        message: 'Payment confirmation screenshot is required',
      });
    }

    const payout = await AppPayout.findOne({
      userId,
      $or: [
        { payoutId: id },
        ...(mongoose.Types.ObjectId.isValid(id) && id.length === 24 ? [{ _id: id }] : []),
      ],
    });

    if (!payout) {
      return res.status(404).json({ status: false, message: 'Payout request not found' });
    }

    remoteImageUrl = await uploadImageToPhpServer(file, {
      oldUrl: payout.screenshotUrl || '',
    });

    payout.utr = utr;
    payout.screenshotUrl = remoteImageUrl;
    payout.status = 'processing';
    await payout.save();

    const proof = await AppPayoutProof.create({
      userId,
      payoutId: payout.payoutId || String(payout._id),
      utr,
      screenshotUrl: remoteImageUrl,
      status: 'submitted',
    });

    await AppNotification.create({
      userId,
      title: `Payout #${proof.payoutId} Confirmed`,
      body: `UTR ${utr} uploaded for settlement verification.`,
      type: 'payout',
      targetPath: '/dashboard/payout',
    });

    return res.status(201).json({
      status: true,
      message: 'Payment confirmation submitted',
      data: proof,
    });
  } catch (error) {
    if (remoteImageUrl) {
      await deleteImageFromPhpServer(remoteImageUrl);
    }
    console.error('App confirmPayoutPayment error:', error);
    return res.status(400).json({
      status: false,
      message: error.message || 'Failed to confirm payout payment',
    });
  }
};
