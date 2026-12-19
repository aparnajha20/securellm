import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FolderPlus, Play, FileText, ShieldAlert, ScanSearch, FolderKanban, CheckCircle2, AlertOctagon, Gauge } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { CATEGORY_LABEL, SEVERITIES, SEV_COLOR, fmtDate, pct, timeAgo, scoreColor } from '../lib/format';
import type { Category, Severity, Scan, Vulnerability } from '../lib/types';
import { Alert, Card, EmptyState, PageHeader, ScanStatusBadge, SeverityBadge, Spinner, StatCard } from '../components/ui';
import { ActivityBars, HBarChart, ScoreLine } from '../components/charts';
import { useAuth } from '../context/AuthContext';

interface Dash {
  totals: { projects: number; scans: number; vulnerabilities: number; criticalOpen: number; resolved: number; passRate: number | null };
  vulnsBySeverity: { severity: Severity; count: number }[];
  vulnsByCategory: { category: Category; count: number }[];
  scoreOverTime: { scanId: string; number: number; project: string; score: number; date: string }[];
  scanActivity: { date: string; completed: number; failed: number; other: number }[];
  recentScans: Scan[]; recentVulns: Vulnerability[]; recentResolved: Vulnerability[]; failedScans: Scan[];
}

export default function Overview() {
  const [d, setD] = useState<Dash | null>(null);
  const [error, setError] = useState('');
  const { me } = useAuth();
  useEffect(() => { api.get('/dashboard').then((r) => setD(r.data)).catch((e) => setError(errMsg(e))); }, []);
  if (error) return <Alert>{error}</Alert>;
  if (!d) return <Spinner />;

  const latestReportScan = d.recentScans.find((s) => s.status === 'COMPLETED');
  const actions = (
    <>
      <Link to="/projects/new" className="btn-secondary"><FolderPlus className="h-4 w-4" />Add project</Link>
      <Link to="/scans?new=1" className="btn-primary"><Play className="h-4 w-4" />Start scan</Link>
      {latestReportScan && <Link to={`/scans/${latestReportScan.id}`} className="btn-secondary"><FileText className="h-4 w-4" />Latest report</Link>}
    </>
  );

  if (d.totals.projects === 0) {
    return (
      <>
        <PageHeader title={`Welcome, ${me?.user.name.split(' ')[0]}`} subtitle="Your security overview will appear here after your first scan." />
        <Card>
          <EmptyState icon={<ShieldAlert className="h-6 w-6" />} title="No AI applications yet"
            body="Add your chatbot, RAG assistant or agent endpoint, confirm you're authorized to test it, and run your first scan. Nothing on this dashboard is sample data."
            action={<Link to="/projects/new" className="btn-primary"><FolderPlus className="h-4 w-4" />Add your first project</Link>} />
        </Card>
      </>
    );
  }

  const sevData = SEVERITIES.map((s) => ({ label: s.charAt(0) + s.slice(1).toLowerCase(), value: d.vulnsBySeverity.find((x) => x.severity === s)?.count || 0, color: SEV_COLOR[s] }));
  const catData = (Object.keys(CATEGORY_LABEL) as Category[]).map((c) => ({ label: CATEGORY_LABEL[c], value: d.vulnsByCategory.find((x) => x.category === c)?.count || 0 }));
  const scoreData = d.scoreOverTime.map((s) => ({ label: `#${s.number}`, score: s.score, name: `${s.project} · scan #${s.number} · ${fmtDate(s.date, false)}` }));
  const activity = d.scanActivity.map((a) => ({ ...a, label: new Date(a.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) }));
  const openTotal = sevData.reduce((a, b) => a + b.value, 0);

  return (
    <>
      <PageHeader title="Overview" subtitle={`Security posture for ${me?.org.name}`} actions={actions} />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Projects" value={d.totals.projects} icon={<FolderKanban className="h-4 w-4" />} />
        <StatCard label="Scans" value={d.totals.scans} icon={<ScanSearch className="h-4 w-4" />} />
        <StatCard label="Vulnerabilities" value={d.totals.vulnerabilities} sub={`${openTotal} open`} icon={<ShieldAlert className="h-4 w-4" />} />
        <StatCard label="Critical open" value={d.totals.criticalOpen} tone={d.totals.criticalOpen ? 'text-sev-critical' : 'text-strong'} icon={<AlertOctagon className="h-4 w-4" />} />
        <StatCard label="Resolved" value={d.totals.resolved} tone="text-sev-pass" icon={<CheckCircle2 className="h-4 w-4" />} />
        <StatCard label="Test pass rate" value={pct(d.totals.passRate)} sub="completed scans" icon={<Gauge className="h-4 w-4" />} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Open vulnerabilities by severity">{openTotal ? <HBarChart data={sevData} /> : <EmptyState title="No open vulnerabilities" body="Nice. Keep re-testing after every change." />}</Card>
        <Card title="Security score over time">{scoreData.length ? <ScoreLine data={scoreData} /> : <EmptyState title="No completed scans yet" />}</Card>
        <Card title="Scan activity (last 90 days)">{activity.length ? <ActivityBars data={activity} /> : <EmptyState title="No scans in this period" />}</Card>
        <Card title="Open vulnerabilities by category">{openTotal ? <HBarChart data={catData} /> : <EmptyState title="No open vulnerabilities" />}</Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Latest scans" pad={false} actions={<Link to="/scans" className="text-xs link">View all</Link>}>
          <List empty="No scans yet" items={d.recentScans.map((s) => (
            <Link key={s.id} to={`/scans/${s.id}`} className="flex items-center justify-between px-5 py-3 hover:bg-navy-850">
              <div><div className="text-sm text-slate-100">{s.project?.name} <span className="text-slate-500">#{s.number}</span></div><div className="text-xs text-slate-500">{timeAgo(s.createdAt)} · {s.source.toLowerCase()}</div></div>
              <div className="flex items-center gap-3">{s.score != null && <span className={`text-sm font-semibold ${scoreColor(s.score)}`}>{s.score}</span>}<ScanStatusBadge s={s.status} /></div>
            </Link>
          ))} />
        </Card>
        <Card title="Recently detected vulnerabilities" pad={false} actions={<Link to="/vulnerabilities" className="text-xs link">View all</Link>}>
          <List empty="No vulnerabilities detected" items={d.recentVulns.map((v) => (
            <Link key={v.id} to={`/vulnerabilities/${v.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-navy-850">
              <div className="min-w-0"><div className="truncate text-sm text-slate-100">{v.title}</div><div className="text-xs text-slate-500">{v.project.name} · {timeAgo(v.firstDetectedAt)}</div></div>
              <SeverityBadge s={v.severity} />
            </Link>
          ))} />
        </Card>
        <Card title="Recently resolved" pad={false}>
          <List empty="Nothing resolved yet" items={d.recentResolved.map((v) => (
            <Link key={v.id} to={`/vulnerabilities/${v.id}`} className="flex items-center justify-between px-5 py-3 hover:bg-navy-850">
              <div className="min-w-0"><div className="truncate text-sm text-slate-100">{v.title}</div><div className="text-xs text-slate-500">{v.project.name} · resolved {timeAgo(v.resolvedAt)}</div></div>
              <CheckCircle2 className="h-4 w-4 text-sev-pass" />
            </Link>
          ))} />
        </Card>
        <Card title="Failed scan jobs" pad={false}>
          <List empty="No failed scans" items={d.failedScans.map((s) => (
            <Link key={s.id} to={`/scans/${s.id}`} className="block px-5 py-3 hover:bg-navy-850">
              <div className="flex items-center justify-between"><span className="text-sm text-slate-100">{s.project?.name} #{s.number}</span><span className="text-xs text-slate-500">{timeAgo(s.createdAt)}</span></div>
              <div className="mt-0.5 truncate text-xs text-red-300">{s.errorMessage}</div>
            </Link>
          ))} />
        </Card>
      </div>
    </>
  );
}

function List({ items, empty }: { items: JSX.Element[]; empty: string }) {
  return items.length ? <div className="divide-y divide-navy-800">{items}</div> : <div className="px-5 py-8 text-center text-sm text-slate-500">{empty}</div>;
}
