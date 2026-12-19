import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import AuthShell from './AuthShell';
import { Alert, Field, Input } from '../../components/ui';
import { api, errMsg } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';

type F = { name: string; email: string; password: string; accountType: 'individual' | 'organization'; orgName?: string; agree: boolean };

export const passwordRules = {
  required: 'Password is required',
  minLength: { value: 10, message: 'At least 10 characters' },
  validate: (v: string) => (/[A-Za-z]/.test(v) && /[0-9]/.test(v)) || 'Include at least one letter and one number',
};

export default function Register() {
  const [params] = useSearchParams();
  const inviteToken = params.get('invite') || undefined;
  const [invite, setInvite] = useState<{ email: string; orgName: string } | null>(null);
  const { register, handleSubmit, watch, setValue, formState: { errors, isSubmitting } } = useForm<F>({ defaultValues: { accountType: 'individual' } });
  const [error, setError] = useState('');
  const { setMe } = useAuth();
  const nav = useNavigate();
  const type = watch('accountType');

  useEffect(() => {
    if (!inviteToken) return;
    api.get(`/auth/invitations/${inviteToken}`).then((r) => { setInvite(r.data); setValue('email', r.data.email); }).catch(() => setError('This invitation is invalid or has expired.'));
  }, [inviteToken, setValue]);

  const onSubmit = handleSubmit(async ({ agree: _a, ...v }) => {
    setError('');
    try { setMe((await api.post('/auth/register', { ...v, orgName: v.accountType === 'organization' ? v.orgName : undefined, inviteToken })).data); nav('/', { replace: true }); }
    catch (e) { setError(errMsg(e)); }
  });

  return (
    <AuthShell title={invite ? `Join ${invite.orgName}` : 'Create your account'} subtitle="Start with a free scan — no card required" footer={<>Already have an account? <Link to="/login" className="link">Sign in</Link></>}>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error && <Alert>{error}</Alert>}
        {!invite && (
          <div className="grid grid-cols-2 gap-2">
            {(['individual', 'organization'] as const).map((t) => (
              <label key={t} className={`cursor-pointer rounded-lg border px-3 py-2.5 text-sm ${type === t ? 'border-accent bg-accent/10 text-strong' : 'border-navy-600 text-slate-400'}`}>
                <input type="radio" value={t} className="sr-only" {...register('accountType')} />
                <div className="font-medium">{t === 'individual' ? 'Individual developer' : 'Organization'}</div>
                <div className="text-xs text-slate-500">{t === 'individual' ? 'Personal workspace' : 'Invite your team'}</div>
              </label>
            ))}
          </div>
        )}
        <Field label="Full name" error={errors.name?.message}><Input autoComplete="name" {...register('name', { required: 'Name is required', minLength: { value: 2, message: 'Too short' } })} /></Field>
        <Field label="Work email" error={errors.email?.message}><Input type="email" autoComplete="email" readOnly={!!invite} {...register('email', { required: 'Email is required', pattern: { value: /^\S+@\S+\.\S+$/, message: 'Enter a valid email' } })} /></Field>
        {type === 'organization' && !invite && <Field label="Organization name" error={errors.orgName?.message}><Input {...register('orgName', { required: 'Organization name is required' })} /></Field>}
        <Field label="Password" error={errors.password?.message} hint="10+ characters with letters and numbers"><Input type="password" autoComplete="new-password" {...register('password', passwordRules)} /></Field>
        <label className="flex items-start gap-2 text-xs text-slate-400">
          <input type="checkbox" className="mt-0.5 accent-cyan-400" {...register('agree', { required: 'Required' })} />
          <span>I will only scan AI applications that I own or am explicitly authorized to test.</span>
        </label>
        {errors.agree && <p className="text-xs text-red-300">Please confirm to continue</p>}
        <button className="btn-primary w-full" disabled={isSubmitting}>{isSubmitting ? 'Creating account…' : 'Create account'}</button>
      </form>
    </AuthShell>
  );
}
