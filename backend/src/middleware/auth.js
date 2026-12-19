import { prisma } from '../db.js';
import { sha256, safeEqual } from '../lib/crypto.js';
import { config } from '../config.js';
import { unauthorized, forbidden } from '../lib/errors.js';

export const SESSION_COOKIE = 'sllm_session';

export const ROLE_RANK = { MEMBER: 1, ADMIN: 2, OWNER: 3, INDIVIDUAL: 3 };

/** Cookie-based session authentication. Session tokens are opaque and stored only as SHA-256 hashes. */
export async function requireAuth(req, _res, next) {
  try {
    const token = req.cookies?.[SESSION_COOKIE];
    if (!token) throw unauthorized();
    const session = await prisma.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
    if (!session || session.revokedAt || session.expiresAt < new Date()) throw unauthorized('Session expired, please sign in again');
    const membership = await prisma.membership.findUnique({
      where: { userId_orgId: { userId: session.userId, orgId: session.orgId } },
      include: { org: true },
    });
    if (!membership) throw unauthorized('You no longer have access to this organization');
    req.auth = {
      kind: 'session', sessionId: session.id, userId: session.userId, orgId: session.orgId,
      role: membership.role, user: session.user, org: membership.org,
    };
    next();
  } catch (e) { next(e); }
}

/** API-token authentication for CI/CD (Authorization: Bearer sllm_...). */
export async function requireApiToken(req, _res, next) {
  try {
    const h = req.get('authorization') || '';
    const m = h.match(/^Bearer\s+(sllm_[A-Za-z0-9_-]+)$/);
    if (!m) throw unauthorized('Missing API token');
    const tok = await prisma.apiToken.findUnique({ where: { tokenHash: sha256(m[1]) }, include: { org: true } });
    if (!tok || tok.revokedAt) throw unauthorized('Invalid API token');
    prisma.apiToken.update({ where: { id: tok.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
    req.auth = { kind: 'token', tokenId: tok.id, userId: null, orgId: tok.orgId, role: 'MEMBER', org: tok.org };
    next();
  } catch (e) { next(e); }
}

export const requireRole = (minRole) => (req, _res, next) => {
  if ((ROLE_RANK[req.auth?.role] || 0) < ROLE_RANK[minRole]) return next(forbidden(`Requires ${minRole.toLowerCase()} role or higher`));
  next();
};

/** Billing and ownership actions: organization owner or individual account holder only. */
export const requireOwner = (req, _res, next) => {
  if (!['OWNER', 'INDIVIDUAL'].includes(req.auth?.role)) return next(forbidden('Only the account owner can do this'));
  next();
};

/**
 * CSRF defence for cookie-authenticated, state-changing requests:
 * cookies are SameSite=Strict and we additionally require a custom header,
 * which browsers will not send cross-origin without a CORS preflight we do not allow.
 */
export function csrfGuard(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('x-requested-with') !== 'SecureLLM') return next(forbidden('Missing CSRF header'));
  next();
}

export function requireInternal(req, _res, next) {
  const s = req.get('x-internal-secret') || '';
  if (!safeEqual(s, config.internalSecret)) return next(unauthorized('Invalid internal secret'));
  next();
}
