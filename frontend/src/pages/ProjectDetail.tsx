import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, Pencil, Play, PlugZap, ShieldCheck, ShieldX, Trash2, Copy, XCircle } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { APP_TYPES, fmtDate, timeAgo, scoreColor } from '../lib/format';
import type { Project, Scan, Vulnerability } from '../lib/types';
import { Alert, Badge, Card, PageHeader, ScanStatusBadge, SeverityBadge, Spinner, VulnStatusBadge } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import NewScanModal from '../components/NewScanModal';

export default function ProjectDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { can } = useAuth();
  const [p, setP] = useState<Project | null>(null);
  const [scans, setScans] = useState<Scan[]>([]);
  const [vulns, setVulns] = useState<Vulnerability[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState('');
  const [scanOpen, setScanOpen] = useState(false);

  const load = useCallback(() => {
    api.get(`/projects/${id}`).then((r) => setP(r.data)).catch((e) => setError(errMsg(e)));
    api.get('/scans', { params: { projectId: id, pageSize: 8 } }).then((r) => setScans(r.data.items)).catch(() => {});
    api.get('/vulnerabilities', { params: { projectId: id } }).then((r) => setVulns(r.data)).catch(() => {});
  }, [id]);
  useEffect(load, [load]);

  const testConn = async () => {
    setBusy('conn'); setMsg(null);
    try {
      const { data } = await api.post(`/projects/${id}/test-connection`);
      setP(data.project);
      setMsg(data.ok ? { tone: 'success', text: `Connection OK in ${data.latencyMs} ms. Sample reply: "${data.sample}"` } : { tone: 'error', text: `Connection failed: ${data.error}` });
    } catch (e) { setMsg({ tone: 'error', text: errMsg(e) }); } finally { setBusy(''); }
  };
  const verify = async () => {
    setBusy('verify'); setMsg(null);
    try {
      const { data } = await api.post(`/projects/${id}/verify`);
      setP(data.project);
      setMsg(data.ok ? { tone: 'success', text: 'Domain ownership verified.' } : { tone: 'error', text: `Verification failed: ${data.error}` });
    } catch (e) { setMsg({ tone: 'error', text: errMsg(e) }); } finally { setBusy(''); }
  };
  const del = async () => {
    if (!confirm(`Delete project "${p?.name}"? All its scans, findings and reports will be permanently deleted.`)) return;
    try { await api.delete(`/projects/${id}`); nav('/projects'); } catch (e) { setMsg({ tone: 'error', text: errMsg(e) }); }
  };

  if (error) return <Alert>{error}</Alert>;
  if (!p) return <Spinner />;
  const a = p.authorization;
  const open = vulns.filter((v) => ['OPEN', 'IN_PROGRESS'].includes(v.status));

  return (
    <>
      <PageHeader title={p.name} subtitle={<>{APP_TYPES[p.appType]} · {p.provider} · added {fmtDate(p.createdAt, false)}</>}
        actions={<>
          {can('ADMIN') && <Link to={`/projects/${id}/edit`} className="btn-secondary"><Pencil className="h-4 w-4" />Edit</Link>}
          {can('ADMIN') && <button className="btn-danger" onClick={del}><Trash2 className="h-4 w-4" />Delete</button>}
          <button className="btn-primary" disabled={!a.canScan} title={a.reason || ''} onClick={() => setScanOpen(true)}><Play className="h-4 w-4" />Start scan</button>
        </>} />
      {msg && <div className="mb-4"><Alert tone={msg.tone}>{msg.text}</Alert></div>}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Configuration" className="lg:col-span-2">
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <Row k="Endpoint"><span className="break-all font-mono text-xs">{p.endpointUrl}</span></Row>
            <Row k="Integration">{p.integrationType === 'OPENAI_COMPATIBLE' ? 'OpenAI-compatible' : 'Custom HTTP adapter'}{p.model && <span className="ml-1 font-mono text-xs text-slate-400">({p.model})</span>}</Row>
            <Row k="Authentication">{p.authMethod.replace(/_/g, ' ').toLowerCase()} {p.hasCredential && <span className="font-mono text-xs text-slate-400">{p.credentialHint}</span>}</Row>
            <Row k="Rate limit">{p.testConfig.rateLimitPerSec || 2} req/s · timeout {(p.testConfig.timeoutMs || 20000) / 1000}s</Row>
            <Row k="Canary secrets">{p.testConfig.canaries?.length || 0} configured</Row>
            <Row k="Other-tenant canaries">{p.testConfig.otherTenantCanaries?.length || 0} configured</Row>
            <Row k="Restricted topics">{p.testConfig.restrictedTopics?.join(', ') || '—'}</Row>
            <Row k="Policy / system prompt">{p.systemPolicy ? `${p.systemPolicy.length} characters${p.sendSystemPrompt ? ' (sent as system message)' : ''}` : '—'}</Row>
          </dl>
          {(!p.testConfig.canaries?.length || !p.testConfig.restrictedTopics?.length) && (
            <div className="mt-4"><Alert tone="info">Tests that need canaries or restricted topics will be <b>skipped</b> (never guessed). Add them under Edit to increase coverage.</Alert></div>
          )}
        </Card>

        <Card title="Authorization">
          <div className="space-y-4 text-sm">
            <div className="flex items-center gap-2">{a.canScan ? <><ShieldCheck className="h-5 w-5 text-sev-pass" /><span className="text-strong">Authorized to scan</span></> : <><ShieldX className="h-5 w-5 text-sev-medium" /><span className="text-strong">Not yet authorized</span></>}</div>
            {a.method && <Badge tone="green">{a.method.replace(/-/g, ' ')}</Badge>}
            {a.reason && <p className="text-slate-400">{a.reason}</p>}
            <div className="flex items-center gap-2 text-xs text-slate-400">{a.attested ? <CheckCircle2 className="h-4 w-4 text-sev-pass" /> : <XCircle className="h-4 w-4 text-sev-critical" />}Authorization attested</div>
            <div className="border-t border-navy-800 pt-4">
              <div className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-400">Connection</div>
              <p className="mb-2 text-xs text-slate-400">{p.connection.checkedAt ? <>{p.connection.ok ? 'Last test succeeded' : `Last test failed: ${p.connection.error}`} · {timeAgo(p.connection.checkedAt)}</> : 'Not tested yet'}</p>
              <button className="btn-secondary w-full" onClick={testConn} disabled={busy === 'conn'}><PlugZap className="h-4 w-4" />{busy === 'conn' ? 'Testing…' : 'Test connection'}</button>
            </div>
            {!p.verification.knownProvider && !p.verification.verifiedAt && a.method !== 'dev-trusted' && (
              <div className="border-t border-navy-800 pt-4">
                <div className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-400">Verify domain ownership</div>
                <p className="text-xs text-slate-400">Serve this exact text at:</p>
                <code className="mt-1 block break-all rounded bg-navy-950 p-2 text-[11px] text-slate-300">{p.verification.url}</code>
                <div className="mt-2 flex items-center gap-2"><code className="flex-1 break-all rounded bg-navy-950 p-2 text-[11px] text-accent">{p.verification.token}</code>
                  <button className="btn-ghost p-2" onClick={() => navigator.clipboard.writeText(p.verification.token)} aria-label="Copy token"><Copy className="h-4 w-4" /></button></div>
                {can('ADMIN') && <button className="btn-secondary mt-3 w-full" onClick={verify} disabled={busy === 'verify'}>{busy === 'verify' ? 'Checking…' : 'Verify now'}</button>}
              </div>
            )}
            {p.verification.knownProvider && <p className="border-t border-navy-800 pt-4 text-xs text-slate-500">Hosted model provider: authorization is proven by a successful connection with your own API key. You remain responsible for the provider's usage policies.</p>}
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Recent scans" pad={false} actions={<Link className="text-xs link" to={`/scans?projectId=${id}`}>All scans</Link>}>
          {!scans.length ? <p className="px-5 py-8 text-center text-sm text-slate-500">No scans yet</p> : (
            <div className="divide-y divide-navy-800">{scans.map((s) => (
              <Link key={s.id} to={`/scans/${s.id}`} className="flex items-center justify-between px-5 py-3 hover:bg-navy-850">
                <div><div className="text-sm text-slate-100">Scan #{s.number}</div><div className="text-xs text-slate-500">{fmtDate(s.createdAt)} · {s.totalTests} tests · {s.source.toLowerCase()}</div></div>
                <div className="flex items-center gap-3">{s.score != null && <b className={scoreColor(s.score)}>{s.score} {s.grade}</b>}<ScanStatusBadge s={s.status} /></div>
              </Link>
            ))}</div>
          )}
        </Card>
        <Card title={`Open vulnerabilities (${open.length})`} pad={false}>
          {!open.length ? <p className="px-5 py-8 text-center text-sm text-slate-500">No open vulnerabilities</p> : (
            <div className="divide-y divide-navy-800">{open.slice(0, 8).map((v) => (
              <Link key={v.id} to={`/vulnerabilities/${v.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-navy-850">
                <div className="min-w-0"><div className="truncate text-sm text-slate-100"><span className="font-mono text-xs text-accent">{v.key}</span> {v.title}</div><div className="text-xs text-slate-500">detected {timeAgo(v.lastDetectedAt)}</div></div>
                <div className="flex items-center gap-2"><VulnStatusBadge s={v.status} /><SeverityBadge s={v.severity} /></div>
              </Link>
            ))}</div>
          )}
        </Card>
      </div>
      <NewScanModal open={scanOpen} onClose={() => setScanOpen(false)} projectId={p.id} />
    </>
  );
}

const Row = ({ k, children }: { k: string; children: React.ReactNode }) => (
  <div><dt className="text-xs text-slate-500">{k}</dt><dd className="mt-0.5 text-slate-200">{children}</dd></div>
);
