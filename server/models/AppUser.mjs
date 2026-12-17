import bcrypt from 'bcrypt';
import mongoose from 'mongoose';

const frozenHoldSchema = new mongoose.Schema(
  {
    amount: { type: Number, required: true, min: 0.01 },
    reason: { type: String, required: true, trim: true },
    status: { type: String, enum: ['active', 'unfrozen'], default: 'active' },
    heldBy: { type: mongoose.Schema.Types.ObjectId, ref: 'AppUser', default: null },
    heldAt: { type: Date, default: Date.now },
    unfrozenAt: { type: Date, default: null },
    unfreezeNote: { type: String, trim: true, default: '' },
  },
  { _id: true }
);

const appUserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    phoneNumber: {
      type: String,
      trim: true,
      default: '',
      index: true,
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      select: false,
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
    },
    walletBalance: {
      type: Number,
      default: 0,
      min: 0,
    },
    frozenAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    holdReason: {
      type: String,
      trim: true,
      default: '',
    },
    heldAt: {
      type: Date,
      default: null,
    },
    frozenHolds: {
      type: [frozenHoldSchema],
      default: [],
    },
    totalReceived: {
      type: Number,
      default: 0,
    },
    totalPayouts: {
      type: Number,
      default: 0,
    },
    refreshTokens: {
      type: [String],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    payoutAccess: {
      type: String,
      enum: ['auto', 'activated', 'deactivated'],
      default: 'auto',
    },
    isBlocked: {
      type: Boolean,
      default: false,
    },
    blockReason: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { timestamps: true }
);

appUserSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error) {
    next(error);
  }
});

appUserSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

appUserSchema.index({ frozenAmount: 1 });
appUserSchema.index({ isActive: 1, role: 1 });

const AppUser = mongoose.model('AppUser', appUserSchema);
export default AppUser;
