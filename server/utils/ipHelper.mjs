import net from 'net';

export const normalizeIp = (rawIp = '') => {
  let ip = String(rawIp || '').trim();
  if (!ip) return '';
  if (ip.includes(',')) {
    ip = ip.split(',')[0].trim();
  }
  if (ip.startsWith('[') && ip.includes(']')) {
    ip = ip.slice(1, ip.indexOf(']'));
  }
  if (ip.toLowerCase().startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  if (ip === '::1') {
    ip = '127.0.0.1';
  }
  // Strip IPv4 port suffix if present (e.g., 1.2.3.4:5678)
  if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) {
    ip = ip.split(':')[0];
  }
  // Strip IPv6 zone index if present
  if (ip.includes('%')) {
    ip = ip.split('%')[0];
  }

  const version = net.isIP(ip);
  if (version === 4) return ip;
  if (version === 6) {
    try {
      const parsed = new URL(`http://[${ip}]`).hostname;
      return parsed.startsWith('[') && parsed.endsWith(']') ? parsed.slice(1, -1) : ip.toLowerCase();
    } catch {
      return ip.toLowerCase();
    }
  }
  return ip;
};

export const normalizeIpv4 = normalizeIp;

export const getIpVersion = (rawIp = '') => net.isIP(normalizeIp(rawIp));

export const isValidIp = (rawIp = '') => getIpVersion(rawIp) !== 0;

export const isValidIpv4 = (rawIp = '') => getIpVersion(rawIp) === 4;

/**
 * Resolves the true caller IP (IPv4 or IPv6) safely behind Cloudflare / Nginx reverse proxies.
 * Prioritizes Cloudflare headers (CF-Connecting-IP, True-Client-IP) and X-Forwarded-For
 * before Nginx's X-Real-IP / socket remoteAddress.
 */
export const inspectClientIp = (req) => {
  if (!req) return { ip: '', ipv4: '', rawIp: '', version: 0, isIpv6: false, viaCloudflare: false };

  const viaCloudflare = Boolean(req.headers?.['cf-connecting-ip'] || req.headers?.['cf-ray']);
  const candidates = [
    req.headers?.['cf-connecting-ip'],
    req.headers?.['true-client-ip'],
    req.headers?.['x-forwarded-for'],
    req.headers?.['x-real-ip'],
    req.ip,
    req.socket?.remoteAddress,
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    const raw = normalizeIp(Array.isArray(candidate) ? candidate[0] : candidate);
    if (!raw) continue;
    const version = net.isIP(raw);
    if (version === 4 || version === 6) {
      return {
        ip: raw,
        ipv4: version === 4 ? raw : '',
        rawIp: raw,
        version,
        isIpv6: version === 6,
        viaCloudflare,
      };
    }
  }

  return { ip: '', ipv4: '', rawIp: '', version: 0, isIpv6: false, viaCloudflare };
};

export const extractClientIpv4 = (req) => inspectClientIp(req).ip;

export const isMerchantIpAllowed = (merchant, req) => {
  const ipInfo = inspectClientIp(req);
  if (!merchant?.ipWhitelistEnabled) {
    return { allowed: true, clientIp: ipInfo.ip || ipInfo.rawIp, ...ipInfo };
  }
  const list = Array.isArray(merchant.whitelistedIps) ? merchant.whitelistedIps : [];
  const allowed = Boolean(
    ipInfo.ip && list.some((entry) => normalizeIp(entry?.ip) === ipInfo.ip)
  );
  return { allowed, clientIp: ipInfo.ip || ipInfo.rawIp, ...ipInfo };
};

export const buildIpDeniedMessage = (ipCheck) => {
  if (ipCheck?.isIpv6) {
    return `Access denied: Request IPv6 (${ipCheck.clientIp}) is not whitelisted. Add this IPv6 in IP Whitelisting or send API calls using IPv4 (curl -4 / family: 4).`;
  }
  return `Access denied: Request IP (${ipCheck?.clientIp || 'unknown'}) is not whitelisted`;
};
