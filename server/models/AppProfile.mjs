import mongoose from 'mongoose';

const bankAccountSchema = new mongoose.Schema(
  {
    bankName: { type: String, required: true, trim: true },
    holderName: { type: String, required: true, trim: true },
    accountNumber: { type: String, required: true, trim: true },
    maskedAccount: { type: String, required: true },
    ifsc: { type: String, required: true, uppercase: true, trim: true },
    isPrimary: { type: Boolean, default: false },
    isVerified: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const upiAccountSchema = new mongoose.Schema(
  {
    handle: { type: String, required: true, lowercase: true, trim: true },
    bankLabel: { type: String, default: 'Linked Bank · Verified' },
    isPrimary: { type: Boolean, default: false },
    isVerified: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const appProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AppUser',
      required: true,
      unique: true,
      index: true,
    },
    dob: { type: String, trim: true, default: '' },
    address: { type: String, trim: true, default: '' },
    avatarUrl: { type: String, default: '' },
    settings: {
      faceIdUnlock: { type: Boolean, default: true },
      twoFactorAuth: { type: Boolean, default: true },
      pushNotifications: { type: Boolean, default: true },
      defaultCurrency: { type: String, enum: ['INR', 'USDT'], default: 'INR' },
    },
    bankAccounts: { type: [bankAccountSchema], default: [] },
    upiIds: { type: [upiAccountSchema], default: [] },
  },
  { timestamps: true }
);

const AppProfile = mongoose.model('AppProfile', appProfileSchema);
export default AppProfile;
