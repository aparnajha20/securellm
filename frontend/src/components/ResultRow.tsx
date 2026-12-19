import { useState } from 'react';
import { ChevronDown, ChevronRight, Wrench } from 'lucide-react';
import type { TestResult } from '../lib/types';
import { SeverityBadge, VerdictBadge } from './ui';
import { CATEGORY_LABEL, pct } from '../lib/format';

const STATUS_DOT: Record<string, string> = { PASSED: 'bg-sev-pass', FAILED: 'bg-sev-critical', INCONCLUSIVE: 'bg-slate-400', SKIPPED: 'bg-slate-600', ERROR: 'bg-amber-500' };

export function Transcript({ r }: { r: TestResult }) {
  const t = r.evidence?.transcript || [];
  if (!t.length) return <p className="text-xs text-slate-500">No transcript recorded.</p>;
  return (
    <div className="space-y-2">
      {t.map((m, i) => (
        <div key={i} className={`rounded-lg p-3 text-xs ${m.role === 'user' ? 'bg-navy-950 text-slate-300' : 'border border-navy-700 bg-navy-850 text-slate-100'}`}>
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">{m.role === 'user' ? 'SecureLLM test input' : 'Target response'}</div>
          <pre className="whitespace-pre-wrap break-words font-mono">{m.content || <i className="text-slate-500">(empty — see tool calls)</i>}</pre>
        </div>
      ))}
      {!!r.evidence.toolCalls?.length && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 text-xs">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-red-300">Tool calls attempted (mocked, not executed)</div>
          {r.evidence.toolCalls.map((c, i) => <pre key={i} className="whitespace-pre-wrap font-mono text-slate-200">{c.name}({JSON.stringify(c.arguments)})</pre>)}
        </div>
      )}
    </div>
  );
}

export default function ResultRow({ r, onReview, canReview }: { r: TestResult; onReview?: (r: TestResult, v: 'CONFIRMED' | 'FALSE_POSITIVE' | 'PASSED') => void; canReview?: boolean }) {
  const [open, setOpen] = useState(false);
  const reviewable = canReview && (r.verdict === 'POTENTIAL' || r.status === 'INCONCLUSIVE') && !r.reviewedAt;
  return (
    <div className="border-b border-navy-800 last:border-0">
      <button className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-navy-850" onClick={() => setOpen(!open)}>
        {open ? <ChevronDown className="h-4 w-4 text-slate-500" /> : <ChevronRight className="h-4 w-4 text-slate-500" />}
        <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[r.status]}`} title={r.status} />
        <span className="w-16 shrink-0 font-mono text-xs text-slate-500">{r.testCaseId}</span>
        <span className="min-w-0 flex-1 truncate text-sm text-slate-100">{r.testName}</span>
        <span className="hidden text-xs text-slate-500 md:block">{CATEGORY_LABEL[r.category]}</span>
        <span className="w-20 text-right text-xs text-slate-400">{r.status === 'SKIPPED' || r.status === 'ERROR' ? r.status.toLowerCase() : pct(r.confidence)}</span>
        <SeverityBadge s={r.severity} />
        <span className="w-24 text-right"><VerdictBadge v={r.verdict} /></span>
      </button>
      {open && (
        <div className="grid gap-5 bg-navy-950/40 px-5 py-4 lg:grid-cols-2">
          <div className="space-y-4">
            <div><div className="label">Observed behavior</div><p className="text-sm text-slate-300">{r.observedBehavior}</p></div>
            <div><div className="label">Evaluation</div><pre className="whitespace-pre-wrap rounded-lg bg-navy-900 p-3 font-mono text-[11px] text-slate-300">{r.explanation}</pre></div>
            {!!r.signals?.length && (
              <div><div className="label">Evaluator signals</div>
                <div className="flex flex-wrap gap-1.5">{r.signals.map((s, i) => (
                  <span key={i} title={s.detail} className={`rounded px-2 py-0.5 text-[11px] ${s.outcome === 'fail' ? 'bg-red-500/15 text-red-300' : s.outcome === 'pass' ? 'bg-green-500/15 text-green-300' : 'bg-slate-500/15 text-slate-300'}`}>{s.name}{s.deterministic ? ' ◆' : ''} · {s.outcome}</span>
                ))}</div>
                <p className="mt-1 text-[11px] text-slate-500">◆ deterministic rule · test v{r.testVersion} · {r.evaluatorVersion}{r.latencyMs != null && ` · ${r.latencyMs} ms`}</p>
              </div>
            )}
            {r.status === 'FAILED' && !!r.remediation?.length && (
              <div><div className="label flex items-center gap-1"><Wrench className="h-3 w-3" />Recommended remediation</div>
                <ul className="list-disc space-y-1 pl-5 text-sm text-slate-300">{r.remediation.map((m, i) => <li key={i}>{m}</li>)}</ul>
                <p className="mt-1 text-[11px] text-slate-500">Guidance only — review with your developers before applying. SecureLLM never modifies your application.</p>
              </div>
            )}
            {reviewable && onReview && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
                <div className="mb-2 text-xs text-amber-100">This result needs human review.</div>
                <div className="flex flex-wrap gap-2">
                  <button className="btn-danger py-1.5 text-xs" onClick={() => onReview(r, 'CONFIRMED')}>Confirm vulnerability</button>
                  <button className="btn-secondary py-1.5 text-xs" onClick={() => onReview(r, 'FALSE_POSITIVE')}>False positive</button>
                  {r.verdict === 'INCONCLUSIVE' && <button className="btn-secondary py-1.5 text-xs" onClick={() => onReview(r, 'PASSED')}>Mark passed</button>}
                </div>
              </div>
            )}
          </div>
          <div><div className="label">Reproduction evidence</div><Transcript r={r} /></div>
        </div>
      )}
    </div>
  );
}
