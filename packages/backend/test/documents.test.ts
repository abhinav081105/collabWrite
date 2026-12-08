import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  DocumentAccessResponseSchema,
  DocumentDetailSchema,
  type DocumentDetail,
} from '@collabwrite/shared';
import { createTestApp } from './helpers.js';

describe('document routes and access control', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const { app } = await createTestApp();
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });

  async function register(email: string): Promise<string> {
    const response = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, name: email.split('@')[0], password: 'supersecret' }),
    });
    const body = (await response.json()) as { token: string };
    return body.token;
  }

  function request(method: string, path: string, token: string, body?: unknown) {
    return fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  it('creates a document owned by the creator and lists it', async () => {
    const owner = await register('owner@example.com');
    const created = await request('POST', '/documents', owner, { id: 'doc-alpha', title: 'Alpha' });
    expect(created.status).toBe(201);

    const detail = DocumentDetailSchema.parse(
      ((await created.json()) as { document: DocumentDetail }).document,
    );
    expect(detail.role).toBe('owner');
    expect(detail.owner.email).toBe('owner@example.com');

    const list = await request('GET', '/documents', owner);
    const documents = ((await list.json()) as { documents: DocumentDetail[] }).documents;
    expect(documents.map((document) => document.id)).toContain('doc-alpha');
  });

  it('denies access to a non-member', async () => {
    const owner = await register('owner2@example.com');
    const stranger = await register('stranger@example.com');
    await request('POST', '/documents', owner, { id: 'doc-beta' });

    const access = await request('GET', '/documents/doc-beta/access', stranger);
    expect(access.status).toBe(403);

    const detail = await request('GET', '/documents/doc-beta', stranger);
    expect(detail.status).toBe(403);
  });

  it('adds a member by email and enforces the granted role', async () => {
    const owner = await register('owner3@example.com');
    const editor = await register('editor@example.com');
    await request('POST', '/documents', owner, { id: 'doc-gamma' });

    const added = await request('PUT', '/documents/doc-gamma/members', owner, {
      email: 'editor@example.com',
      role: 'view',
    });
    expect(added.status).toBe(200);

    const access = await request('GET', '/documents/doc-gamma/access', editor);
    const parsed = DocumentAccessResponseSchema.parse(await access.json());
    expect(parsed.role).toBe('view');

    const blocked = await request('PATCH', '/documents/doc-gamma', editor, { title: 'Hacked' });
    expect(blocked.status).toBe(403);

    const promoted = await request('PUT', '/documents/doc-gamma/members', owner, {
      email: 'editor@example.com',
      role: 'edit',
    });
    expect(promoted.status).toBe(200);

    const nowAllowed = await request('PATCH', '/documents/doc-gamma', editor, { title: 'Renamed' });
    expect(nowAllowed.status).toBe(200);
  });

  it('rejects member management by a non-owner', async () => {
    const owner = await register('owner4@example.com');
    const member = await register('member4@example.com');
    await request('POST', '/documents', owner, { id: 'doc-delta' });
    await request('PUT', '/documents/doc-delta/members', owner, {
      email: 'member4@example.com',
      role: 'edit',
    });

    const attempt = await request('PUT', '/documents/doc-delta/members', member, {
      email: 'owner4@example.com',
      role: 'view',
    });
    expect(attempt.status).toBe(403);
  });

  it('adds an unknown email as a member with a 404', async () => {
    const owner = await register('owner5@example.com');
    await request('POST', '/documents', owner, { id: 'doc-epsilon' });
    const response = await request('PUT', '/documents/doc-epsilon/members', owner, {
      email: 'ghost@example.com',
      role: 'view',
    });
    expect(response.status).toBe(404);
  });

  it('grants access through a share link and records membership', async () => {
    const owner = await register('owner6@example.com');
    const guest = await register('guest6@example.com');
    await request('POST', '/documents', owner, { id: 'doc-zeta' });

    const linkResponse = await request('POST', '/documents/doc-zeta/links', owner, { role: 'comment' });
    expect(linkResponse.status).toBe(201);
    const { link } = (await linkResponse.json()) as { link: { token: string; role: string } };
    expect(link.role).toBe('comment');

    const accepted = await request(
      'GET',
      `/documents/doc-zeta/access?share=${encodeURIComponent(link.token)}`,
      guest,
    );
    const parsed = DocumentAccessResponseSchema.parse(await accepted.json());
    expect(parsed.role).toBe('comment');

    const again = await request('GET', '/documents/doc-zeta/access', guest);
    expect(DocumentAccessResponseSchema.parse(await again.json()).role).toBe('comment');
  });

  it('ignores an invalid share token', async () => {
    const owner = await register('owner7@example.com');
    const guest = await register('guest7@example.com');
    await request('POST', '/documents', owner, { id: 'doc-eta' });

    const response = await request('GET', '/documents/doc-eta/access?share=not-a-real-token', guest);
    expect(response.status).toBe(403);
  });
});
