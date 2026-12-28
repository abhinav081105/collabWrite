import { useState } from 'react';
import { Loader2, LockKeyhole } from 'lucide-react';
import { ApiError, forgotPassword, login, register } from '../lib/api';
import { setSession } from '../lib/session';
import { PasswordInput } from './PasswordInput';

type Mode = 'login' | 'register' | 'forgot';

export interface AuthGateProps {
  apiUrl: string;
  /** Optional informational banner, e.g. after completing a password reset. */
  notice?: string | null;
}

const SUBTITLE: Record<Mode, string> = {
  login: 'Sign in to access your documents.',
  register: 'Create an account to get started.',
  forgot: 'Enter your account email and we will send you a reset link.',
};

export function AuthGate({ apiUrl, notice }: AuthGateProps) {
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [resetUrl, setResetUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setInfo(null);
    setResetUrl(null);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === 'forgot') {
        const result = await forgotPassword(apiUrl, email.trim());
        setInfo(result.message);
        setResetUrl(result.resetUrl ?? null);
        return;
      }
      const auth =
        mode === 'register'
          ? await register(apiUrl, { email: email.trim(), name: name.trim(), password })
          : await login(apiUrl, { email: email.trim(), password });
      setSession({ token: auth.token, user: auth.user });
    } catch (submitError) {
      setError(submitError instanceof ApiError ? submitError.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <LockKeyhole className="h-6 w-6" />
          </span>
          <h1 className="text-xl font-semibold">CollabWrite</h1>
          <p className="text-sm text-slate-500">{SUBTITLE[mode]}</p>
        </div>

        {mode !== 'forgot' && (
          <div className="mb-4 flex rounded-lg border border-slate-200 bg-white p-1 text-sm">
            {(['login', 'register'] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => switchMode(option)}
                className={`flex-1 rounded-md px-3 py-1.5 font-medium ${
                  mode === option ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {option === 'login' ? 'Sign in' : 'Register'}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          {notice && (
            <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
              {notice}
            </p>
          )}

          {mode === 'forgot' && (
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="text-sm font-medium text-indigo-600 hover:text-indigo-500"
            >
              ← Back to sign in
            </button>
          )}

          {mode === 'register' && (
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Name</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                maxLength={80}
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </label>
          )}

          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Email</span>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              autoComplete="email"
              className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </label>

          {mode !== 'forgot' && (
            <PasswordInput
              label="Password"
              value={password}
              onChange={setPassword}
              minLength={mode === 'register' ? 8 : 1}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              labelAction={
                mode === 'login' ? (
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-xs font-medium text-indigo-600 hover:text-indigo-500"
                  >
                    Forgot password?
                  </button>
                ) : undefined
              }
            />
          )}

          {error && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
          )}

          {mode === 'forgot' && info && (
            <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              <p>{info}</p>
              {resetUrl && (
                <a
                  href={resetUrl}
                  className="inline-block font-medium text-indigo-600 underline hover:text-indigo-500"
                >
                  Open password reset link
                </a>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === 'login' ? 'Sign in' : mode === 'register' ? 'Create account' : 'Send reset link'}
          </button>
        </form>
      </div>
    </div>
  );
}
