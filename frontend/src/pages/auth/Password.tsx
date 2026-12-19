import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import AuthShell from './AuthShell';
import { Alert, Field, Input } from '../../components/ui';
import { api, errMsg } from '../../lib/api';
import { passwordRules } from './Register';
import { useAuth } from '../../context/AuthContext';

export function ForgotPassword() {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<{ email: string }>();
  const [done, setDone] = useState('');
  const [error, setError] = useState('');
  const onSubmit = handleSubmit(async (v) => {
    setError('');
    try { setDone((await api.post('/auth/forgot-password', v)).data.message); } catch (e) { setError(errMsg(e)); }
  });
  return (
    <AuthShell title="Reset password" subtitle="We'll email you a link to set a new password" footer={<Link to="/login" className="link">Back to sign in</Link>}>
      {done ? <Alert tone="success">{done}</Alert> : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {error && <Alert>{error}</Alert>}
          <Field label="Email" error={errors.email?.message}><Input type="email" {...register('email', { required: 'Email is required' })} /></Field>
          <button className="btn-primary w-full" disabled={isSubmitting}>Send reset link</button>
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm<{ password: string; confirm: string }>();
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const onSubmit = handleSubmit(async (v) => {
    setError('');
    try { await api.post('/auth/reset-password', { token, password: v.password }); setDone(true); } catch (e) { setError(errMsg(e)); }
  });
  return (
    <AuthShell title="Choose a new password" footer={<Link to="/login" className="link">Back to sign in</Link>}>
      {!token && <Alert>Missing reset token. Use the link from your email.</Alert>}
      {done ? <Alert tone="success">Password updated. All other sessions were signed out. <Link to="/login" className="underline">Sign in</Link></Alert> : token && (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {error && <Alert>{error}</Alert>}
          <Field label="New password" error={errors.password?.message}><Input type="password" autoComplete="new-password" {...register('password', passwordRules)} /></Field>
          <Field label="Confirm password" error={errors.confirm?.message}><Input type="password" {...register('confirm', { validate: (v) => v === watch('password') || 'Passwords do not match' })} /></Field>
          <button className="btn-primary w-full" disabled={isSubmitting}>Update password</button>
        </form>
      )}
    </AuthShell>
  );
}

export function AcceptInvite() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const { me, setMe } = useAuth();
  const nav = useNavigate();
  const [error, setError] = useState('');
  if (!me) {
    return (
      <AuthShell title="You're invited" subtitle="Create an account or sign in to join the workspace.">
        <div className="space-y-3">
          <Link className="btn-primary w-full" to={`/register?invite=${encodeURIComponent(token)}`}>Create account</Link>
          <Link className="btn-secondary w-full" to="/login" state={{ from: `/invite?token=${encodeURIComponent(token)}` }}>I already have an account</Link>
        </div>
      </AuthShell>
    );
  }
  const accept = async () => {
    try { setMe((await api.post(`/auth/invitations/${token}/accept`)).data); nav('/'); } catch (e) { setError(errMsg(e)); }
  };
  return (
    <AuthShell title="Join workspace" subtitle={`Signed in as ${me.user.email}`}>
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      <button className="btn-primary w-full" onClick={accept}>Accept invitation</button>
    </AuthShell>
  );
}
