import EmailBroadcast from '../models/EmailBroadcast.mjs';
import User from '../models/User.mjs';
import { logActivity } from '../services/activityLogger.mjs';
import { getSenderAddress, sendBroadcastEmailMessage } from '../utils/email.mjs';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SEND_DELAY_MS = 900;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const buildAudienceQuery = (audience, selectedUserIds = []) => {
  if (audience === 'active_users') {
    return { role: 'user', isActive: { $ne: false } };
  }
  if (audience === 'all_accounts') {
    return {};
  }
  if (audience === 'selected') {
    return { _id: { $in: Array.isArray(selectedUserIds) ? selectedUserIds : [] } };
  }
  return { role: 'user' };
};

const deduplicateRecipients = (users) => {
  const seen = new Set();
  const recipients = [];
  for (const u of users) {
    const email = String(u?.email || '').trim().toLowerCase();
    if (!email || !EMAIL_REGEX.test(email) || seen.has(email)) continue;
    seen.add(email);
    recipients.push({
      _id: u._id,
      email,
      name: String(u.name || u.businessName || 'Merchant').trim(),
    });
  }
  return recipients;
};

/**
 * Background throttled sender: delivers individual 1-to-1 emails sequentially with rate limiting
 * to maximize inbox placement and prevent bulk burst spam filtering.
 */
const processBroadcastJob = async (broadcastId, recipients, subject, message) => {
  let sentCount = 0;
  let failedCount = 0;
  const errorSamples = [];

  for (let i = 0; i < recipients.length; i++) {
    const recipient = recipients[i];
    try {
      await sendBroadcastEmailMessage({
        toEmail: recipient.email,
        toName: recipient.name,
        subject,
        message,
      });
      sentCount++;
    } catch (err) {
      failedCount++;
      if (errorSamples.length < 15) {
        errorSamples.push({
          email: recipient.email,
          error: String(err?.message || 'SMTP send failed').slice(0, 180),
        });
      }
      console.error(`Broadcast email failed for ${recipient.email}:`, err?.message || err);
    }

    // Update live progress every 3 messages or on final item
    if ((i + 1) % 3 === 0 || i === recipients.length - 1) {
      await EmailBroadcast.findByIdAndUpdate(broadcastId, {
        $set: { sentCount, failedCount, errorSamples },
      }).catch(() => {});
    }

    if (i < recipients.length - 1) {
      await sleep(SEND_DELAY_MS);
    }
  }

  let finalStatus = 'completed';
  if (sentCount === 0 && failedCount > 0) finalStatus = 'failed';
  else if (failedCount > 0) finalStatus = 'partial';

  await EmailBroadcast.findByIdAndUpdate(broadcastId, {
    $set: {
      sentCount,
      failedCount,
      errorSamples,
      status: finalStatus,
      completedAt: new Date(),
    },
  }).catch((err) => console.error('Failed to finalize EmailBroadcast:', err));
};

// GET /api/users/email-broadcast/audience
export const getEmailAudienceStats = async (req, res) => {
  try {
    const [allUsersCount, activeUsersCount, allAccountsCount, users] = await Promise.all([
      User.countDocuments({ role: 'user' }),
      User.countDocuments({ role: 'user', isActive: { $ne: false } }),
      User.countDocuments({}),
      User.find({})
        .select('name email businessName role isActive createdAt')
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    return res.status(200).json({
      success: true,
      counts: {
        all_users: allUsersCount,
        active_users: activeUsersCount,
        all_accounts: allAccountsCount,
      },
      smtp: {
        configured: Boolean(process.env.MAIL_USER && process.env.MAIL_PASSWORD),
        senderEmail: getSenderAddress(),
        transportMode: process.env.SMTP_HOST ? 'custom_smtp' : 'gmail_pool',
        throttleMs: SEND_DELAY_MS,
      },
      users,
    });
  } catch (error) {
    console.error('getEmailAudienceStats error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load email audience' });
  }
};

// POST /api/users/email-broadcast/test
export const sendTestBroadcastEmail = async (req, res) => {
  try {
    if (!process.env.MAIL_USER || !process.env.MAIL_PASSWORD) {
      return res.status(400).json({
        success: false,
        message: 'Email SMTP credentials (MAIL_USER / MAIL_PASSWORD) are not configured on server',
      });
    }

    const testEmail = String(req.body?.testEmail || req.user?.email || '').trim().toLowerCase();
    const subject = String(req.body?.subject || '').trim();
    const message = String(req.body?.message || '').trim();

    if (!EMAIL_REGEX.test(testEmail)) {
      return res.status(400).json({ success: false, message: 'Valid test email address is required' });
    }
    if (!subject || subject.length < 3) {
      return res.status(400).json({ success: false, message: 'Subject must be at least 3 characters' });
    }
    if (!message || message.length < 5) {
      return res.status(400).json({ success: false, message: 'Email message is too short' });
    }

    await sendBroadcastEmailMessage({
      toEmail: testEmail,
      toName: req.user?.name || 'Admin',
      subject,
      message,
    });

    return res.status(200).json({
      success: true,
      message: `Test email sent to ${testEmail}`,
    });
  } catch (error) {
    console.error('sendTestBroadcastEmail error:', error);
    return res.status(500).json({
      success: false,
      message: error?.message || 'Failed to send test email',
    });
  }
};

// POST /api/users/email-broadcast/send
export const sendBroadcastEmail = async (req, res) => {
  try {
    if (!process.env.MAIL_USER || !process.env.MAIL_PASSWORD) {
      return res.status(400).json({
        success: false,
        message: 'Email SMTP credentials (MAIL_USER / MAIL_PASSWORD) are not configured on server',
      });
    }

    const audience = ['all_users', 'active_users', 'all_accounts', 'selected'].includes(req.body?.audience)
      ? req.body.audience
      : 'all_users';
    const subject = String(req.body?.subject || '').trim();
    const message = String(req.body?.message || '').trim();
    const selectedUserIds = req.body?.selectedUserIds || [];

    if (!subject || subject.length < 3) {
      return res.status(400).json({ success: false, message: 'Subject must be at least 3 characters' });
    }
    if (!message || message.length < 5) {
      return res.status(400).json({ success: false, message: 'Email message must be at least 5 characters' });
    }
    if (audience === 'selected' && (!Array.isArray(selectedUserIds) || selectedUserIds.length === 0)) {
      return res.status(400).json({ success: false, message: 'Select at least one user to send email' });
    }

    const query = buildAudienceQuery(audience, selectedUserIds);
    const matchedUsers = await User.find(query).select('name email businessName').lean();
    const recipients = deduplicateRecipients(matchedUsers);

    if (recipients.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid registered user emails found for the selected audience',
      });
    }

    const broadcast = await EmailBroadcast.create({
      subject,
      message,
      audience,
      senderEmail: getSenderAddress(),
      sentBy: req.user._id,
      totalRecipients: recipients.length,
      sentCount: 0,
      failedCount: 0,
      status: 'sending',
      startedAt: new Date(),
    });

    await logActivity(
      req.user._id,
      'email_broadcast',
      `Started email broadcast "${subject}" to ${recipients.length} users (${audience})`,
      req
    );

    // Kick off throttled 1-to-1 delivery asynchronously so HTTP does not time out
    setImmediate(() => {
      processBroadcastJob(broadcast._id, recipients, subject, message).catch((err) => {
        console.error('processBroadcastJob fatal error:', err);
      });
    });

    return res.status(202).json({
      success: true,
      message: `Sending email individually to ${recipients.length} registered users`,
      broadcast,
    });
  } catch (error) {
    console.error('sendBroadcastEmail error:', error);
    return res.status(500).json({ success: false, message: 'Failed to start email broadcast' });
  }
};

// GET /api/users/email-broadcast/history
export const getBroadcastHistory = async (req, res) => {
  try {
    const broadcasts = await EmailBroadcast.find({})
      .sort({ createdAt: -1 })
      .limit(30)
      .populate('sentBy', 'name email')
      .lean();

    return res.status(200).json({
      success: true,
      broadcasts,
    });
  } catch (error) {
    console.error('getBroadcastHistory error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load email history' });
  }
};
