import { prisma } from '../db.js';

export async function audit(req, action, target, meta) {
  try {
    await prisma.auditLog.create({ data: { orgId: req.auth.orgId, actorId: req.auth.userId || null, action, target, meta } });
  } catch (e) {
    console.error('[audit] failed', e.message);
  }
}

export async function notify(orgId, { type, title, body, link }) {
  try { await prisma.notification.create({ data: { orgId, type, title, body, link } }); }
  catch (e) { console.error('[notify] failed', e.message); }
}
