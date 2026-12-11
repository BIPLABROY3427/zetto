import mongoose from 'mongoose';

const appTransactionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AppUser',
      required: true,
      index: true,
    },
    transactionId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    type: {
      type: String,
      enum: ['payin', 'payout', 'usdt'],
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    amountUsdt: {
      type: Number,
      default: 0,
      min: 0,
    },
    rateInr: {
      type: Number,
      default: 0,
    },
    fee: {
      type: String,
      default: '₹0.00',
    },
    status: {
      type: String,
      enum: ['pending', 'processing', 'completed', 'failed'],
      default: 'pending',
    },
    method: {
      type: String,
      default: 'UPI QR Instant',
    },
    referenceLabel: {
      type: String,
      default: 'Reference ID',
    },
    referenceValue: {
      type: String,
      default: '',
    },
    recipientDetails: {
      holder: { type: String, default: '' },
      accountNumber: { type: String, default: '' },
      maskedAccount: { type: String, default: '' },
      ifsc: { type: String, default: '' },
      upiId: { type: String, default: '' },
    },
    receiptUrl: {
      type: String,
      default: '',
    },
    proofUtr: {
      type: String,
      default: '',
    },
    proofScreenshotUrl: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

appTransactionSchema.index({ userId: 1, createdAt: -1 });
appTransactionSchema.index({ userId: 1, type: 1, status: 1 });
appTransactionSchema.index({ type: 1, createdAt: -1 });

const AppTransaction = mongoose.model('AppTransaction', appTransactionSchema);
export default AppTransaction;
