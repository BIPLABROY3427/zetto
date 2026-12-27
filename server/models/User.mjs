import crypto from 'crypto';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      select: false, // ─── SECURITY: Never return password hash in queries by default
    },
    role: {
      type: String,
      enum: ['superadmin', 'admin', 'user'],
      default: 'user'
    },
    permissions: {
      type: [String],
      default: []
    },
    customRole: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Role',
      default: null
    },
    refreshTokens: {
      type: [String],
      default: [],
    },
    loginSessions: [
      {
        fingerprint: { type: String, required: true },
        ip: { type: String, default: '' },
        userAgent: { type: String, default: '' },
        loginAt: { type: Date, default: Date.now },
        lastActiveAt: { type: Date, default: Date.now },
        expiresAt: { type: Date },
      }
    ],
    // --- KYC Fields ---
    kycStatus: {
      type: String,
      enum: ['pending', 'submitted', 'approved', 'rejected'],
      default: 'pending'
    },
    kycDocuments: [
      {
        docType: { type: String, enum: ['Aadhar', 'PAN', 'Other'] },
        url: { type: String }
      }
    ],
    kycRejectionReason: { type: String, default: '' },
    // --- Merchant specific fields ---
    apiKey: { type: String, default: () => crypto.randomBytes(8).toString('hex') },
    ipWhitelistEnabled: { type: Boolean, default: false },
    whitelistedIps: [
      {
        ip: { type: String, required: true, trim: true },
        label: { type: String, trim: true, default: '' },
        addedAt: { type: Date, default: Date.now },
      }
    ],
    lastBlockedApiIp: { type: String, default: '' },
    lastBlockedApiIpAt: { type: Date, default: null },
    businessName: { type: String, trim: true, default: '' },
    website: { type: String, trim: true, default: '' },
    phoneNumber: { type: String, trim: true, default: '' },
    callbackUrl: { type: String, trim: true, default: '' },
    webhookSecret: { type: String, default: '' },
    walletBalance: { type: Number, default: 0 },
    frozenAmount: { type: Number, default: 0 },
    frozenDetails: [
      {
        amount: { type: Number, required: true },
        reason: { type: String, required: true },
        createdAt: { type: Date, default: Date.now }
      }
    ],
    isVip: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    isPayinEnabled: { type: Boolean, default: true },
    isPayoutEnabled: { type: Boolean, default: true },
    totalReceived: { type: Number, default: 0 },
    totalWithdrawals: { type: Number, default: 0 },
    referralCode: {
      type: String,
      unique: true,
      sparse: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    referredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    referralCommissionPercent: { type: Number, default: null },
    totalReferralEarnings: { type: Number, default: 0 },
    upiPool: [
      {
        upiId: { type: String, required: true, trim: true },
        isActive: { type: Boolean, default: true },
        dailyLimit: { type: Number, default: 100000 },
        currentVolume: { type: Number, default: 0 },
      }
    ],
    commission: {
      payin: {
        percent: { type: Number, default: 4.5 }, // Default 4.5%
        flat: { type: Number, default: 0 }       // Default ₹0
      },
      payout: {
        percent: { type: Number, default: 3 },   // Default 3%
        flat: { type: Number, default: 7 }       // Default ₹7
      }
    }
  },
  {
    timestamps: true,
  }
);

// Hash password before saving
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error) {
    next(error);
  }
});

// Compare password method
userSchema.methods.comparePassword = async function (candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

export default mongoose.model('User', userSchema);
