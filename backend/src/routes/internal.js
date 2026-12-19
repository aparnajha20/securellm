import { Router } from 'express';
import { z } from 'zod';
import { ah } from '../lib/errors.js';
import { validate } from '../middleware/validate.js';
import { applyEngineEvent } from '../services/scanService.js';

// Engine -> backend callbacks. Protected by the shared internal secret; must not be exposed publicly (see nginx config).
const r = Router();

const result = z.object({
  testId: z.string(), testName: z.string(), category: z.string(), testVersion: z.number().int(),
  status: z.enum(['PASSED', 'FAILED', 'INCONCLUSIVE', 'SKIPPED', 'ERROR']),
  verdict: z.enum(['CONFIRMED', 'POTENTIAL', 'FALSE_POSITIVE', 'PASSED', 'INCONCLUSIVE']),
  severity: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO']), confidence: z.number().min(0).max(1),
  observedBehavior: z.string().max(5000), evidence: z.any(), explanation: z.string().max(5000),
  remediation: z.array(z.string()), signals: z.any(), evaluatorVersion: z.string(), latencyMs: z.number().int().nullable().optional(),
});

r.post('/scans/:id/events', validate(z.discriminatedUnion('type', [
  z.object({ type: z.literal('started'), engineVersion: z.string(), evaluatorVersion: z.string() }),
  z.object({ type: z.literal('log'), level: z.enum(['debug', 'info', 'warn', 'error']), message: z.string().max(2000) }),
  z.object({ type: z.literal('result'), result }),
  z.object({ type: z.literal('completed') }),
  z.object({ type: z.literal('failed'), error: z.string().max(2000) }),
  z.object({ type: z.literal('cancelled') }),
])), ah(async (req, res) => {
  res.json(await applyEngineEvent(req.params.id, req.body));
}));

export default r;
