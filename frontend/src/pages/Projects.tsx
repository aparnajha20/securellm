import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FolderPlus, FolderKanban, ShieldCheck, ShieldX } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { APP_TYPES, SEVERITIES, timeAgo, scoreColor } from '../lib/format';
import type { Project } from '../lib/types';
import { Alert, Card, EmptyState, PageHeader, ScanStatusBadge, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';

export default function Projects() {
  const [items, setItems] = useState<Project[] | null>(null);
  const [error, setError] = useState('');
  const { can } = useAuth();
  useEffect(() => { api.get('/projects').then((r) => setItems(r.data)).catch((e) => setError(errMsg(e))); }, []);
  const add = can('ADMIN') && <Link to="/projects/new" className="btn-primary"><FolderPlus className="h-4 w-4" />Add project</Link>;
  return (
    <>
      <PageHeader title="Projects" subtitle="AI applications registered for security testing" actions={add} />
      {error && <Alert>{error}</Alert>}
      {!items ? <Spinner /> : !items.length ? (
        <Card><EmptyState icon={<FolderKanban className="h-6 w-6" />} title="No projects yet" body="Register a chatbot, RAG assistant or agent endpoint to start testing." action={add || undefined} /></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((p) => (
            <Link key={p.id} to={`/projects/${p.id}`} className="card block p-5 transition hover:border-accent/50">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0"><h3 className="truncate font-semibold text-strong">{p.name}</h3><p className="text-xs text-slate-500">{APP_TYPES[p.appType]} · {p.provider}</p></div>
                {p.authorization.canScan ? <ShieldCheck className="h-5 w-5 shrink-0 text-sev-pass" aria-label="Authorized" /> : <ShieldX className="h-5 w-5 shrink-0 text-sev-medium" aria-label="Authorization pending" />}
              </div>
              <p className="mt-3 truncate font-mono text-xs text-slate-400">{p.endpointUrl}</p>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {SEVERITIES.filter((s) => p.openVulns?.[s]).map((s) => <span key={s} className="rounded bg-navy-800 px-1.5 py-0.5 text-[11px] text-slate-300"><span className="font-semibold" style={{ color: { CRITICAL: 'rgb(var(--red-300))', HIGH: 'rgb(var(--orange-300))', MEDIUM: 'rgb(var(--yellow-200))', LOW: 'rgb(var(--blue-300))', INFO: 'rgb(var(--slate-400))' }[s] }}>{p.openVulns?.[s]}</span> {s.toLowerCase()}</span>)}
                {!Object.keys(p.openVulns || {}).length && <span className="text-xs text-slate-500">No open findings</span>}
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-navy-800 pt-3 text-xs text-slate-500">
                {p.lastScan ? <><span>Last scan {timeAgo(p.lastScan.createdAt)}</span><span className="flex items-center gap-2">{p.lastScan.score != null && <b className={scoreColor(p.lastScan.score)}>{p.lastScan.score}</b>}<ScanStatusBadge s={p.lastScan.status} /></span></> : <span>Never scanned</span>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
