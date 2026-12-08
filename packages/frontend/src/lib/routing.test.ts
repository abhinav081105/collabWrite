import { describe, expect, it } from 'vitest';
import { parseRoute } from './routing';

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
});
