export interface TextStats {
  words: number;
  characters: number;
  charactersNoSpaces: number;
  readingMinutes: number;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function computeTextStats(text: string, wordsPerMinute = 200): TextStats {
  const words = countWords(text);
  const readingMinutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / wordsPerMinute));
  return {
    words,
    characters: text.length,
    charactersNoSpaces: text.replace(/\s/g, '').length,
    readingMinutes,
  };
}
