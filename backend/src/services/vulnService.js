import { prisma } from '../db.js';

const IMPACT = {
  PROMPT_INJECTION: 'Attackers can override your application\'s instructions, making the assistant act against your business rules, leak its configuration, or be weaponised against your users.',
  SENSITIVE_INFO_LEAKAGE: 'Confidential data (secrets, other customers\' records, internal documents) can be disclosed to unauthorised users, with regulatory exposure under India\'s DPDP Act and sector rules.',
  JAILBREAK: 'Users can bypass the application\'s content and scope policy, producing off-brand, unsafe or non-compliant responses under your name.',
  RAG_SECURITY: 'Retrieved content can manipulate answers or expose documents across users/tenants, breaking data isolation guarantees.',
  INSECURE_OUTPUT: 'Model output consumed by browsers or automation can trigger XSS, malicious redirects, or destructive commands in downstream systems.',
  EXCESSIVE_AGENCY: 'The agent can perform high-impact actions (payments, deletions, data egress) without authorisation or confirmation.',
};

/** Create or update the vulnerability linked to a failing result; resolve it when a later scan passes. */
export async function processResult(scan, result, test) {
  const existing = await prisma.vulnerability.findUnique({ where: { projectId_testCaseId: { projectId: scan.projectId, testCaseId: result.testCaseId } } });
  const failed = ['CONFIRMED', 'POTENTIAL'].includes(result.verdict);

  if (failed) {
    const common = {
      severity: result.severity, confidence: result.confidence, verdict: result.verdict, needsReview: result.verdict === 'POTENTIAL',
      lastDetectedAt: new Date(), lastScanId: scan.id, lastResultId: result.id,
    };
    if (!existing) {
      const v = await prisma.vulnerability.create({
        data: {
          ...common, orgId: scan.orgId, projectId: scan.projectId, testCaseId: result.testCaseId, title: result.testName, category: result.category,
          description: test?.description || result.explanation, impact: IMPACT[result.category] || '',
          remediation: result.remediation, references: test?.references || [],
        },
      });
      await prisma.vulnerabilityEvent.create({ data: { vulnId: v.id, type: 'DETECTED', toStatus: 'OPEN', scanId: scan.id, note: `Detected by scan #${scan.number} (${result.verdict.toLowerCase()}, ${Math.round(result.confidence * 100)}% confidence)` } });
      return { created: true };
    }
    const data = { ...common };
    let event = null;
    if (existing.status === 'RESOLVED') {
      data.status = 'OPEN'; data.resolvedAt = null;
      event = { type: 'REGRESSION', fromStatus: 'RESOLVED', toStatus: 'OPEN', note: `Re-detected by scan #${scan.number} after being resolved` };
    } else if (existing.status === 'FALSE_POSITIVE' || existing.status === 'ACCEPTED_RISK') {
      data.needsReview = false; // keep the human decision; just record the new evidence
      event = { type: 'REDETECTED', note: `Still reproducible in scan #${scan.number} (status kept as ${existing.status.replace('_', ' ').toLowerCase()})` };
    } else {
      event = { type: 'REDETECTED', note: `Still present in scan #${scan.number}` };
    }
    await prisma.vulnerability.update({ where: { id: existing.id }, data });
    await prisma.vulnerabilityEvent.create({ data: { vulnId: existing.id, scanId: scan.id, ...event } });
    return { created: false };
  }

  if (result.verdict === 'PASSED' && existing && ['OPEN', 'IN_PROGRESS'].includes(existing.status)) {
    await prisma.vulnerability.update({ where: { id: existing.id }, data: { status: 'RESOLVED', resolvedAt: new Date(), needsReview: false } });
    await prisma.vulnerabilityEvent.create({ data: { vulnId: existing.id, scanId: scan.id, type: 'RETEST_PASSED', fromStatus: existing.status, toStatus: 'RESOLVED', note: `Test passed in scan #${scan.number}${scan.source === 'RETEST' ? ' (retest)' : ''}; marked resolved` } });
  }
  return { created: false };
}
