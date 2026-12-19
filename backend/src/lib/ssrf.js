import dns from 'node:dns/promises';
import net from 'node:net';
import ipaddr from 'ipaddr.js';
import { config } from '../config.js';
import { badRequest } from './errors.js';

const BLOCKED_HOSTNAMES = new Set(['localhost', 'metadata.google.internal', 'metadata', 'instance-data', 'kubernetes.default']);
const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.lan', '.home.arpa', '.svc', '.cluster.local'];
// ipaddr.js range names that are never allowed as scan targets.
const BLOCKED_RANGES = new Set([
  'unspecified', 'broadcast', 'multicast', 'linkLocal', 'loopback', 'private', 'reserved', 'carrierGradeNat',
  'uniqueLocal', 'ipv4Mapped', 'rfc6145', 'rfc6052', '6to4', 'teredo', 'benchmarking', 'amt', 'as112', 'deprecated', 'orchid2',
  'droneRemoteIdProtocolEntityTags',
]);

export function isBlockedIp(ip) {
  let addr;
  try { addr = ipaddr.parse(ip); } catch { return true; }
  if (addr.kind() === 'ipv6' && addr.isIPv4MappedAddress()) addr = addr.toIPv4Address();
  const range = addr.range();
  if (BLOCKED_RANGES.has(range)) return true;
  // Explicit cloud metadata endpoints (covered by linkLocal, kept explicit for clarity).
  if (['169.254.169.254', '169.254.170.2', '100.100.100.200', 'fd00:ec2::254'].includes(addr.toString())) return true;
  return range !== 'unicast';
}

function hostAllowedForDev(host) {
  return config.ssrfAllowHosts.includes(host.toLowerCase());
}

/**
 * Validate that a URL is a safe, public scan target.
 * Resolves DNS and rejects any address in loopback/private/link-local/metadata ranges.
 * Returns the parsed URL.
 */
export async function assertSafeUrl(raw, { allowHttp = false } = {}) {
  let url;
  try { url = new URL(raw); } catch { throw badRequest('Endpoint must be a valid URL'); }
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const devAllowed = hostAllowedForDev(host);

  if (url.username || url.password) throw badRequest('Credentials must not be embedded in the URL. Use the authentication settings instead.');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && (allowHttp || devAllowed))) {
    throw badRequest('Only https:// endpoints can be scanned.');
  }
  if (devAllowed) return url;

  if (BLOCKED_HOSTNAMES.has(host) || BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) {
    throw badRequest('This host is not allowed: internal hostnames cannot be scanned.');
  }
  const port = url.port ? Number(url.port) : url.protocol === 'https:' ? 443 : 80;
  if ([22, 23, 25, 110, 143, 3306, 5432, 6379, 9200, 11211, 27017, 2375, 2379, 10250].includes(port)) {
    throw badRequest(`Port ${port} is not allowed for scan targets.`);
  }

  let addrs;
  if (net.isIP(host)) addrs = [host];
  else {
    try { addrs = (await dns.lookup(host, { all: true, verbatim: true })).map((a) => a.address); }
    catch { throw badRequest(`Could not resolve ${host}.`); }
  }
  if (!addrs.length || addrs.some(isBlockedIp)) {
    throw badRequest('This endpoint resolves to a private, loopback or metadata address and cannot be scanned.');
  }
  return url;
}

/** Fetch with SSRF protection: validated URL, no redirects, timeout and response size cap. */
export async function safeFetch(raw, { method = 'GET', headers = {}, body, timeoutMs = 8000, maxBytes = 64 * 1024 } = {}) {
  const url = await assertSafeUrl(raw);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method, headers, body, redirect: 'manual', signal: ctrl.signal });
    if (res.status >= 300 && res.status < 400) throw badRequest('The endpoint responded with a redirect. Redirects are not followed for security reasons.');
    const reader = res.body?.getReader();
    const chunks = [];
    let size = 0;
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > maxBytes) { ctrl.abort(); break; }
        chunks.push(value);
      }
    }
    return { status: res.status, text: Buffer.concat(chunks).toString('utf8') };
  } finally {
    clearTimeout(t);
  }
}
