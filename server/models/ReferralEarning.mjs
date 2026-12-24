import mongoose from 'mongoose';

const referralEarningSchema = new mongoose.Schema(
  {
    referrerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    referredUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    sourceTransactionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Transaction',
      required: true,
      unique: true,
    },
    transactionId: {
      type: String,
      required: true,
      index: true,
    },
    payinAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    commissionPercent: {
      type: Number,
      required: true,
      min: 0,
    },
    commissionAmount: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { timestamps: true }
);

referralEarningSchema.index({ referrerId: 1, createdAt: -1 });
referralEarningSchema.index({ referrerId: 1, referredUserId: 1 });

const ReferralEarning = mongoose.model('ReferralEarning', referralEarningSchema);
export default ReferralEarning;
