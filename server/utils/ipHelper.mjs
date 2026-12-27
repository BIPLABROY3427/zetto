export const IPV4_REGEX =
  /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

export const normalizeIpv4 = (rawIp = '') => {
  let ip = String(rawIp || '').trim();
  if (!ip) return '';
  if (ip.includes(',')) {
    ip = ip.split(',')[0].trim();
  }
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  if (ip === '::1') {
    ip = '127.0.0.1';
  }
  // Strip IPv4 port suffix if present (e.g., 1.2.3.4:5678)
  if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) {
    ip = ip.split(':')[0];
  }
  return ip;
};

export const isValidIpv4 = (rawIp = '') => IPV4_REGEX.test(normalizeIpv4(rawIp));

export const extractClientIpv4 = (req) => {
  if (!req) return '';
  const candidates = [
    req.headers?.['cf-connecting-ip'],
    req.headers?.['x-real-ip'],
    req.headers?.['x-forwarded-for'],
    req.ip,
    req.socket?.remoteAddress,
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    const raw = Array.isArray(candidate) ? candidate[0] : candidate;
    const normalized = normalizeIpv4(raw);
    if (IPV4_REGEX.test(normalized)) {
      return normalized;
    }
  }
  return normalizeIpv4(candidates.find(Boolean) || '');
};

export const isMerchantIpAllowed = (merchant, req) => {
  if (!merchant?.ipWhitelistEnabled) {
    return { allowed: true, clientIp: extractClientIpv4(req) };
  }
  const clientIp = extractClientIpv4(req);
  const list = Array.isArray(merchant.whitelistedIps) ? merchant.whitelistedIps : [];
  const allowed = Boolean(
    clientIp && list.some((entry) => normalizeIpv4(entry?.ip) === clientIp)
  );
  return { allowed, clientIp };
};
