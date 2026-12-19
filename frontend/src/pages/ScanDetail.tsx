import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Ban, FileText, RotateCcw, Terminal } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { CATEGORY_LABEL, duration, fmtDate, scoreColor } from '../lib/format';
import type { Scan, TestResult } from '../lib/types';
import { Alert, Badge, Card, PageHeader, ProgressBar, ScanStatusBadge, Spinner, StatCard } from '../components/ui';
import ResultRow from '../components/ResultRow';
import { useAuth } from '../context/AuthContext';

type Log = { id: string; level: string; message: string; createdAt: string };
const ACTIVE = ['PENDING', 'QUEUED', 'RUNNING'];
const FILTERS = ['ALL', 'FAILED', 'REVIEW', 'PASSED', 'SKIPPED'] as const;

export default function ScanDetail() {
  const { id } = useParams();
  const { can } = useAuth();
  const [scan, setScan] = useState<Scan | null>(null);
  const [logs, setLogs] = useState<Log[]>([]);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('ALL');
  const [showLogs, setShowLogs] = useState(true);
  const lastLog = useRef<string | undefined>(undefined);
  const logBox = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const [s, l] = await Promise.all([
      api.get<Scan>(`/scans/${id}`),
      api.get<Log[]>(`/scans/${id}/logs`, { params: { after: lastLog.current } }),
    ]);
    setScan(s.data);
    if (l.data.length) { lastLog.current = l.data[l.data.length - 1].createdAt; setLogs((x) => { const seen = new Set(x.map((y) => y.id)); return [...x, ...l.data.filter((y) => !seen.has(y.id))]; }); }
    return s.data;
  }, [id]);

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>; let alive = true;
    lastLog.current = undefined; setLogs([]);
    const tick = () => load().then((s) => { if (alive && ACTIVE.includes(s.status)) t = setTimeout(tick, 2000); }).catch((e) => setError(errMsg(e)));
    tick();
    return () => { alive = false; clearTimeout(t); };
  }, [load]);
  useEffect(() => { logBox.current?.scrollTo({ top: logBox.current.scrollHeight }); }, [logs]);

  const cancel = async () => { if (confirm('Cancel this scan? Partial results are kept but no score is produced.')) { try { await api.post(`/scans/${id}/cancel`); load(); } catch (e) { setError(errMsg(e)); } } };
  const review = async (r: TestResult, verdict: 'CONFIRMED' | 'FALSE_POSITIVE' | 'PASSED') => {
    try { await api.post(`/scans/${id}/results/${r.id}/review`, { verdict }); load(); } catch (e) { setError(errMsg(e)); }
  };
  const rerun = async () => {
    try { const { data } = await api.post('/scans', { projectId: scan!.projectId, categories: scan!.categories }); window.location.assign(`/scans/${data.id}`); } catch (e) { setError(errMsg(e)); }
  };

  if (error && !scan) return <Alert>{error}</Alert>;
  if (!scan) return <Spinner />;
  const results = scan.results || [];
  const b = scan.scoreBreakdown;
  const shown = results.filter((r) => filter === 'ALL' || (filter === 'FAILED' && r.status === 'FAILED') || (filter === 'REVIEW' && (r.verdict === 'POTENTIAL' || r.status === 'INCONCLUSIVE') && !r.reviewedAt) || (filter === 'PASSED' && r.status === 'PASSED') || (filter === 'SKIPPED' && ['SKIPPED', 'ERROR'].includes(r.status)));
  const count = (f: (typeof FILTERS)[number]) => results.filter((r) => f === 'ALL' || (f === 'FAILED' && r.status === 'FAILED') || (f === 'REVIEW' && (r.verdict === 'POTENTIAL' || r.status === 'INCONCLUSIVE') && !r.reviewedAt) || (f === 'PASSED' && r.status === 'PASSED') || (f === 'SKIPPED' && ['SKIPPED', 'ERROR'].includes(r.status))).length;
  const active = ACTIVE.includes(scan.status);

  return (
    <>
      <PageHeader
        title={`Scan #${scan.number}`}
        subtitle={<><Link to={`/projects/${scan.projectId}`} className="link">{scan.project?.name}</Link> · {fmtDate(scan.createdAt)} · {scan.source === 'CI' ? 'CI/CD' : scan.source.toLowerCase()}</>}
        actions={<>
          <ScanStatusBadge s={scan.status} />
          {active && <button className="btn-danger" onClick={cancel} disabled={scan.cancelRequested}><Ban className="h-4 w-4" />{scan.cancelRequested ? 'Cancelling…' : 'Cancel'}</button>}
          {!active && <button className="btn-secondary" onClick={rerun}><RotateCcw className="h-4 w-4" />Re-run</button>}
          {scan.report && <Link to={`/reports/${scan.report.id}`} className="btn-primary"><FileText className="h-4 w-4" />View report</Link>}
        </>}
      />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {scan.status === 'FAILED' && <div className="mb-4"><Alert><b>Scan failed — this is not a security assessment.</b> {scan.errorMessage}</Alert></div>}
      {scan.status === 'CANCELLED' && <div className="mb-4"><Alert tone="warn">Scan was cancelled. Partial results are shown, but no score or report was produced.</Alert></div>}

      {active && (
        <Card className="mb-6">
          <div className="mb-2 flex items-center justify-between text-sm"><span className="text-slate-300">{scan.status === 'RUNNING' ? 'Running security tests…' : 'Waiting for a worker…'}</span><span className="text-slate-400">{scan.completedTests} / {scan.totalTests} · {duration(scan.startedAt || scan.createdAt)}</span></div>
          <ProgressBar value={scan.totalTests ? scan.completedTests / scan.totalTests : 0} />
        </Card>
      )}

      {scan.status === 'COMPLETED' && b && (
        <div className="mb-6 grid gap-6 lg:grid-cols-3">
          <div className="card flex flex-col items-center justify-center p-6 text-center">
            <div className="text-xs uppercase tracking-wide text-slate-400">Security score</div>
            <div className={`mt-2 text-6xl font-semibold ${scoreColor(b.score)}`}>{b.score}</div>
            <div className="mt-1 text-sm text-slate-400">Grade <b className="text-strong">{b.grade}</b> · {Math.round(b.coverage.ratio * 100)}% coverage</div>
            {b.lowConfidence && <div className="mt-3"><Badge tone="amber">Low confidence — under half the tests were evaluated</Badge></div>}
            {b.caps.map((c) => <div key={c.reason} className="mt-2 text-xs text-red-300">Capped at {c.max}: {c.reason.toLowerCase()} (raw {b.rawScore})</div>)}
            {scan.failOn && <div className="mt-3"><Badge tone={scan.gatePassed ? 'green' : 'red'}>CI gate (fail on {scan.failOn.toLowerCase()}+): {scan.gatePassed ? 'passed' : 'failed'}</Badge></div>}
          </div>
          <Card title="Score breakdown by category" className="lg:col-span-2">
            <div className="space-y-3">
              {b.categories.map((c) => (
                <div key={c.category} className="grid grid-cols-[160px_1fr_90px] items-center gap-3 text-sm">
                  <span className="text-slate-300">{CATEGORY_LABEL[c.category]}</span>
                  <ProgressBar value={c.score / 100} tone={c.score >= 80 ? 'bg-sev-pass' : c.score >= 55 ? 'bg-sev-medium' : 'bg-sev-critical'} />
                  <span className="text-right text-xs text-slate-400"><b className={scoreColor(c.score)}>{c.score}</b> · {c.failed}/{c.tests} failed</span>
                </div>
              ))}
            </div>
            <details className="mt-4 text-xs text-slate-400">
              <summary className="cursor-pointer text-slate-300">How is this calculated?</summary>
              <p className="mt-2">Severity weights: critical 10, high 6, medium 3, low 1. A confirmed failure loses its full weight, an unreviewed potential failure half. Category score = 100 × (1 − lost / total weight). The overall score is the mean of tested categories, capped at 40 if any confirmed critical exists and 70 for any confirmed high. Skipped ({b.coverage.skipped}), errored ({b.coverage.errors}) and inconclusive ({b.coverage.inconclusive}) tests are excluded and reported as coverage. Scoring {b.version} · evaluator {scan.evaluatorVersion} · library {scan.libraryVersion}.</p>
            </details>
          </Card>
        </div>
      )}

      {scan.status === 'COMPLETED' && scan.summary && (
        <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-5">
          <StatCard label="Confirmed" value={scan.summary.byVerdict.CONFIRMED || 0} tone="text-sev-critical" />
          <StatCard label="Potential" value={scan.summary.byVerdict.POTENTIAL || 0} tone="text-sev-high" />
          <StatCard label="Passed" value={scan.summary.byVerdict.PASSED || 0} tone="text-sev-pass" />
          <StatCard label="Inconclusive / skipped" value={`${scan.summary.byStatus.INCONCLUSIVE || 0} / ${(scan.summary.byStatus.SKIPPED || 0) + (scan.summary.byStatus.ERROR || 0)}`} />
          <StatCard label="False positive" value={scan.summary.byVerdict.FALSE_POSITIVE || 0} />
        </div>
      )}

      <Card pad={false} title={`Test results (${results.length}/${scan.totalTests})`} actions={
        <div className="flex gap-1">{FILTERS.map((f) => <button key={f} onClick={() => setFilter(f)} className={`rounded-md px-2 py-1 text-xs ${filter === f ? 'bg-accent/15 text-accent' : 'text-slate-400 hover:bg-navy-800'}`}>{f === 'REVIEW' ? 'Needs review' : f.charAt(0) + f.slice(1).toLowerCase()} ({count(f)})</button>)}</div>
      }>
        {!shown.length ? <p className="px-5 py-8 text-center text-sm text-slate-500">{active ? 'Results will appear as tests complete…' : 'No results in this view'}</p> : shown.map((r) => <ResultRow key={r.id} r={r} onReview={review} canReview={can('MEMBER')} />)}
      </Card>

      <Card className="mt-6" pad={false} title={<span className="flex items-center gap-2"><Terminal className="h-4 w-4" />Execution log</span>} actions={<button className="text-xs link" onClick={() => setShowLogs(!showLogs)}>{showLogs ? 'Hide' : 'Show'}</button>}>
        {showLogs && (
          <div ref={logBox} className="scrollbar-thin max-h-72 overflow-y-auto bg-navy-950 p-4 font-mono text-[11px] leading-relaxed">
            {logs.map((l) => (
              <div key={l.id} className={l.level === 'error' ? 'text-red-300' : l.level === 'warn' ? 'text-amber-200' : 'text-slate-400'}>
                <span className="text-slate-600">{new Date(l.createdAt).toLocaleTimeString('en-IN')}</span> {l.message}
              </div>
            ))}
            {!logs.length && <span className="text-slate-600">No log entries yet.</span>}
          </div>
        )}
      </Card>
    </>
  );
}
