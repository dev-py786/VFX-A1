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
  const cleanIp = ip.trim().toLowerCase().split('%')[0];

  if (net.isIPv4(cleanIp)) {
    const parts = cleanIp.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b, c] = parts;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
    if (a === 192 && b === 88 && c === 99) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 198 && b === 51 && c === 100) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    return false;
  }

  if (net.isIPv6(cleanIp)) {
    const mapped = cleanIp.match(/^::ffff:(\\d+\\.\\d+\\.\\d+\\.\\d+)$/);
    if (mapped) return isPrivateOrBlockedIp(mapped[1]);
    const mappedHex = cleanIp.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const hi = Number.parseInt(mappedHex[1], 16);
      const lo = Number.parseInt(mappedHex[2], 16);
      return isPrivateOrBlockedIp(`${hi >>> 8}.${hi & 255}.${lo >>> 8}.${lo & 255}`);
    }
    if (cleanIp === '::' || cleanIp === '::1' || cleanIp.startsWith('::')) return true;
    if (/^fe[89ab]/.test(cleanIp) || cleanIp.startsWith('fc') || cleanIp.startsWith('fd') || cleanIp.startsWith('ff')) return true;
    if (!/^[23]/.test(cleanIp)) return true; // only 2000::/3 global unicast
    if (/^2001:db8(?::|$)/.test(cleanIp)) return true; // documentation range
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

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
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
