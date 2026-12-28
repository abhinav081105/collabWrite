import { useState } from 'react';
import { KeyRound, Loader2 } from 'lucide-react';
import { ApiError, resetPassword } from '../lib/api';
import { replaceLocation } from '../lib/routing';
import { PasswordInput } from './PasswordInput';

export interface ResetPasswordProps {
  apiUrl: string;
  token: string;
}

export function ResetPassword({ apiUrl, token }: ResetPasswordProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const backToLogin = () => replaceLocation('/');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await resetPassword(apiUrl, token, password);
      replaceLocation('/?reset=success');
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
            <KeyRound className="h-6 w-6" />
          </span>
          <h1 className="text-xl font-semibold">Set a new password</h1>
          <p className="text-sm text-slate-500">Choose a new password for your CollabWrite account.</p>
        </div>

        {!token ? (
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              This reset link is missing its token. Request a new link from the sign-in page.
            </p>
            <button
              type="button"
              onClick={backToLogin}
              className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-indigo-600 text-sm font-medium text-white hover:bg-indigo-500"
            >
              Back to sign in
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <PasswordInput
              label="New password"
              value={password}
              onChange={setPassword}
              minLength={8}
              autoComplete="new-password"
              placeholder="At least 8 characters"
            />
            <PasswordInput
              label="Confirm new password"
              value={confirmPassword}
              onChange={setConfirmPassword}
              minLength={8}
              autoComplete="new-password"
            />

            {error && (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Update password
            </button>

            <button
              type="button"
              onClick={backToLogin}
              className="block w-full text-center text-sm font-medium text-indigo-600 hover:text-indigo-500"
            >
              Back to sign in
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
