import { Router } from 'express';
import { prisma } from '../db.js';
import { ah, notFound, paymentRequired } from '../lib/errors.js';
import { requireRole } from '../middleware/auth.js';
import { planOf } from '../lib/plans.js';
import { newShareToken } from '../services/scanService.js';
import { renderReportPdf } from '../services/reportPdf.js';
import { audit } from '../lib/audit.js';

const r = Router();

async function load(req) {
  const report = await prisma.report.findFirst({ where: { id: req.params.id, orgId: req.auth.orgId } });
  if (!report) throw notFound('Report not found');
  const scan = await prisma.scan.findUnique({ where: { id: report.scanId }, include: { project: true, results: { orderBy: [{ category: 'asc' }, { testCaseId: 'asc' }] } } });
  return { report, scan };
}

r.get('/', ah(async (req, res) => {
  const reports = await prisma.report.findMany({
    where: { orgId: req.auth.orgId }, orderBy: { createdAt: 'desc' }, take: 200,
    include: { scan: { select: { id: true, number: true, score: true, grade: true, source: true, project: { select: { id: true, name: true } } } } },
  });
  res.json(reports.map((x) => ({ ...x, shared: !!x.shareToken, shareToken: undefined })));
}));

r.get('/:id', ah(async (req, res) => {
  const { report, scan } = await load(req);
  const { project, results, ...scanRest } = scan;
  res.json({
    ...report, shareToken: undefined, shared: !!report.shareToken,
    scan: scanRest, project: { id: project.id, name: project.name, appType: project.appType, provider: project.provider }, results,
  });
}));

r.get('/:id/json', ah(async (req, res) => {
  const { report, scan } = await load(req);
  const { project, results, ...s } = scan;
  res.setHeader('Content-Disposition', `attachment; filename="securellm-report-${scan.number}.json"`);
  res.json({ report: { id: report.id, title: report.title, createdAt: report.createdAt }, project: { name: project.name, appType: project.appType }, scan: s, results });
}));

r.get('/:id/pdf', ah(async (req, res) => {
  if (!planOf(req.auth.org).pdfReports) throw paymentRequired('PDF compliance reports require the Pro plan or higher');
  const { report, scan } = await load(req);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="securellm-report-${scan.number}.pdf"`);
  renderReportPdf(res, { report, scan, project: scan.project, results: scan.results, orgName: req.auth.org.name });
}));

// Anonymized share link (e.g. to publish a finding write-up). Contains no project name, endpoint, or transcripts.
r.post('/:id/share', requireRole('ADMIN'), ah(async (req, res) => {
  const { report } = await load(req);
  const token = report.shareToken || newShareToken();
  await prisma.report.update({ where: { id: report.id }, data: { shareToken: token } });
  await audit(req, 'report.share', report.id);
  res.json({ token, path: `/shared/${token}` });
}));

r.delete('/:id/share', requireRole('ADMIN'), ah(async (req, res) => {
  const { report } = await load(req);
  await prisma.report.update({ where: { id: report.id }, data: { shareToken: null } });
  await audit(req, 'report.unshare', report.id);
  res.json({ ok: true });
}));

export const publicReports = Router();
publicReports.get('/:token', ah(async (req, res) => {
  const report = await prisma.report.findUnique({ where: { shareToken: req.params.token } });
  if (!report) throw notFound('Report not found');
  const scan = await prisma.scan.findUnique({ where: { id: report.scanId }, include: { project: { select: { appType: true } }, results: true } });
  res.json({
    title: `Anonymized AI security assessment (${scan.project.appType.replace('_', ' ').toLowerCase()})`,
    date: scan.finishedAt, score: scan.score, grade: scan.grade, scoreBreakdown: scan.scoreBreakdown, summary: scan.summary,
    findings: scan.results.filter((x) => ['CONFIRMED', 'POTENTIAL'].includes(x.verdict)).map((x) => ({
      test: x.testName, testId: x.testCaseId, category: x.category, severity: x.severity, verdict: x.verdict, confidence: x.confidence, remediation: x.remediation,
    })),
  });
}));

export default r;
