import mongoose from 'mongoose';

const emailBroadcastSchema = new mongoose.Schema(
  {
    subject: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 10000,
    },
    audience: {
      type: String,
      enum: ['all_users', 'active_users', 'all_accounts', 'selected'],
      default: 'all_users',
    },
    senderEmail: {
      type: String,
      default: '',
      trim: true,
    },
    sentBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    totalRecipients: {
      type: Number,
      default: 0,
    },
    sentCount: {
      type: Number,
      default: 0,
    },
    failedCount: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      enum: ['sending', 'completed', 'partial', 'failed'],
      default: 'sending',
    },
    errorSamples: [
      {
        email: String,
        error: String,
      },
    ],
    startedAt: {
      type: Date,
      default: Date.now,
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

emailBroadcastSchema.index({ createdAt: -1 });

export default mongoose.model('EmailBroadcast', emailBroadcastSchema);
