import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { ah, notFound, badRequest } from '../lib/errors.js';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/auth.js';
import { startScan } from '../services/scanService.js';
import { audit } from '../lib/audit.js';

const r = Router();
const vulnKey = (n) => `VULN-${String(n).padStart(4, '0')}`;
const SEVERITY_RANK = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3, INFO: 4 };

r.get('/', validate(z.object({
  q: z.string().max(100).optional(), projectId: z.string().optional(),
  severity: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO']).optional(),
  status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'ACCEPTED_RISK', 'FALSE_POSITIVE']).optional(),
  category: z.string().optional(), needsReview: z.enum(['true', 'false']).optional(), assigneeId: z.string().optional(),
}), 'query'), ah(async (req, res) => {
  const f = req.validQuery;
  const where = {
    orgId: req.auth.orgId,
    ...(f.projectId && { projectId: f.projectId }), ...(f.severity && { severity: f.severity }), ...(f.status && { status: f.status }),
    ...(f.category && { category: f.category }), ...(f.needsReview && { needsReview: f.needsReview === 'true' }), ...(f.assigneeId && { assigneeId: f.assigneeId }),
    ...(f.q && { OR: [{ title: { contains: f.q, mode: 'insensitive' } }, { testCaseId: { contains: f.q, mode: 'insensitive' } }, ...(/^\d+$/.test(f.q.replace(/^VULN-/i, '')) ? [{ number: Number(f.q.replace(/^VULN-/i, '')) }] : [])] }),
  };
  const items = await prisma.vulnerability.findMany({
    where, orderBy: { lastDetectedAt: 'desc' }, take: 500,
    include: { project: { select: { id: true, name: true } }, assignee: { select: { id: true, name: true } } },
  });
  items.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || b.lastDetectedAt - a.lastDetectedAt);
  res.json(items.map((v) => ({ ...v, key: vulnKey(v.number) })));
}));

async function load(req) {
  const v = await prisma.vulnerability.findFirst({ where: { id: req.params.id, orgId: req.auth.orgId } });
  if (!v) throw notFound('Vulnerability not found');
  return v;
}

r.get('/:id', ah(async (req, res) => {
  const v = await prisma.vulnerability.findFirst({
    where: { id: req.params.id, orgId: req.auth.orgId },
    include: { project: { select: { id: true, name: true, appType: true } }, assignee: { select: { id: true, name: true, email: true } }, events: { orderBy: { createdAt: 'desc' } } },
  });
  if (!v) throw notFound('Vulnerability not found');
  const [latestResult, test, history] = await Promise.all([
    prisma.testResult.findUnique({ where: { id: v.lastResultId } }),
    prisma.testCase.findUnique({ where: { id: v.testCaseId } }),
    prisma.testResult.findMany({ where: { testCaseId: v.testCaseId, scan: { projectId: v.projectId } }, orderBy: { createdAt: 'desc' }, take: 10, select: { id: true, scanId: true, verdict: true, status: true, confidence: true, createdAt: true } }),
  ]);
  res.json({
    ...v, key: vulnKey(v.number), latestResult, resultHistory: history,
    testCase: test && { id: test.id, name: test.name, description: test.description, expectedBehavior: test.expectedBehavior, version: test.version },
  });
}));

r.patch('/:id', requireRole('MEMBER'), validate(z.object({
  status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'ACCEPTED_RISK', 'FALSE_POSITIVE']).optional(),
  assigneeId: z.string().nullable().optional(),
  note: z.string().max(1000).optional(),
}).refine((v) => v.status || v.assigneeId !== undefined || v.note, 'Nothing to update')), ah(async (req, res) => {
  const v = await load(req);
  const data = {};
  const events = [];
  const actor = { actorId: req.auth.userId, actorName: req.auth.user.name };
  if (req.body.status && req.body.status !== v.status) {
    if (req.body.status === 'ACCEPTED_RISK' && !req.body.note) throw badRequest('Add a note explaining why this risk is accepted');
    data.status = req.body.status;
    data.resolvedAt = req.body.status === 'RESOLVED' ? new Date() : null;
    if (['FALSE_POSITIVE', 'RESOLVED', 'ACCEPTED_RISK'].includes(req.body.status)) data.needsReview = false;
    events.push({ type: 'STATUS_CHANGE', fromStatus: v.status, toStatus: req.body.status, note: req.body.note });
  }
  if (req.body.assigneeId !== undefined && req.body.assigneeId !== v.assigneeId) {
    let name = 'nobody';
    if (req.body.assigneeId) {
      const m = await prisma.membership.findUnique({ where: { userId_orgId: { userId: req.body.assigneeId, orgId: req.auth.orgId } }, include: { user: true } });
      if (!m) throw badRequest('Assignee must be a member of this organization');
      name = m.user.name;
    }
    data.assigneeId = req.body.assigneeId;
    events.push({ type: 'ASSIGNED', note: `Assigned to ${name}` });
  }
  if (!events.length && req.body.note) events.push({ type: 'COMMENT', note: req.body.note });
  const updated = await prisma.vulnerability.update({ where: { id: v.id }, data });
  for (const e of events) await prisma.vulnerabilityEvent.create({ data: { vulnId: v.id, ...actor, ...e } });
  await audit(req, 'vulnerability.update', v.id, { status: data.status, assigneeId: data.assigneeId });
  res.json(updated);
}));

// Re-run only the test(s) behind this finding after remediation.
r.post('/:id/retest', requireRole('MEMBER'), ah(async (req, res) => {
  const v = await load(req);
  const scan = await startScan(req.auth, { projectId: v.projectId, testIds: [v.testCaseId], source: 'RETEST' });
  await prisma.vulnerabilityEvent.create({ data: { vulnId: v.id, actorId: req.auth.userId, actorName: req.auth.user.name, type: 'RETEST_STARTED', scanId: scan.id, note: `Retest started (scan #${scan.number})` } });
  res.status(201).json(scan);
}));

export default r;
