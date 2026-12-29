import nodemailer from 'nodemailer';

const transporters = {
    primaryStandard: null,
    primaryBroadcast: null,
    fallbackStandard: null,
    fallbackBroadcast: null,
};

const getPrimaryCreds = () => ({
    user: process.env.MAIL_USER || '',
    pass: process.env.MAIL_PASSWORD || '',
});

const getFallbackCreds = () => ({
    user: process.env.FALLBACK_MAIL_USER || '',
    pass: process.env.FALLBACK_MAIL_PASSWORD || '',
});

export const hasMailConfigured = () => {
    const p = getPrimaryCreds();
    const f = getFallbackCreds();
    return Boolean((p.user && p.pass) || (f.user && f.pass));
};

const buildTransportConfig = ({ auth, broadcast = false, useCustomSmtp = true } = {}) => {
    const baseTimeouts = {
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 20000,
    };

    if (useCustomSmtp && process.env.SMTP_HOST) {
        return {
            host: process.env.SMTP_HOST,
            port: Number(process.env.SMTP_PORT) || 587,
            secure: process.env.SMTP_SECURE === 'true' || Number(process.env.SMTP_PORT) === 465,
            pool: true,
            maxConnections: broadcast ? 1 : 3,
            maxMessages: broadcast ? 100 : 50,
            ...(broadcast ? { rateDelta: 1000, rateLimit: 1 } : {}),
            ...baseTimeouts,
            auth,
        };
    }

    return {
        service: 'gmail',
        pool: true,
        maxConnections: broadcast ? 1 : 3,
        maxMessages: broadcast ? 100 : 50,
        ...(broadcast ? { rateDelta: 1100, rateLimit: 1 } : {}),
        ...baseTimeouts,
        auth,
    };
};

const getOrCreateTransporter = (key, options) => {
    if (!transporters[key]) {
        transporters[key] = nodemailer.createTransport(buildTransportConfig(options));
    }
    return transporters[key];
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

export const getFallbackSenderAddress = () =>
    process.env.FALLBACK_MAIL_FROM ||
    (process.env.FALLBACK_MAIL_USER
        ? `Zetto Pay <${process.env.FALLBACK_MAIL_USER}>`
        : 'Zetto Pay <ekatriptechnologies@gmail.com>');

/**
 * Sends mail through Primary SMTP first; if Primary fails or is missing,
 * automatically retries via Fallback SMTP (Travel mailer) with aligned From/Reply-To headers.
 */
const sendMailWithFallback = async (mailOptions, { broadcast = false } = {}) => {
    const primary = getPrimaryCreds();
    const fallback = getFallbackCreds();
    const primaryKey = broadcast ? 'primaryBroadcast' : 'primaryStandard';
    const fallbackKey = broadcast ? 'fallbackBroadcast' : 'fallbackStandard';

    if (primary.user && primary.pass) {
        try {
            const transporter = getOrCreateTransporter(primaryKey, {
                auth: primary,
                broadcast,
                useCustomSmtp: true,
            });
            const info = await transporter.sendMail({
                ...mailOptions,
                from: mailOptions.from || getSenderAddress(),
                replyTo: mailOptions.replyTo || process.env.MAIL_REPLY_TO || primary.user,
            });
            return { info, provider: 'primary' };
        } catch (primaryErr) {
            // Reset potentially broken pooled connection
            try { transporters[primaryKey]?.close?.(); } catch {}
            transporters[primaryKey] = null;

            if (!fallback.user || !fallback.pass) {
                throw primaryErr;
            }
            console.warn(
                `[Mail Fallback] Primary SMTP failed (${primaryErr?.message || primaryErr}). Retrying via fallback mailer (${fallback.user})...`
            );
        }
    } else if (!fallback.user || !fallback.pass) {
        throw new Error('No SMTP email credentials configured');
    }

    try {
        const fallbackTransporter = getOrCreateTransporter(fallbackKey, {
            auth: fallback,
            broadcast,
            useCustomSmtp: false,
        });
        const info = await fallbackTransporter.sendMail({
            ...mailOptions,
            from: getFallbackSenderAddress(),
            replyTo: process.env.MAIL_REPLY_TO || fallback.user,
        });
        return { info, provider: 'fallback' };
    } catch (fallbackErr) {
        try { transporters[fallbackKey]?.close?.(); } catch {}
        transporters[fallbackKey] = null;
        throw fallbackErr;
    }
};

export const sendSignupOTP = async (email, otp, name) => {
    const safeName = escapeHtml(name || 'User');
    await sendMailWithFallback({
        to: email,
        subject: 'Zetto Pay - Your Signup Verification OTP',
        text: `Hello ${name || 'User'},\n\nThank you for signing up with Zetto Pay. Your One-Time Password (OTP) is: ${otp}\nThis OTP is valid for 10 minutes.\n\nIf you did not initiate this request, you can safely ignore this email.\n\nBest regards,\nZetto Pay Team`,
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #ddd; padding: 20px; border-radius: 10px;">
                <h2 style="color: #0f172a; text-align: center;">Zetto Pay</h2>
                <p>Hello ${safeName},</p>
                <p>Thank you for signing up with Zetto Pay. To complete your registration, please use the following One-Time Password (OTP). This OTP is valid for 10 minutes.</p>
                <div style="background-color: #f4f4f4; padding: 15px; text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 5px; border-radius: 5px; margin: 20px 0; color: #8b5cf6;">
                    ${escapeHtml(otp)}
                </div>
                <p>If you did not initiate this request, you can safely ignore this email.</p>
                <br />
                <p>Best regards,<br/><strong>Zetto Pay Team</strong></p>
            </div>
        `,
    });
};

export const sendPasswordResetOTP = async (email, otp, name) => {
    const safeName = escapeHtml(name || 'User');
    await sendMailWithFallback({
        to: email,
        subject: 'Zetto Pay - Password Reset OTP',
        text: `Hello ${name || 'User'},\n\nWe received a request to reset your password. Your One-Time Password (OTP) is: ${otp}\nThis OTP is valid for 10 minutes.\n\nIf you did not initiate this request, you can safely ignore this email.\n\nBest regards,\nZetto Pay Team`,
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #ddd; padding: 20px; border-radius: 10px;">
                <h2 style="color: #0f172a; text-align: center;">Zetto Pay</h2>
                <p>Hello ${safeName},</p>
                <p>We received a request to reset your password. Please use the following One-Time Password (OTP) to reset it. This OTP is valid for 10 minutes.</p>
                <div style="background-color: #f4f4f4; padding: 15px; text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 5px; border-radius: 5px; margin: 20px 0; color: #8b5cf6;">
                    ${escapeHtml(otp)}
                </div>
                <p>If you did not initiate this request, you can safely ignore this email.</p>
                <br />
                <p>Best regards,<br/><strong>Zetto Pay Team</strong></p>
            </div>
        `,
    });
};

/**
 * Sends a single 1-to-1 deliverable notification email with clean HTML + matching plain-text MIME part.
 * Uses rate-limited SMTP transport and automatic fallback to Travel mailer if primary fails.
 */
export const sendBroadcastEmailMessage = async ({ toEmail, toName, subject, message }) => {
    const safeName = String(toName || 'Merchant').replace(/[\r\n"<>]/g, '').trim() || 'Merchant';
    const personalizedSubject = String(subject || '').replace(/\{\{\s*name\s*\}\}/gi, safeName).trim();
    const rawBody = String(message || '').replace(/\{\{\s*name\s*\}\}/gi, safeName).trim();

    const startsWithGreeting = /^(hi|hello|dear)\b/i.test(rawBody);
    const plainText = [
        startsWithGreeting ? null : `Hello ${safeName},`,
        rawBody,
        '--',
        'Zetto Pay Team',
        'https://zetto.store',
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

    return sendMailWithFallback(
        {
            to: `"${safeName}" <${toEmail}>`,
            subject: personalizedSubject,
            text: plainText,
            html,
        },
        { broadcast: true }
    );
};
