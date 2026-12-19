import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { api, errMsg } from '../lib/api';
import { fmtDate } from '../lib/format';
import { Alert, Card, Field, Input, PageHeader } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { passwordRules } from './auth/Register';

type Sess = { id: string; userAgent: string | null; ip: string | null; createdAt: string; current: boolean };

export default function Settings() {
  const { me, setMe, can, refresh } = useAuth();
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [sessions, setSessions] = useState<Sess[]>([]);
  const profile = useForm<{ name: string }>({ values: { name: me?.user.name || '' } });
  const org = useForm<{ name: string }>({ values: { name: me?.org.name || '' } });
  const pw = useForm<{ currentPassword: string; newPassword: string }>();
  const loadSessions = () => api.get('/auth/sessions').then((r) => setSessions(r.data)).catch(() => {});
  useEffect(() => { loadSessions(); }, []);

  const run = async (fn: () => Promise<unknown>, text: string) => {
    setMsg(null);
    try { await fn(); setMsg({ tone: 'success', text }); } catch (e) { setMsg({ tone: 'error', text: errMsg(e) }); }
  };

  return (
    <>
      <PageHeader title="Settings" subtitle="Your profile, security and workspace" />
      {msg && <div className="mb-4"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Profile">
          <form className="space-y-4" onSubmit={profile.handleSubmit((v) => run(async () => setMe((await api.patch('/auth/profile', v)).data), 'Profile updated'))}>
            <Field label="Name"><Input {...profile.register('name', { required: true, minLength: 2 })} /></Field>
            <Field label="Email" hint="Contact support to change your sign-in email"><Input value={me?.user.email} disabled /></Field>
            <button className="btn-primary">Save</button>
          </form>
        </Card>
        <Card title="Change password">
          <form className="space-y-4" onSubmit={pw.handleSubmit((v) => run(async () => { await api.post('/auth/change-password', v); pw.reset(); loadSessions(); }, 'Password changed. Other sessions were signed out.'))}>
            <Field label="Current password"><Input type="password" autoComplete="current-password" {...pw.register('currentPassword', { required: true })} /></Field>
            <Field label="New password" error={pw.formState.errors.newPassword?.message}><Input type="password" autoComplete="new-password" {...pw.register('newPassword', passwordRules)} /></Field>
            <button className="btn-primary">Update password</button>
          </form>
        </Card>
        {can('ADMIN') && (
          <Card title="Workspace">
            <form className="space-y-4" onSubmit={org.handleSubmit((v) => run(async () => { await api.patch('/team/organization', v); await refresh(); }, 'Workspace renamed'))}>
              <Field label="Workspace name"><Input {...org.register('name', { required: true, minLength: 2 })} /></Field>
              <Field label="Workspace ID"><Input value={me?.org.id} disabled className="font-mono text-xs" /></Field>
              <button className="btn-primary">Save</button>
            </form>
          </Card>
        )}
        <Card title="Active sessions" pad={false}>
          <div className="divide-y divide-navy-800">{sessions.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-3 px-5 py-3 text-xs">
              <div className="min-w-0"><div className="truncate text-slate-200">{s.userAgent || 'Unknown device'}</div><div className="text-slate-500">{s.ip} · signed in {fmtDate(s.createdAt)}</div></div>
              {s.current ? <span className="text-accent">This device</span> : <button className="btn-ghost py-1 text-xs text-red-300" onClick={() => run(async () => { await api.delete(`/auth/sessions/${s.id}`); loadSessions(); }, 'Session revoked')}>Revoke</button>}
            </div>
          ))}</div>
        </Card>
      </div>
    </>
  );
}
