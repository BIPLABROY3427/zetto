import ifscLookup from 'ifsc';
import AppNotification from '../models/AppNotification.mjs';
import AppProfile from '../models/AppProfile.mjs';
import AppUser from '../models/AppUser.mjs';
import {
  deleteImageFromPhpServer,
  parseAppMultipartInMemory,
  uploadImageToPhpServer,
} from '../utils/appUpload.mjs';

const getOrCreateProfile = async (userId, lean = false) => {
  if (lean) {
    const existing = await AppProfile.findOne({ userId }).lean();
    if (existing) return existing;
    const created = await AppProfile.create({ userId });
    return created.toObject();
  }
  let profile = await AppProfile.findOne({ userId });
  if (!profile) {
    profile = await AppProfile.create({ userId });
  }
  return profile;
};

/**
 * GET /api/app/profile
 */
export const getAppProfile = async (req, res) => {
  try {
    const profile = await getOrCreateProfile(req.appUser._id, true);
    return res.status(200).json({
      status: true,
      data: {
        id: req.appUser._id,
        fullName: req.appUser.name,
        email: req.appUser.email,
        mobile: req.appUser.phoneNumber || '',
        role: req.appUser.role,
        dob: profile.dob,
        address: profile.address,
        avatarUrl: profile.avatarUrl,
        balance: Number(req.appUser.walletBalance || 0),
        settings: profile.settings,
      },
    });
  } catch (error) {
    console.error('App getProfile error:', error);
    return res.status(500).json({ status: false, message: 'Failed to load profile' });
  }
};

/**
 * PUT /api/app/profile
 */
export const updateAppProfile = async (req, res) => {
  let uploadedRemoteAvatarUrl = '';
  try {
    const isMultipart = req.headers['content-type']?.includes('multipart/form-data');
    let payload = req.body || {};
    let uploadedFile = null;

    if (isMultipart) {
      const parsed = await parseAppMultipartInMemory(req, 'photo');
      payload = parsed.fields;
      uploadedFile = parsed.file;
    }

    const userUpdate = {};
    if (payload.fullName !== undefined || payload.name !== undefined) {
      const trimmedName = String(payload.fullName ?? payload.name).trim();
      if (trimmedName.length < 2) {
        return res.status(400).json({
          status: false,
          message: 'Full name must be at least 2 characters',
        });
      }
      userUpdate.name = trimmedName;
    }

    const profile = await getOrCreateProfile(req.appUser._id);
    const previousAvatarUrl = profile.avatarUrl || '';

    if (uploadedFile) {
      uploadedRemoteAvatarUrl = await uploadImageToPhpServer(uploadedFile, {
        oldUrl: previousAvatarUrl,
      });
      profile.avatarUrl = uploadedRemoteAvatarUrl;
    }

    if (payload.dob !== undefined) profile.dob = String(payload.dob).trim();
    if (payload.address !== undefined) profile.address = String(payload.address).trim();

    if (Object.keys(userUpdate).length > 0) {
      await Promise.all([
        AppUser.findByIdAndUpdate(req.appUser._id, { $set: userUpdate }),
        profile.save(),
      ]);
    } else {
      await profile.save();
    }

    const updatedName = userUpdate.name ?? req.appUser.name;
    return res.status(200).json({
      status: true,
      message:
        uploadedRemoteAvatarUrl &&
        !payload.fullName &&
        payload.dob === undefined &&
        payload.address === undefined
          ? 'Profile photo updated'
          : 'Personal information updated',
      data: {
        fullName: updatedName,
        email: req.appUser.email,
        mobile: req.appUser.phoneNumber || '',
        dob: profile.dob,
        address: profile.address,
        avatarUrl: profile.avatarUrl,
      },
    });
  } catch (error) {
    if (uploadedRemoteAvatarUrl) {
      await deleteImageFromPhpServer(uploadedRemoteAvatarUrl);
    }
    console.error('App updateProfile error:', error);
    return res.status(400).json({
      status: false,
      message: error.message || 'Failed to update profile',
    });
  }
};

/**
 * GET /api/app/banks/ifsc/:ifscCode
 */
export const lookupBankIfsc = async (req, res) => {
  try {
    const code = String(req.params.ifscCode || '').trim().toUpperCase();
    if (!code || !ifscLookup.validate(code)) {
      return res.status(400).json({
        status: false,
        message: 'Invalid IFSC code format (e.g. HDFC0000240)',
      });
    }

    const details = await ifscLookup.fetchDetails(code);
    return res.status(200).json({
      status: true,
      data: {
        ifsc: details.IFSC || code,
        bankName: details.BANK || '',
        branch: details.BRANCH || '',
        city: details.CITY || '',
        state: details.STATE || '',
      },
    });
  } catch (error) {
    return res.status(404).json({
      status: false,
      message: error?.message === 'Invalid IFSC'
        ? 'IFSC code not found. Please check and try again.'
        : 'Unable to verify IFSC code right now',
    });
  }
};

/**
 * GET /api/app/banks
 */
export const getBankAccounts = async (req, res) => {
  try {
    const profile = await getOrCreateProfile(req.appUser._id, true);
    return res.status(200).json({ status: true, data: profile.bankAccounts });
  } catch {
    return res.status(500).json({ status: false, message: 'Failed to fetch bank accounts' });
  }
};

const resolveAndValidateBankFields = async (body) => {
  const holderName = String(body.holderName || body.holder || '').trim();
  const accountNumber = String(body.accountNumber || '').replace(/\D/g, '');
  const ifsc = String(body.ifsc || '').trim().toUpperCase();
  let bankName = String(body.bankName || '').trim();

  if (!holderName || accountNumber.length < 9 || accountNumber.length > 18 || !ifsc) {
    return {
      error: 'Valid holder name, 9-18 digit account number, and IFSC code are required',
    };
  }

  if (!ifscLookup.validate(ifsc)) {
    return { error: 'Invalid 11-character IFSC code format' };
  }

  try {
    const details = await ifscLookup.fetchDetails(ifsc);
    if (details?.BANK) {
      bankName = details.BANK;
    }
  } catch (lookupErr) {
    if (lookupErr?.message === 'Invalid IFSC' || !bankName) {
      return { error: 'IFSC code could not be verified. Please check the IFSC code.' };
    }
  }

  return { holderName, accountNumber, ifsc, bankName };
};

/**
 * POST /api/app/banks
 */
export const addBankAccount = async (req, res) => {
  try {
    const validated = await resolveAndValidateBankFields(req.body);
    if (validated.error) {
      return res.status(400).json({ status: false, message: validated.error });
    }

    const { holderName, accountNumber, ifsc, bankName } = validated;
    const profile = await getOrCreateProfile(req.appUser._id);
    if (profile.bankAccounts.some((acc) => acc.accountNumber === accountNumber)) {
      return res.status(400).json({
        status: false,
        message: 'This bank account number is already linked',
      });
    }

    const isFirst = profile.bankAccounts.length === 0;

    profile.bankAccounts.push({
      bankName,
      holderName,
      accountNumber,
      maskedAccount: `•••• •••• ${accountNumber.slice(-4)}`,
      ifsc,
      isPrimary: isFirst,
      isVerified: true,
    });

    await profile.save();
    return res.status(201).json({
      status: true,
      message: `${bankName} account linked successfully`,
      data: profile.bankAccounts,
    });
  } catch {
    return res.status(500).json({ status: false, message: 'Failed to link bank account' });
  }
};

/**
 * PUT /api/app/banks/:bankId
 */
export const updateBankAccount = async (req, res) => {
  try {
    const validated = await resolveAndValidateBankFields(req.body);
    if (validated.error) {
      return res.status(400).json({ status: false, message: validated.error });
    }

    const { holderName, accountNumber, ifsc, bankName } = validated;
    const profile = await getOrCreateProfile(req.appUser._id);
    const target = profile.bankAccounts.id(req.params.bankId);
    if (!target) {
      return res.status(404).json({ status: false, message: 'Bank account not found' });
    }

    if (
      profile.bankAccounts.some(
        (acc) => String(acc._id) !== req.params.bankId && acc.accountNumber === accountNumber
      )
    ) {
      return res.status(400).json({
        status: false,
        message: 'This bank account number is already linked',
      });
    }

    target.bankName = bankName;
    target.holderName = holderName;
    target.accountNumber = accountNumber;
    target.maskedAccount = `•••• •••• ${accountNumber.slice(-4)}`;
    target.ifsc = ifsc;

    await profile.save();
    return res.status(200).json({
      status: true,
      message: `${bankName} account updated successfully`,
      data: profile.bankAccounts,
    });
  } catch {
    return res.status(500).json({ status: false, message: 'Failed to update bank account' });
  }
};

/**
 * PUT /api/app/banks/:bankId/primary
 */
export const setPrimaryBankAccount = async (req, res) => {
  try {
    const profile = await getOrCreateProfile(req.appUser._id);
    const target = profile.bankAccounts.id(req.params.bankId);
    if (!target) {
      return res.status(404).json({ status: false, message: 'Bank account not found' });
    }

    profile.bankAccounts.forEach((acc) => {
      acc.isPrimary = String(acc._id) === req.params.bankId;
    });
    await profile.save();

    return res.status(200).json({ status: true, data: profile.bankAccounts });
  } catch {
    return res.status(500).json({ status: false, message: 'Failed to set primary bank account' });
  }
};

/**
 * DELETE /api/app/banks/:bankId
 */
export const deleteBankAccount = async (req, res) => {
  try {
    const profile = await getOrCreateProfile(req.appUser._id);
    const target = profile.bankAccounts.id(req.params.bankId);
    if (!target) {
      return res.status(404).json({ status: false, message: 'Bank account not found' });
    }

    const wasPrimary = target.isPrimary;
    target.deleteOne();
    if (wasPrimary && profile.bankAccounts.length > 0) {
      profile.bankAccounts[0].isPrimary = true;
    }

    await profile.save();
    return res.status(200).json({ status: true, data: profile.bankAccounts });
  } catch {
    return res.status(500).json({ status: false, message: 'Failed to delete bank account' });
  }
};

/**
 * GET /api/app/upis
 */
export const getUpiIds = async (req, res) => {
  try {
    const profile = await getOrCreateProfile(req.appUser._id, true);
    return res.status(200).json({ status: true, data: profile.upiIds });
  } catch {
    return res.status(500).json({ status: false, message: 'Failed to fetch UPI IDs' });
  }
};

const UPI_HANDLE_REGEX = /^[a-z0-9._-]{2,}@[a-z0-9.-]{2,}$/i;

const inferUpiBankLabel = (handle) => {
  const suffix = handle.split('@')[1] || '';
  if (suffix.includes('okaxis') || suffix.includes('axis')) return 'Axis Bank · Verified';
  if (suffix.includes('okhdfc') || suffix.includes('hdfc')) return 'HDFC Bank · Verified';
  if (suffix.includes('okicici') || suffix.includes('icici')) return 'ICICI Bank · Verified';
  if (suffix.includes('oksbi') || suffix.includes('sbi')) return 'State Bank of India · Verified';
  if (suffix === 'ybl' || suffix === 'ibl' || suffix === 'axl') return 'PhonePe UPI · Verified';
  if (suffix.includes('paytm') || suffix.startsWith('pt')) return 'Paytm UPI · Verified';
  return 'Linked Bank · Verified';
};

/**
 * POST /api/app/upis
 */
export const addUpiId = async (req, res) => {
  try {
    const handle = String(req.body.handle || '').trim().toLowerCase();
    const rawLabel = String(req.body.bankLabel || '').trim();
    const bankLabel = rawLabel || inferUpiBankLabel(handle);

    if (!UPI_HANDLE_REGEX.test(handle)) {
      return res.status(400).json({
        status: false,
        message: 'Enter a valid UPI ID (e.g. name@okicici or mobile@ybl)',
      });
    }

    const profile = await getOrCreateProfile(req.appUser._id);
    if (profile.upiIds.some((u) => u.handle === handle)) {
      return res.status(400).json({ status: false, message: 'UPI ID already linked' });
    }

    profile.upiIds.push({
      handle,
      bankLabel,
      isPrimary: profile.upiIds.length === 0,
      isVerified: true,
    });

    await profile.save();
    return res.status(201).json({
      status: true,
      message: 'UPI ID verified and linked successfully',
      data: profile.upiIds,
    });
  } catch {
    return res.status(500).json({ status: false, message: 'Failed to link UPI ID' });
  }
};

/**
 * PUT /api/app/upis/:upiId/primary
 */
export const setPrimaryUpiId = async (req, res) => {
  try {
    const profile = await getOrCreateProfile(req.appUser._id);
    const target = profile.upiIds.id(req.params.upiId);
    if (!target) {
      return res.status(404).json({ status: false, message: 'UPI ID not found' });
    }

    profile.upiIds.forEach((u) => {
      u.isPrimary = String(u._id) === req.params.upiId;
    });
    await profile.save();

    return res.status(200).json({ status: true, data: profile.upiIds });
  } catch {
    return res.status(500).json({ status: false, message: 'Failed to update primary UPI ID' });
  }
};

/**
 * DELETE /api/app/upis/:upiId
 */
export const deleteUpiId = async (req, res) => {
  try {
    const profile = await getOrCreateProfile(req.appUser._id);
    const target = profile.upiIds.id(req.params.upiId);
    if (!target) {
      return res.status(404).json({ status: false, message: 'UPI ID not found' });
    }

    const wasPrimary = target.isPrimary;
    target.deleteOne();
    if (wasPrimary && profile.upiIds.length > 0) {
      profile.upiIds[0].isPrimary = true;
    }

    await profile.save();
    return res.status(200).json({ status: true, data: profile.upiIds });
  } catch {
    return res.status(500).json({ status: false, message: 'Failed to remove UPI ID' });
  }
};

/**
 * GET /api/app/settings
 */
export const getAppSettings = async (req, res) => {
  try {
    const profile = await getOrCreateProfile(req.appUser._id, true);
    return res.status(200).json({ status: true, data: profile.settings });
  } catch {
    return res.status(500).json({ status: false, message: 'Failed to load settings' });
  }
};

/**
 * PUT /api/app/settings
 */
export const updateAppSettings = async (req, res) => {
  try {
    const profile = await getOrCreateProfile(req.appUser._id);
    const { faceIdUnlock, twoFactorAuth, pushNotifications, defaultCurrency } = req.body;

    if (typeof faceIdUnlock === 'boolean') profile.settings.faceIdUnlock = faceIdUnlock;
    if (typeof twoFactorAuth === 'boolean') profile.settings.twoFactorAuth = twoFactorAuth;
    if (typeof pushNotifications === 'boolean') profile.settings.pushNotifications = pushNotifications;
    if (defaultCurrency === 'INR' || defaultCurrency === 'USDT') {
      profile.settings.defaultCurrency = defaultCurrency;
    }

    await profile.save();
    return res.status(200).json({
      status: true,
      message: 'Settings updated',
      data: profile.settings,
    });
  } catch {
    return res.status(500).json({ status: false, message: 'Failed to update settings' });
  }
};

/**
 * GET /api/app/notifications
 */
export const getNotifications = async (req, res) => {
  try {
    if (!req.appUser?._id) {
      return res.status(401).json({ status: false, message: 'Not authorized' });
    }
    res.set('Cache-Control', 'no-store, private');
    const items = await AppNotification.find({ userId: req.appUser._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    return res.status(200).json({ status: true, data: items });
  } catch {
    return res.status(500).json({ status: false, message: 'Failed to load notifications' });
  }
};

/**
 * PUT /api/app/notifications/:id/read
 */
export const markNotificationRead = async (req, res) => {
  try {
    await AppNotification.findOneAndUpdate(
      { _id: req.params.id, userId: req.appUser._id },
      { $set: { unread: false } }
    );
    return res.status(200).json({ status: true });
  } catch {
    return res.status(500).json({ status: false, message: 'Failed to update notification' });
  }
};

/**
 * DELETE /api/app/notifications
 */
export const clearNotifications = async (req, res) => {
  try {
    await AppNotification.deleteMany({ userId: req.appUser._id });
    return res.status(200).json({ status: true, message: 'All notifications cleared' });
  } catch {
    return res.status(500).json({ status: false, message: 'Failed to clear notifications' });
  }
};
