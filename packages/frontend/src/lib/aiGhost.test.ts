import { afterEach, describe, expect, it, vi } from 'vitest';
import { Editor } from '@tiptap/core';
import { buildEditorExtensions } from '../editor/extensions';

let editor: Editor | null = null;

afterEach(() => {
  editor?.destroy();
  editor = null;
});

describe('AiGhost extension', () => {
  it('renders ghost text as a widget and handles Tab/Escape without changing the doc', () => {
    const onAccept = vi.fn();
    const onDismiss = vi.fn();
    editor = new Editor({
      extensions: buildEditorExtensions({
        aiGhostOnAccept: onAccept,
        aiGhostOnDismiss: onDismiss,
      }),
      content: '<p>Hello world</p>',
    });
    const before = editor.getHTML();

    editor.commands.setAiGhost(' and welcome', 13);
    const decorations = editor.view.dom.querySelectorAll('[data-ai-ghost="true"]');
    expect(decorations).toHaveLength(1);
    expect(decorations[0]?.textContent).toBe(' and welcome');

    const send = (key: string) => {
      const event = { key, preventDefault: vi.fn() } as unknown as KeyboardEvent;
      return editor!.view.someProp('handleKeyDown', (handler) => handler(editor!.view, event));
    };

    expect(send('Tab')).toBe(true);
    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(send('Escape')).toBe(true);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(editor.getHTML()).toBe(before);

    editor.commands.clearAiGhost();
    expect(editor.view.dom.querySelectorAll('[data-ai-ghost="true"]')).toHaveLength(0);
  });
});
