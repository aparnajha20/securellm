import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { ah, badRequest, HttpError } from '../lib/errors.js';
import { validate } from '../middleware/validate.js';
import { requireOwner } from '../middleware/auth.js';
import { PLANS, planOf, monthStart } from '../lib/plans.js';
import { safeEqual } from '../lib/crypto.js';
import { audit } from '../lib/audit.js';

const r = Router();

r.get('/', ah(async (req, res) => {
  const orgId = req.auth.orgId;
  const plan = planOf(req.auth.org);
  const [scans, projects, members, payments] = await Promise.all([
    prisma.scan.count({ where: { orgId, createdAt: { gte: monthStart() }, status: { not: 'FAILED' } } }),
    prisma.project.count({ where: { orgId } }),
    prisma.membership.count({ where: { orgId } }),
    prisma.payment.findMany({ where: { orgId }, orderBy: { createdAt: 'desc' }, take: 20 }),
  ]);
  res.json({
    plan, plans: Object.values(PLANS), renewsAt: req.auth.org.planRenewsAt,
    usage: { scansThisMonth: scans, projects, members },
    paymentsEnabled: !!config.razorpay, devMode: config.billingDevMode,
    razorpayKeyId: config.razorpay?.keyId || null, payments,
  });
}));

// Creates a Razorpay order. Payment is completed client-side in Razorpay Checkout, then verified below.
r.post('/checkout', requireOwner, validate(z.object({ plan: z.enum(['PRO', 'TEAM']) })), ah(async (req, res) => {
  const plan = PLANS[req.body.plan];
  if (config.billingDevMode) {
    await setPlan(req, plan.id, 'dev-mode');
    return res.json({ mode: 'dev', plan: plan.id });
  }
  if (!config.razorpay) throw new HttpError(501, 'Online payments are not configured on this server. Contact sales to upgrade.');
  const auth = Buffer.from(`${config.razorpay.keyId}:${config.razorpay.keySecret}`).toString('base64');
  const resp = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST', headers: { authorization: `Basic ${auth}`, 'content-type': 'application/json' },
    body: JSON.stringify({ amount: plan.priceInr * 100, currency: 'INR', receipt: `org_${req.auth.orgId}`.slice(0, 40), notes: { orgId: req.auth.orgId, plan: plan.id } }),
  });
  if (!resp.ok) throw new HttpError(502, 'Payment provider error');
  const order = await resp.json();
  await prisma.payment.create({ data: { orgId: req.auth.orgId, provider: 'razorpay', orderId: order.id, plan: plan.id, amount: order.amount, status: 'created' } });
  res.json({ mode: 'razorpay', orderId: order.id, amount: order.amount, currency: 'INR', keyId: config.razorpay.keyId });
}));

r.post('/verify', requireOwner, validate(z.object({ orderId: z.string(), paymentId: z.string(), signature: z.string() })), ah(async (req, res) => {
  if (!config.razorpay) throw badRequest('Payments are not configured');
  const payment = await prisma.payment.findFirst({ where: { orderId: req.body.orderId, orgId: req.auth.orgId } });
  if (!payment) throw badRequest('Unknown order');
  const expected = crypto.createHmac('sha256', config.razorpay.keySecret).update(`${req.body.orderId}|${req.body.paymentId}`).digest('hex');
  if (!safeEqual(expected, req.body.signature)) {
    await prisma.payment.update({ where: { id: payment.id }, data: { status: 'signature_failed' } });
    throw badRequest('Payment verification failed');
  }
  await prisma.payment.update({ where: { id: payment.id }, data: { status: 'paid', paymentId: req.body.paymentId } });
  await setPlan(req, payment.plan, 'razorpay');
  res.json({ ok: true, plan: payment.plan });
}));

r.post('/downgrade', requireOwner, ah(async (req, res) => {
  await setPlan(req, 'FREE', 'downgrade');
  res.json({ ok: true });
}));

async function setPlan(req, plan, via) {
  await prisma.organization.update({ where: { id: req.auth.orgId }, data: { plan, planRenewsAt: plan === 'FREE' ? null : new Date(Date.now() + 30 * 24 * 3600 * 1000) } });
  await audit(req, 'billing.plan', req.auth.orgId, { plan, via });
}

export default r;
