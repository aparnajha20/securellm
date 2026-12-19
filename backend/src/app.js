import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { config } from './config.js';
import { prisma } from './db.js';
import { requireAuth, requireApiToken, requireInternal, csrfGuard } from './middleware/auth.js';
import { errorHandler } from './middleware/error.js';
import auth from './routes/auth.js';
import projects from './routes/projects.js';
import scans from './routes/scans.js';
import vulnerabilities from './routes/vulnerabilities.js';
import tests from './routes/tests.js';
import reports, { publicReports } from './routes/reports.js';
import dashboard from './routes/dashboard.js';
import team from './routes/team.js';
import billing from './routes/billing.js';
import { tokens, ci } from './routes/integrations.js';
import { notifications, search } from './routes/misc.js';
import internal from './routes/internal.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.get('/health', async (_req, res) => {
    try { await prisma.$queryRaw`SELECT 1`; res.json({ status: 'ok' }); }
    catch { res.status(503).json({ status: 'db_unavailable' }); }
  });

  app.use('/internal', requireInternal, internal);

  const apiLimiter = rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false });
  app.use('/api', apiLimiter);
  app.use('/api/public/reports', publicReports);
  app.use('/api/v1/ci', requireApiToken, ci);

  app.use('/api', csrfGuard);
  app.use('/api/auth', auth);
  const authed = express.Router();
  authed.use(requireAuth);
  authed.use('/dashboard', dashboard);
  authed.use('/projects', projects);
  authed.use('/scans', scans);
  authed.use('/vulnerabilities', vulnerabilities);
  authed.use('/tests', tests);
  authed.use('/reports', reports);
  authed.use('/team', team);
  authed.use('/billing', billing);
  authed.use('/integrations/tokens', tokens);
  authed.use('/notifications', notifications);
  authed.use('/search', search);
  app.use('/api', authed);

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(errorHandler);
  return app;
}
