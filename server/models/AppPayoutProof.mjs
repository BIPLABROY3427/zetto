import mongoose from 'mongoose';

const appPayoutProofSchema = new mongoose.Schema(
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
      trim: true,
    },
    utr: {
      type: String,
      required: true,
      trim: true,
    },
    screenshotUrl: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ['submitted', 'verified', 'rejected'],
      default: 'submitted',
    },
  },
  { timestamps: true }
);

appPayoutProofSchema.index({ userId: 1, payoutId: 1 });

const AppPayoutProof = mongoose.model('AppPayoutProof', appPayoutProofSchema);
export default AppPayoutProof;
