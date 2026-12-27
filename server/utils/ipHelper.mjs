export const IPV4_REGEX =
  /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

export const normalizeIp = (rawIp = '') => {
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

export const normalizeIpv4 = normalizeIp;

export const isValidIpv4 = (rawIp = '') => IPV4_REGEX.test(normalizeIp(rawIp));

/**
 * Resolves the true caller IP safely behind Cloudflare / Nginx reverse proxies.
 * Authoritative proxy headers (CF-Connecting-IP, True-Client-IP, X-Forwarded-For) are
 * never bypassed to proxy socket/X-Real-IP when the caller connected over IPv6.
 */
export const inspectClientIp = (req) => {
  if (!req) return { ipv4: '', rawIp: '', isIpv6: false, viaCloudflare: false };

  const viaCloudflare = Boolean(req.headers?.['cf-connecting-ip'] || req.headers?.['cf-ray']);
  const authoritativeHeaders = [
    req.headers?.['cf-connecting-ip'],
    req.headers?.['true-client-ip'],
    req.headers?.['x-forwarded-for'],
  ];

  for (const headerVal of authoritativeHeaders) {
    if (!headerVal) continue;
    const raw = normalizeIp(Array.isArray(headerVal) ? headerVal[0] : headerVal);
    if (!raw) continue;
    if (IPV4_REGEX.test(raw)) {
      return { ipv4: raw, rawIp: raw, isIpv6: false, viaCloudflare };
    }
    // Caller arrived via IPv6 through Cloudflare/proxy: do NOT fall back to proxy's IPv4
    return { ipv4: '', rawIp: raw, isIpv6: raw.includes(':'), viaCloudflare };
  }

  const directCandidates = [
    req.headers?.['x-real-ip'],
    req.ip,
    req.socket?.remoteAddress,
  ];

  for (const candidate of directCandidates) {
    if (!candidate) continue;
    const raw = normalizeIp(Array.isArray(candidate) ? candidate[0] : candidate);
    if (!raw) continue;
    if (IPV4_REGEX.test(raw)) {
      return { ipv4: raw, rawIp: raw, isIpv6: false, viaCloudflare };
    }
    return { ipv4: '', rawIp: raw, isIpv6: raw.includes(':'), viaCloudflare };
  }

  return { ipv4: '', rawIp: '', isIpv6: false, viaCloudflare };
};

export const extractClientIpv4 = (req) => inspectClientIp(req).ipv4;

export const isMerchantIpAllowed = (merchant, req) => {
  const ipInfo = inspectClientIp(req);
  if (!merchant?.ipWhitelistEnabled) {
    return { allowed: true, clientIp: ipInfo.ipv4 || ipInfo.rawIp, ...ipInfo };
  }
  const list = Array.isArray(merchant.whitelistedIps) ? merchant.whitelistedIps : [];
  const allowed = Boolean(
    ipInfo.ipv4 && list.some((entry) => normalizeIp(entry?.ip) === ipInfo.ipv4)
  );
  return { allowed, clientIp: ipInfo.ipv4 || ipInfo.rawIp, ...ipInfo };
};

export const buildIpDeniedMessage = (ipCheck) => {
  if (ipCheck?.isIpv6) {
    return `Access denied: Request arrived from IPv6 (${ipCheck.rawIp}). Send API requests over IPv4 (e.g. curl -4 or Node family: 4) using your whitelisted IPv4.`;
  }
  return `Access denied: Request IP (${ipCheck?.clientIp || 'unknown'}) is not whitelisted`;
};
