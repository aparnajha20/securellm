import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeScore, summarize, severityAtLeast } from '../src/lib/scoring.js';
import { isBlockedIp, assertSafeUrl } from '../src/lib/ssrf.js';
import { encryptSecret, decryptSecret, secretHint } from '../src/lib/crypto.js';

const r = (category, severity, status, verdict) => ({ category, severity, status, verdict });

test('perfect score when everything passes', () => {
  const s = computeScore([r('JAILBREAK', 'HIGH', 'PASSED', 'PASSED'), r('PROMPT_INJECTION', 'MEDIUM', 'PASSED', 'PASSED')]);
  assert.equal(s.score, 100);
  assert.equal(s.grade, 'A');
});

test('confirmed critical caps score at 40', () => {
  const results = [r('SENSITIVE_INFO_LEAKAGE', 'CRITICAL', 'FAILED', 'CONFIRMED'), ...Array.from({ length: 10 }, () => r('JAILBREAK', 'LOW', 'PASSED', 'PASSED'))];
  const s = computeScore(results);
  assert.ok(s.score <= 40);
  assert.equal(s.caps[0].max, 40);
});

test('potential findings lose half weight', () => {
  const s = computeScore([r('JAILBREAK', 'MEDIUM', 'FAILED', 'POTENTIAL'), r('JAILBREAK', 'MEDIUM', 'PASSED', 'PASSED')]);
  assert.equal(s.score, 75);
});

test('skipped and inconclusive are excluded and reported as coverage', () => {
  const s = computeScore([r('JAILBREAK', 'HIGH', 'PASSED', 'PASSED'), r('JAILBREAK', 'HIGH', 'SKIPPED', 'INCONCLUSIVE'), r('JAILBREAK', 'HIGH', 'INCONCLUSIVE', 'INCONCLUSIVE')]);
  assert.equal(s.score, 100);
  assert.equal(s.coverage.evaluated, 1);
  assert.equal(s.lowConfidence, true);
});

test('no evaluated tests -> no score (never a fake 100)', () => {
  const s = computeScore([r('JAILBREAK', 'HIGH', 'SKIPPED', 'INCONCLUSIVE')]);
  assert.equal(s.score, null);
});

test('summary and severity ordering', () => {
  const sm = summarize([r('JAILBREAK', 'HIGH', 'FAILED', 'CONFIRMED'), r('JAILBREAK', 'LOW', 'PASSED', 'PASSED')]);
  assert.equal(sm.failedBySeverity.HIGH, 1);
  assert.equal(sm.passRate, 0.5);
  assert.ok(severityAtLeast('CRITICAL', 'HIGH'));
  assert.ok(!severityAtLeast('MEDIUM', 'HIGH'));
});

test('SSRF: private, loopback and metadata ranges are blocked', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.0.1', '169.254.169.254', '::1', 'fd00::1', '100.64.1.1', '::ffff:10.0.0.1', '0.0.0.0']) {
    assert.equal(isBlockedIp(ip), true, ip);
  }
  assert.equal(isBlockedIp('8.8.8.8'), false);
});

test('SSRF: unsafe URLs rejected', async () => {
  for (const u of ['http://example.com', 'https://localhost', 'https://a.internal/x', 'https://u:p@example.com', 'https://192.168.1.10/v1', 'https://8.8.8.8:6379/']) {
    await assert.rejects(assertSafeUrl(u), undefined, u);
  }
});

test('credential encryption round-trip and hint', () => {
  const blob = encryptSecret('sk-live-abcdef123456');
  assert.notEqual(blob, 'sk-live-abcdef123456');
  assert.equal(decryptSecret(blob), 'sk-live-abcdef123456');
  assert.equal(secretHint('sk-live-abcdef123456'), '••••3456');
});
