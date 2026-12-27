import User from '../models/User.mjs';
import { isMerchantIpAllowed } from '../utils/ipHelper.mjs';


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

    // ─── SECURITY: Enforce IPv4 Whitelist for x-api-key calls ────────────────
    const ipCheck = isMerchantIpAllowed(merchant, req);
    if (!ipCheck.allowed) {
      return res.status(403).json({
        success: false,
        message: `Access denied: Request IP (${ipCheck.clientIp || 'unknown'}) is not whitelisted`,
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
