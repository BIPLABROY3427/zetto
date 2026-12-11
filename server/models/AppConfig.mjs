import mongoose from 'mongoose';

const priceHistorySchema = new mongoose.Schema(
  {
    rateInr: { type: Number, required: true },
    networkFee: { type: Number, default: 1 },
    updatedByName: { type: String, default: '' },
    updatedByEmail: { type: String, default: '' },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const appConfigSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: 'default',
      unique: true,
    },
    usdtRateInr: {
      type: Number,
      default: Number(process.env.APP_USDT_RATE) || 84.5,
      min: 1,
    },
    usdtNetworkFee: {
      type: Number,
      default: 1,
      min: 0,
    },
    usdtTrc20Address: {
      type: String,
      trim: true,
      default:
        process.env.APP_USDT_TRC20_ADDRESS || 'THvGzaGmsjJx2P6sP7XtMEoNzvBjMoaHyj',
    },
    merchantUpiId: {
      type: String,
      trim: true,
      default: process.env.APP_MERCHANT_UPI_ID || 'zetto.pay@icici',
    },
    usdtPriceHistory: {
      type: [priceHistorySchema],
      default: [],
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AppUser',
      default: null,
    },
  },
  { timestamps: true }
);

const AppConfig = mongoose.model('AppConfig', appConfigSchema);

export const getOrCreateAppConfig = async () => {
  let config = await AppConfig.findOne({ key: 'default' });
  if (!config) {
    config = await AppConfig.create({ key: 'default' });
  }
  return config;
};

export const getAppConfigLean = async () => {
  const existing = await AppConfig.findOne({ key: 'default' }).lean();
  if (existing) return existing;
  const created = await AppConfig.create({ key: 'default' });
  return created.toObject();
};

export default AppConfig;
