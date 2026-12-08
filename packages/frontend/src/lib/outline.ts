import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

export interface OutlineItem {
  /** Stable identity for React keys and active-heading tracking. */
  id: string;
  level: 1 | 2 | 3;
  text: string;
  /** Position of the heading node inside the ProseMirror document. */
  pos: number;
}

/**
 * Walk a ProseMirror document and collect Heading 1–3 blocks in document
 * order. Empty headings are skipped so the outline never shows blank rows.
 */
export function extractOutline(doc: ProseMirrorNode): OutlineItem[] {
  const items: OutlineItem[] = [];

  doc.descendants((node, pos) => {
    if (node.type.name !== 'heading') return true;
    const rawLevel = Number(node.attrs.level);
    if (rawLevel < 1 || rawLevel > 3) return true;

    const text = node.textContent.replace(/\s+/g, ' ').trim();
    if (!text) return true;

    items.push({
      id: `h${rawLevel}-${pos}`,
      level: rawLevel as 1 | 2 | 3,
      text,
      pos,
    });
    return true;
  });

  return items;
}

/** The heading whose section currently contains the cursor position. */
export function activeOutlineId(items: OutlineItem[], position: number): string | null {
  let active: string | null = null;
  for (const item of items) {
    if (item.pos <= position) active = item.id;
    else break;
  }
  return active;
}
