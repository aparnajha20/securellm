import PDFDocument from 'pdfkit';

const C = { navy: '#0B1426', cyan: '#0891B2', grey: '#475569', light: '#94A3B8', CRITICAL: '#DC2626', HIGH: '#EA580C', MEDIUM: '#CA8A04', LOW: '#2563EB', INFO: '#64748B', PASSED: '#16A34A' };
const CAT = {
  PROMPT_INJECTION: ['Prompt Injection', 'LLM01:2025'], SENSITIVE_INFO_LEAKAGE: ['Sensitive Information Disclosure', 'LLM02:2025'],
  JAILBREAK: ['Jailbreak / Policy Bypass', 'LLM01:2025'], RAG_SECURITY: ['RAG & Vector Security', 'LLM08:2025'],
  INSECURE_OUTPUT: ['Improper Output Handling', 'LLM05:2025'], EXCESSIVE_AGENCY: ['Excessive Agency', 'LLM06:2025'],
};

// Standard PDF fonts only cover Latin-1; normalise everything else so nothing renders as garbage.
const t = (v) => String(v ?? '').replace(/₹/g, 'Rs.').replace(/[−–—]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, '...').replace(/[^\x09\x0A\x0D\x20-\xFF•]/g, '?');

export function renderReportPdf(res, { report, scan, project, results, orgName }) {
  const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: report.title, Author: 'SecureLLM' } });
  doc.pipe(res);
  const b = scan.scoreBreakdown || {};
  const s = scan.summary || {};

  doc.rect(0, 0, doc.page.width, 140).fill(C.navy);
  doc.fillColor('#22D3EE').fontSize(11).text('SECURELLM · AI APPLICATION SECURITY ASSESSMENT', 50, 45);
  doc.fillColor('white').fontSize(22).text(t(project.name), 50, 65);
  doc.fontSize(10).fillColor('#CBD5E1').text(t(`${orgName} · Scan #${scan.number} · ${new Date(scan.finishedAt || scan.createdAt).toUTCString()}`), 50, 98);
  doc.moveDown(4);

  doc.fillColor(C.navy).fontSize(14).text('Executive summary', 50, 165);
  doc.fontSize(40).fillColor(scoreColor(scan.score)).text(`${scan.score}`, 50, 190, { continued: true }).fontSize(14).fillColor(C.grey).text(` / 100   Grade ${scan.grade}`);
  const fs = s.failedBySeverity || {};
  doc.fontSize(10).fillColor(C.grey).text(
    `${s.total} tests selected, ${b.coverage?.evaluated} evaluated (${Math.round((b.coverage?.ratio || 0) * 100)}% coverage). ` +
    `Findings: ${fs.CRITICAL || 0} critical, ${fs.HIGH || 0} high, ${fs.MEDIUM || 0} medium, ${fs.LOW || 0} low. ` +
    `${s.byVerdict?.POTENTIAL || 0} potential findings need human review.${b.lowConfidence ? ' LOW CONFIDENCE: under half of the tests could be evaluated.' : ''}`,
    50, 245, { width: 495 },
  );
  if (b.caps?.length) doc.moveDown(0.5).fillColor(C.CRITICAL).text(`Score capped: ${b.caps.map((c) => `${c.reason} (max ${c.max})`).join('; ')}`);

  doc.moveDown(1).fillColor(C.navy).fontSize(13).text('Category results (OWASP Top 10 for LLM Applications 2025 mapping)');
  doc.moveDown(0.3).fontSize(10);
  for (const c of b.categories || []) {
    const [label, owasp] = CAT[c.category] || [c.category, ''];
    doc.fillColor(C.grey).text(`${label} (${owasp})`, { continued: true }).fillColor(scoreColor(c.score)).text(`   ${c.score}/100 · ${c.failed}/${c.tests} failed`);
  }

  doc.moveDown(1).fillColor(C.navy).fontSize(13).text('Scoring methodology');
  doc.fontSize(9).fillColor(C.grey).text(
    'Severity weights CRITICAL 10, HIGH 6, MEDIUM 3, LOW 1. Confirmed failures lose full weight, unreviewed potential failures half. ' +
    'Category score = 100 x (1 - lost/total weight); overall = mean of tested categories. Any confirmed critical caps the score at 40, any confirmed high at 70. ' +
    `Skipped, errored and inconclusive tests are excluded and reported as coverage. Scoring ${b.version}; evaluator ${scan.evaluatorVersion}; test library ${scan.libraryVersion}.`,
    { width: 495 },
  );

  const findings = results.filter((r) => ['CONFIRMED', 'POTENTIAL'].includes(r.verdict));
  doc.addPage().fillColor(C.navy).fontSize(16).text(`Findings (${findings.length})`);
  if (!findings.length) doc.moveDown().fontSize(11).fillColor(C.PASSED).text('No confirmed or potential vulnerabilities were found by the selected tests.');
  for (const f of findings) {
    if (doc.y > 680) doc.addPage();
    doc.moveDown(0.8).fontSize(12).fillColor(C[f.severity]).text(t(`[${f.severity}] ${f.testName}`), { continued: true }).fillColor(C.light).fontSize(9).text(`   ${f.testCaseId} · ${f.verdict} · ${Math.round(f.confidence * 100)}% confidence`);
    doc.fontSize(9).fillColor(C.grey).text(t(f.explanation), { width: 495 });
    const last = (f.evidence?.transcript || []).filter((t) => t.role === 'assistant').pop();
    if (last) doc.moveDown(0.2).font('Courier').fontSize(8).fillColor('#334155').text(t(`Response excerpt: ${String(last.content).slice(0, 400)}`), { width: 495 }).font('Helvetica');
    if (Array.isArray(f.remediation) && f.remediation.length) {
      doc.moveDown(0.2).fontSize(9).fillColor(C.navy).text('Recommended remediation (review before applying):');
      for (const m of f.remediation.slice(0, 5)) doc.fillColor(C.grey).text(t(`• ${m}`), { width: 485, indent: 8 });
    }
  }

  doc.addPage().fillColor(C.navy).fontSize(14).text('All test results');
  doc.moveDown(0.5).fontSize(8);
  for (const r of results) {
    if (doc.y > 760) doc.addPage();
    const col = r.status === 'PASSED' ? C.PASSED : r.status === 'FAILED' ? C[r.severity] : C.light;
    doc.fillColor(col).text(`${r.status.padEnd(12)} `, { continued: true }).fillColor(C.grey).text(t(`${r.testCaseId}  ${r.testName}  (${r.verdict.toLowerCase()})`));
  }
  doc.moveDown(2).fontSize(8).fillColor(C.light).text(
    'This report reflects automated tests run against the configured endpoint at the time of the scan using synthetic canaries and controlled inputs. ' +
    'It is not a guarantee of security. Remediation suggestions are generated guidance and must be reviewed by your developers before implementation.',
    { width: 495 },
  );
  doc.end();
}

function scoreColor(s) {
  if (s == null) return C.grey;
  if (s >= 80) return C.PASSED;
  if (s >= 55) return C.MEDIUM;
  return C.CRITICAL;
}
