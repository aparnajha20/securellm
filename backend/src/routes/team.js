import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { ah, badRequest, notFound, forbidden, paymentRequired, conflict } from '../lib/errors.js';
import { validate } from '../middleware/validate.js';
import { requireRole, ROLE_RANK } from '../middleware/auth.js';
import { planOf } from '../lib/plans.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import { sendMail } from '../lib/mailer.js';
import { audit } from '../lib/audit.js';

const r = Router();

r.get('/', ah(async (req, res) => {
  const [members, invitations] = await Promise.all([
    prisma.membership.findMany({ where: { orgId: req.auth.orgId }, include: { user: { select: { id: true, name: true, email: true, lastLoginAt: true } } }, orderBy: { createdAt: 'asc' } }),
    ROLE_RANK[req.auth.role] >= ROLE_RANK.ADMIN
      ? prisma.invitation.findMany({ where: { orgId: req.auth.orgId, acceptedAt: null, expiresAt: { gt: new Date() } }, select: { id: true, email: true, role: true, createdAt: true, expiresAt: true } })
      : [],
  ]);
  const plan = planOf(req.auth.org);
  res.json({ members: members.map((m) => ({ id: m.id, role: m.role, joinedAt: m.createdAt, user: m.user })), invitations, limit: plan.maxMembers });
}));

r.post('/invitations', requireRole('ADMIN'), validate(z.object({ email: z.string().trim().toLowerCase().email(), role: z.enum(['ADMIN', 'MEMBER']) })), ah(async (req, res) => {
  const plan = planOf(req.auth.org);
  const [members, pending] = await Promise.all([
    prisma.membership.count({ where: { orgId: req.auth.orgId } }),
    prisma.invitation.count({ where: { orgId: req.auth.orgId, acceptedAt: null, expiresAt: { gt: new Date() } } }),
  ]);
  if (members + pending >= plan.maxMembers) throw paymentRequired(`Your ${plan.name} plan allows ${plan.maxMembers} member(s). Upgrade to invite more.`);
  const existingUser = await prisma.user.findUnique({ where: { email: req.body.email } });
  if (existingUser && await prisma.membership.findUnique({ where: { userId_orgId: { userId: existingUser.id, orgId: req.auth.orgId } } })) throw conflict('This person is already a member');
  const token = randomToken(32);
  const inv = await prisma.invitation.create({
    data: { orgId: req.auth.orgId, email: req.body.email, role: req.body.role, tokenHash: sha256(token), invitedById: req.auth.userId, expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000) },
  });
  // A personal workspace becomes a team workspace once it invites people.
  if (req.auth.org.type === 'PERSONAL') {
    await prisma.organization.update({ where: { id: req.auth.orgId }, data: { type: 'TEAM' } });
    await prisma.membership.updateMany({ where: { orgId: req.auth.orgId, role: 'INDIVIDUAL' }, data: { role: 'OWNER' } });
  }
  await sendMail({
    to: inv.email, subject: `${req.auth.user.name} invited you to ${req.auth.org.name} on SecureLLM`,
    text: `You've been invited to join ${req.auth.org.name} as ${inv.role.toLowerCase()}.\n\nAccept the invitation (valid 7 days):\n${config.appUrl}/invite?token=${token}`,
  });
  await audit(req, 'team.invite', inv.id, { email: inv.email, role: inv.role });
  res.status(201).json({ id: inv.id, email: inv.email, role: inv.role, expiresAt: inv.expiresAt });
}));

r.delete('/invitations/:id', requireRole('ADMIN'), ah(async (req, res) => {
  const { count } = await prisma.invitation.deleteMany({ where: { id: req.params.id, orgId: req.auth.orgId, acceptedAt: null } });
  if (!count) throw notFound('Invitation not found');
  await audit(req, 'team.invite.revoke', req.params.id);
  res.json({ ok: true });
}));

async function loadMember(req) {
  const m = await prisma.membership.findFirst({ where: { id: req.params.id, orgId: req.auth.orgId } });
  if (!m) throw notFound('Member not found');
  if (['OWNER', 'INDIVIDUAL'].includes(m.role)) throw forbidden('The owner cannot be changed or removed here');
  if (m.role === 'ADMIN' && !['OWNER', 'INDIVIDUAL'].includes(req.auth.role)) throw forbidden('Only the owner can change admins');
  return m;
}

r.patch('/members/:id', requireRole('ADMIN'), validate(z.object({ role: z.enum(['ADMIN', 'MEMBER']) })), ah(async (req, res) => {
  const m = await loadMember(req);
  if (req.body.role === 'ADMIN' && !['OWNER', 'INDIVIDUAL'].includes(req.auth.role)) throw forbidden('Only the owner can promote admins');
  const updated = await prisma.membership.update({ where: { id: m.id }, data: { role: req.body.role } });
  await audit(req, 'team.role', m.id, { from: m.role, to: req.body.role });
  res.json(updated);
}));

r.delete('/members/:id', requireRole('ADMIN'), ah(async (req, res) => {
  const m = await loadMember(req);
  if (m.userId === req.auth.userId) throw badRequest('You cannot remove yourself');
  await prisma.$transaction([
    prisma.membership.delete({ where: { id: m.id } }),
    prisma.session.updateMany({ where: { userId: m.userId, orgId: req.auth.orgId, revokedAt: null }, data: { revokedAt: new Date() } }),
    prisma.vulnerability.updateMany({ where: { orgId: req.auth.orgId, assigneeId: m.userId }, data: { assigneeId: null } }),
  ]);
  await audit(req, 'team.remove', m.id, { userId: m.userId });
  res.json({ ok: true });
}));

r.get('/audit-log', requireRole('ADMIN'), ah(async (req, res) => {
  const logs = await prisma.auditLog.findMany({ where: { orgId: req.auth.orgId }, orderBy: { createdAt: 'desc' }, take: 200 });
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(logs.map((l) => l.actorId).filter(Boolean))] } }, select: { id: true, name: true } });
  const names = Object.fromEntries(users.map((u) => [u.id, u.name]));
  res.json(logs.map((l) => ({ ...l, actorName: l.actorId ? names[l.actorId] || 'Removed user' : 'API token' })));
}));

r.patch('/organization', requireRole('ADMIN'), validate(z.object({ name: z.string().trim().min(2).max(80) })), ah(async (req, res) => {
  const org = await prisma.organization.update({ where: { id: req.auth.orgId }, data: { name: req.body.name } });
  await audit(req, 'org.rename', org.id, { name: org.name });
  res.json({ id: org.id, name: org.name });
}));

export default r;
