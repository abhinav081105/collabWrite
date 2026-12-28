import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PasswordInput } from './PasswordInput';

describe('PasswordInput', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it('masks the password by default and toggles visibility with the eye button', () => {
    const onChange = vi.fn();
    act(() => {
      root.render(<PasswordInput label="Password" value="secret" onChange={onChange} />);
    });

    const input = container.querySelector('input');
    const toggle = container.querySelector('button');
    expect(input?.type).toBe('password');
    expect(toggle?.getAttribute('aria-label')).toBe('Show password');

    act(() => toggle?.click());
    expect(input?.type).toBe('text');
    expect(toggle?.getAttribute('aria-label')).toBe('Hide password');

    act(() => toggle?.click());
    expect(input?.type).toBe('password');
    expect(onChange).not.toHaveBeenCalled();
  });
});
