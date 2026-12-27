import nodemailer from 'nodemailer';

let cachedTransporter = null;
let cachedBroadcastTransporter = null;

const buildTransportConfig = ({ broadcast = false } = {}) => {
    const auth = {
        user: process.env.MAIL_USER,
        pass: process.env.MAIL_PASSWORD
    };

    if (process.env.SMTP_HOST) {
        return {
            host: process.env.SMTP_HOST,
            port: Number(process.env.SMTP_PORT) || 587,
            secure: process.env.SMTP_SECURE === 'true' || Number(process.env.SMTP_PORT) === 465,
            pool: true,
            maxConnections: broadcast ? 1 : 3,
            maxMessages: broadcast ? 100 : 50,
            ...(broadcast ? { rateDelta: 1000, rateLimit: 1 } : {}),
            auth
        };
    }

    return {
        service: 'gmail',
        pool: true,
        maxConnections: broadcast ? 1 : 3,
        maxMessages: broadcast ? 100 : 50,
        ...(broadcast ? { rateDelta: 1100, rateLimit: 1 } : {}),
        auth
    };
};

const getTransporter = () => {
    if (!cachedTransporter) {
        cachedTransporter = nodemailer.createTransport(buildTransportConfig({ broadcast: false }));
    }
    return cachedTransporter;
};

const getBroadcastTransporter = () => {
    if (!cachedBroadcastTransporter) {
        cachedBroadcastTransporter = nodemailer.createTransport(buildTransportConfig({ broadcast: true }));
    }
    return cachedBroadcastTransporter;
};

const escapeHtml = (str = '') =>
    String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

export const getSenderAddress = () =>
    process.env.MAIL_FROM ||
    (process.env.MAIL_USER ? `Zetto Pay <${process.env.MAIL_USER}>` : 'Zetto Pay <zettopay@gmail.com>');

export const sendSignupOTP = async (email, otp, name) => {
    const transporter = getTransporter();

    const mailOptions = {
        from: process.env.MAIL_FROM || 'Getway <zettopay@gmail.com>',
        to: email,
        subject: 'Getway - Your Signup Verification OTP',
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #ddd; padding: 20px; border-radius: 10px;">
                <h2 style="color: #0f172a; text-align: center;">Getway</h2>
                <p>Hello ${name},</p>
                <p>Thank you for signing up with Getway. To complete your registration, please use the following One-Time Password (OTP). This OTP is valid for 10 minutes.</p>
                <div style="background-color: #f4f4f4; padding: 15px; text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 5px; border-radius: 5px; margin: 20px 0; color: #8b5cf6;">
                    ${otp}
                </div>
                <p>If you did not initiate this request, you can safely ignore this email.</p>
                <br />
                <p>Best regards,<br/><strong>Getway Team</strong></p>
            </div>
        `
    };

    await transporter.sendMail(mailOptions);
};

/**
 * Sends a single 1-to-1 deliverable notification email with clean HTML + matching plain-text MIME part.
 * Uses rate-limited SMTP transport and avoids bulk/promotional spam triggers.
 */
export const sendBroadcastEmailMessage = async ({ toEmail, toName, subject, message }) => {
    const transporter = getBroadcastTransporter();
    const safeName = String(toName || 'Merchant').replace(/[\r\n"<>]/g, '').trim() || 'Merchant';
    const personalizedSubject = String(subject || '').replace(/\{\{\s*name\s*\}\}/gi, safeName).trim();
    const rawBody = String(message || '').replace(/\{\{\s*name\s*\}\}/gi, safeName).trim();

    const startsWithGreeting = /^(hi|hello|dear)\b/i.test(rawBody);
    const plainText = [
        startsWithGreeting ? null : `Hello ${safeName},`,
        rawBody,
        '--',
        'Zetto Pay Team',
        'https://zetto.store'
    ]
        .filter(Boolean)
        .join('\n\n');

    const htmlParagraphs = rawBody
        .split(/\n{2,}/)
        .map((para) => {
            const safePara = escapeHtml(para.trim()).replace(/\n/g, '<br />');
            return `<p style="margin: 0 0 14px 0; color: #1e293b; font-size: 15px; line-height: 1.6;">${safePara}</p>`;
        })
        .join('');

    const html = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background-color: #f8fafc; padding: 24px 12px;">
            <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 28px 24px;">
                <div style="font-size: 18px; font-weight: 700; color: #0f172a; margin-bottom: 18px; border-bottom: 1px solid #f1f5f9; padding-bottom: 12px;">
                    Zetto Pay
                </div>
                ${startsWithGreeting ? '' : `<p style="margin: 0 0 14px 0; color: #1e293b; font-size: 15px; line-height: 1.6;">Hello ${escapeHtml(safeName)},</p>`}
                ${htmlParagraphs}
                <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #f1f5f9; color: #64748b; font-size: 13px; line-height: 1.5;">
                    Best regards,<br />
                    <strong style="color: #0f172a;">Zetto Pay Team</strong><br />
                    <span style="color: #94a3b8;">Account &amp; Service Notification · zetto.store</span>
                </div>
            </div>
        </div>
    `.trim();

    const fromAddress = getSenderAddress();
    const replyTo = process.env.MAIL_REPLY_TO || process.env.MAIL_USER || undefined;

    await transporter.sendMail({
        from: fromAddress,
        ...(replyTo ? { replyTo } : {}),
        to: `"${safeName}" <${toEmail}>`,
        subject: personalizedSubject,
        text: plainText,
        html,
    });
};

export const sendPasswordResetOTP = async (email, otp, name) => {
    const transporter = getTransporter();

    const mailOptions = {
        from: process.env.MAIL_FROM || 'Getway <no-reply@getway.com>',
        to: email,
        subject: 'Getway - Password Reset OTP',
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #ddd; padding: 20px; border-radius: 10px;">
                <h2 style="color: #0f172a; text-align: center;">Getway</h2>
                <p>Hello ${name},</p>
                <p>We received a request to reset your password. Please use the following One-Time Password (OTP) to reset it. This OTP is valid for 10 minutes.</p>
                <div style="background-color: #f4f4f4; padding: 15px; text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 5px; border-radius: 5px; margin: 20px 0; color: #8b5cf6;">
                    ${otp}
                </div>
                <p>If you did not initiate this request, you can safely ignore this email.</p>
                <br />
                <p>Best regards,<br/><strong>Getway Team</strong></p>
            </div>
        `
    };

    await transporter.sendMail(mailOptions);
};

/**
 * Sends a single 1-to-1 deliverable notification email with clean HTML + matching plain-text MIME part.
 * Uses rate-limited SMTP transport and avoids bulk/promotional spam triggers.
 */
export const sendBroadcastEmailMessage = async ({ toEmail, toName, subject, message }) => {
    const transporter = getBroadcastTransporter();
    const safeName = String(toName || 'Merchant').replace(/[\r\n"<>]/g, '').trim() || 'Merchant';
    const personalizedSubject = String(subject || '').replace(/\{\{\s*name\s*\}\}/gi, safeName).trim();
    const rawBody = String(message || '').replace(/\{\{\s*name\s*\}\}/gi, safeName).trim();

    const startsWithGreeting = /^(hi|hello|dear)\b/i.test(rawBody);
    const plainText = [
        startsWithGreeting ? null : `Hello ${safeName},`,
        rawBody,
        '--',
        'Zetto Pay Team',
        'https://zetto.store'
    ]
        .filter(Boolean)
        .join('\n\n');

    const htmlParagraphs = rawBody
        .split(/\n{2,}/)
        .map((para) => {
            const safePara = escapeHtml(para.trim()).replace(/\n/g, '<br />');
            return `<p style="margin: 0 0 14px 0; color: #1e293b; font-size: 15px; line-height: 1.6;">${safePara}</p>`;
        })
        .join('');

    const html = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background-color: #f8fafc; padding: 24px 12px;">
            <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 28px 24px;">
                <div style="font-size: 18px; font-weight: 700; color: #0f172a; margin-bottom: 18px; border-bottom: 1px solid #f1f5f9; padding-bottom: 12px;">
                    Zetto Pay
                </div>
                ${startsWithGreeting ? '' : `<p style="margin: 0 0 14px 0; color: #1e293b; font-size: 15px; line-height: 1.6;">Hello ${escapeHtml(safeName)},</p>`}
                ${htmlParagraphs}
                <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #f1f5f9; color: #64748b; font-size: 13px; line-height: 1.5;">
                    Best regards,<br />
                    <strong style="color: #0f172a;">Zetto Pay Team</strong><br />
                    <span style="color: #94a3b8;">Account &amp; Service Notification · zetto.store</span>
                </div>
            </div>
        </div>
    `.trim();

    const fromAddress = getSenderAddress();
    const replyTo = process.env.MAIL_REPLY_TO || process.env.MAIL_USER || undefined;

    await transporter.sendMail({
        from: fromAddress,
        ...(replyTo ? { replyTo } : {}),
        to: `"${safeName}" <${toEmail}>`,
        subject: personalizedSubject,
        text: plainText,
        html,
    });
};
