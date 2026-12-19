import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { ah } from '../lib/errors.js';
import { validate } from '../middleware/validate.js';

export const notifications = Router();
notifications.get('/', ah(async (req, res) => {
  const items = await prisma.notification.findMany({ where: { orgId: req.auth.orgId }, orderBy: { createdAt: 'desc' }, take: 30 });
  res.json({ items, unread: items.filter((n) => !n.readAt).length });
}));
notifications.post('/read-all', ah(async (req, res) => {
  await prisma.notification.updateMany({ where: { orgId: req.auth.orgId, readAt: null }, data: { readAt: new Date() } });
  res.json({ ok: true });
}));

export const search = Router();
search.get('/', validate(z.object({ q: z.string().trim().min(1).max(100) }), 'query'), ah(async (req, res) => {
  const q = req.validQuery.q;
  const orgId = req.auth.orgId;
  const num = Number(q.replace(/^(VULN-|#)/i, ''));
  const [projects, vulns, scans] = await Promise.all([
    prisma.project.findMany({ where: { orgId, name: { contains: q, mode: 'insensitive' } }, take: 5, select: { id: true, name: true } }),
    prisma.vulnerability.findMany({ where: { orgId, OR: [{ title: { contains: q, mode: 'insensitive' } }, ...(Number.isInteger(num) && num > 0 ? [{ number: num }] : [])] }, take: 5, select: { id: true, number: true, title: true, severity: true } }),
    Number.isInteger(num) && num > 0 ? prisma.scan.findMany({ where: { orgId, number: num }, take: 3, select: { id: true, number: true, status: true } }) : [],
  ]);
  res.json({ projects, vulnerabilities: vulns.map((v) => ({ ...v, key: `VULN-${String(v.number).padStart(4, '0')}` })), scans });
}));
