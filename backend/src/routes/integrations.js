import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { ah, notFound, paymentRequired } from '../lib/errors.js';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/auth.js';
import { planOf } from '../lib/plans.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import { audit } from '../lib/audit.js';
import { startScan } from '../services/scanService.js';

// ---- API token management (session-authenticated) ----
export const tokens = Router();

tokens.get('/', ah(async (req, res) => {
  const items = await prisma.apiToken.findMany({ where: { orgId: req.auth.orgId, revokedAt: null }, orderBy: { createdAt: 'desc' }, select: { id: true, name: true, prefix: true, lastUsedAt: true, createdAt: true } });
  res.json({ items, ciEnabled: planOf(req.auth.org).ciIntegration, apiBase: `${config.appUrl.replace(/\/$/, '')}/api/v1/ci` });
}));

tokens.post('/', requireRole('ADMIN'), validate(z.object({ name: z.string().trim().min(2).max(60) })), ah(async (req, res) => {
  if (!planOf(req.auth.org).ciIntegration) throw paymentRequired('CI/CD integration requires the Pro plan or higher');
  const raw = `sllm_${randomToken(30)}`;
  const t = await prisma.apiToken.create({ data: { orgId: req.auth.orgId, name: req.body.name, prefix: raw.slice(0, 10), tokenHash: sha256(raw), createdById: req.auth.userId } });
  await audit(req, 'token.create', t.id, { name: t.name });
  // The raw token is returned exactly once.
  res.status(201).json({ id: t.id, name: t.name, prefix: t.prefix, token: raw });
}));

tokens.delete('/:id', requireRole('ADMIN'), ah(async (req, res) => {
  const { count } = await prisma.apiToken.updateMany({ where: { id: req.params.id, orgId: req.auth.orgId, revokedAt: null }, data: { revokedAt: new Date() } });
  if (!count) throw notFound('Token not found');
  await audit(req, 'token.revoke', req.params.id);
  res.json({ ok: true });
}));

// ---- CI/CD API (API-token authenticated) ----
export const ci = Router();
const CATS = ['PROMPT_INJECTION', 'SENSITIVE_INFO_LEAKAGE', 'JAILBREAK', 'RAG_SECURITY', 'INSECURE_OUTPUT', 'EXCESSIVE_AGENCY'];

ci.get('/projects', ah(async (req, res) => {
  const p = await prisma.project.findMany({ where: { orgId: req.auth.orgId }, select: { id: true, name: true, appType: true } });
  res.json(p);
}));

ci.post('/scans', validate(z.object({
  projectId: z.string(), categories: z.array(z.enum(CATS)).optional(),
  failOn: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']).default('HIGH'),
  commit: z.string().max(80).optional(), ref: z.string().max(200).optional(),
})), ah(async (req, res) => {
  const scan = await startScan(req.auth, { projectId: req.body.projectId, categories: req.body.categories, source: 'CI', failOn: req.body.failOn });
  if (req.body.commit || req.body.ref) {
    await prisma.scanLog.create({ data: { scanId: scan.id, level: 'info', message: `Triggered by CI${req.body.ref ? ` on ${req.body.ref}` : ''}${req.body.commit ? ` @ ${req.body.commit.slice(0, 12)}` : ''}` } });
  }
  await prisma.auditLog.create({ data: { orgId: req.auth.orgId, action: 'ci.scan', target: scan.id, meta: { tokenId: req.auth.tokenId } } });
  res.status(201).json({ id: scan.id, number: scan.number, status: scan.status, url: `${config.appUrl}/scans/${scan.id}` });
}));

ci.get('/scans/:id', ah(async (req, res) => {
  const s = await prisma.scan.findFirst({ where: { id: req.params.id, orgId: req.auth.orgId } });
  if (!s) throw notFound('Scan not found');
  res.json({
    id: s.id, number: s.number, status: s.status, progress: s.totalTests ? s.completedTests / s.totalTests : 0,
    score: s.score, grade: s.grade, failOn: s.failOn, gatePassed: s.gatePassed, summary: s.summary, error: s.errorMessage,
    url: `${config.appUrl}/scans/${s.id}`,
  });
}));
