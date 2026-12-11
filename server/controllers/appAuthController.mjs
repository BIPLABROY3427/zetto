import jwt from 'jsonwebtoken';
import { redisClient } from '../config/config.mjs';
import AppNotification from '../models/AppNotification.mjs';
import AppProfile from '../models/AppProfile.mjs';
import AppUser from '../models/AppUser.mjs';
import { sendPasswordResetOTP, sendSignupOTP } from '../utils/email.mjs';

const generateTokens = (userId) => {
  if (!process.env.JWT_SECRET || !process.env.JWT_REFRESH_SECRET) {
    throw new Error('JWT_SECRET or JWT_REFRESH_SECRET is missing');
  }
  const token = jwt.sign({ id: userId, scope: 'app' }, process.env.JWT_SECRET, {
    expiresIn: '7d',
  });
  const refreshToken = jwt.sign({ id: userId, scope: 'app' }, process.env.JWT_REFRESH_SECRET, {
    expiresIn: '360d',
  });
  return { token, refreshToken };
};

const formatAppUser = (user) => {
  const wallet = Number(user.walletBalance || 0);
  const frozen = Number(user.frozenAmount || 0);
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    mobile: user.phoneNumber || '',
    role: user.role,
    balance: wallet,
    frozenBalance: frozen,
    availableBalance: Math.max(0, Number((wallet - frozen).toFixed(2))),
    holdReason: user.holdReason || '',
  };
};

const findAppUserByIdentifier = async (identifier, selectPassword = false) => {
  const clean = String(identifier || '').trim();
  if (!clean) return null;
  const query = AppUser.findOne({
    $or: [{ email: clean.toLowerCase() }, { phoneNumber: clean }],
  });
  if (selectPassword) query.select('+password');
  return query;
};

/**
 * POST /api/app/auth/register
 */
export const appRegister = async (req, res) => {
  try {
    const fullName = (req.body.fullName || req.body.name || '').trim();
    const email = (req.body.email || '').trim().toLowerCase();
    const mobile = (req.body.mobile || req.body.phoneNumber || '').trim();
    const { password } = req.body;

    if (!fullName || !email || !mobile || !password) {
      return res.status(400).json({
        status: false,
        message: 'Full name, email, mobile number, and password are required',
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        status: false,
        message: 'Password must be at least 8 characters long',
      });
    }

    const existingUser = await AppUser.findOne({
      $or: [{ email }, { phoneNumber: mobile }],
    });
    if (existingUser) {
      return res.status(400).json({
        status: false,
        message: 'An app account already exists with this email or mobile number',
      });
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const payload = { fullName, email, mobile, password, otp, attempts: 0 };

    await redisClient.setEx(`app:signup:${email}`, 600, JSON.stringify(payload));
    await sendSignupOTP(email, otp, fullName);

    return res.status(200).json({
      status: true,
      message: 'Verification OTP sent to your email.',
      requireOtp: true,
      identifier: email,
    });
  } catch (error) {
    console.error('App register error:', error);
    return res.status(500).json({ status: false, message: 'Registration failed' });
  }
};

/**
 * POST /api/app/auth/resend-otp
 */
export const appResendOtp = async (req, res) => {
  try {
    const identifier = (req.body.identifier || req.body.email || '').trim().toLowerCase();
    const flow = req.body.flow || 'signup';

    if (!identifier) {
      return res.status(400).json({ status: false, message: 'Email or identifier is required' });
    }

    if (flow === 'reset') {
      const user = await findAppUserByIdentifier(identifier);
      if (!user) {
        return res.status(404).json({ status: false, message: 'App account not found' });
      }
      const otp = Math.floor(100000 + Math.random() * 900000).toString();
      await redisClient.setEx(`app:reset:${user.email}`, 600, otp);
      await sendPasswordResetOTP(user.email, otp, user.name);
      return res.status(200).json({ status: true, message: 'Reset OTP resent successfully' });
    }

    const storedStr = await redisClient.get(`app:signup:${identifier}`);
    if (!storedStr) {
      return res.status(400).json({
        status: false,
        message: 'Signup session expired. Please register again.',
      });
    }

    const stored = JSON.parse(storedStr);
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    stored.otp = otp;
    stored.attempts = 0;

    await redisClient.setEx(`app:signup:${identifier}`, 600, JSON.stringify(stored));
    await sendSignupOTP(identifier, otp, stored.fullName);

    return res.status(200).json({ status: true, message: 'New OTP sent successfully' });
  } catch (error) {
    console.error('App resend OTP error:', error);
    return res.status(500).json({ status: false, message: 'Failed to resend OTP' });
  }
};

/**
 * POST /api/app/auth/verify-otp
 */
export const appVerifyOtp = async (req, res) => {
  try {
    const identifier = (req.body.identifier || req.body.email || '').trim();
    const otp = String(req.body.otp || '').trim();
    const flow = req.body.flow || 'signup';

    if (!identifier || !otp) {
      return res.status(400).json({ status: false, message: 'Identifier and OTP are required' });
    }

    if (flow === 'reset') {
      const user = await findAppUserByIdentifier(identifier);
      if (!user) {
        return res.status(404).json({ status: false, message: 'App account not found' });
      }

      const attemptKey = `app:reset_attempts:${user.email}`;
      const attempts = Number((await redisClient.get(attemptKey)) || 0);
      if (attempts >= 5) {
        await redisClient.del(`app:reset:${user.email}`);
        await redisClient.del(attemptKey);
        return res.status(429).json({
          status: false,
          message: 'Too many failed attempts. Request a new OTP.',
        });
      }

      const storedOtp = await redisClient.get(`app:reset:${user.email}`);
      if (!storedOtp || storedOtp !== otp) {
        await redisClient.incr(attemptKey);
        await redisClient.expire(attemptKey, 600);
        return res.status(400).json({ status: false, message: 'Invalid or expired OTP' });
      }

      await redisClient.setEx(`app:reset_verified:${user.email}`, 600, otp);
      return res.status(200).json({
        status: true,
        message: 'OTP verified. Proceed to set your new password.',
        identifier: user.email,
      });
    }

    const emailKey = identifier.toLowerCase();
    const storedStr = await redisClient.get(`app:signup:${emailKey}`);
    if (!storedStr) {
      return res.status(400).json({
        status: false,
        message: 'OTP expired or invalid session. Please register again.',
      });
    }

    const stored = JSON.parse(storedStr);
    stored.attempts = (stored.attempts || 0) + 1;
    if (stored.attempts > 5) {
      await redisClient.del(`app:signup:${emailKey}`);
      return res.status(429).json({
        status: false,
        message: 'Too many failed attempts. Please register again.',
      });
    }
    await redisClient.setEx(`app:signup:${emailKey}`, 600, JSON.stringify(stored));

    if (stored.otp !== otp) {
      return res.status(400).json({ status: false, message: 'Invalid OTP' });
    }

    const already = await AppUser.findOne({
      $or: [{ email: stored.email }, { phoneNumber: stored.mobile }],
    });
    if (already) {
      return res.status(400).json({ status: false, message: 'Account already exists' });
    }

    const user = new AppUser({ name: stored.fullName, email: stored.email, phoneNumber: stored.mobile, password: stored.password, role: 'user', });

    const { token, refreshToken } = generateTokens(user._id);
    user.refreshTokens.push(refreshToken);
    await user.save();

    await Promise.all([
      AppProfile.create({ userId: user._id }),
      AppNotification.create({
        userId: user._id,
        title: 'Welcome to Zetto',
        body: 'Your INR & USDT digital wallet account is ready.',
        type: 'system',
        targetPath: '/dashboard',
      }),
      redisClient.del(`app:signup:${emailKey}`),
    ]);

    return res.status(201).json({
      status: true,
      message: 'Account created successfully',
      user: formatAppUser(user),
      token,
      refreshToken,
    });
  } catch (error) {
    console.error('App verify OTP error:', error);
    return res.status(500).json({ status: false, message: 'OTP verification failed' });
  }
};

/**
 * POST /api/app/auth/login
 */
export const appLogin = async (req, res) => {
  try {
    const identifier = req.body.identifier || req.body.email || '';
    const { password } = req.body;

    if (!String(identifier).trim() || !password) {
      return res.status(400).json({
        status: false,
        message: 'Email/mobile number and password are required',
      });
    }

    const user = await findAppUserByIdentifier(identifier, true);
    if (!user) {
      return res.status(401).json({ status: false, message: 'Invalid credentials' });
    }

    if (user.isBlocked === true) {
      return res.status(403).json({
        status: false,
        message: user.blockReason
          ? `Your account is blocked: ${user.blockReason}`
          : 'Your account has been blocked. Please contact support.',
      });
    }

    if (user.isActive === false) {
      return res.status(403).json({
        status: false,
        message: 'Your account is deactivated. Please contact support.',
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ status: false, message: 'Invalid credentials' });
    }

    const { token, refreshToken } = generateTokens(user._id);
    user.refreshTokens.push(refreshToken);
    if (user.refreshTokens.length > 10) {
      user.refreshTokens = user.refreshTokens.slice(-10);
    }
    await user.save();

    return res.status(200).json({
      status: true,
      message: 'Login successful',
      user: formatAppUser(user),
      token,
      refreshToken,
    });
  } catch (error) {
    console.error('App login error:', error);
    return res.status(500).json({ status: false, message: 'Login failed' });
  }
};

/**
 * POST /api/app/auth/forgot-password
 */
export const appForgotPassword = async (req, res) => {
  try {
    const identifier = req.body.identifier || req.body.email || '';
    const user = await findAppUserByIdentifier(identifier);
    if (!user) {
      return res.status(404).json({
        status: false,
        message: 'No app account found for that email or mobile number',
      });
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    await redisClient.setEx(`app:reset:${user.email}`, 600, otp);
    await redisClient.del(`app:reset_attempts:${user.email}`);
    await sendPasswordResetOTP(user.email, otp, user.name);

    return res.status(200).json({
      status: true,
      message: '6-digit verification code sent.',
      identifier: user.email,
    });
  } catch (error) {
    console.error('App forgot password error:', error);
    return res.status(500).json({ status: false, message: 'Failed to send reset OTP' });
  }
};

/**
 * POST /api/app/auth/reset-password
 */
export const appResetPassword = async (req, res) => {
  try {
    const identifier = req.body.identifier || req.body.email || '';
    const { otp, newPassword } = req.body;

    if (!identifier || !newPassword) {
      return res.status(400).json({
        status: false,
        message: 'Identifier and new password are required',
      });
    }

    if (newPassword.length < 8 || !/\d/.test(newPassword)) {
      return res.status(400).json({
        status: false,
        message: 'Password must be at least 8 characters and include at least 1 number',
      });
    }

    const user = await findAppUserByIdentifier(identifier);
    if (!user) {
      return res.status(404).json({ status: false, message: 'App account not found' });
    }

    const [storedOtp, verifiedOtp] = await Promise.all([
      redisClient.get(`app:reset:${user.email}`),
      redisClient.get(`app:reset_verified:${user.email}`),
    ]);
    const validToken =
      (otp && storedOtp === String(otp)) || (verifiedOtp && (!otp || verifiedOtp === String(otp)));

    if (!validToken) {
      return res.status(400).json({
        status: false,
        message: 'OTP session expired or invalid. Please request a new code.',
      });
    }

    user.password = newPassword;
    user.refreshTokens = [];
    await Promise.all([
      user.save(),
      redisClient.del([
        `app:reset:${user.email}`,
        `app:reset_verified:${user.email}`,
        `app:reset_attempts:${user.email}`,
      ]),
    ]);

    return res.status(200).json({
      status: true,
      message: 'Password updated successfully. Please sign in.',
    });
  } catch (error) {
    console.error('App reset password error:', error);
    return res.status(500).json({ status: false, message: 'Failed to reset password' });
  }
};

/**
 * PUT /api/app/auth/change-password
 */
export const appChangePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword) {
      return res.status(400).json({
        status: false,
        message: 'Current password is required',
      });
    }
    if (!newPassword || newPassword.length < 8 || !/\d/.test(newPassword)) {
      return res.status(400).json({
        status: false,
        message: 'Password must be at least 8 characters and include at least 1 number',
      });
    }

    const user = await AppUser.findById(req.appUser._id).select('+password');
    if (!user) {
      return res.status(404).json({ status: false, message: 'App account not found' });
    }

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      return res.status(400).json({ status: false, message: 'Incorrect current password' });
    }

    user.password = newPassword;
    await user.save();

    return res.status(200).json({ status: true, message: 'Password updated successfully' });
  } catch (error) {
    console.error('App change password error:', error);
    return res.status(500).json({ status: false, message: 'Failed to update password' });
  }
};

/**
 * POST /api/app/auth/refresh-token
 */
export const appRefreshToken = async (req, res) => {
  try {
    const tokenFromRequest = req.body?.refreshToken;
    if (!tokenFromRequest) {
      return res.status(401).json({ status: false, message: 'Refresh token is required' });
    }

    let decoded;
    try {
      decoded = jwt.verify(tokenFromRequest, process.env.JWT_REFRESH_SECRET);
    } catch {
      await AppUser.updateOne(
        { refreshTokens: tokenFromRequest },
        { $pull: { refreshTokens: tokenFromRequest } }
      );
      return res.status(403).json({ status: false, message: 'Refresh token expired' });
    }

    const user = await AppUser.findById(decoded.id);
    if (!user || !user.refreshTokens.includes(tokenFromRequest)) {
      return res.status(403).json({ status: false, message: 'Invalid refresh token' });
    }

    if (user.isBlocked === true) {
      return res.status(403).json({
        status: false,
        message: user.blockReason
          ? `Your account is blocked: ${user.blockReason}`
          : 'Your account has been blocked. Please contact support.',
      });
    }

    if (user.isActive === false) {
      return res.status(403).json({ status: false, message: 'Session unauthorized' });
    }

    const { token, refreshToken: newRefreshToken } = generateTokens(user._id);
    user.refreshTokens = user.refreshTokens
      .filter((t) => t !== tokenFromRequest)
      .concat(newRefreshToken)
      .slice(-10);
    await user.save();

    return res.status(200).json({
      status: true,
      token,
      refreshToken: newRefreshToken,
    });
  } catch (error) {
    console.error('App refresh token error:', error);
    return res.status(500).json({ status: false, message: 'Failed to refresh session' });
  }
};

/**
 * POST /api/app/auth/logout
 */
export const appLogout = async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (req.appUser?._id && refreshToken) {
      await AppUser.findByIdAndUpdate(req.appUser._id, {
        $pull: { refreshTokens: refreshToken },
      });
    }
    return res.status(200).json({ status: true, message: 'Logged out successfully' });
  } catch (error) {
    return res.status(500).json({ status: false, message: 'Logout failed' });
  }
};
