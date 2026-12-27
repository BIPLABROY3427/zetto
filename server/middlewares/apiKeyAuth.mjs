import User from '../models/User.mjs';
import { buildIpDeniedMessage, isMerchantIpAllowed } from '../utils/ipHelper.mjs';


export const apiKeyAuth = async (req, res, next) => {
  try {
    const apiKey = req.header('x-api-key');

    if (!apiKey) {
      return res.status(401).json({ success: false, message: 'API Key is missing' });
    }

    // Find a merchant (user) that has this exact active api key
    const merchant = await User.findOne({
      apiKey: apiKey
    });

    if (!merchant) {
      return res.status(401).json({ success: false, message: 'Invalid or inactive API Key' });
    }

    // ─── SECURITY: Block deactivated/banned merchants ────────────────────────
    if (merchant.isActive === false) {
      return res.status(403).json({ success: false, message: 'Merchant account is deactivated. Contact support.' });
    }

    // ─── SECURITY: Enforce IP Whitelist for x-api-key calls ─────────────────
    const ipCheck = isMerchantIpAllowed(merchant, req);
    if (!ipCheck.allowed) {
      if (ipCheck.clientIp) {
        User.updateOne(
          { _id: merchant._id },
          { $set: { lastBlockedApiIp: ipCheck.clientIp, lastBlockedApiIpAt: new Date() } }
        ).catch(() => {});
      }
      return res.status(403).json({
        success: false,
        clientIp: ipCheck.clientIp || '',
        message: buildIpDeniedMessage(ipCheck),
      });
    }

    // Attach user payload to req object for controllers to use downstream
    req.user = merchant;
    next();
  } catch (error) {
    console.error('API Key Auth Error:', error);
    res.status(500).json({ success: false, message: 'Server Errors verifying API Key' });
  }
};
