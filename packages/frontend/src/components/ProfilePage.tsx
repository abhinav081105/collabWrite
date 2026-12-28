import { useState } from 'react';
import { ArrowLeft, KeyRound, Loader2, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import { ApiError, changePassword } from '../lib/api';
import { navigateToDashboard } from '../lib/routing';
import { clearSession, type Session } from '../lib/session';
import { PasswordInput } from './PasswordInput';

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function formatJoinedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
}

export interface ProfilePageProps {
  apiUrl: string;
  session: Session;
}

export function ProfilePage({ apiUrl, session }: ProfilePageProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submitPasswordChange = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setSuccess(null);
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match');
      return;
    }
    setBusy(true);
    try {
      const result = await changePassword(apiUrl, session.token, { currentPassword, newPassword });
      setSuccess(result.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (submitError) {
      setError(submitError instanceof ApiError ? submitError.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <button
            type="button"
            onClick={navigateToDashboard}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" /> Documents
          </button>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm font-medium text-slate-800 sm:inline">Profile</span>
            <button
              type="button"
              onClick={clearSession}
              title="Sign out"
              aria-label="Sign out"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-6 py-10">
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-lg font-semibold text-white">
              {initials(session.user.name) || <UserRound className="h-6 w-6" />}
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-xl font-semibold">{session.user.name}</h1>
              <p className="truncate text-sm text-slate-500">{session.user.email}</p>
              <p className="mt-1 text-xs text-slate-400">
                Member since {formatJoinedAt(session.user.createdAt)}
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <KeyRound className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-lg font-semibold">Change password</h2>
              <p className="text-sm text-slate-500">
                Enter your current password and choose a new one (at least 8 characters). You will stay signed in
                on this device.
              </p>
            </div>
          </div>

          <form onSubmit={submitPasswordChange} className="space-y-3">
            <PasswordInput
              label="Current password"
              value={currentPassword}
              onChange={setCurrentPassword}
              autoComplete="current-password"
            />
            <PasswordInput
              label="New password"
              value={newPassword}
              onChange={setNewPassword}
              minLength={8}
              autoComplete="new-password"
            />
            <PasswordInput
              label="Confirm new password"
              value={confirmPassword}
              onChange={setConfirmPassword}
              minLength={8}
              autoComplete="new-password"
            />

            {error && (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                {error}
              </p>
            )}
            {success && (
              <p className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
                <ShieldCheck className="h-4 w-4" /> {success}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Update password
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
