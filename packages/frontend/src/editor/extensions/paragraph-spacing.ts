import { Extension, type CommandProps } from '@tiptap/core';

export const PARAGRAPH_SPACING_PRESETS = {
  none: '0',
  small: '0.35rem',
  medium: '0.75rem',
  large: '1.5rem',
} as const;

export type ParagraphSpacing = keyof typeof PARAGRAPH_SPACING_PRESETS;

export interface ParagraphSpacingOptions {
  types: string[];
  defaultSpacing: ParagraphSpacing;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    paragraphSpacing: {
      setParagraphSpacing: (spacing: ParagraphSpacing) => ReturnType;
    };
  }
}

function applySpacing(
  props: CommandProps,
  options: ParagraphSpacingOptions,
  spacing: ParagraphSpacing,
): boolean {
  const { state, dispatch } = props;
  const { from, to } = state.selection;
  const tr = state.tr;
  let changed = false;

  state.doc.nodesBetween(from, to, (node, pos) => {
    if (!options.types.includes(node.type.name)) return;
    if (node.attrs.spacing === spacing) return;
    tr.setNodeMarkup(pos, undefined, { ...node.attrs, spacing });
    changed = true;
  });

  if (changed && dispatch) dispatch(tr);
  return changed;
}

export const ParagraphSpacing = Extension.create<ParagraphSpacingOptions>({
  name: 'paragraphSpacing',

  addOptions() {
    return {
      types: ['paragraph', 'heading', 'documentTitle', 'subtitle'],
      defaultSpacing: 'none',
    };
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          spacing: {
            default: this.options.defaultSpacing,
            parseHTML: (element) => element.getAttribute('data-spacing') ?? this.options.defaultSpacing,
            renderHTML: (attributes) => {
              const spacing = (attributes.spacing ?? this.options.defaultSpacing) as ParagraphSpacing;
              const margin = PARAGRAPH_SPACING_PRESETS[spacing] ?? '0';
              if (margin === '0') return {};
              return { 'data-spacing': spacing, style: `margin-bottom: ${margin}` };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setParagraphSpacing: (spacing) => (props) => applySpacing(props, this.options, spacing),
    };
  },
});
