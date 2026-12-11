import ActivityLog from '../models/ActivityLog.mjs';

export const logActivity = async (userId, action, description, req) => {
    try {
        if (!userId) return;
        let ip = '';
        if (req) {
            ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '';
            if (ip.includes(',')) ip = ip.split(',')[0].trim();
        }

        await ActivityLog.create({ userId, action, description, ip });
    } catch (error) {
        console.error('Failed to log activity:', error);
    }
};
