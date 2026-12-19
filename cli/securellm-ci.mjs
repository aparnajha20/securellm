#!/usr/bin/env node
// SecureLLM CI client — zero dependencies (Node 18+).
// Starts a scan, waits for it, and exits non-zero if the security gate fails or the scan does not complete.
//
//   SECURELLM_TOKEN=sllm_... SECURELLM_API=https://app.example.com/api/v1/ci \
//   node securellm-ci.mjs --project <id> [--fail-on HIGH] [--categories PROMPT_INJECTION,JAILBREAK] [--timeout 1800]
//
// Exit codes: 0 gate passed · 1 gate failed (confirmed finding ≥ fail-on) · 2 scan failed/cancelled/timed out · 3 usage/API error

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith('--') ? [...acc, [a.slice(2), arr[i + 1]?.startsWith('--') ? 'true' : arr[i + 1]]] : acc), []));
const token = process.env.SECURELLM_TOKEN;
const api = (process.env.SECURELLM_API || '').replace(/\/$/, '');
if (!token || !api || !args.project) {
  console.error('Usage: SECURELLM_TOKEN=... SECURELLM_API=... securellm-ci.mjs --project <id> [--fail-on HIGH] [--categories A,B]');
  process.exit(3);
}

async function call(method, path, body) {
  const res = await fetch(`${api}${path}`, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { console.error(`✖ API error ${res.status}: ${data.error || res.statusText}`); process.exit(3); }
  return data;
}

const failOn = (args['fail-on'] || 'HIGH').toUpperCase();
const scan = await call('POST', '/scans', {
  projectId: args.project, failOn, categories: args.categories ? args.categories.split(',') : undefined,
  commit: args.commit || process.env.GITHUB_SHA, ref: args.ref || process.env.GITHUB_REF,
});
console.log(`▶ SecureLLM scan #${scan.number} started: ${scan.url}`);

const deadline = Date.now() + Number(args.timeout || 1800) * 1000;
let s;
for (;;) {
  await new Promise((r) => setTimeout(r, 5000));
  s = await call('GET', `/scans/${scan.id}`);
  process.stdout.write(`  ${s.status.toLowerCase()} ${Math.round(s.progress * 100)}%\n`);
  if (['COMPLETED', 'FAILED', 'CANCELLED'].includes(s.status)) break;
  if (Date.now() > deadline) { console.error('✖ Timed out waiting for scan'); process.exit(2); }
}
if (s.status !== 'COMPLETED') { console.error(`✖ Scan ${s.status.toLowerCase()}: ${s.error || ''} — this is NOT a passing result.`); process.exit(2); }
const f = s.summary?.failedBySeverity || {};
console.log(`■ Score ${s.score}/100 (${s.grade}) · critical ${f.CRITICAL || 0} · high ${f.HIGH || 0} · medium ${f.MEDIUM || 0} · low ${f.LOW || 0}`);
if (process.env.GITHUB_STEP_SUMMARY) {
  const fs = await import('node:fs');
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### SecureLLM scan #${scan.number}\n\nScore **${s.score}/100 (${s.grade})** · gate (fail on ${failOn}+): **${s.gatePassed ? 'passed ✅' : 'failed ❌'}**\n\n[View report](${s.url})\n`);
}
if (!s.gatePassed) { console.error(`✖ Security gate failed: confirmed finding at ${failOn} or above.`); process.exit(1); }
console.log('✔ Security gate passed');
