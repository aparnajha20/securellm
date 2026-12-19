import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { fmtDate } from '../lib/format';
import { Alert, Card, PageHeader, ProgressBar, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';

type Plan = { id: 'FREE' | 'PRO' | 'TEAM'; name: string; priceInr: number; maxProjects: number; scansPerMonth: number; maxMembers: number; features: string[] };
type B = { plan: Plan; plans: Plan[]; renewsAt: string | null; usage: { scansThisMonth: number; projects: number; members: number }; paymentsEnabled: boolean; devMode: boolean; payments: { id: string; plan: string; amount: number; status: string; createdAt: string }[] };

declare global { interface Window { Razorpay?: new (o: Record<string, unknown>) => { open: () => void } } }

function loadRazorpay(): Promise<void> {
  return new Promise((res, rej) => {
    if (window.Razorpay) return res();
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => res(); s.onerror = () => rej(new Error('Could not load payment provider'));
    document.body.appendChild(s);
  });
}

export default function Billing() {
  const { me, refresh } = useAuth();
  const [b, setB] = useState<B | null>(null);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState('');
  const owner = me && ['OWNER', 'INDIVIDUAL'].includes(me.role);
  const load = () => api.get('/billing').then((r) => setB(r.data)).catch((e) => setError(errMsg(e)));
  useEffect(() => { load(); }, []);

  const upgrade = async (plan: Plan) => {
    setError(''); setOk(''); setBusy(plan.id);
    try {
      const { data } = await api.post('/billing/checkout', { plan: plan.id });
      if (data.mode === 'dev') { setOk(`Switched to ${plan.name} (development billing mode — no payment taken).`); await refresh(); load(); return; }
      await loadRazorpay();
      new window.Razorpay!({
        key: data.keyId, order_id: data.orderId, amount: data.amount, currency: 'INR', name: 'SecureLLM', description: `${plan.name} plan — monthly`,
        prefill: { name: me?.user.name, email: me?.user.email }, theme: { color: '#22D3EE' },
        handler: async (resp: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          try {
            await api.post('/billing/verify', { orderId: resp.razorpay_order_id, paymentId: resp.razorpay_payment_id, signature: resp.razorpay_signature });
            setOk(`Payment received. You're on ${plan.name}.`); await refresh(); load();
          } catch (e) { setError(errMsg(e)); }
        },
      }).open();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(''); }
  };
  const downgrade = async () => { if (confirm('Downgrade to Free? Limits apply immediately.')) { await api.post('/billing/downgrade'); await refresh(); load(); } };

  if (!b) return error ? <Alert>{error}</Alert> : <Spinner />;
  const u = b.usage;
  return (
    <>
      <PageHeader title="Billing" subtitle={<>Current plan: <b className="text-accent">{b.plan.name}</b>{b.renewsAt && <> · renews {fmtDate(b.renewsAt, false)}</>}</>} />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {ok && <div className="mb-4"><Alert tone="success">{ok}</Alert></div>}
      {!owner && <div className="mb-4"><Alert tone="info">Only the workspace owner can change the plan.</Alert></div>}
      <Card title="Usage this month" className="mb-6">
        <div className="grid gap-6 md:grid-cols-3">
          {[['Scans', u.scansThisMonth, b.plan.scansPerMonth], ['Projects', u.projects, b.plan.maxProjects], ['Members', u.members, b.plan.maxMembers]].map(([k, v, max]) => (
            <div key={k as string}><div className="mb-1 flex justify-between text-sm"><span className="text-slate-400">{k}</span><span className="text-slate-200">{v} / {max}</span></div><ProgressBar value={(v as number) / (max as number)} tone={(v as number) >= (max as number) ? 'bg-sev-critical' : 'bg-accent'} /></div>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-500">Failed scans don't count toward your quota.</p>
      </Card>
      <div className="grid gap-6 md:grid-cols-3">
        {b.plans.map((p) => {
          const current = p.id === b.plan.id;
          return (
            <div key={p.id} className={`card flex flex-col p-6 ${current ? 'border-accent/60 ring-1 ring-accent/30' : ''}`}>
              <div className="flex items-center justify-between"><h3 className="text-lg font-semibold text-strong">{p.name}</h3>{current && <span className="text-xs text-accent">Current</span>}</div>
              <div className="mt-2 text-3xl font-semibold text-strong">{p.priceInr ? `₹${p.priceInr.toLocaleString('en-IN')}` : '₹0'}<span className="text-sm font-normal text-slate-400"> / month</span></div>
              {p.priceInr > 0 && <div className="text-xs text-slate-500">+ GST</div>}
              <ul className="mt-5 flex-1 space-y-2 text-sm text-slate-300">{p.features.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" />{f}</li>)}</ul>
              {owner && !current && p.id !== 'FREE' && (
                <button className="btn-primary mt-6" disabled={!!busy || (!b.paymentsEnabled && !b.devMode)} onClick={() => upgrade(p)}>{busy === p.id ? 'Opening checkout…' : `Upgrade to ${p.name}`}</button>
              )}
              {owner && !current && p.id === 'FREE' && <button className="btn-secondary mt-6" onClick={downgrade}>Downgrade</button>}
            </div>
          );
        })}
      </div>
      {!b.paymentsEnabled && !b.devMode && <p className="mt-4 text-sm text-slate-400">Online payments are not configured on this deployment. Contact sales to upgrade.</p>}
      {b.devMode && <p className="mt-4 text-xs text-amber-200">Development billing mode is on: plan changes apply without payment.</p>}
      {!!b.payments.length && (
        <Card className="mt-6" title="Payment history" pad={false}>
          <table className="w-full"><tbody className="divide-y divide-navy-800">{b.payments.map((p) => (
            <tr key={p.id}><td className="td text-xs text-slate-400">{fmtDate(p.createdAt)}</td><td className="td">{p.plan}</td><td className="td">₹{(p.amount / 100).toLocaleString('en-IN')}</td><td className="td text-xs">{p.status}</td></tr>
          ))}</tbody></table>
        </Card>
      )}
    </>
  );
}
