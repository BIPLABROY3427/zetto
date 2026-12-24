import mongoose from 'mongoose';

const usdtWithdrawRequestSchema = new mongoose.Schema(
  {
    merchantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    requestId: {
      type: String,
      required: true,
      unique: true,
    },
    usdtAmount: {
      type: Number,
      required: true,
      min: 1000,
    },
    rateInr: {
      type: Number,
      required: true,
      default: 112,
    },
    inrAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    network: {
      type: String,
      default: 'TRC20',
      trim: true,
    },
    trc20Address: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['pending', 'completed', 'rejected'],
      default: 'pending',
      index: true,
    },
    txHash: {
      type: String,
      trim: true,
      default: '',
    },
    adminNote: {
      type: String,
      trim: true,
      default: '',
    },
    processedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    processedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

usdtWithdrawRequestSchema.index({ merchantId: 1, createdAt: -1 });
usdtWithdrawRequestSchema.index({ status: 1, createdAt: -1 });

const UsdtWithdrawRequest = mongoose.model('UsdtWithdrawRequest', usdtWithdrawRequestSchema);
export default UsdtWithdrawRequest;
