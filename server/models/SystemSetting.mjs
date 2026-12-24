import mongoose from 'mongoose';

const systemSettingSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: 'default',
      unique: true,
    },
    referralPayinPercent: {
      type: Number,
      default: 0.2,
      min: 0,
      max: 50,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

const SystemSetting = mongoose.model('SystemSetting', systemSettingSchema);

export const getOrCreateSystemSetting = async () => {
  let setting = await SystemSetting.findOne({ key: 'default' });
  if (!setting) {
    try {
      setting = await SystemSetting.create({ key: 'default', referralPayinPercent: 0.2 });
    } catch (err) {
      if (err?.code === 11000) {
        setting = await SystemSetting.findOne({ key: 'default' });
      } else {
        throw err;
      }
    }
  }
  return setting;
};

export default SystemSetting;
