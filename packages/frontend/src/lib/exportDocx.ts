import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  WidthType,
  type FileChild,
} from 'docx';
import type { JSONContent } from '@tiptap/core';

const HEADING_LEVELS: Record<number, (typeof HeadingLevel)[keyof typeof HeadingLevel]> = {
  1: HeadingLevel.HEADING_1,
  2: HeadingLevel.HEADING_2,
  3: HeadingLevel.HEADING_3,
  4: HeadingLevel.HEADING_4,
  5: HeadingLevel.HEADING_5,
  6: HeadingLevel.HEADING_6,
};

const ALIGNMENTS: Record<string, (typeof AlignmentType)[keyof typeof AlignmentType]> = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justify: AlignmentType.JUSTIFIED,
};

interface MarkAttributes {
  [key: string]: unknown;
}

interface TextRunStyle {
  bold?: boolean;
  italics?: boolean;
  underline?: { type: (typeof UnderlineType)[keyof typeof UnderlineType] };
  strike?: boolean;
  font?: string;
  size?: number;
  color?: string;
  superScript?: boolean;
  subScript?: boolean;
}

function parsePx(value: unknown): number | undefined {
  if (typeof value !== 'string') return undefined;
  const parsed = Number.parseFloat(value);
  return Number.isNaN(parsed) ? undefined : parsed;
}

function styleFromMarks(marks: JSONContent['marks'] = []): { style: TextRunStyle; href?: string } {
  const style: TextRunStyle = {};
  let href: string | undefined;

  for (const mark of marks) {
    const attrs = (mark.attrs ?? {}) as MarkAttributes;
    switch (mark.type) {
      case 'bold':
        style.bold = true;
        break;
      case 'italic':
        style.italics = true;
        break;
      case 'underline':
        style.underline = { type: UnderlineType.SINGLE };
        break;
      case 'strike':
        style.strike = true;
        break;
      case 'superscript':
        style.superScript = true;
        break;
      case 'subscript':
        style.subScript = true;
        break;
      case 'code':
        style.font = 'Courier New';
        break;
      case 'link':
        href = typeof attrs.href === 'string' ? attrs.href : undefined;
        style.color = '1155CC';
        style.underline = { type: UnderlineType.SINGLE };
        break;
      case 'textStyle': {
        if (typeof attrs.fontFamily === 'string') style.font = attrs.fontFamily;
        const px = parsePx(attrs.fontSize);
        if (px !== undefined) style.size = Math.round(px * 1.5);
        if (typeof attrs.color === 'string') style.color = attrs.color.replace('#', '');
        break;
      }
      case 'highlight': {
        const color = typeof attrs.color === 'string' ? attrs.color : '#ffff00';
        style.color = style.color ?? color.replace('#', '');
        break;
      }
      default:
        break;
    }
  }

  return { style, href };
}

function inlineRuns(nodes: JSONContent[] | undefined): Array<TextRun | ExternalHyperlink> {
  const runs: Array<TextRun | ExternalHyperlink> = [];

  for (const node of nodes ?? []) {
    if (node.type === 'hardBreak') {
      runs.push(new TextRun({ break: 1 }));
      continue;
    }
    if (node.type !== 'text' || typeof node.text !== 'string') continue;

    const { style, href } = styleFromMarks(node.marks);
    const run = new TextRun({ text: node.text, ...style });

    if (href) {
      runs.push(new ExternalHyperlink({ children: [run], link: href }));
    } else {
      runs.push(run);
    }
  }

  return runs;
}

function paragraphOptions(node: JSONContent, heading?: (typeof HeadingLevel)[keyof typeof HeadingLevel]) {
  const attrs = node.attrs ?? {};
  const alignment = ALIGNMENTS[String(attrs.textAlign)] ?? undefined;
  const indentLevel = Number(attrs.indent ?? 0);
  const spacing = String(attrs.spacing ?? 'none');
  const after = spacing === 'small' ? 120 : spacing === 'medium' ? 200 : spacing === 'large' ? 320 : 80;

  return {
    heading,
    alignment,
    indent: indentLevel > 0 ? { left: indentLevel * 480 } : undefined,
    spacing: { after },
  };
}

function listParagraphs(list: JSONContent, level: number, ordered: boolean): Paragraph[] {
  const items = (list.content ?? []).filter((child) => child.type === 'listItem');
  const paragraphs: Paragraph[] = [];

  items.forEach((item, index) => {
    const inlineNodes = (item.content ?? []).flatMap((child) =>
      child.type === 'paragraph' ? (child.content ?? []) : [],
    );
    const runs = inlineRuns(inlineNodes);
    const prefix = ordered ? `${index + 1}. ` : '';
    paragraphs.push(
      new Paragraph({
        children: prefix ? [new TextRun(prefix), ...runs] : runs,
        bullet: ordered ? undefined : { level },
        indent: ordered ? { left: level * 480 } : undefined,
        spacing: { after: 80 },
      }),
    );

    for (const child of item.content ?? []) {
      if (child.type === 'bulletList') paragraphs.push(...listParagraphs(child, level + 1, false));
      if (child.type === 'orderedList') paragraphs.push(...listParagraphs(child, level + 1, true));
    }
  });

  return paragraphs;
}

function tableFromNode(node: JSONContent): Table {
  const rows = (node.content ?? []).filter((child) => child.type === 'tableRow');
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.map(
      (row) =>
        new TableRow({
          children: (row.content ?? []).map(
            (cell) =>
              new TableCell({
                children: [
                  new Paragraph({
                    children: inlineRuns((cell.content ?? []).flatMap((p) => p.content ?? [])),
                  }),
                ],
              }),
          ),
        }),
    ),
  });
}

function blockToChildren(node: JSONContent): FileChild[] {
  switch (node.type) {
    case 'paragraph':
      return [new Paragraph({ children: inlineRuns(node.content), ...paragraphOptions(node) })];
    case 'documentTitle':
      return [
        new Paragraph({
          ...paragraphOptions(node),
          heading: HeadingLevel.TITLE,
          children: inlineRuns(node.content),
        }),
      ];
    case 'subtitle':
      return [
        new Paragraph({
          children: inlineRuns(node.content),
          spacing: { after: 160 },
        }),
      ];
    case 'heading': {
      const level = Number(node.attrs?.level ?? 1);
      const heading = HEADING_LEVELS[level] ?? HeadingLevel.HEADING_1;
      return [new Paragraph({ children: inlineRuns(node.content), ...paragraphOptions(node, heading) })];
    }
    case 'blockquote':
      return [
        new Paragraph({
          children: inlineRuns(node.content?.flatMap((child) => child.content ?? [])),
          indent: { left: 480 },
          spacing: { after: 120 },
        }),
      ];
    case 'codeBlock':
      return [
        new Paragraph({
          children: [new TextRun({ text: node.content?.map((c) => c.text ?? '').join('') ?? '', font: 'Courier New' })],
          spacing: { after: 120 },
        }),
      ];
    case 'bulletList':
      return listParagraphs(node, 0, false);
    case 'orderedList':
      return listParagraphs(node, 0, true);
    case 'horizontalRule':
      return [
        new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '999999' } } }),
      ];
    case 'pageBreak':
      return [new Paragraph({ children: [new TextRun({ text: '', break: 1 })] })];
    case 'table':
      return [tableFromNode(node)];
    default:
      if (node.content) {
        return [new Paragraph({ children: inlineRuns(node.content) })];
      }
      return [];
  }
}

export function buildDocxDocument(content: JSONContent, title: string): Document {
  const blocks = content.content ?? [];
  const children = blocks.flatMap((block) => blockToChildren(block));

  return new Document({
    creator: 'CollabWrite',
    title,
    sections: [{ children }],
  });
}

export async function exportDocx(content: JSONContent, title: string): Promise<Blob> {
  const document = buildDocxDocument(content, title);
  return Packer.toBlob(document);
}
