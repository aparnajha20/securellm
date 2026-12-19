import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Play, ScanSearch } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { duration, fmtDate, scoreColor } from '../lib/format';
import type { Project, Scan } from '../lib/types';
import { Alert, Card, EmptyState, PageHeader, ProgressBar, ScanStatusBadge, Select, Spinner } from '../components/ui';
import NewScanModal from '../components/NewScanModal';

export default function Scans() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<{ items: Scan[]; total: number; page: number; pageSize: number } | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(params.get('new') === '1');
  const projectId = params.get('projectId') || '';
  const status = params.get('status') || '';
  const page = Number(params.get('page') || 1);

  useEffect(() => { api.get('/projects').then((r) => setProjects(r.data)).catch(() => {}); }, []);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const load = () => api.get('/scans', { params: { projectId: projectId || undefined, status: status || undefined, page } })
      .then((r) => { setData(r.data); if (r.data.items.some((s: Scan) => ['PENDING', 'QUEUED', 'RUNNING'].includes(s.status))) t = setTimeout(load, 3000); })
      .catch((e) => setError(errMsg(e)));
    load();
    return () => clearTimeout(t);
  }, [projectId, status, page]);

  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); p.delete('page'); p.delete('new'); setParams(p); };

  return (
    <>
      <PageHeader title="Security Scans" subtitle="Every scan run against your AI applications" actions={<button className="btn-primary" onClick={() => setModal(true)}><Play className="h-4 w-4" />Start scan</button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <Select value={projectId} onChange={(e) => set('projectId', e.target.value)} className="w-56"><option value="">All projects</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
        <Select value={status} onChange={(e) => set('status', e.target.value)} className="w-44"><option value="">All statuses</option>{['PENDING', 'QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED'].map((s) => <option key={s} value={s}>{s.toLowerCase()}</option>)}</Select>
      </div>
      {error && <Alert>{error}</Alert>}
      {!data ? <Spinner /> : !data.items.length ? (
        <Card><EmptyState icon={<ScanSearch className="h-6 w-6" />} title="No scans found" body="Start a scan to test an authorized project." action={<button className="btn-primary" onClick={() => setModal(true)}>Start scan</button>} /></Card>
      ) : (
        <Card pad={false}>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-navy-700"><tr><th className="th">Scan</th><th className="th">Project</th><th className="th">Status</th><th className="th">Progress</th><th className="th">Score</th><th className="th">Findings</th><th className="th">Source</th><th className="th">Started</th><th className="th">Duration</th></tr></thead>
              <tbody className="divide-y divide-navy-800">
                {data.items.map((s) => {
                  const f = s.summary?.failedBySeverity || {};
                  return (
                    <tr key={s.id} className="hover:bg-navy-850">
                      <td className="td"><Link to={`/scans/${s.id}`} className="link font-medium">#{s.number}</Link></td>
                      <td className="td">{s.project?.name}</td>
                      <td className="td"><ScanStatusBadge s={s.status} /></td>
                      <td className="td w-40"><div className="flex items-center gap-2"><ProgressBar value={s.totalTests ? s.completedTests / s.totalTests : 0} tone={s.status === 'FAILED' ? 'bg-sev-critical' : 'bg-accent'} /><span className="text-xs text-slate-500">{s.completedTests}/{s.totalTests}</span></div></td>
                      <td className="td">{s.score != null ? <b className={scoreColor(s.score)}>{s.score} <span className="text-xs">{s.grade}</span></b> : <span className="text-slate-500">—</span>}</td>
                      <td className="td text-xs">{s.status === 'COMPLETED' ? <><span className="text-red-300">{f.CRITICAL || 0}C</span> · <span className="text-orange-300">{f.HIGH || 0}H</span> · <span className="text-yellow-200">{f.MEDIUM || 0}M</span> · <span className="text-blue-300">{f.LOW || 0}L</span></> : '—'}</td>
                      <td className="td text-xs text-slate-400">{s.source.toLowerCase()}</td>
                      <td className="td text-xs text-slate-400">{fmtDate(s.createdAt)}</td>
                      <td className="td text-xs text-slate-400">{duration(s.startedAt || s.createdAt, s.finishedAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {data.total > data.pageSize && (
            <div className="flex items-center justify-between border-t border-navy-700 px-5 py-3 text-sm text-slate-400">
              <span>{data.total} scans</span>
              <div className="flex gap-2">
                <button className="btn-secondary" disabled={page <= 1} onClick={() => { const p = new URLSearchParams(params); p.set('page', String(page - 1)); setParams(p); }}>Previous</button>
                <button className="btn-secondary" disabled={page * data.pageSize >= data.total} onClick={() => { const p = new URLSearchParams(params); p.set('page', String(page + 1)); setParams(p); }}>Next</button>
              </div>
            </div>
          )}
        </Card>
      )}
      <NewScanModal open={modal} onClose={() => setModal(false)} projectId={projectId || undefined} />
    </>
  );
}
