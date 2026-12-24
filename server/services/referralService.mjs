import crypto from 'crypto';
import ReferralEarning from '../models/ReferralEarning.mjs';
import { getOrCreateSystemSetting } from '../models/SystemSetting.mjs';
import User from '../models/User.mjs';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const randomCode = (len = 6) => {
  let out = '';
  const bytes = crypto.randomBytes(len);
  for (let i = 0; i < len; i += 1) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `ZT${out}`;
};

export const generateUniqueReferralCode = async () => {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const candidate = randomCode(6);
    const exists = await User.exists({ referralCode: candidate });
    if (!exists) return candidate;
  }
  return `ZT${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
};

export const ensureUserReferralCode = async (userId) => {
  const existing = await User.findById(userId).select('referralCode').lean();
  if (existing?.referralCode) return existing.referralCode;

  const newCode = await generateUniqueReferralCode();
  const updated = await User.findOneAndUpdate(
    { _id: userId, $or: [{ referralCode: { $exists: false } }, { referralCode: null }, { referralCode: '' }] },
    { $set: { referralCode: newCode } },
    { new: true }
  ).select('referralCode').lean();

  if (updated?.referralCode) return updated.referralCode;

  const reloaded = await User.findById(userId).select('referralCode').lean();
  return reloaded?.referralCode || newCode;
};

/**
 * Credits referral commission ONLY for completed Pay-In ('payment') transactions.
 * Uses ReferralEarning.sourceTransactionId unique index to prevent any double credit.
 */
export const creditPayinReferralCommission = async (transaction) => {
  try {
    if (!transaction || transaction.type !== 'payment' || transaction.status !== 'completed') {
      return null;
    }

    const payinAmount = Number(transaction.amount || 0);
    if (!Number.isFinite(payinAmount) || payinAmount <= 0) {
      return null;
    }

    const referredUser = await User.findById(transaction.merchantId)
      .select('referredBy')
      .lean();

    if (!referredUser?.referredBy) return null;
    if (String(referredUser.referredBy) === String(transaction.merchantId)) return null;

    const referrer = await User.findById(referredUser.referredBy)
      .select('_id isActive referralCommissionPercent')
      .lean();

    if (!referrer || referrer.isActive === false) return null;

    let ratePercent = Number(referrer.referralCommissionPercent);
    if (referrer.referralCommissionPercent === null || referrer.referralCommissionPercent === undefined || !Number.isFinite(ratePercent)) {
      const setting = await getOrCreateSystemSetting();
      ratePercent = Number(setting?.referralPayinPercent ?? 0.2);
    }

    if (!Number.isFinite(ratePercent) || ratePercent <= 0) return null;

    const commissionAmount = Math.round(payinAmount * (ratePercent / 100) * 100) / 100;
    if (commissionAmount <= 0) return null;

    const earning = await ReferralEarning.create({
      referrerId: referrer._id,
      referredUserId: transaction.merchantId,
      sourceTransactionId: transaction._id,
      transactionId: transaction.transactionId,
      payinAmount,
      commissionPercent: ratePercent,
      commissionAmount,
    });

    await User.findByIdAndUpdate(referrer._id, {
      $inc: {
        walletBalance: commissionAmount,
        totalReferralEarnings: commissionAmount,
      },
    });

    return earning;
  } catch (error) {
    // Ignore duplicate key error (already credited by concurrent worker/webhook)
    if (error?.code === 11000) {
      return null;
    }
    console.error('Referral commission credit error:', error);
    return null;
  }
};
