import { Router } from 'express';
import { prisma } from '../db.js';
import { ah } from '../lib/errors.js';

const r = Router();

r.get('/', ah(async (req, res) => {
  const orgId = req.auth.orgId;
  const since = new Date(Date.now() - 90 * 24 * 3600 * 1000);
  const [projects, scans, vulnSev, vulnCat, resolved, critOpen, results, recentScans, recentVulns, recentResolved, failedScans, completedScans] = await Promise.all([
    prisma.project.count({ where: { orgId } }),
    prisma.scan.count({ where: { orgId } }),
    prisma.vulnerability.groupBy({ by: ['severity'], where: { orgId, status: { in: ['OPEN', 'IN_PROGRESS'] } }, _count: true }),
    prisma.vulnerability.groupBy({ by: ['category'], where: { orgId, status: { in: ['OPEN', 'IN_PROGRESS'] } }, _count: true }),
    prisma.vulnerability.count({ where: { orgId, status: 'RESOLVED' } }),
    prisma.vulnerability.count({ where: { orgId, severity: 'CRITICAL', status: { in: ['OPEN', 'IN_PROGRESS'] } } }),
    prisma.testResult.groupBy({ by: ['status'], where: { scan: { orgId, status: 'COMPLETED' } }, _count: true }),
    prisma.scan.findMany({ where: { orgId }, orderBy: { createdAt: 'desc' }, take: 6, include: { project: { select: { name: true } } } }),
    prisma.vulnerability.findMany({ where: { orgId }, orderBy: { firstDetectedAt: 'desc' }, take: 6, include: { project: { select: { name: true } } } }),
    prisma.vulnerability.findMany({ where: { orgId, status: 'RESOLVED' }, orderBy: { resolvedAt: 'desc' }, take: 5, include: { project: { select: { name: true } } } }),
    prisma.scan.findMany({ where: { orgId, status: 'FAILED' }, orderBy: { createdAt: 'desc' }, take: 5, include: { project: { select: { name: true } } } }),
    prisma.scan.findMany({ where: { orgId, status: 'COMPLETED', source: { not: 'RETEST' }, createdAt: { gte: since } }, orderBy: { createdAt: 'asc' }, select: { id: true, number: true, score: true, createdAt: true, project: { select: { name: true } } } }),
  ]);
  const totalVulns = await prisma.vulnerability.count({ where: { orgId } });
  const passed = results.find((x) => x.status === 'PASSED')?._count || 0;
  const failed = results.find((x) => x.status === 'FAILED')?._count || 0;

  const activityScans = await prisma.scan.findMany({ where: { orgId, createdAt: { gte: since } }, select: { createdAt: true, status: true } });
  const byDay = {};
  for (const s of activityScans) {
    const d = s.createdAt.toISOString().slice(0, 10);
    byDay[d] ||= { date: d, completed: 0, failed: 0, other: 0 };
    if (s.status === 'COMPLETED') byDay[d].completed++; else if (s.status === 'FAILED') byDay[d].failed++; else byDay[d].other++;
  }

  res.json({
    totals: {
      projects, scans, vulnerabilities: totalVulns, criticalOpen: critOpen, resolved,
      passRate: passed + failed ? passed / (passed + failed) : null,
    },
    vulnsBySeverity: vulnSev.map((x) => ({ severity: x.severity, count: x._count })),
    vulnsByCategory: vulnCat.map((x) => ({ category: x.category, count: x._count })),
    scoreOverTime: completedScans.map((s) => ({ scanId: s.id, number: s.number, project: s.project.name, score: s.score, date: s.createdAt })),
    scanActivity: Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date)),
    recentScans, recentVulns, recentResolved, failedScans,
  });
}));

export default r;
