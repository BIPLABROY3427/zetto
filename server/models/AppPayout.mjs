import mongoose from 'mongoose';

const appPayoutSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AppUser',
      required: true,
      index: true,
    },
    payoutId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 1,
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
      default: 'IMPS Bank Settlement',
    },
    holder: {
      type: String,
      required: true,
      trim: true,
    },
    accountNumber: {
      type: String,
      trim: true,
      default: '',
    },
    maskedAccount: {
      type: String,
      trim: true,
      default: '',
    },
    ifsc: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    upiId: {
      type: String,
      trim: true,
      default: '',
    },
    utr: {
      type: String,
      trim: true,
      default: '',
    },
    screenshotUrl: {
      type: String,
      default: '',
    },
    note: {
      type: String,
      default: '',
    },
    settledAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

appPayoutSchema.index({ userId: 1, createdAt: -1 });
appPayoutSchema.index({ userId: 1, status: 1 });
appPayoutSchema.index({ status: 1, createdAt: -1 });
appPayoutSchema.index({ createdAt: -1 });

const AppPayout = mongoose.model('AppPayout', appPayoutSchema);
export default AppPayout;
