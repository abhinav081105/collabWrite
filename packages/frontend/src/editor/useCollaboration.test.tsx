import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HocuspocusProvider } from '@hocuspocus/provider';
import { useSaveStatus, type SaveStatus } from './useCollaboration';

type Listener = () => void;

class FakeProvider {
  hasUnsyncedChanges = false;
  private listeners = new Map<string, Set<Listener>>();

  on(event: string, listener: Listener) {
    const set = this.listeners.get(event) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(event, set);
    return this;
  }

  off(event: string, listener: Listener) {
    this.listeners.get(event)?.delete(listener);
    return this;
  }

  emit(event: string) {
    for (const listener of this.listeners.get(event) ?? []) listener();
  }
}

function asProvider(provider: FakeProvider): HocuspocusProvider {
  return provider as unknown as HocuspocusProvider;
}

let latest: SaveStatus | null = null;

function Probe({ provider }: { provider: HocuspocusProvider | null }) {
  const status = useSaveStatus(provider);
  latest = status;
  return <span>{status}</span>;
}

describe('useSaveStatus', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    latest = null;
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  it('shows saved when nothing is pending', async () => {
    const provider = new FakeProvider();

    await act(async () => {
      root.render(<Probe provider={asProvider(provider)} />);
    });
    act(() => vi.advanceTimersByTime(1000));

    expect(latest).toBe('saved');
  });

  it('settles to saved once the server acknowledges the last change', async () => {
    const provider = new FakeProvider();
    provider.hasUnsyncedChanges = true;

    await act(async () => {
      root.render(<Probe provider={asProvider(provider)} />);
    });
    expect(latest).toBe('saving');

    // The provider reports zero pending updates when the server confirms them.
    provider.hasUnsyncedChanges = false;
    act(() => provider.emit('unsyncedChanges'));
    expect(latest).toBe('saving');

    act(() => vi.advanceTimersByTime(1000));
    expect(latest).toBe('saved');
  });

  it('reports unsaved when the connection drops', async () => {
    const provider = new FakeProvider();

    await act(async () => {
      root.render(<Probe provider={asProvider(provider)} />);
    });
    act(() => provider.emit('disconnect'));

    expect(latest).toBe('failed');
  });
});
