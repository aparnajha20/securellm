import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { CATEGORIES, CATEGORY_LABEL, SEVERITIES, fmtDate, pct } from '../lib/format';
import type { Project, Vulnerability } from '../lib/types';
import { Alert, Badge, Card, EmptyState, Input, PageHeader, Select, SeverityBadge, Spinner, VulnStatusBadge } from '../components/ui';

export default function Vulnerabilities() {
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState<Vulnerability[] | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [error, setError] = useState('');
  const [q, setQ] = useState(params.get('q') || '');
  const f = Object.fromEntries(['projectId', 'severity', 'status', 'category', 'needsReview'].map((k) => [k, params.get(k) || '']));

  useEffect(() => { api.get('/projects').then((r) => setProjects(r.data)).catch(() => {}); }, []);
  useEffect(() => {
    const t = setTimeout(() => {
      const query = Object.fromEntries(Object.entries({ ...f, q }).filter(([, v]) => v));
      api.get('/vulnerabilities', { params: query }).then((r) => setItems(r.data)).catch((e) => setError(errMsg(e)));
    }, 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, q]);
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p); };

  return (
    <>
      <PageHeader title="Vulnerabilities" subtitle="All findings across your projects, deduplicated per project and test" />
      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
        <Input placeholder="Search title, test ID or VULN-…" value={q} onChange={(e) => setQ(e.target.value)} className="lg:col-span-2" />
        <Select value={f.projectId} onChange={(e) => set('projectId', e.target.value)}><option value="">All projects</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
        <Select value={f.severity} onChange={(e) => set('severity', e.target.value)}><option value="">All severities</option>{SEVERITIES.map((s) => <option key={s} value={s}>{s.toLowerCase()}</option>)}</Select>
        <Select value={f.status} onChange={(e) => set('status', e.target.value)}><option value="">All statuses</option>{['OPEN', 'IN_PROGRESS', 'RESOLVED', 'ACCEPTED_RISK', 'FALSE_POSITIVE'].map((s) => <option key={s} value={s}>{s.replace('_', ' ').toLowerCase()}</option>)}</Select>
        <Select value={f.category} onChange={(e) => set('category', e.target.value)}><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</Select>
      </div>
      <label className="mb-4 flex items-center gap-2 text-sm text-slate-400"><input type="checkbox" className="accent-cyan-400" checked={f.needsReview === 'true'} onChange={(e) => set('needsReview', e.target.checked ? 'true' : '')} />Only findings that need human review</label>
      {error && <Alert>{error}</Alert>}
      {!items ? <Spinner /> : !items.length ? (
        <Card><EmptyState icon={<ShieldCheck className="h-6 w-6" />} title="No vulnerabilities match" body="Findings appear here when a scan detects a confirmed or potential vulnerability." /></Card>
      ) : (
        <Card pad={false}>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-navy-700"><tr><th className="th">ID</th><th className="th">Vulnerability</th><th className="th">Project</th><th className="th">Category</th><th className="th">Severity</th><th className="th">Confidence</th><th className="th">Detected</th><th className="th">Status</th><th className="th">Assignee</th></tr></thead>
              <tbody className="divide-y divide-navy-800">
                {items.map((v) => (
                  <tr key={v.id} className="hover:bg-navy-850">
                    <td className="td"><Link to={`/vulnerabilities/${v.id}`} className="font-mono text-xs link">{v.key}</Link></td>
                    <td className="td"><Link to={`/vulnerabilities/${v.id}`} className="text-slate-100 hover:text-accent">{v.title}</Link>{v.needsReview && <span className="ml-2"><Badge tone="amber">review</Badge></span>}</td>
                    <td className="td text-slate-400">{v.project.name}</td>
                    <td className="td text-xs text-slate-400">{CATEGORY_LABEL[v.category]}</td>
                    <td className="td"><SeverityBadge s={v.severity} /></td>
                    <td className="td text-xs text-slate-400">{pct(v.confidence)} · {v.verdict.toLowerCase().replace('_', ' ')}</td>
                    <td className="td text-xs text-slate-400">{fmtDate(v.firstDetectedAt, false)}</td>
                    <td className="td"><VulnStatusBadge s={v.status} /></td>
                    <td className="td text-xs text-slate-400">{v.assignee?.name || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
