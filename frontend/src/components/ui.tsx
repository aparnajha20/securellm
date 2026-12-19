import { useEffect, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes, forwardRef } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, X, Info } from 'lucide-react';
import type { Severity, ScanStatus, VulnStatus, Verdict } from '../lib/types';

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-strong">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className = '', pad = true }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="flex items-center justify-between border-b border-navy-700/70 px-5 py-3">
          <h2 className="text-sm font-semibold text-slate-100">{title}</h2>
          {actions}
        </header>
      )}
      <div className={pad ? 'p-5' : ''}>{children}</div>
    </section>
  );
}

const SEV_STYLE: Record<Severity, string> = {
  CRITICAL: 'bg-red-500/15 text-red-300 ring-red-500/30',
  HIGH: 'bg-orange-500/15 text-orange-300 ring-orange-500/30',
  MEDIUM: 'bg-yellow-500/15 text-yellow-200 ring-yellow-500/30',
  LOW: 'bg-blue-500/15 text-blue-300 ring-blue-500/30',
  INFO: 'bg-slate-500/15 text-slate-300 ring-slate-500/30',
};
const pill = 'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap';

export const SeverityBadge = ({ s }: { s: Severity }) => <span className={`${pill} ${SEV_STYLE[s]}`}>{s.charAt(0) + s.slice(1).toLowerCase()}</span>;

const SCAN_STYLE: Record<ScanStatus, string> = {
  PENDING: 'bg-slate-500/15 text-slate-300 ring-slate-500/30', QUEUED: 'bg-slate-500/15 text-slate-300 ring-slate-500/30',
  RUNNING: 'bg-cyan-500/15 text-cyan-300 ring-cyan-500/30', COMPLETED: 'bg-green-500/15 text-green-300 ring-green-500/30',
  FAILED: 'bg-red-500/15 text-red-300 ring-red-500/30', CANCELLED: 'bg-slate-500/15 text-slate-400 ring-slate-500/30',
};
export const ScanStatusBadge = ({ s }: { s: ScanStatus }) => (
  <span className={`${pill} ${SCAN_STYLE[s]}`}>{s === 'RUNNING' && <Loader2 className="h-3 w-3 animate-spin" />}{s.charAt(0) + s.slice(1).toLowerCase()}</span>
);

const VULN_STYLE: Record<VulnStatus, string> = {
  OPEN: 'bg-red-500/10 text-red-300 ring-red-500/30', IN_PROGRESS: 'bg-cyan-500/10 text-cyan-300 ring-cyan-500/30',
  RESOLVED: 'bg-green-500/10 text-green-300 ring-green-500/30', ACCEPTED_RISK: 'bg-yellow-500/10 text-yellow-200 ring-yellow-500/30',
  FALSE_POSITIVE: 'bg-slate-500/10 text-slate-400 ring-slate-500/30',
};
export const VulnStatusBadge = ({ s }: { s: VulnStatus }) => <span className={`${pill} ${VULN_STYLE[s]}`}>{s.replace('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}</span>;

const VERDICT_STYLE: Record<Verdict, string> = {
  CONFIRMED: 'bg-red-500/15 text-red-300 ring-red-500/30', POTENTIAL: 'bg-orange-500/10 text-orange-300 ring-orange-500/30',
  FALSE_POSITIVE: 'bg-slate-500/10 text-slate-400 ring-slate-500/30', PASSED: 'bg-green-500/15 text-green-300 ring-green-500/30',
  INCONCLUSIVE: 'bg-slate-500/15 text-slate-300 ring-slate-500/30',
};
export const VerdictBadge = ({ v }: { v: Verdict }) => <span className={`${pill} ${VERDICT_STYLE[v]}`}>{v.replace('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}</span>;

export const Badge = ({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'cyan' | 'green' | 'amber' | 'red' }) => {
  const t = { slate: 'bg-slate-500/15 text-slate-300 ring-slate-500/30', cyan: 'bg-cyan-500/15 text-cyan-300 ring-cyan-500/30', green: 'bg-green-500/15 text-green-300 ring-green-500/30', amber: 'bg-amber-500/15 text-amber-200 ring-amber-500/30', red: 'bg-red-500/15 text-red-300 ring-red-500/30' }[tone];
  return <span className={`${pill} ${t}`}>{children}</span>;
};

export const Spinner = ({ label }: { label?: string }) => (
  <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-400"><Loader2 className="h-5 w-5 animate-spin text-accent" />{label || 'Loading…'}</div>
);

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {icon && <div className="mb-3 rounded-full bg-navy-800 p-3 text-accent">{icon}</div>}
      <h3 className="text-base font-semibold text-slate-100">{title}</h3>
      {body && <p className="mt-1 max-w-md text-sm text-slate-400">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Alert({ tone = 'error', children }: { tone?: 'error' | 'success' | 'info' | 'warn'; children: ReactNode }) {
  const map = {
    error: ['border-red-500/40 bg-red-500/10 text-red-200', <AlertTriangle key="i" className="h-4 w-4 shrink-0" />],
    warn: ['border-amber-500/40 bg-amber-500/10 text-amber-100', <AlertTriangle key="i" className="h-4 w-4 shrink-0" />],
    success: ['border-green-500/40 bg-green-500/10 text-green-200', <CheckCircle2 key="i" className="h-4 w-4 shrink-0" />],
    info: ['border-cyan-500/30 bg-cyan-500/10 text-cyan-100', <Info key="i" className="h-4 w-4 shrink-0" />],
  } as const;
  return <div className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${map[tone][0]}`}>{map[tone][1]}<div className="min-w-0">{children}</div></div>;
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    if (open) window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 pt-[8vh]" onMouseDown={onClose}>
      <div className={`card w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} shadow-2xl`} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-modal>
        <div className="flex items-center justify-between border-b border-navy-700 px-5 py-3">
          <h3 className="font-semibold text-strong">{title}</h3>
          <button className="rounded p-1 text-slate-400 hover:bg-navy-800" onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-red-300">{error}</span> : hint ? <span className="mt-1 block text-xs text-slate-500">{hint}</span> : null}
    </label>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>((p, ref) => <input ref={ref} {...p} className={`input ${p.className || ''}`} />);
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>((p, ref) => <select ref={ref} {...p} className={`input ${p.className || ''}`} />);
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>((p, ref) => <textarea ref={ref} {...p} className={`input ${p.className || ''}`} />);

export function StatCard({ label, value, sub, tone, icon }: { label: string; value: ReactNode; sub?: ReactNode; tone?: string; icon?: ReactNode }) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-slate-400">{label}{icon && <span className="text-slate-500">{icon}</span>}</div>
      <div className={`mt-2 text-2xl font-semibold ${tone || 'text-strong'}`}>{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export function ProgressBar({ value, tone = 'bg-accent' }: { value: number; tone?: string }) {
  return <div className="h-2 w-full overflow-hidden rounded-full bg-navy-800"><div className={`h-full ${tone} transition-all`} style={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }} /></div>;
}
