import { useState, type ReactNode } from 'react';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import {
  Bold,
  Check,
  Highlighter,
  Italic,
  Link2,
  MessageSquare,
  Sparkles,
  Strikethrough,
  Underline,
} from 'lucide-react';

const HIGHLIGHT_COLOR = '#fef08a';

function BubbleButton({
  label,
  active = false,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active || undefined}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={[
        'inline-flex h-[30px] min-w-[30px] items-center justify-center rounded-md px-1.5 text-slate-700 transition-colors',
        'hover:bg-slate-100',
        active ? 'bg-indigo-50 text-indigo-700' : '',
      ].join(' ')}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <span className="mx-1 h-5 w-px bg-slate-200" aria-hidden="true" />;
}

export interface SelectionBubbleMenuProps {
  editor: Editor;
  canEdit: boolean;
  canComment: boolean;
  aiEnabled: boolean;
  onAddComment: () => void;
  onAskAi: () => void;
}

export function SelectionBubbleMenu({
  editor,
  canEdit,
  canComment,
  aiEnabled,
  onAddComment,
  onAskAi,
}: SelectionBubbleMenuProps) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      underline: current.isActive('underline'),
      strike: current.isActive('strike'),
      highlight: current.isActive('highlight'),
      link: (current.getAttributes('link').href as string | undefined) ?? '',
    }),
  });

  const [linkMode, setLinkMode] = useState(false);
  const [href, setHref] = useState('');

  const closeLink = () => {
    setLinkMode(false);
    setHref('');
  };

  const applyLink = () => {
    const value = href.trim();
    const chain = editor.chain().focus().extendMarkRange('link');
    if (value) chain.setLink({ href: value }).run();
    else chain.unsetLink().run();
    closeLink();
  };

  return (
    <BubbleMenu
      editor={editor}
      pluginKey="cw-selection-bubble"
      className="cw-bubble-menu"
      shouldShow={({ from, to }) => (canEdit || canComment) && from !== to}
      options={{ placement: 'top', offset: 8, shift: { padding: 8 } }}
    >
      {canEdit && (
        <>
          <BubbleButton
            label="Bold"
            active={state.bold}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <Bold className="h-4 w-4" />
          </BubbleButton>
          <BubbleButton
            label="Italic"
            active={state.italic}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Italic className="h-4 w-4" />
          </BubbleButton>
          <BubbleButton
            label="Underline"
            active={state.underline}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
          >
            <Underline className="h-4 w-4" />
          </BubbleButton>
          <BubbleButton
            label="Strikethrough"
            active={state.strike}
            onClick={() => editor.chain().focus().toggleStrike().run()}
          >
            <Strikethrough className="h-4 w-4" />
          </BubbleButton>
          <BubbleButton
            label="Highlight"
            active={state.highlight}
            onClick={() => editor.chain().focus().toggleHighlight({ color: HIGHLIGHT_COLOR }).run()}
          >
            <Highlighter className="h-4 w-4" />
          </BubbleButton>

          <Divider />

          {linkMode ? (
            <form
              className="flex items-center gap-1"
              onSubmit={(event) => {
                event.preventDefault();
                applyLink();
              }}
            >
              <input
                autoFocus
                value={href}
                onChange={(event) => setHref(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.stopPropagation();
                    closeLink();
                    editor.chain().focus().run();
                  }
                }}
                placeholder="Paste link…"
                aria-label="Link URL"
                className="h-7 w-44 rounded border border-slate-300 px-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Apply link"
                title="Apply link"
                className="inline-flex h-7 w-7 items-center justify-center rounded bg-indigo-600 text-white hover:bg-indigo-500"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
            </form>
          ) : (
            <BubbleButton
              label="Link"
              active={Boolean(state.link)}
              onClick={() => {
                setHref(state.link);
                setLinkMode(true);
              }}
            >
              <Link2 className="h-4 w-4" />
            </BubbleButton>
          )}
        </>
      )}

      {canEdit && (canComment || aiEnabled) && <Divider />}

      {canComment && (
        <BubbleButton label="Add comment" onClick={onAddComment}>
          <MessageSquare className="h-4 w-4" />
        </BubbleButton>
      )}

      {canEdit && aiEnabled && (
        <BubbleButton label="Ask AI about this selection" onClick={onAskAi}>
          <Sparkles className="h-4 w-4 text-indigo-600" />
        </BubbleButton>
      )}
    </BubbleMenu>
  );
}
