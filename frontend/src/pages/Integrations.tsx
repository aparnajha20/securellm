import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, GitBranch, KeyRound, Lock, Trash2 } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { fmtDate, timeAgo } from '../lib/format';
import { Alert, Card, Input, PageHeader, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';

type Tok = { id: string; name: string; prefix: string; lastUsedAt: string | null; createdAt: string };

export default function Integrations() {
  const { can } = useAuth();
  const [data, setData] = useState<{ items: Tok[]; ciEnabled: boolean; apiBase: string } | null>(null);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [name, setName] = useState('GitHub Actions');
  const [newToken, setNewToken] = useState('');
  const [error, setError] = useState('');
  const load = () => api.get('/integrations/tokens').then((r) => setData(r.data)).catch((e) => setError(errMsg(e)));
  useEffect(() => { load(); api.get('/projects').then((r) => setProjects(r.data)).catch(() => {}); }, []);

  const create = async () => {
    setError('');
    try { const { data: t } = await api.post('/integrations/tokens', { name }); setNewToken(t.token); load(); } catch (e) { setError(errMsg(e)); }
  };
  const revoke = async (t: Tok) => { if (confirm(`Revoke token "${t.name}"? CI jobs using it will stop working.`)) { await api.delete(`/integrations/tokens/${t.id}`); load(); } };

  if (!data) return error ? <Alert>{error}</Alert> : <Spinner />;
  const pid = projects[0]?.id || '<PROJECT_ID>';
  const workflow = `# .github/workflows/securellm.yml
name: LLM security regression
on:
  pull_request:
    paths: ["prompts/**", "src/ai/**", "model-config.*"]
  workflow_dispatch:
jobs:
  securellm:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Run SecureLLM scan
        env:
          SECURELLM_TOKEN: \${{ secrets.SECURELLM_TOKEN }}
          SECURELLM_API: ${data.apiBase}
        run: |
          curl -fsSL -o securellm-ci.mjs https://raw.githubusercontent.com/<your-org>/securellm/main/cli/securellm-ci.mjs
          node securellm-ci.mjs --project ${pid} --fail-on HIGH --commit "$GITHUB_SHA" --ref "$GITHUB_REF"`;

  return (
    <>
      <PageHeader title="Integrations" subtitle="Re-test automatically on every prompt, model or code change" />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {!data.ciEnabled && <div className="mb-6"><Alert tone="info"><Lock className="mr-1 inline h-3.5 w-3.5" />CI/CD integration is part of the Pro plan. <Link to="/billing" className="underline">Upgrade</Link> to create API tokens.</Alert></div>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={<span className="flex items-center gap-2"><KeyRound className="h-4 w-4" />API tokens</span>}>
          {newToken && (
            <div className="mb-4"><Alert tone="success"><div>Copy this token now — it won't be shown again.</div>
              <div className="mt-2 flex items-center gap-2"><code className="flex-1 break-all rounded bg-navy-950 p-2 text-xs">{newToken}</code><button className="btn-ghost p-2" onClick={() => navigator.clipboard.writeText(newToken)} aria-label="Copy"><Copy className="h-4 w-4" /></button></div>
            </Alert></div>
          )}
          {can('ADMIN') && data.ciEnabled && (
            <div className="mb-4 flex gap-2"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Token name" /><button className="btn-primary shrink-0" onClick={create} disabled={name.trim().length < 2}>Create token</button></div>
          )}
          {!data.items.length ? <p className="text-sm text-slate-500">No active tokens.</p> : (
            <div className="divide-y divide-navy-800">{data.items.map((t) => (
              <div key={t.id} className="flex items-center justify-between py-2.5 text-sm">
                <div><div className="text-slate-100">{t.name}</div><div className="font-mono text-xs text-slate-500">{t.prefix}… · created {fmtDate(t.createdAt, false)} · {t.lastUsedAt ? `used ${timeAgo(t.lastUsedAt)}` : 'never used'}</div></div>
                {can('ADMIN') && <button className="btn-ghost p-2 text-red-300" onClick={() => revoke(t)} aria-label="Revoke"><Trash2 className="h-4 w-4" /></button>}
              </div>
            ))}</div>
          )}
        </Card>
        <Card title="CI/CD API">
          <div className="space-y-3 text-sm text-slate-300">
            <p>Authenticate with <code className="text-accent">Authorization: Bearer sllm_…</code></p>
            <pre className="overflow-x-auto rounded-lg bg-navy-950 p-3 font-mono text-[11px] text-slate-300">{`POST ${data.apiBase}/scans
{ "projectId": "${pid}", "failOn": "HIGH", "commit": "abc123" }

GET  ${data.apiBase}/scans/{id}
→ { status, score, grade, gatePassed, summary, url }`}</pre>
            <p className="text-xs text-slate-500">The gate fails when a <b>confirmed</b> finding at or above <code>failOn</code> severity is found. A failed scan is reported as an error, never as a pass.</p>
          </div>
        </Card>
      </div>
      <Card className="mt-6" title={<span className="flex items-center gap-2"><GitBranch className="h-4 w-4" />GitHub Actions</span>} actions={<button className="btn-ghost py-1 text-xs" onClick={() => navigator.clipboard.writeText(workflow)}><Copy className="h-3.5 w-3.5" />Copy</button>}>
        <p className="mb-3 text-sm text-slate-400">Store the token as the <code className="text-accent">SECURELLM_TOKEN</code> repository secret. The bundled CLI (<code>cli/securellm-ci.mjs</code>, zero dependencies) starts a scan, waits for it and sets the job's exit code from the gate.</p>
        <pre className="overflow-x-auto rounded-lg bg-navy-950 p-4 font-mono text-[11px] leading-relaxed text-slate-300">{workflow}</pre>
      </Card>
    </>
  );
}
