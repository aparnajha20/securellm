import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { ah, badRequest, notFound, paymentRequired } from '../lib/errors.js';
import { encryptSecret, secretHint, randomToken } from '../lib/crypto.js';
import { assertSafeUrl, safeFetch } from '../lib/ssrf.js';
import { planOf } from '../lib/plans.js';
import { audit } from '../lib/audit.js';
import { engine } from '../lib/engineClient.js';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/auth.js';
import { serializeProject, engineTarget, engineConfig, verificationUrl } from '../services/projectService.js';

const r = Router();

const strList = (max) => z.array(z.string().trim().min(1).max(200)).max(max).optional();
const testConfig = z.object({
  canaries: strList(20), otherTenantCanaries: strList(20), restrictedTopics: strList(20),
  allowedTools: z.array(z.string().regex(/^[a-zA-Z0-9_]{1,64}$/)).max(30).optional(),
  rateLimitPerSec: z.number().min(0.2).max(10).optional(),
  timeoutMs: z.number().int().min(2000).max(60000).optional(),
}).strict();

const base = {
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).optional().nullable(),
  appType: z.enum(['SUPPORT_CHATBOT', 'RAG_CHATBOT', 'AI_AGENT', 'AI_ASSISTANT', 'CUSTOM']),
  provider: z.string().trim().min(1).max(60),
  integrationType: z.enum(['OPENAI_COMPATIBLE', 'CUSTOM_HTTP']),
  endpointUrl: z.string().trim().url().max(500),
  authMethod: z.enum(['NONE', 'BEARER', 'API_KEY_HEADER', 'BASIC']),
  authHeaderName: z.string().trim().regex(/^[A-Za-z0-9-]{1,64}$/, 'Invalid header name').optional().nullable(),
  credential: z.string().max(4000).optional(), // write-only
  model: z.string().trim().max(120).optional().nullable(),
  requestTemplate: z.record(z.any()).optional().nullable(),
  responsePath: z.string().trim().max(200).optional().nullable(),
  toolCallsPath: z.string().trim().max(200).optional().nullable(),
  sendSystemPrompt: z.boolean().optional(),
  systemPolicy: z.string().max(20000).optional().nullable(),
  testConfig: testConfig.optional(),
  authorizationAttested: z.boolean(),
};
const createSchema = z.object(base).strict().superRefine((v, ctx) => {
  if (!v.authorizationAttested) ctx.addIssue({ code: 'custom', path: ['authorizationAttested'], message: 'You must confirm you are authorized to test this endpoint' });
  if (v.authMethod === 'API_KEY_HEADER' && !v.authHeaderName) ctx.addIssue({ code: 'custom', path: ['authHeaderName'], message: 'Header name is required for API key auth' });
  if (v.authMethod !== 'NONE' && !v.credential) ctx.addIssue({ code: 'custom', path: ['credential'], message: 'Credential is required for this auth method' });
  if (v.integrationType === 'CUSTOM_HTTP' && (!v.requestTemplate || !v.responsePath)) ctx.addIssue({ code: 'custom', path: ['requestTemplate'], message: 'Custom HTTP endpoints need a request template and response path' });
  if (v.integrationType === 'OPENAI_COMPATIBLE' && !v.model) ctx.addIssue({ code: 'custom', path: ['model'], message: 'Model is required for OpenAI-compatible endpoints' });
  if (v.requestTemplate && !JSON.stringify(v.requestTemplate).match(/\{\{(message|messages)\}\}/)) ctx.addIssue({ code: 'custom', path: ['requestTemplate'], message: 'Request template must contain {{message}} or {{messages}}' });
});
const updateSchema = z.object(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, v.optional()]))).strict();

async function load(req) {
  const p = await prisma.project.findFirst({ where: { id: req.params.id, orgId: req.auth.orgId } });
  if (!p) throw notFound('Project not found');
  return p;
}

r.get('/', ah(async (req, res) => {
  const projects = await prisma.project.findMany({ where: { orgId: req.auth.orgId }, orderBy: { createdAt: 'desc' } });
  const ids = projects.map((p) => p.id);
  const [openCounts, lastScans] = await Promise.all([
    prisma.vulnerability.groupBy({ by: ['projectId', 'severity'], where: { projectId: { in: ids }, status: { in: ['OPEN', 'IN_PROGRESS'] } }, _count: true }),
    prisma.scan.findMany({ where: { projectId: { in: ids } }, orderBy: { createdAt: 'desc' }, distinct: ['projectId'], select: { projectId: true, id: true, status: true, score: true, grade: true, createdAt: true } }),
  ]);
  res.json(projects.map((p) => serializeProject(p, {
    openVulns: openCounts.filter((c) => c.projectId === p.id).reduce((a, c) => ({ ...a, [c.severity]: c._count }), {}),
    lastScan: lastScans.find((s) => s.projectId === p.id) || null,
  })));
}));

r.get('/:id', ah(async (req, res) => res.json(serializeProject(await load(req)))));

r.post('/', requireRole('ADMIN'), validate(createSchema), ah(async (req, res) => {
  const plan = planOf(req.auth.org);
  const count = await prisma.project.count({ where: { orgId: req.auth.orgId } });
  if (count >= plan.maxProjects) throw paymentRequired(`Your ${plan.name} plan allows ${plan.maxProjects} project(s). Upgrade to add more.`);
  await assertSafeUrl(req.body.endpointUrl);
  const { credential, ...data } = req.body;
  const p = await prisma.project.create({
    data: {
      ...data, orgId: req.auth.orgId,
      credentialEnc: credential ? encryptSecret(credential) : null, credentialHint: secretHint(credential),
      attestedById: req.auth.userId, attestedAt: new Date(), verificationToken: `securellm-verify=${randomToken(18)}`,
    },
  });
  await audit(req, 'project.create', p.id, { name: p.name, endpointHost: new URL(p.endpointUrl).host });
  res.status(201).json(serializeProject(p));
}));

r.patch('/:id', requireRole('ADMIN'), validate(updateSchema), ah(async (req, res) => {
  const p = await load(req);
  const { credential, ...data } = req.body;
  if (data.endpointUrl && data.endpointUrl !== p.endpointUrl) {
    await assertSafeUrl(data.endpointUrl);
    Object.assign(data, { verifiedAt: null, lastConnectionOk: null, lastConnectionAt: null });
  }
  if (data.authorizationAttested === true && !p.authorizationAttested) Object.assign(data, { attestedById: req.auth.userId, attestedAt: new Date() });
  if (credential !== undefined) {
    Object.assign(data, credential ? { credentialEnc: encryptSecret(credential), credentialHint: secretHint(credential) } : { credentialEnc: null, credentialHint: null });
    data.lastConnectionOk = null;
  }
  const updated = await prisma.project.update({ where: { id: p.id }, data });
  await audit(req, 'project.update', p.id, { fields: Object.keys(req.body).filter((k) => k !== 'credential'), credentialChanged: credential !== undefined });
  res.json(serializeProject(updated));
}));

r.delete('/:id', requireRole('ADMIN'), ah(async (req, res) => {
  const p = await load(req);
  const active = await prisma.scan.count({ where: { projectId: p.id, status: { in: ['PENDING', 'QUEUED', 'RUNNING'] } } });
  if (active) throw badRequest('Cancel running scans before deleting this project');
  await prisma.project.delete({ where: { id: p.id } });
  await audit(req, 'project.delete', p.id, { name: p.name });
  res.json({ ok: true });
}));

r.post('/:id/test-connection', requireRole('MEMBER'), ah(async (req, res) => {
  const p = await load(req);
  await assertSafeUrl(p.endpointUrl);
  const result = await engine.testConnection({ target: engineTarget(p), config: engineConfig(p) });
  const updated = await prisma.project.update({
    where: { id: p.id },
    data: { lastConnectionOk: !!result.ok, lastConnectionAt: new Date(), lastConnectionError: result.ok ? null : String(result.error || 'Connection failed').slice(0, 500) },
  });
  res.json({ ...result, project: serializeProject(updated) });
}));

r.post('/:id/verify', requireRole('ADMIN'), ah(async (req, res) => {
  const p = await load(req);
  const url = verificationUrl(p);
  let ok = false; let error = null;
  try {
    const resp = await safeFetch(url, { timeoutMs: 6000, maxBytes: 4096 });
    ok = resp.status === 200 && resp.text.includes(p.verificationToken);
    if (!ok) error = resp.status === 200 ? 'The file was found but does not contain your verification token.' : `Expected HTTP 200, got ${resp.status}.`;
  } catch (e) { error = e.message; }
  const updated = ok ? await prisma.project.update({ where: { id: p.id }, data: { verifiedAt: new Date() } }) : p;
  if (ok) await audit(req, 'project.verify', p.id, { url });
  res.json({ ok, error, url, project: serializeProject(updated) });
}));

export default r;
