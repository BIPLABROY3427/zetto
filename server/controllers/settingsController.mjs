import User from '../models/User.mjs';
import crypto from 'crypto';
import { logActivity } from '../services/activityLogger.mjs';
import { getIpVersion, inspectClientIp, isValidIp, normalizeIp } from '../utils/ipHelper.mjs';

/**
 * @desc    Update Merchant Webhook Settings (callbackUrl)
 * @route   PUT /api/merchant/dashboard/settings/webhooks
 * @access  Private (Requires Token)
 */
export const updateWebhooks = async (req, res) => {
    try {
        const userId = req.user._id;
        const { callbackUrl, webhookSecret } = req.body;

        const updatedUser = await User.findByIdAndUpdate(
          userId,
          {
            callbackUrl,
            webhookSecret: webhookSecret || crypto.randomBytes(16).toString('hex'),
          },
          { new: true, runValidators: true }
        );

        res.status(200).json({
            success: true,
            message: 'Webhook settings updated successfully',
            settings: {
                callbackUrl: updatedUser.callbackUrl,
                webhookSecret: updatedUser.webhookSecret
            }
        });

        logActivity(userId, 'settings_update', 'Updated webhook URL and secret', req);

    } catch (error) {
        console.error('Update Webhooks Error:', error);
        res.status(500).json({ success: false, message: 'Server error updating webhooks' });
    }
};

/**
 * @desc    Generate / Reset API Key for Merchant
 * @route   POST /api/merchant/dashboard/settings/apikey/reset
 * @access  Private (Requires Token)
 */
export const resetApiKey = async (req, res) => {
    try {
        const userId = req.user._id;

        // Generate a new 16-character alphanumeric API key (crypto hex)
        const newKey = crypto.randomBytes(8).toString('hex');

        // Update apiKey field
        const updatedUser = await User.findByIdAndUpdate(
            userId,
            { $set: { apiKey: newKey } },
            { new: true }
        );

        res.status(200).json({
            success: true,
            message: 'API Key reset successfully',
            activeApiKey: updatedUser.apiKey
        });

        logActivity(userId, 'settings_update', 'Rotated API Secret Key', req);

    } catch (error) {
        console.error('Reset API Key Error:', error);
        res.status(500).json({ success: false, message: 'Server error resetting API Key' });
    }
};

/**
 * @desc    Generate / Reset Webhook Secret for Merchant
 * @route   POST /api/merchant/dashboard/settings/webhook-secret/reset
 * @access  Private (Requires Token)
 */
export const resetWebhookSecret = async (req, res) => {
    try {
        const userId = req.user._id;

        // Generate a new 32-character hex secret
        const newSecret = crypto.randomBytes(16).toString('hex');

        // Update webhookSecret field
        const updatedUser = await User.findByIdAndUpdate(
            userId,
            { $set: { webhookSecret: newSecret } },
            { new: true }
        );

        res.status(200).json({
            success: true,
            message: 'Webhook Secret reset successfully',
            webhookSecret: updatedUser.webhookSecret
        });

        logActivity(userId, 'settings_update', 'Rotated Webhook Secret', req);

    } catch (error) {
        console.error('Reset Webhook Secret Error:', error);
        res.status(500).json({ success: false, message: 'Server error resetting Webhook Secret' });
    }
};

const MAX_WHITELISTED_IPS = 25;

/**
 * @desc    Get Merchant IPv4 Whitelist Settings & Detected Client IP
 * @route   GET /api/dashboard/settings/ip-whitelist
 * @access  Private
 */
export const getIpWhitelist = async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('ipWhitelistEnabled whitelistedIps lastBlockedApiIp lastBlockedApiIpAt')
            .lean();

        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        const ipInfo = inspectClientIp(req);

        return res.status(200).json({
            success: true,
            ipWhitelistEnabled: Boolean(user.ipWhitelistEnabled),
            whitelistedIps: user.whitelistedIps || [],
            currentIp: ipInfo.ip || ipInfo.rawIp,
            rawDetectedIp: ipInfo.rawIp,
            ipVersion: ipInfo.version,
            isIpv6Detected: ipInfo.isIpv6,
            viaCloudflare: ipInfo.viaCloudflare,
            lastBlockedApiIp: user.lastBlockedApiIp || '',
            lastBlockedApiIpAt: user.lastBlockedApiIpAt || null,
        });
    } catch (error) {
        console.error('getIpWhitelist Error:', error);
        return res.status(500).json({ success: false, message: 'Failed to load IP whitelist settings' });
    }
};

/**
 * @desc    Add an IPv4 or IPv6 address to the merchant's whitelist
 * @route   POST /api/dashboard/settings/ip-whitelist
 * @access  Private
 */
export const addWhitelistedIp = async (req, res) => {
    try {
        const normalizedIp = normalizeIp(req.body?.ip);
        const label = String(req.body?.label || '').trim().slice(0, 50);

        if (!isValidIp(normalizedIp)) {
            return res.status(400).json({
                success: false,
                message: 'Please enter a valid IPv4 or IPv6 address (e.g. 203.0.113.25)',
            });
        }

        const user = await User.findById(req.user._id).select(
            'ipWhitelistEnabled whitelistedIps lastBlockedApiIp lastBlockedApiIpAt'
        );
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        const existing = (user.whitelistedIps || []).some(
            (entry) => normalizeIp(entry.ip) === normalizedIp
        );
        if (existing) {
            return res.status(400).json({
                success: false,
                message: `${normalizedIp} is already whitelisted`,
            });
        }

        if ((user.whitelistedIps || []).length >= MAX_WHITELISTED_IPS) {
            return res.status(400).json({
                success: false,
                message: `Maximum ${MAX_WHITELISTED_IPS} IP addresses can be whitelisted per account`,
            });
        }

        user.whitelistedIps.unshift({
            ip: normalizedIp,
            label,
            addedAt: new Date(),
        });

        if (user.lastBlockedApiIp && normalizeIp(user.lastBlockedApiIp) === normalizedIp) {
            user.lastBlockedApiIp = '';
            user.lastBlockedApiIpAt = null;
        }

        // Auto-enable whitelisting if explicitly requested
        if (req.body?.enable === true) {
            user.ipWhitelistEnabled = true;
        }

        await user.save();

        const verLabel = getIpVersion(normalizedIp) === 6 ? 'IPv6' : 'IPv4';
        logActivity(
            req.user._id,
            'settings_update',
            `Whitelisted ${verLabel} ${normalizedIp}${label ? ` (${label})` : ''}`,
            req
        );

        return res.status(201).json({
            success: true,
            message: `${verLabel} ${normalizedIp} added to whitelist`,
            ipWhitelistEnabled: Boolean(user.ipWhitelistEnabled),
            whitelistedIps: user.whitelistedIps,
            lastBlockedApiIp: user.lastBlockedApiIp || '',
            lastBlockedApiIpAt: user.lastBlockedApiIpAt || null,
        });
    } catch (error) {
        console.error('addWhitelistedIp Error:', error);
        return res.status(500).json({ success: false, message: 'Failed to add IP to whitelist' });
    }
};

/**
 * @desc    Toggle IPv4 whitelist enforcement for API key requests
 * @route   PUT /api/dashboard/settings/ip-whitelist/toggle
 * @access  Private
 */
export const toggleIpWhitelist = async (req, res) => {
    try {
        const enabled = Boolean(req.body?.enabled);
        const user = await User.findById(req.user._id).select('ipWhitelistEnabled whitelistedIps');
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        if (enabled && (!user.whitelistedIps || user.whitelistedIps.length === 0)) {
            return res.status(400).json({
                success: false,
                message: 'Add at least one IPv4 address before enabling IP whitelisting',
            });
        }

        user.ipWhitelistEnabled = enabled;
        await user.save();

        logActivity(
            req.user._id,
            'settings_update',
            `${enabled ? 'Enabled' : 'Disabled'} IPv4 API whitelisting`,
            req
        );

        return res.status(200).json({
            success: true,
            message: enabled ? 'IPv4 whitelisting enabled for API requests' : 'IPv4 whitelisting disabled',
            ipWhitelistEnabled: user.ipWhitelistEnabled,
            whitelistedIps: user.whitelistedIps,
        });
    } catch (error) {
        console.error('toggleIpWhitelist Error:', error);
        return res.status(500).json({ success: false, message: 'Failed to update IP whitelist status' });
    }
};

/**
 * @desc    Remove an IPv4 address from the merchant's whitelist
 * @route   DELETE /api/dashboard/settings/ip-whitelist/:ipId
 * @access  Private
 */
export const removeWhitelistedIp = async (req, res) => {
    try {
        const { ipId } = req.params;
        const user = await User.findById(req.user._id).select('ipWhitelistEnabled whitelistedIps');
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        const target = (user.whitelistedIps || []).find(
            (entry) => String(entry._id) === ipId || normalizeIp(entry.ip) === normalizeIp(ipId)
        );
        if (!target) {
            return res.status(404).json({ success: false, message: 'Whitelisted IP entry not found' });
        }

        user.whitelistedIps = user.whitelistedIps.filter(
            (entry) => String(entry._id) !== String(target._id)
        );

        let autoDisabled = false;
        if (user.whitelistedIps.length === 0 && user.ipWhitelistEnabled) {
            user.ipWhitelistEnabled = false;
            autoDisabled = true;
        }

        await user.save();

        logActivity(
            req.user._id,
            'settings_update',
            `Removed whitelisted IPv4 ${target.ip}`,
            req
        );

        return res.status(200).json({
            success: true,
            message: autoDisabled
                ? `Removed ${target.ip}. IP whitelisting was automatically disabled since no IPs remain.`
                : `Removed ${target.ip} from whitelist`,
            ipWhitelistEnabled: Boolean(user.ipWhitelistEnabled),
            whitelistedIps: user.whitelistedIps,
        });
    } catch (error) {
        console.error('removeWhitelistedIp Error:', error);
        return res.status(500).json({ success: false, message: 'Failed to remove IPv4 from whitelist' });
    }
};
