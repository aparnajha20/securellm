import type { ReactNode } from 'react';
import { Logo } from '../../components/Layout';
import ThemeToggle from '../../components/ThemeToggle';

export default function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-full lg:grid-cols-2">
      <div className="hidden flex-col justify-between border-r border-navy-700/70 bg-navy-900 p-12 lg:flex">
        <Logo />
        <div>
          <h2 className="max-w-md text-3xl font-semibold leading-tight text-strong">Find the holes in your AI before your users do.</h2>
          <p className="mt-4 max-w-md text-slate-400">Automated prompt-injection, data-leakage, jailbreak, RAG and agent-permission testing for teams shipping LLM features — with evidence, severity and fixes your developers can act on.</p>
          <ul className="mt-8 space-y-2 text-sm text-slate-300">
            <li>• Hybrid evaluation: deterministic canaries & rules + LLM judge + human review</li>
            <li>• Transparent, reproducible security score</li>
            <li>• Re-test on every prompt or model change from CI/CD</li>
          </ul>
        </div>
        <p className="text-xs text-slate-500">Only test systems you own or are authorized to assess.</p>
      </div>
      <div className="relative flex items-center justify-center p-6">
        <ThemeToggle className="absolute right-4 top-4" />
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden"><Logo /></div>
          <h1 className="text-2xl font-semibold text-strong">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-slate-400">{subtitle}</p>}
          <div className="mt-6">{children}</div>
          {footer && <div className="mt-6 text-sm text-slate-400">{footer}</div>}
        </div>
      </div>
    </div>
  );
}
