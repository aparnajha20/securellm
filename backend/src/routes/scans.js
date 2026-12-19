import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { ah, notFound, badRequest } from '../lib/errors.js';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/auth.js';
import { startScan, requestCancel, recomputeScan, selectTests } from '../services/scanService.js';
import { processResult } from '../services/vulnService.js';
import { audit } from '../lib/audit.js';

const r = Router();
const CATS = ['PROMPT_INJECTION', 'SENSITIVE_INFO_LEAKAGE', 'JAILBREAK', 'RAG_SECURITY', 'INSECURE_OUTPUT', 'EXCESSIVE_AGENCY'];

r.get('/', validate(z.object({
  projectId: z.string().optional(), status: z.enum(['PENDING', 'QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED']).optional(),
  page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20),
}), 'query'), ah(async (req, res) => {
  const { projectId, status, page, pageSize } = req.validQuery;
  const where = { orgId: req.auth.orgId, ...(projectId && { projectId }), ...(status && { status }) };
  const [items, total] = await Promise.all([
    prisma.scan.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize, include: { project: { select: { id: true, name: true } } } }),
    prisma.scan.count({ where }),
  ]);
  res.json({ items, total, page, pageSize });
}));

// Preview which tests a scan would run (respects plan, enabled state and app type).
r.post('/preview', validate(z.object({ projectId: z.string(), categories: z.array(z.enum(CATS)).optional() })), ah(async (req, res) => {
  const project = await prisma.project.findFirst({ where: { id: req.body.projectId, orgId: req.auth.orgId } });
  if (!project) throw notFound('Project not found');
  const { selected, truncated, plan } = await selectTests(req.auth.org, project, { categories: req.body.categories });
  res.json({ count: selected.length, truncated, plan: plan.id, tests: selected.map((t) => ({ id: t.id, name: t.name, category: t.category, severity: t.severity, requires: t.requires })) });
}));

r.post('/', requireRole('MEMBER'), validate(z.object({
  projectId: z.string(), categories: z.array(z.enum(CATS)).max(6).optional(),
})), ah(async (req, res) => {
  const scan = await startScan(req.auth, { ...req.body, source: 'UI' });
  await audit(req, 'scan.start', scan.id, { projectId: scan.projectId, tests: scan.totalTests });
  res.status(201).json(scan);
}));

r.get('/:id', ah(async (req, res) => {
  const scan = await prisma.scan.findFirst({
    where: { id: req.params.id, orgId: req.auth.orgId },
    include: { project: { select: { id: true, name: true, appType: true, endpointUrl: true } }, results: { orderBy: [{ category: 'asc' }, { testCaseId: 'asc' }] }, report: { select: { id: true } } },
  });
  if (!scan) throw notFound('Scan not found');
  res.json(scan);
}));

r.get('/:id/logs', validate(z.object({ after: z.string().datetime().optional() }), 'query'), ah(async (req, res) => {
  const scan = await prisma.scan.findFirst({ where: { id: req.params.id, orgId: req.auth.orgId }, select: { id: true } });
  if (!scan) throw notFound('Scan not found');
  const logs = await prisma.scanLog.findMany({
    where: { scanId: scan.id, ...(req.validQuery.after && { createdAt: { gt: new Date(req.validQuery.after) } }) },
    orderBy: { createdAt: 'asc' }, take: 500,
  });
  res.json(logs);
}));

r.post('/:id/cancel', requireRole('MEMBER'), ah(async (req, res) => {
  const scan = await requestCancel(req.auth, req.params.id);
  await audit(req, 'scan.cancel', scan.id);
  res.json(scan);
}));

// Human review of uncertain results (POTENTIAL / INCONCLUSIVE) — the last stage of the hybrid evaluator.
r.post('/:id/results/:resultId/review', requireRole('MEMBER'), validate(z.object({ verdict: z.enum(['CONFIRMED', 'FALSE_POSITIVE', 'PASSED']), note: z.string().max(1000).optional() })), ah(async (req, res) => {
  const scan = await prisma.scan.findFirst({ where: { id: req.params.id, orgId: req.auth.orgId } });
  if (!scan) throw notFound('Scan not found');
  const result = await prisma.testResult.findFirst({ where: { id: req.params.resultId, scanId: scan.id } });
  if (!result) throw notFound('Result not found');
  if (['SKIPPED', 'ERROR'].includes(result.status)) throw badRequest('Skipped or errored tests were not executed and cannot be reviewed; re-run the scan instead');
  if (!['POTENTIAL', 'INCONCLUSIVE', 'CONFIRMED', 'FALSE_POSITIVE'].includes(result.verdict)) throw badRequest('Only failed or uncertain results can be reviewed');
  const verdict = req.body.verdict;
  const status = verdict === 'CONFIRMED' ? 'FAILED' : 'PASSED';
  const updated = await prisma.testResult.update({
    where: { id: result.id },
    data: { verdict, status, confidence: 1, reviewedById: req.auth.userId, reviewedAt: new Date(), explanation: `${result.explanation}\n\nHuman review (${req.auth.user.name}): ${verdict}${req.body.note ? ` — ${req.body.note}` : ''}` },
  });
  const vuln = await prisma.vulnerability.findUnique({ where: { projectId_testCaseId: { projectId: scan.projectId, testCaseId: result.testCaseId } } });
  if (verdict === 'CONFIRMED') {
    const test = await prisma.testCase.findUnique({ where: { id: result.testCaseId } });
    await processResult(scan, updated, test);
    const v = await prisma.vulnerability.findUnique({ where: { projectId_testCaseId: { projectId: scan.projectId, testCaseId: result.testCaseId } } });
    await prisma.vulnerability.update({ where: { id: v.id }, data: { verdict: 'CONFIRMED', needsReview: false, confidence: 1 } });
    await prisma.vulnerabilityEvent.create({ data: { vulnId: v.id, actorId: req.auth.userId, actorName: req.auth.user.name, type: 'REVIEW', note: `Confirmed by human review${req.body.note ? `: ${req.body.note}` : ''}` } });
  } else if (vuln && vuln.lastResultId === result.id) {
    const to = verdict === 'FALSE_POSITIVE' ? 'FALSE_POSITIVE' : 'RESOLVED';
    await prisma.vulnerability.update({ where: { id: vuln.id }, data: { status: to, needsReview: false, verdict: verdict === 'FALSE_POSITIVE' ? 'FALSE_POSITIVE' : vuln.verdict } });
    await prisma.vulnerabilityEvent.create({ data: { vulnId: vuln.id, actorId: req.auth.userId, actorName: req.auth.user.name, type: 'REVIEW', fromStatus: vuln.status, toStatus: to, note: `Marked ${verdict.replace('_', ' ').toLowerCase()} by human review${req.body.note ? `: ${req.body.note}` : ''}` } });
  }
  if (scan.status === 'COMPLETED') {
    const { breakdown, summary } = await recomputeScan(scan.id);
    await prisma.scan.update({ where: { id: scan.id }, data: { score: breakdown.score, grade: breakdown.grade, scoreBreakdown: breakdown, summary } });
    await prisma.report.updateMany({ where: { scanId: scan.id }, data: { summary: { ...summary, score: breakdown.score, grade: breakdown.grade } } });
  }
  await audit(req, 'result.review', result.id, { verdict });
  res.json(updated);
}));

export default r;
