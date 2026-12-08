import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSession, getSession, setSession, subscribeSession, type Session } from './session';

const session: Session = {
  token: 'token-123',
  user: { id: 'user-1', email: 'a@example.com', name: 'Alice', createdAt: '2026-01-01T00:00:00.000Z' },
};

describe('session store', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearSession();
  });

  it('returns null when nothing is stored', () => {
    expect(getSession()).toBeNull();
  });

  it('stores and clears the session', () => {
    setSession(session);
    expect(getSession()?.token).toBe('token-123');
    clearSession();
    expect(getSession()).toBeNull();
  });

  it('notifies subscribers on changes', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeSession(listener);
    setSession(session);
    clearSession();
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    setSession(session);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
