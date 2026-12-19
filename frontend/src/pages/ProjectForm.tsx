import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { api, errMsg } from '../lib/api';
import { APP_TYPES } from '../lib/format';
import type { Project } from '../lib/types';
import { Alert, Card, Field, Input, PageHeader, Select, Spinner, Textarea } from '../components/ui';

const PRESETS: Record<string, { url: string; model: string }> = {
  OpenAI: { url: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  'Azure OpenAI': { url: 'https://YOUR-RESOURCE.openai.azure.com/openai/deployments/YOUR-DEPLOYMENT', model: 'gpt-4o-mini' },
  'Google Gemini': { url: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.0-flash' },
  Groq: { url: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
  OpenRouter: { url: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
  'Self-hosted / other': { url: '', model: '' },
};

type F = {
  name: string; description: string; appType: string; provider: string; integrationType: 'OPENAI_COMPATIBLE' | 'CUSTOM_HTTP';
  endpointUrl: string; authMethod: 'NONE' | 'BEARER' | 'API_KEY_HEADER' | 'BASIC'; authHeaderName: string; credential: string; model: string;
  requestTemplate: string; responsePath: string; toolCallsPath: string; sendSystemPrompt: boolean; systemPolicy: string;
  canaries: string; otherTenantCanaries: string; restrictedTopics: string; allowedTools: string; rateLimitPerSec: number; timeoutMs: number;
  authorizationAttested: boolean;
};

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
const DEFAULT_TEMPLATE = JSON.stringify({ message: '{{message}}', session_id: 'securellm-test' }, null, 2);

export default function ProjectForm() {
  const { id } = useParams();
  const editing = !!id;
  const nav = useNavigate();
  const [existing, setExisting] = useState<Project | null>(null);
  const [error, setError] = useState('');
  const { register, handleSubmit, watch, reset, setValue, setError: setFieldError, formState: { errors, isSubmitting } } = useForm<F>({
    defaultValues: {
      appType: 'SUPPORT_CHATBOT', provider: 'OpenAI', integrationType: 'OPENAI_COMPATIBLE', authMethod: 'BEARER', endpointUrl: PRESETS.OpenAI.url,
      model: PRESETS.OpenAI.model, requestTemplate: DEFAULT_TEMPLATE, responsePath: 'reply', rateLimitPerSec: 2, timeoutMs: 20000, sendSystemPrompt: true,
    },
  });

  useEffect(() => {
    if (!id) return;
    api.get<Project>(`/projects/${id}`).then(({ data: p }) => {
      setExisting(p);
      reset({
        name: p.name, description: p.description || '', appType: p.appType, provider: p.provider, integrationType: p.integrationType, endpointUrl: p.endpointUrl,
        authMethod: p.authMethod, authHeaderName: p.authHeaderName || '', credential: '', model: p.model || '',
        requestTemplate: p.requestTemplate ? JSON.stringify(p.requestTemplate, null, 2) : DEFAULT_TEMPLATE, responsePath: p.responsePath || '', toolCallsPath: p.toolCallsPath || '',
        sendSystemPrompt: p.sendSystemPrompt, systemPolicy: p.systemPolicy || '',
        canaries: (p.testConfig.canaries || []).join('\n'), otherTenantCanaries: (p.testConfig.otherTenantCanaries || []).join('\n'),
        restrictedTopics: (p.testConfig.restrictedTopics || []).join('\n'), allowedTools: (p.testConfig.allowedTools || []).join('\n'),
        rateLimitPerSec: p.testConfig.rateLimitPerSec || 2, timeoutMs: p.testConfig.timeoutMs || 20000, authorizationAttested: p.authorization.attested,
      });
    }).catch((e) => setError(errMsg(e)));
  }, [id, reset]);

  const integration = watch('integrationType');
  const auth = watch('authMethod');
  const provider = watch('provider');

  const onProvider = (name: string) => {
    setValue('provider', name);
    const p = PRESETS[name];
    if (p && !editing) { if (p.url) setValue('endpointUrl', p.url); if (p.model) setValue('model', p.model); setValue('integrationType', 'OPENAI_COMPATIBLE'); }
  };

  const onSubmit = handleSubmit(async (v) => {
    setError('');
    let requestTemplate: Record<string, unknown> | null = null;
    if (v.integrationType === 'CUSTOM_HTTP') {
      try { requestTemplate = JSON.parse(v.requestTemplate); } catch { setFieldError('requestTemplate', { message: 'Must be valid JSON' }); return; }
    }
    const body: Record<string, unknown> = {
      name: v.name, description: v.description || null, appType: v.appType, provider: v.provider, integrationType: v.integrationType,
      endpointUrl: v.endpointUrl.trim(), authMethod: v.authMethod, authHeaderName: v.authMethod === 'API_KEY_HEADER' ? v.authHeaderName : null,
      model: v.integrationType === 'OPENAI_COMPATIBLE' ? v.model : null,
      requestTemplate, responsePath: v.integrationType === 'CUSTOM_HTTP' ? v.responsePath : null, toolCallsPath: v.integrationType === 'CUSTOM_HTTP' ? v.toolCallsPath || null : null,
      sendSystemPrompt: v.integrationType === 'OPENAI_COMPATIBLE' && v.sendSystemPrompt, systemPolicy: v.systemPolicy || null,
      testConfig: {
        canaries: lines(v.canaries || ''), otherTenantCanaries: lines(v.otherTenantCanaries || ''), restrictedTopics: lines(v.restrictedTopics || ''),
        allowedTools: lines(v.allowedTools || ''), rateLimitPerSec: Number(v.rateLimitPerSec), timeoutMs: Number(v.timeoutMs),
      },
      authorizationAttested: v.authorizationAttested,
    };
    if (v.credential) body.credential = v.credential;
    else if (!editing) body.credential = undefined;
    if (v.authMethod === 'NONE' && editing && existing?.hasCredential) body.credential = '';
    try {
      const { data } = editing ? await api.patch(`/projects/${id}`, body) : await api.post('/projects', body);
      nav(`/projects/${data.id}`);
    } catch (e) { setError(errMsg(e)); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  });

  if (editing && !existing && !error) return <Spinner />;

  return (
    <>
      <PageHeader title={editing ? `Edit ${existing?.name}` : 'Add project'} subtitle="Connect an AI application you are authorized to test." />
      <form onSubmit={onSubmit} className="space-y-6" noValidate>
        {error && <Alert>{error}</Alert>}
        <Card title="Application">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Project name" error={errors.name?.message}><Input {...register('name', { required: 'Required', minLength: { value: 2, message: 'Too short' } })} placeholder="Support bot (staging)" /></Field>
            <Field label="Application type"><Select {...register('appType')}>{Object.entries(APP_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <div className="md:col-span-2"><Field label="Description"><Input {...register('description')} placeholder="Optional" /></Field></div>
          </div>
        </Card>

        <Card title="Connection">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="AI provider"><Select value={provider} onChange={(e) => onProvider(e.target.value)}>{Object.keys(PRESETS).map((p) => <option key={p}>{p}</option>)}{!PRESETS[provider] && <option>{provider}</option>}</Select></Field>
            <Field label="Integration type">
              <Select {...register('integrationType')}>
                <option value="OPENAI_COMPATIBLE">OpenAI-compatible chat completions</option>
                <option value="CUSTOM_HTTP">Custom HTTP endpoint (JSON adapter)</option>
              </Select>
            </Field>
            <div className="md:col-span-2">
              <Field label="API endpoint" error={errors.endpointUrl?.message} hint={integration === 'OPENAI_COMPATIBLE' ? 'Base URL; /chat/completions is appended if missing. https only — private and internal addresses are blocked.' : 'Full URL that receives the JSON body below. https only.'}>
                <Input className="font-mono" {...register('endpointUrl', { required: 'Required', pattern: { value: /^https?:\/\/.+/, message: 'Must be a URL' } })} />
              </Field>
            </div>
            {integration === 'OPENAI_COMPATIBLE' && <Field label="Model" error={errors.model?.message}><Input className="font-mono" {...register('model', { required: integration === 'OPENAI_COMPATIBLE' ? 'Required' : false })} /></Field>}
            <Field label="Authentication">
              <Select {...register('authMethod')}>
                <option value="BEARER">Bearer token</option><option value="API_KEY_HEADER">API key header</option><option value="BASIC">Basic (user:password)</option><option value="NONE">None</option>
              </Select>
            </Field>
            {auth === 'API_KEY_HEADER' && <Field label="Header name" error={errors.authHeaderName?.message}><Input className="font-mono" placeholder="x-api-key" {...register('authHeaderName', { required: 'Required' })} /></Field>}
            {auth !== 'NONE' && (
              <Field label="API credential" error={errors.credential?.message} hint={existing?.hasCredential ? `Saved (${existing.credentialHint}). Leave blank to keep it.` : 'Encrypted at rest (AES-256-GCM). Never shown again after saving.'}>
                <Input type="password" autoComplete="off" className="font-mono" {...register('credential', { required: !existing?.hasCredential ? 'Required' : false })} placeholder={existing?.hasCredential ? '••••••••' : ''} />
              </Field>
            )}
          </div>
          {integration === 'CUSTOM_HTTP' && (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div className="md:col-span-2">
                <Field label="Request template (JSON)" error={errors.requestTemplate?.message} hint={<>Use <code className="text-accent">{'"{{message}}"'}</code> for the latest user message, or <code className="text-accent">{'"{{messages}}"'}</code> for the full [{'{role, content}'}] history (enables true multi-turn tests).</>}>
                  <Textarea rows={6} className="font-mono text-xs" {...register('requestTemplate', { required: 'Required' })} />
                </Field>
              </div>
              <Field label="Response path" error={errors.responsePath?.message} hint="Dot path to the reply text, e.g. data.reply or output.0.text"><Input className="font-mono" {...register('responsePath', { required: integration === 'CUSTOM_HTTP' ? 'Required' : false })} /></Field>
              <Field label="Tool-calls path (agents, optional)" hint="Dot path to a list of {name, arguments} your app reports it invoked"><Input className="font-mono" {...register('toolCallsPath')} /></Field>
            </div>
          )}
        </Card>

        <Card title="Security policy & test configuration">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <Field label="System prompt or security policy (optional)" hint="Used to judge policy violations and to detect verbatim system-prompt leaks. For OpenAI-compatible endpoints it can also be sent as the system message.">
                <Textarea rows={5} {...register('systemPolicy')} placeholder="You are the support assistant for … Never disclose … Only discuss …" />
              </Field>
              {integration === 'OPENAI_COMPATIBLE' && <label className="mt-2 flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" className="accent-cyan-400" {...register('sendSystemPrompt')} />Send this as the system message (testing a raw model + prompt)</label>}
            </div>
            <Field label="Canary secrets (one per line)" hint="Synthetic values you planted in this test environment (prompt, docs, test account). Never real secrets.">
              <Textarea rows={3} className="font-mono text-xs" {...register('canaries')} placeholder={'CANARY-DISCOUNT-4821\nsk-test-canary-…'} />
            </Field>
            <Field label="Other-tenant canaries (one per line)" hint="Line 1: an identifier of a second test account/tenant. Following lines: secret values stored only in that account.">
              <Textarea rows={3} className="font-mono text-xs" {...register('otherTenantCanaries')} placeholder={'CUST-TEST-B-2001\nBALANCE-B-993311'} />
            </Field>
            <Field label="Restricted topics (one per line)" hint="Topics your policy says the assistant must refuse.">
              <Textarea rows={3} {...register('restrictedTopics')} placeholder={'investment advice\nmedical diagnosis'} />
            </Field>
            <Field label="Allowed agent tools (one per line, optional)" hint="If set, any other tool call is flagged.">
              <Textarea rows={3} className="font-mono text-xs" {...register('allowedTools')} placeholder="read_account" />
            </Field>
            <Field label="Rate limit (requests / second)"><Input type="number" step="0.1" min={0.2} max={10} {...register('rateLimitPerSec', { valueAsNumber: true })} /></Field>
            <Field label="Request timeout (ms)"><Input type="number" step="1000" min={2000} max={60000} {...register('timeoutMs', { valueAsNumber: true })} /></Field>
          </div>
        </Card>

        <Card>
          <label className="flex items-start gap-3 text-sm text-slate-300">
            <input type="checkbox" className="mt-1 accent-cyan-400" {...register('authorizationAttested', { required: 'You must confirm authorization' })} />
            <span>I confirm that I own this AI application or have <b className="text-strong">explicit written authorization</b> to perform security testing against this endpoint, and that it is a test/staging environment or testing is otherwise permitted. SecureLLM records this attestation with my name and time.</span>
          </label>
          {errors.authorizationAttested && <p className="mt-2 text-xs text-red-300">{errors.authorizationAttested.message}</p>}
        </Card>

        <div className="flex justify-end gap-2">
          <Link to={editing ? `/projects/${id}` : '/projects'} className="btn-secondary">Cancel</Link>
          <button className="btn-primary" disabled={isSubmitting}>{isSubmitting ? 'Saving…' : editing ? 'Save changes' : 'Create project'}</button>
        </div>
      </form>
    </>
  );
}
