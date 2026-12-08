import { describe, expect, it } from 'vitest';
import { isLocalHostname, resolveAppConfig } from './config';

describe('resolveAppConfig', () => {
  it('uses the local ports during development', () => {
    expect(
      resolveAppConfig({ production: false, origin: 'http://localhost:5173', hostname: 'localhost' }),
    ).toEqual({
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

  it('uses the page origin on hosted hostnames even when the build thinks it is development', () => {
    // Regression: a bundler run with NODE_ENV unset compiled `PROD` to false,
    // which pointed the deployed app at http://localhost:3001 and broke sign-in
    // on every device except the server itself.
    expect(
      resolveAppConfig({
        production: false,
        origin: 'https://collabwrite-gckg.onrender.com',
        hostname: 'collabwrite-gckg.onrender.com',
      }),
    ).toEqual({
      apiUrl: 'https://collabwrite-gckg.onrender.com',
      collabUrl: 'wss://collabwrite-gckg.onrender.com',
    });
  });

  it('keeps local ports when the page itself is served from localhost', () => {
    expect(
      resolveAppConfig({ production: true, origin: 'http://localhost:3100', hostname: '127.0.0.1' }),
    ).toEqual({
      apiUrl: 'http://localhost:3001',
      collabUrl: 'ws://localhost:1234',
    });
  });

  it('prefers explicit VITE_* overrides', () => {
    expect(
      resolveAppConfig({
        apiUrl: 'https://api.example.com',
        collabUrl: 'wss://collab.example.com',
        production: true,
        origin: 'https://app.example.com',
        hostname: 'app.example.com',
      }),
    ).toEqual({
      apiUrl: 'https://api.example.com',
      collabUrl: 'wss://collab.example.com',
    });
  });
});

describe('isLocalHostname', () => {
  it('recognizes loopback and .localhost names', () => {
    for (const hostname of ['localhost', '127.0.0.1', '::1', '[::1]', 'app.localhost']) {
      expect(isLocalHostname(hostname)).toBe(true);
    }
  });

  it('treats public and LAN hosts as hosted', () => {
    for (const hostname of ['collabwrite-gckg.onrender.com', '192.168.1.20', 'example.com']) {
      expect(isLocalHostname(hostname)).toBe(false);
    }
  });
});
