import mongoose from 'mongoose';

const appNotificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AppUser',
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true },
    body: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ['payout', 'payin', 'usdt', 'system'],
      default: 'system',
    },
    unread: { type: Boolean, default: true },
    targetPath: { type: String, default: '/dashboard/transactions' },
  },
  { timestamps: true }
);

appNotificationSchema.index({ userId: 1, createdAt: -1 });
appNotificationSchema.index({ userId: 1, unread: 1 });
appNotificationSchema.index({ createdAt: -1 });

const AppNotification = mongoose.model('AppNotification', appNotificationSchema);
export default AppNotification;
