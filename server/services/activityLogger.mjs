import crypto from 'crypto';
import ActivityLog from '../models/ActivityLog.mjs';

export const extractRequestMeta = (req) => {
  if (!req) return { ip: '', userAgent: '' };
  let ip = req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || '';
  if (Array.isArray(ip)) ip = ip[0] || '';
  if (typeof ip === 'string' && ip.includes(',')) {
    ip = ip.split(',')[0].trim();
  }
  const userAgent = String(req.headers?.['user-agent'] || '').slice(0, 500);
  return { ip: String(ip || '').trim(), userAgent };
};

export const getSessionFingerprint = (token) => {
  if (!token) return '';
  return crypto.createHash('sha256').update(String(token)).digest('hex').slice(0, 16);
};

export const logActivity = async (userId, action, description, req) => {
  try {
    if (!userId) return;
    const { ip, userAgent } = extractRequestMeta(req);
    await ActivityLog.create({ userId, action, description, ip, userAgent });
  } catch (error) {
    console.error('Failed to log activity:', error);
  }
};
