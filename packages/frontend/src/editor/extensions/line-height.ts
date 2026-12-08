import { Extension, type CommandProps } from '@tiptap/core';

export const LINE_HEIGHT_PRESETS = ['1', '1.15', '1.5', '2'] as const;

export interface LineHeightOptions {
  types: string[];
  defaultLineHeight: string;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    blockLineHeight: {
      setLineHeight: (lineHeight: string) => ReturnType;
      unsetLineHeight: () => ReturnType;
    };
  }
}

function applyLineHeight(
  props: CommandProps,
  options: LineHeightOptions,
  lineHeight: string,
): boolean {
  const { state, dispatch } = props;
  const { from, to } = state.selection;
  const tr = state.tr;
  let changed = false;

  state.doc.nodesBetween(from, to, (node, pos) => {
    if (!options.types.includes(node.type.name)) return;
    if (node.attrs.lineHeight === lineHeight) return;
    tr.setNodeMarkup(pos, undefined, { ...node.attrs, lineHeight });
    changed = true;
  });

  if (changed && dispatch) dispatch(tr);
  return changed;
}

/**
 * Paragraph-level line spacing, stored on the block node (like Google Docs),
 * rather than as an inline text style.
 */
export const LineHeight = Extension.create<LineHeightOptions>({
  name: 'blockLineHeight',

  addOptions() {
    return {
      types: ['paragraph', 'heading', 'documentTitle', 'subtitle'],
      defaultLineHeight: '1',
    };
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          lineHeight: {
            default: this.options.defaultLineHeight,
            parseHTML: (element) =>
              element.getAttribute('data-line-height') ?? this.options.defaultLineHeight,
            renderHTML: (attributes) => {
              const value = String(attributes.lineHeight ?? '');
              if (!value || value === this.options.defaultLineHeight) return {};
              return { 'data-line-height': value, style: `line-height: ${value}` };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setLineHeight: (lineHeight) => (props) => applyLineHeight(props, this.options, lineHeight),
      unsetLineHeight: () => (props) =>
        applyLineHeight(props, this.options, this.options.defaultLineHeight),
    };
  },
});
