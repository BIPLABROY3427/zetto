import jwt from 'jsonwebtoken';
import AppUser from '../models/AppUser.mjs';

/**
 * Authenticates requests strictly against the isolated AppUser collection.
 */
export const verifyAppAuth = async (req, res, next) => {
  let token;
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({ status: false, message: 'Not authorized. Please sign in.' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.scope !== 'app' && decoded.scope !== 'app_admin') {
      return res.status(401).json({ status: false, message: 'Invalid app session token' });
    }

    const appUser = await AppUser.findById(decoded.id)
      .select('name email phoneNumber role walletBalance frozenAmount holdReason isActive payoutAccess isBlocked blockReason')
      .lean();
    if (!appUser) {
      return res.status(401).json({ status: false, message: 'App account no longer exists' });
    }

    if (appUser.isBlocked === true) {
      return res.status(403).json({
        status: false,
        message: appUser.blockReason
          ? `Your account is blocked: ${appUser.blockReason}`
          : 'Your account has been blocked. Please contact support.',
      });
    }

    if (appUser.isActive === false) {
      return res.status(403).json({
        status: false,
        message: 'Your app account has been deactivated.',
      });
    }

    req.appUser = appUser;
    next();
  } catch {
    return res.status(401).json({ status: false, message: 'Session expired. Please sign in again.' });
  }
};

export const requireAppAdmin = (req, res, next) => {
  if (!req.appUser || req.appUser.role !== 'admin') {
    return res.status(403).json({
      status: false,
      message: 'Access denied. App admin privileges required.',
    });
  }
  next();
};
