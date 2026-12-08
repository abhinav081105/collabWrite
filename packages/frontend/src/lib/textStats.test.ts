import { describe, expect, it } from 'vitest';
import { computeTextStats, countWords } from './textStats';

describe('text statistics', () => {
  it('counts whitespace-separated words', () => {
    expect(countWords('')).toBe(0);
    expect(countWords('   ')).toBe(0);
    expect(countWords('hello')).toBe(1);
    expect(countWords('hello   world\nagain')).toBe(3);
  });

  it('computes character counts with and without spaces', () => {
    const stats = computeTextStats('one two three');
    expect(stats.words).toBe(3);
    expect(stats.characters).toBe(13);
    expect(stats.charactersNoSpaces).toBe(11);
  });

  it('rounds reading time up to whole minutes', () => {
    expect(computeTextStats('').readingMinutes).toBe(0);
    expect(computeTextStats('word').readingMinutes).toBe(1);
    expect(computeTextStats(new Array(201).fill('word').join(' ')).readingMinutes).toBe(2);
  });
});
