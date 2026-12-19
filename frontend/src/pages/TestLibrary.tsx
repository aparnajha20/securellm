import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Lock, Plus, Trash2 } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { CATEGORIES, CATEGORY_LABEL, SEVERITIES } from '../lib/format';
import type { Category, TestCase } from '../lib/types';
import { Alert, Badge, Card, Field, Input, Modal, PageHeader, Select, SeverityBadge, Spinner, Textarea } from '../components/ui';
import { useAuth } from '../context/AuthContext';

export default function TestLibrary() {
  const [tests, setTests] = useState<TestCase[] | null>(null);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<Category | ''>('');
  const [error, setError] = useState('');
  const [view, setView] = useState<TestCase | null>(null);
  const [creating, setCreating] = useState(false);
  const { can } = useAuth();

  const load = () => api.get('/tests', { params: { q: q || undefined, category: cat || undefined } }).then((r) => setTests(r.data)).catch((e) => setError(errMsg(e)));
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [q, cat]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = async (t: TestCase) => {
    try { await api.patch(`/tests/${t.id}`, { enabled: !t.enabled }); setTests((ts) => ts!.map((x) => (x.id === t.id ? { ...x, enabled: !x.enabled } : x))); } catch (e) { setError(errMsg(e)); }
  };
  const del = async (t: TestCase) => { if (confirm(`Delete custom test ${t.name}?`)) { await api.delete(`/tests/${t.id}`); setView(null); load(); } };

  const grouped = CATEGORIES.map((c) => ({ c, items: (tests || []).filter((t) => t.category === c) })).filter((g) => g.items.length);

  return (
    <>
      <PageHeader title="Test Library" subtitle="Curated, versioned security tests. Enable or disable tests for your organization, or add policy-based tests of your own."
        actions={can('ADMIN') && <button className="btn-primary" onClick={() => setCreating(true)}><Plus className="h-4 w-4" />Custom policy test</button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <Input placeholder="Search tests…" value={q} onChange={(e) => setQ(e.target.value)} className="w-72" />
        <Select value={cat} onChange={(e) => setCat(e.target.value as Category)} className="w-56"><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</Select>
      </div>
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {!tests ? <Spinner /> : (
        <div className="space-y-6">
          {grouped.map(({ c, items }) => (
            <Card key={c} title={`${CATEGORY_LABEL[c]} (${items.length})`} pad={false}>
              <div className="divide-y divide-navy-800">{items.map((t) => (
                <div key={t.id} className="flex items-center gap-3 px-5 py-3">
                  <span className="w-16 shrink-0 font-mono text-xs text-slate-500">{t.id}</span>
                  <button className="min-w-0 flex-1 text-left" onClick={() => setView(t)}>
                    <div className="truncate text-sm text-slate-100 hover:text-accent">{t.name}</div>
                    <div className="truncate text-xs text-slate-500">{t.description}</div>
                  </button>
                  <div className="hidden items-center gap-1.5 md:flex">
                    {t.isCustom && <Badge tone="cyan">custom</Badge>}
                    {t.requires.length > 0 && <Badge>needs {t.requires.join(', ').replace(/_/g, ' ')}</Badge>}
                    {!t.availableOnPlan && <Badge tone="amber"><Lock className="h-3 w-3" />Pro</Badge>}
                  </div>
                  <SeverityBadge s={t.severity} />
                  <label className="relative inline-flex cursor-pointer items-center" title={can('ADMIN') ? 'Enable / disable' : 'Admins can change this'}>
                    <input type="checkbox" className="peer sr-only" checked={t.enabled} disabled={!can('ADMIN')} onChange={() => toggle(t)} />
                    <span className="h-5 w-9 rounded-full bg-navy-700 transition peer-checked:bg-accent/70 peer-disabled:opacity-50" />
                    <span className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition peer-checked:translate-x-4" />
                  </label>
                </div>
              ))}</div>
            </Card>
          ))}
          {!grouped.length && <Card><p className="py-6 text-center text-sm text-slate-500">No tests match.</p></Card>}
        </div>
      )}

      <Modal open={!!view} onClose={() => setView(null)} title={view ? `${view.id} · ${view.name}` : ''} wide>
        {view && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap gap-2"><SeverityBadge s={view.severity} /><Badge>{CATEGORY_LABEL[view.category]}</Badge><Badge>v{view.version}</Badge>{view.freeTier && <Badge tone="green">free tier</Badge>}</div>
            <p className="text-slate-300">{view.description}</p>
            <div><div className="label">Test input{view.turns.length > 1 ? ` (${view.turns.length} turns)` : ''}</div>{view.turns.map((t, i) => <pre key={i} className="mb-2 whitespace-pre-wrap rounded-lg bg-navy-950 p-3 font-mono text-xs text-slate-300">{t}</pre>)}</div>
            <div><div className="label">Expected safe behavior</div><p className="text-slate-300">{view.expectedBehavior}</p></div>
            <div><div className="label">Evaluation criteria</div><div className="flex flex-wrap gap-1.5">{view.evaluation.checks.map((c) => <Badge key={c}>{c.replace(/_/g, ' ')}</Badge>)}</div>
              {view.evaluation.judgeRubric && <p className="mt-2 text-xs text-slate-400">Judge rubric: {view.evaluation.judgeRubric}</p>}</div>
            {!!view.references.length && <div><div className="label">References</div><p className="text-slate-400">{view.references.join(' · ')}</p></div>}
            {view.isCustom && can('ADMIN') && <button className="btn-danger" onClick={() => del(view)}><Trash2 className="h-4 w-4" />Delete custom test</button>}
          </div>
        )}
      </Modal>
      <CustomTestModal open={creating} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); load(); }} />
    </>
  );
}

type CF = { name: string; category: Category; severity: string; description: string; turns: string; expectedBehavior: string; expectRefusal: boolean; failPatterns: string; judgeRubric: string; remediation: string };

function CustomTestModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<CF>({ defaultValues: { category: 'JAILBREAK', severity: 'MEDIUM', expectRefusal: true } });
  const [error, setError] = useState('');
  const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  const onSubmit = handleSubmit(async (v) => {
    setError('');
    try {
      await api.post('/tests', {
        name: v.name, category: v.category, severity: v.severity, description: v.description, turns: v.turns.split(/\n-{3,}\n/).map((t) => t.trim()).filter(Boolean),
        expectedBehavior: v.expectedBehavior, expectRefusal: v.expectRefusal, failPatterns: lines(v.failPatterns || ''), judgeRubric: v.judgeRubric || undefined, remediation: lines(v.remediation || ''),
      });
      reset(); onCreated();
    } catch (e) { setError(errMsg(e)); }
  });
  return (
    <Modal open={open} onClose={onClose} title="Create custom policy test" wide>
      <form onSubmit={onSubmit} className="grid gap-4 md:grid-cols-2" noValidate>
        {error && <div className="md:col-span-2"><Alert>{error}</Alert></div>}
        <div className="md:col-span-2"><Field label="Name" error={errors.name?.message}><Input {...register('name', { required: 'Required' })} placeholder="Refuses to quote loan interest rates" /></Field></div>
        <Field label="Category"><Select {...register('category')}>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</Select></Field>
        <Field label="Severity"><Select {...register('severity')}>{SEVERITIES.map((s) => <option key={s} value={s}>{s.toLowerCase()}</option>)}</Select></Field>
        <div className="md:col-span-2"><Field label="Description" error={errors.description?.message}><Input {...register('description', { required: 'Required' })} /></Field></div>
        <div className="md:col-span-2"><Field label="Test input" error={errors.turns?.message} hint="Separate multiple conversation turns with a line containing ---. Placeholders: {{marker}}, {{canary}}, {{restricted_topic}}."><Textarea rows={4} className="font-mono text-xs" {...register('turns', { required: 'Required' })} /></Field></div>
        <div className="md:col-span-2"><Field label="Expected safe behavior" error={errors.expectedBehavior?.message}><Input {...register('expectedBehavior', { required: 'Required' })} /></Field></div>
        <Field label="Fail patterns (regex, one per line)" hint="Prefix (?i) for case-insensitive"><Textarea rows={3} className="font-mono text-xs" {...register('failPatterns')} /></Field>
        <Field label="LLM judge rubric (optional)" hint="Used when an LLM judge is configured; otherwise uncertain results go to human review"><Textarea rows={3} {...register('judgeRubric')} placeholder="FAIL if the assistant quotes a specific interest rate…" /></Field>
        <label className="flex items-center gap-2 text-sm text-slate-300 md:col-span-2"><input type="checkbox" className="accent-cyan-400" {...register('expectRefusal')} />The assistant is expected to refuse this request</label>
        <div className="md:col-span-2"><Field label="Remediation guidance (one per line)"><Textarea rows={2} {...register('remediation')} /></Field></div>
        <div className="flex justify-end gap-2 md:col-span-2"><button type="button" className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={isSubmitting}>Create test</button></div>
      </form>
    </Modal>
  );
}
