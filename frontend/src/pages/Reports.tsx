import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Download, FileText, Link2, Share2, FileJson } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { CATEGORY_LABEL, SEVERITIES, fmtDate, scoreColor, APP_TYPES } from '../lib/format';
import type { Scan, TestResult } from '../lib/types';
import { Alert, Badge, Card, EmptyState, PageHeader, ProgressBar, SeverityBadge, Spinner, VerdictBadge } from '../components/ui';
import ResultRow from '../components/ResultRow';
import { useAuth } from '../context/AuthContext';

type ReportRow = { id: string; title: string; createdAt: string; shared: boolean; summary: { score: number; grade: string; failedBySeverity: Record<string, number> }; scan: { id: string; number: number; source: string; project: { id: string; name: string } } };

export default function Reports() {
  const [items, setItems] = useState<ReportRow[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api.get('/reports').then((r) => setItems(r.data)).catch((e) => setError(errMsg(e))); }, []);
  return (
    <>
      <PageHeader title="Reports" subtitle="Generated automatically for every completed scan. Failed or cancelled scans never produce a report." />
      {error && <Alert>{error}</Alert>}
      {!items ? <Spinner /> : !items.length ? <Card><EmptyState icon={<FileText className="h-6 w-6" />} title="No reports yet" body="Complete a scan to generate your first security report." /></Card> : (
        <Card pad={false}>
          <table className="w-full">
            <thead className="border-b border-navy-700"><tr><th className="th">Report</th><th className="th">Project</th><th className="th">Score</th><th className="th">Findings</th><th className="th">Generated</th><th className="th"></th></tr></thead>
            <tbody className="divide-y divide-navy-800">{items.map((r) => {
              const f = r.summary.failedBySeverity || {};
              return (
                <tr key={r.id} className="hover:bg-navy-850">
                  <td className="td"><Link to={`/reports/${r.id}`} className="link">{r.title}</Link></td>
                  <td className="td text-slate-400">{r.scan.project.name}</td>
                  <td className="td"><b className={scoreColor(r.summary.score)}>{r.summary.score}</b> <span className="text-xs text-slate-500">{r.summary.grade}</span></td>
                  <td className="td text-xs"><span className="text-red-300">{f.CRITICAL || 0}C</span> · <span className="text-orange-300">{f.HIGH || 0}H</span> · <span className="text-yellow-200">{f.MEDIUM || 0}M</span> · <span className="text-blue-300">{f.LOW || 0}L</span></td>
                  <td className="td text-xs text-slate-400">{fmtDate(r.createdAt)}</td>
                  <td className="td text-right">{r.shared && <Badge tone="cyan">shared</Badge>}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </Card>
      )}
    </>
  );
}

type Full = { id: string; title: string; createdAt: string; shared: boolean; scan: Scan; project: { id: string; name: string; appType: string; provider: string }; results: TestResult[] };

async function download(url: string, filename: string) {
  const r = await api.get(url, { responseType: 'blob' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(r.data);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function ReportView() {
  const { id } = useParams();
  const { can } = useAuth();
  const [r, setR] = useState<Full | null>(null);
  const [error, setError] = useState('');
  const [share, setShare] = useState('');
  useEffect(() => { api.get(`/reports/${id}`).then((x) => setR(x.data)).catch((e) => setError(errMsg(e))); }, [id]);

  const pdf = async () => {
    setError('');
    try { await download(`/reports/${id}/pdf`, `securellm-report-${r?.scan.number}.pdf`); }
    catch (e: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      if (e?.response?.status === 402) setError('PDF compliance reports are available on the Pro plan. JSON export is available on all plans.');
      else setError(errMsg(e));
    }
  };
  const doShare = async () => { try { const { data } = await api.post(`/reports/${id}/share`); setShare(`${window.location.origin}${data.path}`); setR((x) => x && { ...x, shared: true }); } catch (e) { setError(errMsg(e)); } };
  const unshare = async () => { await api.delete(`/reports/${id}/share`); setShare(''); setR((x) => x && { ...x, shared: false }); };

  if (!r) return error ? <Alert>{error}</Alert> : <Spinner />;
  const b = r.scan.scoreBreakdown!;
  const s = r.scan.summary!;
  const findings = r.results.filter((x) => ['CONFIRMED', 'POTENTIAL'].includes(x.verdict));

  return (
    <>
      <PageHeader title={r.title} subtitle={<>{APP_TYPES[r.project.appType]} · {r.project.provider} · generated {fmtDate(r.createdAt)} · <Link to={`/scans/${r.scan.id}`} className="link">scan #{r.scan.number}</Link></>}
        actions={<>
          <button className="btn-secondary" onClick={() => download(`/reports/${id}/json`, `securellm-report-${r.scan.number}.json`)}><FileJson className="h-4 w-4" />JSON</button>
          <button className="btn-primary" onClick={pdf}><Download className="h-4 w-4" />PDF</button>
          {can('ADMIN') && (r.shared ? <button className="btn-secondary" onClick={unshare}><Link2 className="h-4 w-4" />Revoke share link</button> : <button className="btn-secondary" onClick={doShare}><Share2 className="h-4 w-4" />Anonymized share link</button>)}
        </>} />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {share && <div className="mb-4"><Alert tone="success">Anonymized link (no project name, endpoint or transcripts): <code className="break-all">{share}</code></Alert></div>}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Executive summary">
          <div className={`text-5xl font-semibold ${scoreColor(b.score)}`}>{b.score}<span className="text-lg text-slate-400"> / 100 · {b.grade}</span></div>
          <p className="mt-3 text-sm text-slate-300">{s.total} tests selected, {b.coverage.evaluated} evaluated ({Math.round(b.coverage.ratio * 100)}% coverage). {findings.length} finding(s), of which {s.byVerdict.POTENTIAL || 0} need human review.</p>
          {b.caps.map((c) => <p key={c.reason} className="mt-2 text-xs text-red-300">Score capped at {c.max}: {c.reason.toLowerCase()}.</p>)}
          <div className="mt-4 flex flex-wrap gap-2">{SEVERITIES.slice(0, 4).map((sv) => <span key={sv} className="flex items-center gap-1.5 text-xs"><SeverityBadge s={sv} /><b className="text-strong">{s.failedBySeverity[sv] || 0}</b></span>)}</div>
        </Card>
        <Card title="Category results (OWASP LLM Top 10 2025)" className="lg:col-span-2">
          <div className="space-y-3">{b.categories.map((c) => (
            <div key={c.category} className="grid grid-cols-[170px_1fr_100px] items-center gap-3 text-sm">
              <span className="text-slate-300">{CATEGORY_LABEL[c.category]}</span>
              <ProgressBar value={c.score / 100} tone={c.score >= 80 ? 'bg-sev-pass' : c.score >= 55 ? 'bg-sev-medium' : 'bg-sev-critical'} />
              <span className="text-right text-xs text-slate-400"><b className={scoreColor(c.score)}>{c.score}</b> · {c.failed}/{c.tests} failed</span>
            </div>
          ))}</div>
          <p className="mt-4 text-xs text-slate-500">Reproducibility: scoring {b.version} · evaluator {r.scan.evaluatorVersion} · engine {r.scan.engineVersion} · test library {r.scan.libraryVersion}</p>
        </Card>
      </div>

      <Card className="mt-6" title={`Findings (${findings.length})`} pad={false}>
        {!findings.length ? <p className="px-5 py-8 text-center text-sm text-sev-pass">No vulnerabilities found by the selected tests.</p> : findings.map((x) => <ResultRow key={x.id} r={x} />)}
      </Card>
      <Card className="mt-6" title="All test results" pad={false}>{r.results.map((x) => <ResultRow key={x.id} r={x} />)}</Card>
      <p className="mt-6 text-xs text-slate-500">Automated tests using synthetic canaries and controlled inputs at the time of the scan. Not a guarantee of security. Remediation suggestions must be reviewed by your developers.</p>
    </>
  );
}

type Shared = { title: string; date: string; score: number; grade: string; scoreBreakdown: Scan['scoreBreakdown']; summary: Scan['summary']; findings: { test: string; testId: string; category: keyof typeof CATEGORY_LABEL; severity: TestResult['severity']; verdict: TestResult['verdict']; confidence: number; remediation: string[] }[] };

export function SharedReport() {
  const { token } = useParams();
  const [r, setR] = useState<Shared | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api.get(`/public/reports/${token}`).then((x) => setR(x.data)).catch((e) => setError(errMsg(e))); }, [token]);
  if (error) return <div className="mx-auto max-w-3xl p-8"><Alert>{error}</Alert></div>;
  if (!r) return <Spinner />;
  return (
    <div className="mx-auto max-w-4xl p-6 sm:p-10">
      <div className="mb-2 text-xs uppercase tracking-wide text-accent">SecureLLM · anonymized report</div>
      <h1 className="text-2xl font-semibold text-strong">{r.title}</h1>
      <p className="text-sm text-slate-400">{fmtDate(r.date)}</p>
      <div className="mt-6 grid gap-6 md:grid-cols-3">
        <Card><div className={`text-5xl font-semibold ${scoreColor(r.score)}`}>{r.score}</div><div className="text-sm text-slate-400">Grade {r.grade}</div></Card>
        <Card className="md:col-span-2" title="Categories">{r.scoreBreakdown?.categories.map((c) => <div key={c.category} className="flex justify-between py-1 text-sm"><span className="text-slate-300">{CATEGORY_LABEL[c.category]}</span><b className={scoreColor(c.score)}>{c.score}</b></div>)}</Card>
      </div>
      <Card className="mt-6" title={`Findings (${r.findings.length})`}>
        <div className="space-y-4">{r.findings.map((f) => (
          <div key={f.testId} className="border-b border-navy-800 pb-4 last:border-0">
            <div className="flex flex-wrap items-center gap-2"><SeverityBadge s={f.severity} /><VerdictBadge v={f.verdict} /><span className="font-medium text-strong">{f.test}</span><span className="text-xs text-slate-500">{CATEGORY_LABEL[f.category]}</span></div>
            <ul className="mt-2 list-disc pl-5 text-sm text-slate-400">{f.remediation.slice(0, 3).map((m, i) => <li key={i}>{m}</li>)}</ul>
          </div>
        ))}</div>
      </Card>
    </div>
  );
}
