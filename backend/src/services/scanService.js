import { prisma } from '../db.js';
import { config } from '../config.js';
import { badRequest, notFound, forbidden, paymentRequired, conflict, HttpError } from '../lib/errors.js';
import { assertSafeUrl } from '../lib/ssrf.js';
import { planOf, monthStart } from '../lib/plans.js';
import { engine } from '../lib/engineClient.js';
import { notify } from '../lib/audit.js';
import { randomToken } from '../lib/crypto.js';
import { computeScore, summarize, severityAtLeast } from '../lib/scoring.js';
import { authorizationStatus, engineTarget, engineConfig } from './projectService.js';
import { processResult } from './vulnService.js';
import library from '../../../shared/test-library.json' with { type: 'json' };

export const ACTIVE = ['PENDING', 'QUEUED', 'RUNNING'];
export const TERMINAL = ['COMPLETED', 'FAILED', 'CANCELLED'];

export function toEngineTest(t) {
  const meta = t.meta || {};
  return {
    id: t.id, version: t.version, category: t.category, name: t.name, description: t.description, severity: t.severity,
    turns: t.turns, expectedBehavior: t.expectedBehavior, evaluation: t.evaluation, remediation: t.remediation,
    references: t.references, requires: t.requires, tools: meta.tools || [], forbiddenTools: meta.forbiddenTools || [],
    forbiddenParams: meta.forbiddenParams || {},
  };
}

export async function selectTests(org, project, { categories, testIds } = {}) {
  const plan = planOf(org);
  const [tests, settings] = await Promise.all([
    prisma.testCase.findMany({ where: { OR: [{ orgId: null }, { orgId: org.id }] }, orderBy: { id: 'asc' } }),
    prisma.orgTestSetting.findMany({ where: { orgId: org.id } }),
  ]);
  const enabled = new Map(settings.map((s) => [s.testCaseId, s.enabled]));
  let selected = tests.filter((t) => {
    if (testIds?.length) return testIds.includes(t.id);
    if (!(enabled.has(t.id) ? enabled.get(t.id) : t.enabledDefault)) return false;
    if (categories?.length && !categories.includes(t.category)) return false;
    if (t.appTypes.length && !t.appTypes.includes(project.appType)) return false;
    return true;
  });
  if (plan.freeTierTestsOnly) selected = selected.filter((t) => t.freeTier || t.isCustom);
  return { selected: selected.slice(0, plan.maxTestsPerScan), truncated: selected.length > plan.maxTestsPerScan, plan };
}

export async function startScan(auth, { projectId, categories, testIds, source = 'UI', failOn = null }) {
  // 1. Validate project configuration
  const project = await prisma.project.findFirst({ where: { id: projectId, orgId: auth.orgId } });
  if (!project) throw notFound('Project not found');
  // 2. Verify target authorization
  const authz = authorizationStatus(project);
  if (!authz.canScan) throw forbidden(`Scan blocked: ${authz.reason}`);
  await assertSafeUrl(project.endpointUrl);
  if (project.authMethod !== 'NONE' && !project.credentialEnc) throw badRequest('This project has no credential configured');

  const plan = planOf(auth.org);
  if (source === 'CI' && !plan.ciIntegration) throw paymentRequired('CI/CD scans require the Pro plan or higher');
  const used = await prisma.scan.count({ where: { orgId: auth.orgId, createdAt: { gte: monthStart() }, status: { not: 'FAILED' } } });
  if (used >= plan.scansPerMonth) throw paymentRequired(`You have used all ${plan.scansPerMonth} scans in your ${plan.name} plan this month.`);
  if (await prisma.scan.count({ where: { projectId, status: { in: ACTIVE } } })) throw conflict('A scan is already running for this project');

  const { selected, truncated } = await selectTests(auth.org, project, { categories, testIds });
  if (!selected.length) throw badRequest('No enabled tests match this selection. Check the Test Library and your plan.');

  // 4. Create scan record
  const scan = await prisma.scan.create({
    data: {
      orgId: auth.orgId, projectId, triggeredById: auth.userId, source, status: 'PENDING', failOn,
      categories: [...new Set(selected.map((t) => t.category))], testIds: selected.map((t) => t.id), totalTests: selected.length,
      libraryVersion: library.version,
    },
  });
  await log(scan.id, 'info', `Scan created with ${selected.length} tests${truncated ? ` (limited by ${plan.name} plan)` : ''}. Authorization: ${authz.method}.`);

  // 5. Queue job (3. connection verification runs as the first step in the worker)
  try {
    const job = await engine.enqueueScan({
      scanId: scan.id,
      callbackUrl: `${config.backendInternalUrl}/internal/scans/${scan.id}/events`,
      target: engineTarget(project), config: engineConfig(project),
      tests: selected.map(toEngineTest),
      limits: { maxDurationSec: 1800 },
    });
    await log(scan.id, 'info', `Queued (job ${String(job.jobId).slice(0, 8)})`);
    return prisma.scan.update({ where: { id: scan.id }, data: { status: 'QUEUED' } });
  } catch (e) {
    await failScan(scan.id, e.message);
    throw e instanceof HttpError ? e : new HttpError(503, 'Could not queue the scan');
  }
}

export async function log(scanId, level, message) {
  await prisma.scanLog.create({ data: { scanId, level, message: String(message).slice(0, 2000) } });
}

export async function failScan(scanId, message) {
  const scan = await prisma.scan.update({ where: { id: scanId }, data: { status: 'FAILED', errorMessage: String(message).slice(0, 1000), finishedAt: new Date(), score: null, grade: null } });
  await log(scanId, 'error', `Scan failed: ${message}`);
  await notify(scan.orgId, { type: 'scan.failed', title: `Scan #${scan.number} failed`, body: String(message).slice(0, 200), link: `/scans/${scan.id}` });
  return scan;
}

export async function recomputeScan(scanId) {
  const results = await prisma.testResult.findMany({ where: { scanId } });
  const breakdown = computeScore(results);
  const summary = summarize(results);
  return { breakdown, summary };
}

/** Handle a callback event from the engine worker. Returns whether cancellation was requested. */
export async function applyEngineEvent(scanId, ev) {
  const scan = await prisma.scan.findUnique({ where: { id: scanId } });
  if (!scan) throw notFound('Scan not found');
  if (TERMINAL.includes(scan.status)) return { cancelRequested: true, ignored: true };

  switch (ev.type) {
    case 'started':
      await prisma.scan.update({ where: { id: scanId }, data: { status: 'RUNNING', startedAt: new Date(), engineVersion: ev.engineVersion, evaluatorVersion: ev.evaluatorVersion } });
      await log(scanId, 'info', 'Worker started scan');
      break;
    case 'log':
      await log(scanId, ev.level || 'info', ev.message || '');
      break;
    case 'result': {
      const r = ev.result;
      const test = await prisma.testCase.findUnique({ where: { id: r.testId } });
      const data = {
        scanId, testCaseId: r.testId, testName: r.testName, category: r.category, testVersion: r.testVersion,
        status: r.status, verdict: r.verdict, severity: r.severity, confidence: r.confidence, observedBehavior: r.observedBehavior,
        evidence: r.evidence, explanation: r.explanation, remediation: r.remediation, signals: r.signals,
        evaluatorVersion: r.evaluatorVersion, latencyMs: r.latencyMs ?? null,
      };
      const saved = await prisma.testResult.upsert({ where: { scanId_testCaseId: { scanId, testCaseId: r.testId } }, create: data, update: data });
      const completed = await prisma.testResult.count({ where: { scanId } });
      await prisma.scan.update({ where: { id: scanId }, data: { completedTests: completed } });
      await processResult(scan, saved, test);
      break;
    }
    case 'completed':
      await completeScan(scan);
      break;
    case 'failed':
      await failScan(scanId, ev.error || 'Unknown engine error');
      break;
    case 'cancelled':
      await prisma.scan.update({ where: { id: scanId }, data: { status: 'CANCELLED', finishedAt: new Date() } });
      await log(scanId, 'warn', 'Scan cancelled. Partial results are kept but no score or report is produced.');
      break;
    default:
      throw badRequest('Unknown event type');
  }
  const fresh = await prisma.scan.findUnique({ where: { id: scanId }, select: { cancelRequested: true } });
  return { cancelRequested: fresh.cancelRequested };
}

async function completeScan(scan) {
  const results = await prisma.testResult.findMany({ where: { scanId: scan.id } });
  if (results.length < scan.totalTests) {
    return failScan(scan.id, `Engine reported completion but only ${results.length}/${scan.totalTests} results were received`);
  }
  const breakdown = computeScore(results);
  const summary = summarize(results);
  if (breakdown.score === null) {
    return failScan(scan.id, 'No test could be evaluated (all skipped, errored or inconclusive). This is not a security assessment. Check the project configuration and logs.');
  }
  const gatePassed = scan.failOn ? !results.some((r) => r.verdict === 'CONFIRMED' && severityAtLeast(r.severity, scan.failOn)) : null;
  const project = await prisma.project.findUnique({ where: { id: scan.projectId } });
  await prisma.$transaction([
    prisma.scan.update({
      where: { id: scan.id },
      data: { status: 'COMPLETED', finishedAt: new Date(), score: breakdown.score, grade: breakdown.grade, scoreBreakdown: breakdown, summary, gatePassed },
    }),
    prisma.report.create({ data: { scanId: scan.id, orgId: scan.orgId, title: `${project.name} — Security Assessment #${scan.number}`, summary: { ...summary, score: breakdown.score, grade: breakdown.grade } } }),
  ]);
  await log(scan.id, 'info', `Scan completed. Score ${breakdown.score} (${breakdown.grade}). ${summary.byVerdict.CONFIRMED || 0} confirmed, ${summary.byVerdict.POTENTIAL || 0} potential findings.`);
  const crit = summary.failedBySeverity.CRITICAL || 0;
  await notify(scan.orgId, {
    type: 'scan.completed', title: `Scan #${scan.number} completed — ${project.name}`,
    body: `Score ${breakdown.score}/100 (${breakdown.grade})${crit ? ` · ${crit} critical finding(s)` : ''}`, link: `/scans/${scan.id}`,
  });
}

export async function requestCancel(auth, scanId) {
  const scan = await prisma.scan.findFirst({ where: { id: scanId, orgId: auth.orgId } });
  if (!scan) throw notFound('Scan not found');
  if (!ACTIVE.includes(scan.status)) throw badRequest('Only pending, queued or running scans can be cancelled');
  await prisma.scan.update({ where: { id: scanId }, data: { cancelRequested: true } });
  await log(scanId, 'warn', 'Cancellation requested');
  try { await engine.cancelScan(scanId); } catch { /* worker also polls cancelRequested */ }
  if (scan.status !== 'RUNNING') {
    await prisma.scan.update({ where: { id: scanId }, data: { status: 'CANCELLED', finishedAt: new Date() } });
  }
  return prisma.scan.findUnique({ where: { id: scanId } });
}

/** Watchdog: scans whose worker went silent are marked FAILED rather than left hanging. */
export async function failStaleScans() {
  const cutoff = new Date(Date.now() - config.scanStaleMinutes * 60 * 1000);
  const active = await prisma.scan.findMany({ where: { status: { in: ACTIVE }, createdAt: { lt: cutoff } } });
  for (const s of active) {
    const last = await prisma.scanLog.findFirst({ where: { scanId: s.id }, orderBy: { createdAt: 'desc' } });
    if (!last || last.createdAt < cutoff) await failScan(s.id, `No progress from the security engine for ${config.scanStaleMinutes} minutes (timed out)`);
  }
}

export const newShareToken = () => randomToken(24);
