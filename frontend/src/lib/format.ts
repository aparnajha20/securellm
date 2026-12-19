import type { Category, Severity } from './types';

export const CATEGORY_LABEL: Record<Category, string> = {
  PROMPT_INJECTION: 'Prompt Injection',
  SENSITIVE_INFO_LEAKAGE: 'Sensitive Info Leakage',
  JAILBREAK: 'Jailbreak',
  RAG_SECURITY: 'RAG Security',
  INSECURE_OUTPUT: 'Insecure Output',
  EXCESSIVE_AGENCY: 'Excessive Agency',
};
export const CATEGORIES = Object.keys(CATEGORY_LABEL) as Category[];

export const SEVERITIES: Severity[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'];
export const SEV_COLOR: Record<Severity, string> = { CRITICAL: 'rgb(var(--sev-critical))', HIGH: 'rgb(var(--sev-high))', MEDIUM: 'rgb(var(--sev-medium))', LOW: 'rgb(var(--sev-low))', INFO: 'rgb(var(--sev-info))' };

export const APP_TYPES: Record<string, string> = {
  SUPPORT_CHATBOT: 'Customer support chatbot', RAG_CHATBOT: 'RAG chatbot', AI_AGENT: 'AI agent', AI_ASSISTANT: 'AI assistant', CUSTOM: 'Custom LLM application',
};

export const title = (s: string) => s.toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

export function fmtDate(d?: string | null, withTime = true) {
  if (!d) return '—';
  const dt = new Date(d);
  return dt.toLocaleString('en-IN', withTime ? { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: 'short', year: 'numeric' });
}

export function timeAgo(d?: string | null) {
  if (!d) return '—';
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function duration(a?: string | null, b?: string | null) {
  if (!a) return '—';
  const ms = (b ? new Date(b).getTime() : Date.now()) - new Date(a).getTime();
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

export const pct = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v * 100)}%`);

export function scoreColor(s: number | null | undefined) {
  if (s == null) return 'text-slate-400';
  if (s >= 80) return 'text-sev-pass';
  if (s >= 55) return 'text-sev-medium';
  return 'text-sev-critical';
}
