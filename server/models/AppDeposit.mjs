import mongoose from 'mongoose';

const appDepositSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AppUser',
      required: true,
      index: true,
    },
    referenceId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    method: {
      type: String,
      enum: ['upi_qr', 'usdt_trc20'],
      required: true,
    },
    amountInr: {
      type: Number,
      default: 0,
      min: 0,
    },
    bonusInr: {
      type: Number,
      default: 0,
      min: 0,
    },
    amountUsdt: {
      type: Number,
      default: 0,
      min: 0,
    },
    rateInr: {
      type: Number,
      default: 84.5,
    },
    txHash: {
      type: String,
      trim: true,
      default: '',
    },
    upiId: {
      type: String,
      trim: true,
      default: '',
    },
    gatewayOrderId: {
      type: String,
      trim: true,
      default: '',
    },
    paymentUrl: {
      type: String,
      default: '',
    },
    trc20Address: {
      type: String,
      trim: true,
      default: '',
    },
    receiptUrl: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: ['pending', 'processing', 'completed', 'failed'],
      default: 'pending',
    },
    note: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

appDepositSchema.index({ userId: 1, createdAt: -1 });
appDepositSchema.index({ userId: 1, method: 1, status: 1, createdAt: -1 });
appDepositSchema.index({ method: 1, status: 1, createdAt: -1 });
appDepositSchema.index({ gatewayOrderId: 1 });
appDepositSchema.index(
  { txHash: 1 },
  {
    unique: true,
    partialFilterExpression: { txHash: { $type: 'string', $gt: '' } },
  }
);

const AppDeposit = mongoose.model('AppDeposit', appDepositSchema);
export default AppDeposit;
