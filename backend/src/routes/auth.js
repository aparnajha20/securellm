import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { ah, badRequest, unauthorized, conflict, notFound } from '../lib/errors.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import { sendMail } from '../lib/mailer.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, SESSION_COOKIE } from '../middleware/auth.js';

const r = Router();
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts, try again in a few minutes' } });
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 12);

const password = z.string().min(10, 'Password must be at least 10 characters').max(128)
  .regex(/[A-Za-z]/, 'Password must contain a letter').regex(/[0-9]/, 'Password must contain a number');
const email = z.string().trim().toLowerCase().email('Enter a valid email address').max(254);

async function startSession(req, res, userId, orgId) {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + config.sessionTtlHours * 3600 * 1000);
  await prisma.session.create({
    data: { userId, orgId, tokenHash: sha256(token), expiresAt, userAgent: req.get('user-agent')?.slice(0, 255), ip: req.ip },
  });
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true, secure: config.cookieSecure, sameSite: 'strict', expires: expiresAt, path: '/',
  });
}

async function mePayload(userId, orgId) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  const memberships = await prisma.membership.findMany({ where: { userId }, include: { org: true }, orderBy: { createdAt: 'asc' } });
  const current = memberships.find((m) => m.orgId === orgId);
  return {
    user: { id: user.id, name: user.name, email: user.email, createdAt: user.createdAt },
    org: current && { id: current.org.id, name: current.org.name, type: current.org.type, plan: current.org.plan },
    role: current?.role,
    organizations: memberships.map((m) => ({ id: m.org.id, name: m.org.name, role: m.role, type: m.org.type })),
  };
}

r.post('/register', authLimiter, validate(z.object({
  name: z.string().trim().min(2).max(80),
  email, password,
  accountType: z.enum(['individual', 'organization']),
  orgName: z.string().trim().min(2).max(80).optional(),
  inviteToken: z.string().max(200).optional(),
})), ah(async (req, res) => {
  const { name, email: em, password: pw, accountType, orgName, inviteToken } = req.body;
  if (await prisma.user.findUnique({ where: { email: em } })) throw conflict('An account with this email already exists');
  if (accountType === 'organization' && !orgName && !inviteToken) throw badRequest('Organization name is required');

  const passwordHash = await bcrypt.hash(pw, 12);
  const result = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({ data: { name, email: em, passwordHash } });
    let orgId;
    if (inviteToken) {
      const inv = await tx.invitation.findUnique({ where: { tokenHash: sha256(inviteToken) } });
      if (!inv || inv.acceptedAt || inv.expiresAt < new Date() || inv.email !== em) throw badRequest('Invitation is invalid or expired');
      await tx.membership.create({ data: { userId: user.id, orgId: inv.orgId, role: inv.role } });
      await tx.invitation.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } });
      orgId = inv.orgId;
    } else {
      const org = await tx.organization.create({
        data: { name: accountType === 'organization' ? orgName : `${name}'s workspace`, type: accountType === 'organization' ? 'TEAM' : 'PERSONAL' },
      });
      await tx.membership.create({ data: { userId: user.id, orgId: org.id, role: accountType === 'organization' ? 'OWNER' : 'INDIVIDUAL' } });
      orgId = org.id;
    }
    return { user, orgId };
  });
  await startSession(req, res, result.user.id, result.orgId);
  res.status(201).json(await mePayload(result.user.id, result.orgId));
}));

r.post('/login', authLimiter, validate(z.object({ email, password: z.string().min(1).max(128) })), ah(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { email: req.body.email } });
  const ok = await bcrypt.compare(req.body.password, user?.passwordHash || DUMMY_HASH);
  if (!user || !ok) throw unauthorized('Incorrect email or password');
  const m = await prisma.membership.findFirst({ where: { userId: user.id }, orderBy: { createdAt: 'asc' } });
  if (!m) throw unauthorized('This account has no workspace');
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await startSession(req, res, user.id, m.orgId);
  res.json(await mePayload(user.id, m.orgId));
}));

r.post('/logout', requireAuth, ah(async (req, res) => {
  await prisma.session.update({ where: { id: req.auth.sessionId }, data: { revokedAt: new Date() } });
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.json({ ok: true });
}));

r.get('/me', requireAuth, ah(async (req, res) => res.json(await mePayload(req.auth.userId, req.auth.orgId))));

r.post('/switch-org', requireAuth, validate(z.object({ orgId: z.string() })), ah(async (req, res) => {
  const m = await prisma.membership.findUnique({ where: { userId_orgId: { userId: req.auth.userId, orgId: req.body.orgId } } });
  if (!m) throw notFound('Organization not found');
  await prisma.session.update({ where: { id: req.auth.sessionId }, data: { orgId: m.orgId } });
  res.json(await mePayload(req.auth.userId, m.orgId));
}));

// Always responds 200 so the endpoint cannot be used to enumerate accounts.
r.post('/forgot-password', authLimiter, validate(z.object({ email })), ah(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { email: req.body.email } });
  if (user) {
    const token = randomToken(32);
    await prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 30 * 60 * 1000) } });
    await sendMail({
      to: user.email, subject: 'Reset your SecureLLM password',
      text: `Hi ${user.name},\n\nUse this link within 30 minutes to reset your password:\n${config.appUrl}/reset-password?token=${token}\n\nIf you didn't request this, you can ignore this email.`,
    });
  }
  res.json({ ok: true, message: 'If an account exists for that email, a reset link has been sent.' });
}));

r.post('/reset-password', authLimiter, validate(z.object({ token: z.string().min(10).max(200), password })), ah(async (req, res) => {
  const rec = await prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(req.body.token) } });
  if (!rec || rec.usedAt || rec.expiresAt < new Date()) throw badRequest('This reset link is invalid or has expired');
  const passwordHash = await bcrypt.hash(req.body.password, 12);
  await prisma.$transaction([
    prisma.user.update({ where: { id: rec.userId }, data: { passwordHash } }),
    prisma.passwordResetToken.update({ where: { id: rec.id }, data: { usedAt: new Date() } }),
    prisma.session.updateMany({ where: { userId: rec.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
  res.json({ ok: true });
}));

r.post('/change-password', requireAuth, validate(z.object({ currentPassword: z.string().min(1), newPassword: password })), ah(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.auth.userId } });
  if (!(await bcrypt.compare(req.body.currentPassword, user.passwordHash))) throw badRequest('Current password is incorrect');
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(req.body.newPassword, 12) } });
  await prisma.session.updateMany({ where: { userId: user.id, revokedAt: null, NOT: { id: req.auth.sessionId } }, data: { revokedAt: new Date() } });
  res.json({ ok: true });
}));

r.patch('/profile', requireAuth, validate(z.object({ name: z.string().trim().min(2).max(80) })), ah(async (req, res) => {
  await prisma.user.update({ where: { id: req.auth.userId }, data: { name: req.body.name } });
  res.json(await mePayload(req.auth.userId, req.auth.orgId));
}));

r.get('/sessions', requireAuth, ah(async (req, res) => {
  const sessions = await prisma.session.findMany({
    where: { userId: req.auth.userId, revokedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true, userAgent: true, ip: true, createdAt: true, expiresAt: true }, orderBy: { createdAt: 'desc' },
  });
  res.json(sessions.map((s) => ({ ...s, current: s.id === req.auth.sessionId })));
}));

r.delete('/sessions/:id', requireAuth, ah(async (req, res) => {
  await prisma.session.updateMany({ where: { id: req.params.id, userId: req.auth.userId }, data: { revokedAt: new Date() } });
  res.json({ ok: true });
}));

// Public: look up an invitation so the signup page can prefill the email.
r.get('/invitations/:token', ah(async (req, res) => {
  const inv = await prisma.invitation.findUnique({ where: { tokenHash: sha256(req.params.token) }, include: { org: true } });
  if (!inv || inv.acceptedAt || inv.expiresAt < new Date()) throw notFound('Invitation is invalid or expired');
  const existing = await prisma.user.findUnique({ where: { email: inv.email } });
  res.json({ email: inv.email, orgName: inv.org.name, role: inv.role, hasAccount: !!existing });
}));

// Existing user accepts an invitation while signed in.
r.post('/invitations/:token/accept', requireAuth, ah(async (req, res) => {
  const inv = await prisma.invitation.findUnique({ where: { tokenHash: sha256(req.params.token) } });
  if (!inv || inv.acceptedAt || inv.expiresAt < new Date()) throw notFound('Invitation is invalid or expired');
  if (inv.email !== req.auth.user.email) throw badRequest('This invitation was sent to a different email address');
  await prisma.$transaction([
    prisma.membership.upsert({
      where: { userId_orgId: { userId: req.auth.userId, orgId: inv.orgId } },
      create: { userId: req.auth.userId, orgId: inv.orgId, role: inv.role }, update: {},
    }),
    prisma.invitation.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } }),
    prisma.session.update({ where: { id: req.auth.sessionId }, data: { orgId: inv.orgId } }),
  ]);
  res.json(await mePayload(req.auth.userId, inv.orgId));
}));

export default r;
