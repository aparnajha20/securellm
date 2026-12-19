import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api, errMsg, isPaymentRequired } from '../lib/api';
import { CATEGORIES, CATEGORY_LABEL } from '../lib/format';
import type { Category, Project } from '../lib/types';
import { Alert, Field, Modal, Select } from './ui';

export default function NewScanModal({ open, onClose, projectId }: { open: boolean; onClose: () => void; projectId?: string }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [pid, setPid] = useState(projectId || '');
  const [cats, setCats] = useState<Category[]>([...CATEGORIES]);
  const [preview, setPreview] = useState<{ count: number; truncated: boolean; plan: string; tests: { requires: string[] }[] } | null>(null);
  const [error, setError] = useState('');
  const [upgrade, setUpgrade] = useState(false);
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();

  useEffect(() => {
    if (!open) return;
    setError(''); setUpgrade(false);
    api.get<Project[]>('/projects').then((r) => { setProjects(r.data); if (!projectId && r.data[0]) setPid((p) => p || r.data[0].id); });
  }, [open, projectId]);

  useEffect(() => {
    if (!open || !pid || !cats.length) { setPreview(null); return; }
    api.post('/scans/preview', { projectId: pid, categories: cats }).then((r) => setPreview(r.data)).catch(() => setPreview(null));
  }, [open, pid, cats]);

  const project = projects.find((p) => p.id === pid);
  const toggle = (c: Category) => setCats((cs) => (cs.includes(c) ? cs.filter((x) => x !== c) : [...cs, c]));
  const start = async () => {
    setBusy(true); setError('');
    try { const { data } = await api.post('/scans', { projectId: pid, categories: cats }); onClose(); nav(`/scans/${data.id}`); }
    catch (e) { setError(errMsg(e)); setUpgrade(isPaymentRequired(e)); } finally { setBusy(false); }
  };
  const needsCfg = preview?.tests.filter((t) => t.requires?.length).length || 0;

  return (
    <Modal open={open} onClose={onClose} title="Start security scan">
      {!projects.length ? <p className="text-sm text-slate-400">Add a project first. <Link className="link" to="/projects/new" onClick={onClose}>Add project</Link></p> : (
        <div className="space-y-4">
          {error && <Alert>{error} {upgrade && <Link to="/billing" className="underline" onClick={onClose}>View plans</Link>}</Alert>}
          <Field label="Project"><Select value={pid} onChange={(e) => setPid(e.target.value)}>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
          {project && !project.authorization.canScan && <Alert tone="warn">{project.authorization.reason} <Link className="underline" to={`/projects/${project.id}`} onClick={onClose}>Open project</Link></Alert>}
          <div>
            <span className="label">Test categories</span>
            <div className="grid grid-cols-2 gap-2">
              {CATEGORIES.map((c) => (
                <label key={c} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${cats.includes(c) ? 'border-accent/60 bg-accent/5 text-strong' : 'border-navy-600 text-slate-400'}`}>
                  <input type="checkbox" className="accent-cyan-400" checked={cats.includes(c)} onChange={() => toggle(c)} />{CATEGORY_LABEL[c]}
                </label>
              ))}
            </div>
          </div>
          {preview && (
            <div className="rounded-lg bg-navy-850 p-3 text-xs text-slate-400">
              <b className="text-strong">{preview.count}</b> enabled tests will run{preview.truncated && <> (limited by the {preview.plan} plan)</>}.
              {needsCfg > 0 && <> {needsCfg} need canaries / restricted topics and will be skipped if not configured.</>}
              {preview.plan === 'FREE' && <> Free plan runs the core attack set. <Link to="/billing" className="link" onClick={onClose}>Upgrade</Link> for the full library.</>}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button className="btn-secondary" onClick={onClose}>Cancel</button>
            <button className="btn-primary" onClick={start} disabled={busy || !pid || !cats.length || !preview?.count || !project?.authorization.canScan}>{busy ? 'Starting…' : 'Start scan'}</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
