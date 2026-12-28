import { describe, expect, it, vi } from 'vitest';
import {
  buildGroundingMessage,
  extractSearchQuery,
  groundChatMessages,
  parseRssResults,
  searchWeb,
  shouldUseWebSearch,
} from '../src/ai/websearch.js';

function rss(items: Array<{ title: string; link: string; description?: string; pubDate?: string }>): string {
  const body = items
    .map(
      (item) =>
        `<item><title>${item.title}</title><link>${item.link}</link>` +
        `<description>${item.description ?? ''}</description>` +
        (item.pubDate ? `<pubDate>${item.pubDate}</pubDate>` : '') +
        '</item>',
    )
    .join('');
  return `<?xml version="1.0"?><rss><channel>${body}</channel></rss>`;
}

describe('web search query detection', () => {
  it('triggers for research role regardless of query', () => {
    expect(shouldUseWebSearch('research', [{ role: 'user', content: 'hello' }])).toBe(true);
  });

  it('triggers for time-sensitive writing requests', () => {
    const messages = [{ role: 'user' as const, content: 'Summarise the major events of 2026 so far.' }];
    expect(shouldUseWebSearch('writing', messages)).toBe(true);
  });

  it('does not trigger for ordinary writing requests', () => {
    const messages = [{ role: 'user' as const, content: 'Rewrite this paragraph to be clearer.' }];
    expect(shouldUseWebSearch('writing', messages)).toBe(false);
  });

  it('extracts only the instruction, not document context', () => {
    const query = extractSearchQuery([
      {
        role: 'user',
        content: 'What happened at the 2026 event?\n\nDocument context:\nThe document talks about 2026.',
      },
    ]);
    expect(query).toBe('happened 2026 event');
  });
});

describe('RSS result parsing', () => {
  it('decodes HTML entities and skips non-http links', () => {
    const xml = rss([
      {
        title: 'Event &amp; schedule',
        link: 'https://example.com/news',
        description: '&lt;p&gt;The &quot;big&quot; announcement&lt;/p&gt;',
        pubDate: 'Mon, 28 Dec 2026 08:00:00 GMT',
      },
      { title: 'Bad link', link: 'javascript:alert(1)' },
    ]);
    const results = parseRssResults(xml, 5);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      title: 'Event & schedule',
      url: 'https://example.com/news',
      snippet: 'The "big" announcement',
      publishedAt: 'Mon, 28 Dec 2026 08:00:00 GMT',
    });
  });
});

describe('searchWeb', () => {
  it('combines news and web results, deduplicating URLs', async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('bing.com/news')) {
        return new Response(
          rss([
            {
              title: 'Breaking event',
              link: 'http://www.bing.com/news/apiclick.aspx?ref=FexRss&url=https%3a%2f%2fexample.com%2fstory',
              description: 'Latest details.',
            },
            { title: 'Another story', link: 'https://example.com/other', description: 'More info.' },
          ]),
          { status: 200 },
        );
      }
      if (url.includes('news.google.com')) {
        return new Response(
          rss([{ title: 'Duplicate story', link: 'https://example.com/story', description: 'Duplicate.' }]),
          { status: 200 },
        );
      }
      return new Response(
        rss([
          { title: 'Background page', link: 'https://example.org/background', description: 'Context.' },
        ]),
        { status: 200 },
      );
    });

    const result = await searchWeb('2026 events', { fetchImpl: fetchImpl as typeof fetch });
    expect(result.providers).toEqual(['bing-news', 'google-news', 'bing']);
    expect(result.results.map((item) => item.url)).toEqual([
      'https://example.com/story',
      'https://example.com/other',
      'https://example.org/background',
    ]);
  });

  it('returns empty results instead of throwing when providers fail', async () => {
    const fetchImpl = vi.fn(async () => new Response('unavailable', { status: 503 }));
    const result = await searchWeb('2026 events', { fetchImpl: fetchImpl as typeof fetch });
    expect(result.results).toEqual([]);
    expect(result.providers).toEqual([]);
  });

  it('defaults searches to the India market and allows overriding the locale', async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      calls.push(String(input));
      return new Response(rss([]), { status: 200 });
    });

    await searchWeb('2026 events', { fetchImpl: fetchImpl as typeof fetch });
    expect(calls.some((url) => url.includes('news.google.com') && url.includes('hl=en-IN') && url.includes('gl=IN') && url.includes('ceid=IN:en'))).toBe(true);
    expect(calls.some((url) => url.includes('bing.com/news') && url.includes('mkt=en-IN') && url.includes('cc=IN'))).toBe(true);

    calls.length = 0;
    await searchWeb('2026 events', { fetchImpl: fetchImpl as typeof fetch, locale: 'en-US' });
    expect(calls.some((url) => url.includes('news.google.com') && url.includes('hl=en-US') && url.includes('gl=US') && url.includes('ceid=US:en'))).toBe(true);
  });
});

describe('groundChatMessages', () => {
  it('injects live results into a system message for time-sensitive requests', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        rss([
          {
            title: '2026 world events',
            link: 'https://news.example.com/events',
            description: 'A timeline of major events in 2026.',
            pubDate: 'Mon, 28 Dec 2026 08:00:00 GMT',
          },
        ]),
        { status: 200 },
      ),
    );
    const messages = [
      { role: 'system' as const, content: 'You are a writing assistant.' },
      { role: 'user' as const, content: 'List the biggest 2026 events so far.' },
    ];

    const grounded = await groundChatMessages('writing', messages, {
      fetchImpl: fetchImpl as typeof fetch,
      now: new Date('2026-12-28T12:00:00Z'),
    });

    expect(grounded.searched).toBe(true);
    expect(grounded.resultCount).toBeGreaterThan(0);
    expect(grounded.messages).toHaveLength(3);
    expect(grounded.messages[1]?.role).toBe('system');
    expect(grounded.messages[1]?.content).toContain('Current date (UTC): 2026-12-28');
    expect(grounded.messages[1]?.content).toContain('https://news.example.com/events');
    expect(grounded.messages[1]?.content).toContain('A timeline of major events in 2026.');
  });

  it('leaves ordinary requests untouched', async () => {
    const fetchImpl = vi.fn();
    const messages = [{ role: 'user' as const, content: 'Make this sentence shorter.' }];
    const grounded = await groundChatMessages('writing', messages, {
      fetchImpl: fetchImpl as typeof fetch,
    });
    expect(grounded.searched).toBe(false);
    expect(grounded.messages).toBe(messages);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('tells the model not to guess when search returns no results', () => {
    const message = buildGroundingMessage(
      { query: 'unknown event', results: [], providers: [] },
      new Date('2026-12-28T12:00:00Z'),
    );
    expect(message.content).toContain('No live results were found');
    expect(message.content).toContain('instead of guessing');
  });
});
