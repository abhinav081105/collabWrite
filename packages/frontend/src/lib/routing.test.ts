import { describe, expect, it } from 'vitest';
import { parseRoute, resetNoticeFromLocation, resetTokenFromLocation } from './routing';

describe('parseRoute', () => {
  it('shows the dashboard on a bare visit', () => {
    expect(parseRoute('')).toEqual({ view: 'dashboard' });
  });

  it('shows the dashboard when the document id is blank', () => {
    expect(parseRoute('?doc=')).toEqual({ view: 'dashboard' });
    expect(parseRoute('?doc=%20%20')).toEqual({ view: 'dashboard' });
  });

  it('opens a document when a doc id is present', () => {
    expect(parseRoute('?doc=doc-123')).toEqual({
      view: 'document',
      documentId: 'doc-123',
      share: undefined,
    });
  });

  it('keeps share tokens with the document route', () => {
    expect(parseRoute('?doc=doc-123&share=abc')).toEqual({
      view: 'document',
      documentId: 'doc-123',
      share: 'abc',
    });
  });

  it('honors an explicit dashboard view', () => {
    expect(parseRoute('?view=dashboard&doc=doc-123')).toEqual({ view: 'dashboard' });
  });

  it('opens the profile view when requested', () => {
    expect(parseRoute('?view=profile')).toEqual({ view: 'profile' });
    expect(parseRoute('?view=profile&doc=doc-123')).toEqual({ view: 'profile' });
  });
});

describe('password reset location helpers', () => {
  it('reads the reset token from the reset-password path', () => {
    expect(resetTokenFromLocation('/reset-password', '?token=abc123')).toBe('abc123');
    expect(resetTokenFromLocation('/reset-password/', '?token=abc123')).toBe('abc123');
    expect(resetTokenFromLocation('/reset-password', '')).toBe('');
  });

  it('ignores other paths', () => {
    expect(resetTokenFromLocation('/', '?token=abc123')).toBeNull();
    expect(resetTokenFromLocation('/documents', '?token=abc123')).toBeNull();
  });

  it('detects the post-reset notice', () => {
    expect(resetNoticeFromLocation('?reset=success')).toContain('Password updated');
    expect(resetNoticeFromLocation('')).toBeNull();
  });
});
