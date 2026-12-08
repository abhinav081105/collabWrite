import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { ListTree, PanelLeftClose } from 'lucide-react';
import { activeOutlineId, extractOutline, type OutlineItem } from '../lib/outline';

export interface DocumentOutlineProps {
  editor: Editor;
  onClose: () => void;
}

interface OutlineState {
  items: OutlineItem[];
  activeId: string | null;
}

export function DocumentOutline({ editor, onClose }: DocumentOutlineProps) {
  const { items, activeId } = useEditorState({
    editor,
    selector: ({ editor: current }): OutlineState => {
      const nextItems = extractOutline(current.state.doc);
      return {
        items: nextItems,
        activeId: activeOutlineId(nextItems, current.state.selection.from),
      };
    },
  });

  return (
    <aside
      className="cw-outline hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white md:flex"
      aria-label="Document outline"
    >
      <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
        <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          <ListTree className="h-3.5 w-3.5" />
          Outline
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Hide document outline"
          title="Hide document outline"
          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-2">
        {items.length === 0 ? (
          <p className="px-2 py-4 text-xs leading-relaxed text-slate-400">
            Headings you add to the document (Heading 1–3) will appear here.
          </p>
        ) : (
          <ul className="space-y-0.5">
            {items.map((item) => {
              const active = item.id === activeId;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      editor
                        .chain()
                        .focus()
                        .setTextSelection(item.pos + 1)
                        .scrollIntoView()
                        .run();
                    }}
                    title={item.text}
                    aria-current={active ? 'location' : undefined}
                    className={[
                      'block w-full truncate rounded px-2 py-1 text-left text-[13px] transition-colors',
                      active
                        ? 'bg-blue-50 font-medium text-blue-700'
                        : 'text-slate-600 hover:bg-slate-100',
                    ].join(' ')}
                    style={{ paddingLeft: `${8 + (item.level - 1) * 12}px` }}
                  >
                    {item.text}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </nav>
    </aside>
  );
}
