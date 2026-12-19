import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthShell from './AuthShell';
import { Alert, Field, Input } from '../../components/ui';
import { api, errMsg } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';

export default function Login() {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<{ email: string; password: string }>();
  const [error, setError] = useState('');
  const { setMe } = useAuth();
  const nav = useNavigate();
  const loc = useLocation() as { state?: { from?: string } };
  const onSubmit = handleSubmit(async (v) => {
    setError('');
    try { setMe((await api.post('/auth/login', v)).data); nav(loc.state?.from || '/', { replace: true }); }
    catch (e) { setError(errMsg(e)); }
  });
  return (
    <AuthShell title="Sign in" subtitle="Welcome back to SecureLLM" footer={<>New here? <Link to="/register" className="link">Create an account</Link></>}>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error && <Alert>{error}</Alert>}
        <Field label="Email" error={errors.email?.message}><Input type="email" autoComplete="email" {...register('email', { required: 'Email is required', pattern: { value: /^\S+@\S+\.\S+$/, message: 'Enter a valid email' } })} /></Field>
        <Field label="Password" error={errors.password?.message}><Input type="password" autoComplete="current-password" {...register('password', { required: 'Password is required' })} /></Field>
        <div className="flex justify-end"><Link to="/forgot-password" className="text-xs text-slate-400 hover:text-accent">Forgot password?</Link></div>
        <button className="btn-primary w-full" disabled={isSubmitting}>{isSubmitting ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </AuthShell>
  );
}
