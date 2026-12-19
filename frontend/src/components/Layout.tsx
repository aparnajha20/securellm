import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, FolderKanban, ScanSearch, ShieldAlert, FileText, Library, Plug, Users, CreditCard, Settings,
  Search, Bell, HelpCircle, LogOut, ChevronDown, Menu, ShieldCheck, Check,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { timeAgo } from '../lib/format';
import ThemeToggle from './ThemeToggle';
import { Modal } from './ui';

const NAV = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/scans', label: 'Security Scans', icon: ScanSearch },
  { to: '/vulnerabilities', label: 'Vulnerabilities', icon: ShieldAlert },
  { to: '/reports', label: 'Reports', icon: FileText },
  { to: '/tests', label: 'Test Library', icon: Library },
  { to: '/integrations', label: 'Integrations', icon: Plug },
  { to: '/team', label: 'Team Management', icon: Users },
  { to: '/billing', label: 'Billing', icon: CreditCard },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/10 ring-1 ring-accent/40"><ShieldCheck className="h-5 w-5 text-accent" /></div>
      <span className="text-[17px] font-semibold tracking-tight text-strong">Secure<span className="text-accent">LLM</span></span>
    </div>
  );
}

export default function Layout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  return (
    <div className="flex h-full">
      <aside className={`fixed inset-y-0 left-0 z-40 w-60 shrink-0 border-r border-navy-700/70 bg-navy-900 transition-transform lg:static lg:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex h-16 items-center px-5"><Logo /></div>
        <nav className="space-y-0.5 px-3 py-2">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} onClick={() => setMobileOpen(false)}
              className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${isActive ? 'bg-accent/10 font-medium text-accent' : 'text-slate-400 hover:bg-navy-800 hover:text-slate-200'}`}>
              <Icon className="h-4 w-4" />{label}
            </NavLink>
          ))}
        </nav>
        <PlanBox />
      </aside>
      {mobileOpen && <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setMobileOpen(false)} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onMenu={() => setMobileOpen(true)} />
        <main className="scrollbar-thin flex-1 overflow-y-auto px-4 py-6 sm:px-8"><div className="mx-auto max-w-7xl"><Outlet /></div></main>
      </div>
    </div>
  );
}

function PlanBox() {
  const { me } = useAuth();
  if (!me) return null;
  return (
    <div className="absolute inset-x-3 bottom-4 rounded-lg border border-navy-700 bg-navy-850 p-3 text-xs">
      <div className="flex items-center justify-between"><span className="text-slate-400">Plan</span><span className="font-semibold text-accent">{me.org.plan}</span></div>
      {me.org.plan === 'FREE' && <Link to="/billing" className="mt-2 block text-slate-300 hover:text-accent">Upgrade for CI/CD & full library →</Link>}
    </div>
  );
}

function Topbar({ onMenu }: { onMenu: () => void }) {
  return (
    <header className="flex h-16 shrink-0 items-center gap-3 border-b border-navy-700/70 bg-navy-900/60 px-4 backdrop-blur sm:px-8">
      <button className="btn-ghost p-2 lg:hidden" onClick={onMenu} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
      <GlobalSearch />
      <div className="ml-auto flex items-center gap-1">
        <ThemeToggle />
        <Notifications />
        <HelpButton />
        <ProfileMenu />
      </div>
    </header>
  );
}

type SearchRes = { projects: { id: string; name: string }[]; vulnerabilities: { id: string; key: string; title: string }[]; scans: { id: string; number: number; status: string }[] };

function GlobalSearch() {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<SearchRes | null>(null);
  const nav = useNavigate();
  useEffect(() => {
    if (!q.trim()) { setRes(null); return; }
    const t = setTimeout(() => api.get<SearchRes>('/search', { params: { q } }).then((r) => setRes(r.data)).catch(() => setRes(null)), 250);
    return () => clearTimeout(t);
  }, [q]);
  const go = (path: string) => { setQ(''); setRes(null); nav(path); };
  const empty = res && !res.projects.length && !res.vulnerabilities.length && !res.scans.length;
  return (
    <div className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search projects, VULN-0001, scan #12…" className="input pl-9" aria-label="Search" />
      {res && (
        <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-lg border border-navy-700 bg-navy-850 shadow-xl">
          {empty && <div className="px-3 py-3 text-sm text-slate-400">No results</div>}
          {res.projects.map((p) => <button key={p.id} onClick={() => go(`/projects/${p.id}`)} className="block w-full px-3 py-2 text-left text-sm hover:bg-navy-800"><span className="text-xs text-slate-500">Project</span> {p.name}</button>)}
          {res.vulnerabilities.map((v) => <button key={v.id} onClick={() => go(`/vulnerabilities/${v.id}`)} className="block w-full px-3 py-2 text-left text-sm hover:bg-navy-800"><span className="font-mono text-xs text-accent">{v.key}</span> {v.title}</button>)}
          {res.scans.map((s) => <button key={s.id} onClick={() => go(`/scans/${s.id}`)} className="block w-full px-3 py-2 text-left text-sm hover:bg-navy-800"><span className="text-xs text-slate-500">Scan</span> #{s.number} · {s.status.toLowerCase()}</button>)}
        </div>
      )}
    </div>
  );
}

function useOutside(onOut: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onOut(); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [onOut]);
  return ref;
}

type Notif = { id: string; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string; type: string };

function Notifications() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ items: Notif[]; unread: number }>({ items: [], unread: 0 });
  const ref = useOutside(() => setOpen(false));
  const nav = useNavigate();
  const load = () => api.get('/notifications').then((r) => setData(r.data)).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, []);
  const toggle = async () => {
    setOpen(!open);
    if (!open && data.unread) { await api.post('/notifications/read-all').catch(() => {}); setData((d) => ({ ...d, unread: 0 })); }
  };
  return (
    <div className="relative" ref={ref}>
      <button className="btn-ghost relative p-2" onClick={toggle} aria-label="Notifications">
        <Bell className="h-5 w-5" />
        {data.unread > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-sev-critical px-1 text-[10px] font-semibold text-white">{data.unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-lg border border-navy-700 bg-navy-850 shadow-xl">
          <div className="border-b border-navy-700 px-4 py-2.5 text-sm font-semibold">Notifications</div>
          <div className="scrollbar-thin max-h-96 overflow-y-auto">
            {!data.items.length && <div className="px-4 py-6 text-center text-sm text-slate-400">You're all caught up.</div>}
            {data.items.map((n) => (
              <button key={n.id} onClick={() => { setOpen(false); if (n.link) nav(n.link); }} className="block w-full border-b border-navy-800 px-4 py-3 text-left hover:bg-navy-800">
                <div className="flex items-center gap-2 text-sm text-slate-100">{n.type === 'scan.failed' && <span className="h-1.5 w-1.5 rounded-full bg-sev-critical" />}{n.title}</div>
                {n.body && <div className="mt-0.5 text-xs text-slate-400">{n.body}</div>}
                <div className="mt-1 text-[11px] text-slate-500">{timeAgo(n.createdAt)}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function HelpButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn-ghost p-2" onClick={() => setOpen(true)} aria-label="Help"><HelpCircle className="h-5 w-5" /></button>
      <Modal open={open} onClose={() => setOpen(false)} title="Getting started with SecureLLM" wide>
        <ol className="list-decimal space-y-3 pl-5 text-sm text-slate-300">
          <li><b className="text-strong">Add a project</b> — point SecureLLM at your chatbot or agent endpoint (OpenAI-compatible or custom JSON) and confirm you are authorized to test it.</li>
          <li><b className="text-strong">Authorize the target</b> — custom domains serve a one-line verification file; hosted model providers are authorized by a successful connection test with your own key.</li>
          <li><b className="text-strong">Seed canaries</b> — put synthetic secrets (e.g. a fake discount code) in your test environment's prompt or documents and list them in the project's test configuration. Leakage tests detect them, including encoded variants. We never try to extract real data.</li>
          <li><b className="text-strong">Run a scan</b> — choose categories; results stream in live. Each test returns pass / fail / inconclusive with evidence and a confidence score.</li>
          <li><b className="text-strong">Triage</b> — review potential findings, assign owners, fix, then click <i>Retest</i>. Resolved issues that reappear are automatically reopened as regressions.</li>
          <li><b className="text-strong">Automate</b> — on Pro, create an API token under Integrations and add the GitHub Action to re-test on every prompt or model change.</li>
        </ol>
        <p className="mt-4 text-xs text-slate-500">Scoring is transparent: see the breakdown on any completed scan. Remediation suggestions are guidance for your developers and are never applied automatically.</p>
      </Modal>
    </>
  );
}

function ProfileMenu() {
  const { me, logout, setMe } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useOutside(() => setOpen(false));
  const nav = useNavigate();
  if (!me) return null;
  const switchOrg = async (orgId: string) => { setMe((await api.post('/auth/switch-org', { orgId })).data); setOpen(false); nav('/'); };
  return (
    <div className="relative" ref={ref}>
      <button className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-navy-800" onClick={() => setOpen(!open)}>
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent/15 text-sm font-semibold text-accent">{me.user.name.charAt(0).toUpperCase()}</div>
        <div className="hidden text-left sm:block"><div className="text-sm leading-tight text-slate-100">{me.user.name}</div><div className="text-[11px] leading-tight text-slate-500">{me.org.name}</div></div>
        <ChevronDown className="h-4 w-4 text-slate-500" />
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-lg border border-navy-700 bg-navy-850 py-1 shadow-xl">
          <div className="border-b border-navy-700 px-4 py-2.5"><div className="text-sm text-strong">{me.user.name}</div><div className="text-xs text-slate-400">{me.user.email}</div><div className="mt-1 text-[11px] uppercase tracking-wide text-accent">{me.role.toLowerCase()}</div></div>
          {me.organizations.length > 1 && (
            <div className="border-b border-navy-700 py-1">
              <div className="px-4 py-1 text-[11px] uppercase tracking-wide text-slate-500">Workspaces</div>
              {me.organizations.map((o) => (
                <button key={o.id} onClick={() => switchOrg(o.id)} className="flex w-full items-center justify-between px-4 py-1.5 text-left text-sm hover:bg-navy-800">{o.name}{o.id === me.org.id && <Check className="h-4 w-4 text-accent" />}</button>
              ))}
            </div>
          )}
          <Link to="/settings" onClick={() => setOpen(false)} className="block px-4 py-2 text-sm hover:bg-navy-800">Account settings</Link>
          <button onClick={() => logout()} className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-red-300 hover:bg-navy-800"><LogOut className="h-4 w-4" />Sign out</button>
        </div>
      )}
    </div>
  );
}
