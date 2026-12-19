import { HttpError } from '../lib/errors.js';

export function errorHandler(err, req, res, _next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed JSON body' });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Request body too large' });
  if (err?.code === 'P2025') return res.status(404).json({ error: 'Not found' });
  // Never leak internals (stack traces, SQL, secrets) to clients.
  console.error(`[error] ${req.method} ${req.path}:`, err?.message);
  res.status(500).json({ error: 'Internal server error' });
}
