import { Extension, type CommandProps } from '@tiptap/core';

export interface IndentOptions {
  types: string[];
  minLevel: number;
  maxLevel: number;
  step: number;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    indent: {
      indent: () => ReturnType;
      outdent: () => ReturnType;
      setIndent: (level: number) => ReturnType;
    };
  }
}

function applyIndentLevel(
  props: CommandProps,
  options: IndentOptions,
  resolveLevel: (current: number) => number,
): boolean {
  const { state, dispatch } = props;
  const { from, to } = state.selection;
  const tr = state.tr;
  let changed = false;

  state.doc.nodesBetween(from, to, (node, pos) => {
    if (!options.types.includes(node.type.name)) return;
    const current = Number(node.attrs.indent ?? 0);
    const next = Math.min(options.maxLevel, Math.max(options.minLevel, resolveLevel(current)));
    if (next !== current) {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
      changed = true;
    }
  });

  if (changed && dispatch) dispatch(tr);
  return changed;
}

function changeIndent(props: CommandProps, options: IndentOptions, delta: number): boolean {
  return applyIndentLevel(props, options, (current) => current + delta);
}

export const Indent = Extension.create<IndentOptions>({
  name: 'indent',

  addOptions() {
    return {
      types: ['paragraph', 'heading', 'documentTitle', 'subtitle'],
      minLevel: 0,
      maxLevel: 8,
      step: 32,
    };
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          indent: {
            default: 0,
            parseHTML: (element) => {
              const raw = element.getAttribute('data-indent');
              const parsed = raw ? Number.parseInt(raw, 10) : 0;
              return Number.isNaN(parsed) ? 0 : parsed;
            },
            renderHTML: (attributes) => {
              const level = Number(attributes.indent ?? 0);
              if (!Number.isFinite(level) || level <= 0) return {};
              return {
                'data-indent': String(level),
                style: `margin-left: ${level * this.options.step}px`,
              };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      indent: () => (props) => changeIndent(props, this.options, 1),
      outdent: () => (props) => changeIndent(props, this.options, -1),
      setIndent: (level: number) => (props) =>
        applyIndentLevel(props, this.options, () => level),
    };
  },
});
