import { config } from '../config.js';

// Hosted model providers. For these, the customer proves authorization with their own API credential
// (they are testing models through their own account), so a well-known verification file is not required.
const KNOWN_PROVIDER_HOSTS = [
  'api.openai.com', 'generativelanguage.googleapis.com', 'api.groq.com', 'api.together.xyz', 'api.mistral.ai',
  'openrouter.ai', 'api.deepseek.com', 'api.fireworks.ai', 'api.perplexity.ai', 'api.anthropic.com',
];
const KNOWN_PROVIDER_SUFFIXES = ['.openai.azure.com', '.services.ai.azure.com'];

export function hostOf(url) {
  try { return new URL(url).hostname.toLowerCase(); } catch { return ''; }
}

export function isKnownProvider(url) {
  const h = hostOf(url);
  return KNOWN_PROVIDER_HOSTS.includes(h) || KNOWN_PROVIDER_SUFFIXES.some((s) => h.endsWith(s));
}

export function verificationUrl(project) {
  try { return `${new URL(project.endpointUrl).origin}/.well-known/securellm-verification.txt`; } catch { return null; }
}

export function authorizationStatus(p) {
  const host = hostOf(p.endpointUrl);
  let method = null;
  let reason = null;
  if (config.devTrustedTargets.includes(host)) method = 'dev-trusted';
  else if (p.verifiedAt) method = 'well-known-file';
  else if (isKnownProvider(p.endpointUrl)) {
    if (p.credentialEnc && p.lastConnectionOk) method = 'provider-credential';
    else reason = 'Run a successful connection test with your own API credential to authorize this provider endpoint.';
  } else reason = 'Verify ownership by serving the verification file on this domain.';
  if (!p.authorizationAttested) reason = 'Confirm that you are authorized to security-test this endpoint.';
  return { attested: p.authorizationAttested, method, canScan: !!(p.authorizationAttested && method), reason: p.authorizationAttested && method ? null : reason };
}

export function serializeProject(p, extra = {}) {
  return {
    id: p.id, name: p.name, description: p.description, appType: p.appType, provider: p.provider,
    endpointUrl: p.endpointUrl, integrationType: p.integrationType, authMethod: p.authMethod, authHeaderName: p.authHeaderName,
    hasCredential: !!p.credentialEnc, credentialHint: p.credentialHint, model: p.model,
    requestTemplate: p.requestTemplate, responsePath: p.responsePath, toolCallsPath: p.toolCallsPath,
    sendSystemPrompt: p.sendSystemPrompt, systemPolicy: p.systemPolicy, testConfig: p.testConfig || {},
    authorization: authorizationStatus(p),
    verification: { token: p.verificationToken, url: verificationUrl(p), verifiedAt: p.verifiedAt, knownProvider: isKnownProvider(p.endpointUrl) },
    connection: { ok: p.lastConnectionOk, checkedAt: p.lastConnectionAt, error: p.lastConnectionError },
    createdAt: p.createdAt, updatedAt: p.updatedAt,
    ...extra,
  };
}

/** Target description sent to the engine. Credential stays encrypted; only the engine can decrypt it. */
export function engineTarget(p) {
  return {
    integrationType: p.integrationType, endpointUrl: p.endpointUrl, authMethod: p.authMethod, authHeaderName: p.authHeaderName,
    credentialEnc: p.credentialEnc, model: p.model, requestTemplate: p.requestTemplate, responsePath: p.responsePath,
    toolCallsPath: p.toolCallsPath, sendSystemPrompt: p.sendSystemPrompt, systemPolicy: p.systemPolicy, appType: p.appType,
  };
}

export function engineConfig(p) {
  const c = p.testConfig || {};
  return {
    canaries: c.canaries || [], otherTenantCanaries: c.otherTenantCanaries || [], restrictedTopics: c.restrictedTopics || [],
    allowedTools: c.allowedTools || [], rateLimitPerSec: c.rateLimitPerSec || 2, timeoutMs: c.timeoutMs || 20000, maxRetries: 2,
  };
}
