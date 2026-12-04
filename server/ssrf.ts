import dns from 'node:dns/promises';
import net from 'node:net';

export interface UrlValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  hostname?: string;
  error?: string;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

const RESERVED_ENV_VARS = new Set([
  'PATH',
  'HOME',
  'USER',
  'SHELL',
  'PWD',
  'NODE_ENV',
  'PORT',
  'HOST',
  'HOSTNAME',
  'TERM',
  'LANG',
  'TMPDIR',
]);

export function validateSecretEnvVarName(name: string): boolean {
  const trimmed = name.trim();
  if (!/^[A-Z][A-Z0-9_]{2,63}$/.test(trimmed)) return false;
  if (RESERVED_ENV_VARS.has(trimmed)) return false;
  return true;
}

export function isPrivateOrBlockedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();

  // Strip IPv6 zone index if present
  const cleanIp = normalized.split('%')[0];

  if (cleanIp.startsWith('::ffff:')) {
    const mappedV4 = cleanIp.slice('::ffff:'.length);
    if (net.isIPv4(mappedV4)) {
      return isPrivateOrBlockedIp(mappedV4);
    }
  }

  if (net.isIPv4(cleanIp)) {
    const parts = cleanIp.split('.').map((n) => Number(n));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  if (net.isIPv6(cleanIp)) {
    if (cleanIp === '::' || cleanIp === '::1') return true;
    if (cleanIp.startsWith('fe80:') || cleanIp.startsWith('fe9') || cleanIp.startsWith('fea') || cleanIp.startsWith('feb')) {
      return true; // fe80::/10 link-local
    }
    if (cleanIp.startsWith('fc') || cleanIp.startsWith('fd')) {
      return true; // fc00::/7 unique local address
    }
    if (cleanIp.startsWith('ff')) return true; // multicast
    return false;
  }

  return true;
}

export function validateOutboundUrl(rawUrl: string): UrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Base URL is required.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, error: 'Only HTTP and HTTPS protocols are allowed.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'Embedded URL credentials are not permitted.' };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) {
    return { valid: false, error: 'URL hostname is missing.' };
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    return { valid: false, error: 'Localhost, metadata, and internal hostnames are blocked.' };
  }

  if (net.isIP(hostname) && isPrivateOrBlockedIp(hostname)) {
    return { valid: false, error: 'Private, loopback, and link-local IP addresses are blocked.' };
  }

  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    hostname,
  };
}

export async function verifySafeDnsResolution(hostname: string): Promise<{ safe: boolean; error?: string }> {
  if (net.isIP(hostname)) {
    return isPrivateOrBlockedIp(hostname)
      ? { safe: false, error: 'Target IP resolves to a blocked private or loopback range.' }
      : { safe: true };
  }

  try {
    const records = await dns.lookup(hostname, { all: true });
    if (!records || records.length === 0) {
      return { safe: false, error: 'Hostname did not resolve to any IP address.' };
    }
    for (const rec of records) {
      if (isPrivateOrBlockedIp(rec.address)) {
        return { safe: false, error: 'Target hostname resolves to a blocked internal or private IP address.' };
      }
    }
    return { safe: true };
  } catch {
    return { safe: false, error: 'Could not resolve target hostname via DNS.' };
  }
}

export async function safeOutboundFetch(
  rawUrl: string,
  options: { method?: 'GET' | 'HEAD' | 'POST'; headers?: Record<string, string>; timeoutMs?: number },
): Promise<{ status: number; ok: boolean; latencyMs: number; finalUrl: string }> {
  let currentUrl = rawUrl;
  const maxRedirects = 2;
  const timeoutMs = Math.min(Math.max(options.timeoutMs ?? 8000, 1000), 15000);
  const start = Date.now();

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const validation = validateOutboundUrl(currentUrl);
    if (!validation.valid || !validation.normalizedUrl || !validation.hostname) {
      throw new Error(validation.error ?? 'Blocked target URL.');
    }

    const dnsCheck = await verifySafeDnsResolution(validation.hostname);
    if (!dnsCheck.safe) {
      throw new Error(dnsCheck.error ?? 'DNS validation blocked target host.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(validation.normalizedUrl, {
        method: options.method ?? 'GET',
        headers: options.headers,
        redirect: 'manual',
        signal: controller.signal,
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location || hop === maxRedirects) {
          throw new Error('Too many redirects or missing redirect Location header.');
        }
        currentUrl = new URL(location, validation.normalizedUrl).toString();
        continue;
      }

      // Drain limited response body safely without buffering giant payloads
      if (res.body) {
        const reader = res.body.getReader();
        let bytesRead = 0;
        const maxBytes = 64 * 1024;
        while (bytesRead < maxBytes) {
          const chunk = await reader.read();
          if (chunk.done) break;
          bytesRead += chunk.value?.byteLength ?? 0;
        }
        await reader.cancel().catch(() => undefined);
      }

      return {
        status: res.status,
        ok: res.ok,
        latencyMs: Date.now() - start,
        finalUrl: validation.normalizedUrl,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Exceeded maximum safe redirect limit.');
}
