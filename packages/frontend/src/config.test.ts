import { describe, expect, it } from 'vitest';
import { resolveAppConfig } from './config';

describe('resolveAppConfig', () => {
  it('uses the local ports during development', () => {
    expect(resolveAppConfig({ production: false, origin: 'http://localhost:5173' })).toEqual({
      apiUrl: 'http://localhost:3001',
      collabUrl: 'ws://localhost:1234',
    });
  });

  it('defaults to the page origin for same-origin production deployments', () => {
    expect(resolveAppConfig({ production: true, origin: 'https://collabwrite.onrender.com' })).toEqual({
      apiUrl: 'https://collabwrite.onrender.com',
      collabUrl: 'wss://collabwrite.onrender.com',
    });
  });

  it('prefers explicit VITE_* overrides', () => {
    expect(
      resolveAppConfig({
        apiUrl: 'https://api.example.com',
        collabUrl: 'wss://collab.example.com',
        production: true,
        origin: 'https://app.example.com',
      }),
    ).toEqual({
      apiUrl: 'https://api.example.com',
      collabUrl: 'wss://collab.example.com',
    });
  });
});
