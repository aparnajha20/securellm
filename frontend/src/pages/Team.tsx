import { useEffect, useState } from 'react';
import { UserPlus, Trash2 } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { fmtDate, timeAgo } from '../lib/format';
import type { Role } from '../lib/types';
import { Alert, Badge, Card, Input, PageHeader, Select, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';

type Member = { id: string; role: Role; joinedAt: string; user: { id: string; name: string; email: string; lastLoginAt: string | null } };
type Data = { members: Member[]; invitations: { id: string; email: string; role: Role; expiresAt: string }[]; limit: number };
type Audit = { id: string; action: string; target: string | null; actorName: string; createdAt: string; meta: Record<string, unknown> | null };

export default function Team() {
  const { me, can, refresh } = useAuth();
  const [d, setD] = useState<Data | null>(null);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'MEMBER' | 'ADMIN'>('MEMBER');
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const owner = me && ['OWNER', 'INDIVIDUAL'].includes(me.role);

  const load = () => {
    api.get('/team').then((r) => setD(r.data)).catch((e) => setError(errMsg(e)));
    if (can('ADMIN')) api.get('/team/audit-log').then((r) => setAudit(r.data)).catch(() => {});
  };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    setError(''); setOk('');
    try { await fn(); setOk(msg); load(); refresh(); } catch (e) { setError(errMsg(e)); }
  };

  if (!d) return error ? <Alert>{error}</Alert> : <Spinner />;
  return (
    <>
      <PageHeader title="Team Management" subtitle={`${d.members.length} of ${d.limit} seats used on your plan`} />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {ok && <div className="mb-4"><Alert tone="success">{ok}</Alert></div>}
      {can('ADMIN') && (
        <Card className="mb-6" title="Invite a teammate">
          <div className="flex flex-wrap gap-2">
            <Input type="email" placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} className="max-w-sm" />
            <Select value={role} onChange={(e) => setRole(e.target.value as 'MEMBER' | 'ADMIN')} className="w-40"><option value="MEMBER">Team member</option>{owner && <option value="ADMIN">Admin</option>}</Select>
            <button className="btn-primary" disabled={!/^\S+@\S+\.\S+$/.test(email)} onClick={() => act(() => api.post('/team/invitations', { email, role }).then(() => setEmail('')), `Invitation sent to ${email}`)}><UserPlus className="h-4 w-4" />Send invite</button>
          </div>
          <p className="mt-2 text-xs text-slate-500">Members can view everything, run scans and triage findings. Admins can also manage projects, credentials, tests, tokens and members. Only the owner manages billing.</p>
        </Card>
      )}
      <Card title="Members" pad={false}>
        <table className="w-full">
          <thead className="border-b border-navy-700"><tr><th className="th">Name</th><th className="th">Role</th><th className="th">Joined</th><th className="th">Last sign-in</th><th className="th"></th></tr></thead>
          <tbody className="divide-y divide-navy-800">
            {d.members.map((m) => {
              const editable = can('ADMIN') && !['OWNER', 'INDIVIDUAL'].includes(m.role) && m.user.id !== me?.user.id && (owner || m.role === 'MEMBER');
              return (
                <tr key={m.id}>
                  <td className="td"><div className="text-slate-100">{m.user.name}{m.user.id === me?.user.id && <span className="text-slate-500"> (you)</span>}</div><div className="text-xs text-slate-500">{m.user.email}</div></td>
                  <td className="td">{editable && owner ? (
                    <Select value={m.role} className="w-36 py-1" onChange={(e) => act(() => api.patch(`/team/members/${m.id}`, { role: e.target.value }), 'Role updated')}><option value="MEMBER">Team member</option><option value="ADMIN">Admin</option></Select>
                  ) : <Badge tone={['OWNER', 'INDIVIDUAL'].includes(m.role) ? 'cyan' : 'slate'}>{m.role === 'INDIVIDUAL' ? 'owner' : m.role.toLowerCase()}</Badge>}</td>
                  <td className="td text-xs text-slate-400">{fmtDate(m.joinedAt, false)}</td>
                  <td className="td text-xs text-slate-400">{timeAgo(m.user.lastLoginAt)}</td>
                  <td className="td text-right">{editable && <button className="btn-ghost p-2 text-red-300" aria-label="Remove" onClick={() => confirm(`Remove ${m.user.name}?`) && act(() => api.delete(`/team/members/${m.id}`), 'Member removed')}><Trash2 className="h-4 w-4" /></button>}</td>
                </tr>
              );
            })}
            {d.invitations.map((i) => (
              <tr key={i.id}>
                <td className="td"><div className="text-slate-300">{i.email}</div><div className="text-xs text-slate-500">Invitation pending · expires {fmtDate(i.expiresAt, false)}</div></td>
                <td className="td"><Badge tone="amber">{i.role.toLowerCase()} (invited)</Badge></td><td className="td" /><td className="td" />
                <td className="td text-right">{can('ADMIN') && <button className="btn-ghost text-xs text-red-300" onClick={() => act(() => api.delete(`/team/invitations/${i.id}`), 'Invitation revoked')}>Revoke</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {can('ADMIN') && (
        <Card className="mt-6" title="Audit log" pad={false}>
          {!audit.length ? <p className="px-5 py-6 text-sm text-slate-500">No activity yet.</p> : (
            <div className="scrollbar-thin max-h-96 divide-y divide-navy-800 overflow-y-auto">{audit.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-xs">
                <span><b className="text-slate-200">{a.actorName}</b> <span className="font-mono text-accent">{a.action}</span> {a.meta && <span className="text-slate-500">{JSON.stringify(a.meta).slice(0, 80)}</span>}</span>
                <span className="shrink-0 text-slate-500">{fmtDate(a.createdAt)}</span>
              </div>
            ))}</div>
          )}
        </Card>
      )}
    </>
  );
}
