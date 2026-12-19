import { config } from '../config.js';
import { HttpError } from './errors.js';

async function call(path, body, timeoutMs = 30000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${config.engineUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-internal-secret': config.internalSecret },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new HttpError(502, data.detail || data.error || `Security engine error (${res.status})`);
    return data;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(503, 'Security engine is unavailable. Please try again shortly.');
  } finally {
    clearTimeout(t);
  }
}

export const engine = {
  testConnection: (payload) => call('/v1/connection-test', payload, 45000),
  enqueueScan: (payload) => call('/v1/scans', payload),
  cancelScan: (scanId) => call(`/v1/scans/${scanId}/cancel`, {}),
};
