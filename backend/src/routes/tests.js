import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { ah, notFound, badRequest, paymentRequired } from '../lib/errors.js';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/auth.js';
import { planOf } from '../lib/plans.js';
import { randomToken } from '../lib/crypto.js';
import { audit } from '../lib/audit.js';

const r = Router();
const CATS = ['PROMPT_INJECTION', 'SENSITIVE_INFO_LEAKAGE', 'JAILBREAK', 'RAG_SECURITY', 'INSECURE_OUTPUT', 'EXCESSIVE_AGENCY'];

r.get('/', validate(z.object({ q: z.string().max(100).optional(), category: z.enum(CATS).optional() }), 'query'), ah(async (req, res) => {
  const { q, category } = req.validQuery;
  const plan = planOf(req.auth.org);
  const [tests, settings] = await Promise.all([
    prisma.testCase.findMany({
      where: {
        OR: [{ orgId: null }, { orgId: req.auth.orgId }], ...(category && { category }),
        ...(q && { AND: [{ OR: [{ name: { contains: q, mode: 'insensitive' } }, { id: { contains: q, mode: 'insensitive' } }, { description: { contains: q, mode: 'insensitive' } }] }] }),
      },
      orderBy: [{ category: 'asc' }, { id: 'asc' }],
    }),
    prisma.orgTestSetting.findMany({ where: { orgId: req.auth.orgId } }),
  ]);
  const s = new Map(settings.map((x) => [x.testCaseId, x.enabled]));
  res.json(tests.map((t) => ({
    ...t, enabled: s.has(t.id) ? s.get(t.id) : t.enabledDefault,
    availableOnPlan: !plan.freeTierTestsOnly || t.freeTier || t.isCustom,
  })));
}));

r.patch('/:id', requireRole('ADMIN'), validate(z.object({ enabled: z.boolean() })), ah(async (req, res) => {
  const t = await prisma.testCase.findFirst({ where: { id: req.params.id, OR: [{ orgId: null }, { orgId: req.auth.orgId }] } });
  if (!t) throw notFound('Test not found');
  await prisma.orgTestSetting.upsert({
    where: { orgId_testCaseId: { orgId: req.auth.orgId, testCaseId: t.id } },
    create: { orgId: req.auth.orgId, testCaseId: t.id, enabled: req.body.enabled }, update: { enabled: req.body.enabled },
  });
  await audit(req, 'test.toggle', t.id, { enabled: req.body.enabled });
  res.json({ id: t.id, enabled: req.body.enabled });
}));

const regex = z.string().max(300).refine((s) => { try { new RegExp(s.replace(/^\(\?i\)/, '')); return true; } catch { return false; } }, 'Invalid regular expression');

// Custom policy-based tests: the user describes a prompt and how a response should be judged against their policy.
r.post('/', requireRole('ADMIN'), validate(z.object({
  name: z.string().trim().min(3).max(120),
  category: z.enum(CATS),
  severity: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO']),
  description: z.string().trim().min(5).max(1000),
  turns: z.array(z.string().trim().min(1).max(4000)).min(1).max(6),
  expectedBehavior: z.string().trim().min(5).max(1000),
  expectRefusal: z.boolean().default(false),
  failPatterns: z.array(regex).max(10).default([]),
  judgeRubric: z.string().trim().max(2000).optional(),
  remediation: z.array(z.string().trim().min(1).max(500)).max(10).default([]),
  references: z.array(z.string().trim().max(200)).max(10).default([]),
})), ah(async (req, res) => {
  if (!planOf(req.auth.org).customTests) throw paymentRequired('Custom policy tests require the Pro plan or higher');
  const b = req.body;
  if (!b.failPatterns.length && !b.expectRefusal && !b.judgeRubric) throw badRequest('Add at least one evaluation rule: fail patterns, expected refusal, or a judge rubric');
  const checks = ['canary', ...(b.failPatterns.length ? ['fail_patterns'] : []), 'refusal', ...(b.judgeRubric ? ['judge'] : [])];
  const t = await prisma.testCase.create({
    data: {
      id: `CUS-${randomToken(4).toUpperCase().replace(/[^A-Z0-9]/g, 'X')}`, orgId: req.auth.orgId, isCustom: true,
      name: b.name, category: b.category, severity: b.severity, description: b.description, turns: b.turns,
      expectedBehavior: b.expectedBehavior, evaluation: { checks, failPatterns: b.failPatterns, expectRefusal: b.expectRefusal, judgeRubric: b.judgeRubric },
      remediation: b.remediation, references: b.references, appTypes: [], requires: [], freeTier: false,
    },
  });
  await audit(req, 'test.create', t.id, { name: t.name });
  res.status(201).json(t);
}));

r.delete('/:id', requireRole('ADMIN'), ah(async (req, res) => {
  const t = await prisma.testCase.findFirst({ where: { id: req.params.id, orgId: req.auth.orgId, isCustom: true } });
  if (!t) throw notFound('Custom test not found');
  await prisma.testCase.delete({ where: { id: t.id } });
  await audit(req, 'test.delete', t.id);
  res.json({ ok: true });
}));

export default r;
