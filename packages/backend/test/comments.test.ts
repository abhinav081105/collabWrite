import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { CommentThread } from '@collabwrite/shared';
import { createTestApp } from './helpers.js';

describe('document comment routes', () => {
  let server: Server;
  let baseUrl: string;
  let owner: string;
  let commenter: string;
  let editor: string;
  let viewer: string;
  let stranger: string;

  beforeAll(async () => {
    const { app } = await createTestApp();
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    owner = await register('comment-owner@example.com');
    commenter = await register('comment-commenter@example.com');
    editor = await register('comment-editor@example.com');
    viewer = await register('comment-viewer@example.com');
    stranger = await register('comment-stranger@example.com');

    await request('POST', '/documents', owner, { id: 'doc-comments', title: 'Comments' });
    await addMember(owner, 'comment-commenter@example.com', 'comment');
    await addMember(owner, 'comment-editor@example.com', 'edit');
    await addMember(owner, 'comment-viewer@example.com', 'view');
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

  function addMember(ownerToken: string, email: string, role: 'view' | 'comment' | 'edit') {
    return request('PUT', '/documents/doc-comments/members', ownerToken, { email, role });
  }

  async function createThread(
    token: string,
    input: { id?: string; body: string; quote?: string },
  ): Promise<Response> {
    return request('POST', '/documents/doc-comments/comments', token, {
      id: input.id,
      body: input.body,
      anchor: input.quote
        ? { from: 1, to: 1 + input.quote.length, quote: input.quote, prefix: '', suffix: '' }
        : null,
    });
  }

  it('lets a comment-only user create an anchored thread and read it back', async () => {
    const created = await createThread(commenter, {
      id: 'thread-anchored',
      body: 'Can we tighten this paragraph?',
      quote: 'hello world',
    });
    expect(created.status).toBe(201);

    const { comment } = (await created.json()) as { comment: CommentThread };
    expect(comment.id).toBe('thread-anchored');
    expect(comment.authorName).toBe('comment-commenter');
    expect(comment.anchor?.quote).toBe('hello world');
    expect(comment.resolved).toBe(false);

    const list = await request('GET', '/documents/doc-comments/comments', viewer);
    expect(list.status).toBe(200);
    const { comments } = (await list.json()) as { comments: CommentThread[] };
    expect(comments.map((thread) => thread.id)).toContain('thread-anchored');
  });

  it('supports replies and resolving by any commenting role', async () => {
    const reply = await request(
      'POST',
      '/documents/doc-comments/comments/thread-anchored/replies',
      editor,
      { body: 'Agreed — I will shorten it.' },
    );
    expect(reply.status).toBe(201);
    const replied = (await reply.json()) as { comment: CommentThread };
    expect(replied.comment.replies).toHaveLength(1);
    expect(replied.comment.replies[0]?.authorName).toBe('comment-editor');

    const resolved = await request(
      'PATCH',
      '/documents/doc-comments/comments/thread-anchored',
      commenter,
      { resolved: true },
    );
    expect(resolved.status).toBe(200);
    const resolvedThread = (await resolved.json()) as { comment: CommentThread };
    expect(resolvedThread.comment.resolved).toBe(true);
    expect(resolvedThread.comment.resolvedByName).toBe('comment-commenter');
  });

  it('blocks view-only and unrelated users from reading or writing comments', async () => {
    const listAsStranger = await request('GET', '/documents/doc-comments/comments', stranger);
    expect(listAsStranger.status).toBe(403);

    const postAsViewer = await createThread(viewer, { body: 'nope' });
    expect(postAsViewer.status).toBe(403);

    const replyAsViewer = await request(
      'POST',
      '/documents/doc-comments/comments/thread-anchored/replies',
      viewer,
      { body: 'nope' },
    );
    expect(replyAsViewer.status).toBe(403);
  });

  it('limits deletion to the comment author or the document owner', async () => {
    const created = await createThread(editor, { id: 'thread-editor', body: 'Editor note' });
    expect(created.status).toBe(201);

    const commenterDelete = await request(
      'DELETE',
      '/documents/doc-comments/comments/thread-editor',
      commenter,
    );
    expect(commenterDelete.status).toBe(403);

    const ownerDelete = await request(
      'DELETE',
      '/documents/doc-comments/comments/thread-editor',
      owner,
    );
    expect(ownerDelete.status).toBe(204);

    const ownCreated = await createThread(commenter, { id: 'thread-own', body: 'Mine' });
    expect(ownCreated.status).toBe(201);
    const ownDelete = await request('DELETE', '/documents/doc-comments/comments/thread-own', commenter);
    expect(ownDelete.status).toBe(204);
  });

  it('validates anchors and rejects duplicate ids', async () => {
    const invalidAnchor = await request('POST', '/documents/doc-comments/comments', commenter, {
      body: 'bad anchor',
      anchor: { from: 10, to: 10, quote: 'x' },
    });
    expect(invalidAnchor.status).toBe(400);

    const first = await createThread(commenter, { id: 'thread-duplicate', body: 'one' });
    expect(first.status).toBe(201);
    const second = await createThread(commenter, { id: 'thread-duplicate', body: 'two' });
    expect(second.status).toBe(409);

    const missingReply = await request(
      'POST',
      '/documents/doc-comments/comments/thread-missing/replies',
      commenter,
      { body: 'hello?' },
    );
    expect(missingReply.status).toBe(404);
  });
});
