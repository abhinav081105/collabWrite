import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import {
  INDENT_STEP_PX,
  MAX_INDENT_LEVEL,
  PAGE_MARGIN_PX,
  PAGE_SIZES,
  clampIndentLevel,
  indentLevelFromX,
  indentMarkerOffset,
} from '../lib/pageLayout';
import type { PageSize, ViewMode } from '../lib/viewPreferences';

function Ruler({ editor, pageWidth }: { editor: Editor; pageWidth: number }) {
  const level = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const parent = current.state.selection.$from.parent;
      return clampIndentLevel(Number(parent.attrs.indent ?? 0));
    },
  });

  const rulerRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const updateFromClientX = useCallback(
    (clientX: number) => {
      const element = rulerRef.current;
      if (!element) return;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0) return;
      const x = ((clientX - rect.left) / rect.width) * pageWidth;
      editor.chain().focus().setIndent(indentLevelFromX(x, pageWidth)).run();
    },
    [editor, pageWidth],
  );

  useEffect(() => {
    if (!dragging) return;
    const onMove = (event: PointerEvent) => updateFromClientX(event.clientX);
    const onUp = () => setDragging(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [dragging, updateFromClientX]);

  const labels = Array.from({ length: 6 }, (_, index) => PAGE_MARGIN_PX + index * 96);
  const markerLeft = indentMarkerOffset(level);

  return (
    <div className="cw-ruler-wrap">
      <div
        ref={rulerRef}
        className="cw-ruler"
        role="slider"
        aria-label="Left indent"
        aria-valuemin={0}
        aria-valuemax={MAX_INDENT_LEVEL}
        aria-valuenow={level}
        tabIndex={0}
        onPointerDown={(event) => {
          event.preventDefault();
          setDragging(true);
          updateFromClientX(event.clientX);
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onLostPointerCapture={() => setDragging(false)}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          const delta = event.key === 'ArrowLeft' ? -1 : 1;
          editor
            .chain()
            .focus()
            .setIndent(Math.min(MAX_INDENT_LEVEL, Math.max(0, level + delta)))
            .run();
        }}
      >
        <span className="cw-ruler__margin cw-ruler__margin--left" style={{ width: PAGE_MARGIN_PX }} />
        <span className="cw-ruler__margin cw-ruler__margin--right" style={{ width: PAGE_MARGIN_PX }} />
        <span className="cw-ruler__ticks" />
        {labels.map((left, index) => (
          <span key={left} className="cw-ruler__label" style={{ left }}>
            {index + 1}
          </span>
        ))}
        <span
          className="cw-ruler__marker"
          style={{ left: markerLeft }}
          title={`Indent level ${level} (${level * INDENT_STEP_PX}px)`}
        />
      </div>
    </div>
  );
}

export interface DocumentCanvasProps {
  editor: Editor;
  mode: ViewMode;
  pageSize: PageSize;
  showRuler: boolean;
  /** Extra horizontal space to keep free on the right (e.g. for the comment rail). */
  reserveRight?: number;
  children: ReactNode;
}

export function DocumentCanvas({
  editor,
  mode,
  pageSize,
  showRuler,
  reserveRight = 0,
  children,
}: DocumentCanvasProps) {
  const dimensions = PAGE_SIZES[pageSize];
  const hostRef = useRef<HTMLElement | null>(null);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pageCount, setPageCount] = useState(1);

  useEffect(() => {
    if (mode !== 'page') {
      setZoom(1);
      return;
    }
    const host = hostRef.current;
    if (!host || typeof ResizeObserver === 'undefined') return;

    const update = () => {
      const available = host.clientWidth - 32 - reserveRight;
      if (available <= 0) return;
      setZoom(Math.min(1, Math.max(0.5, available / dimensions.width)));
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(host);
    return () => observer.disconnect();
  }, [mode, dimensions.width, reserveRight]);

  useEffect(() => {
    if (mode !== 'page') return;
    const page = pageRef.current;
    if (!page || typeof ResizeObserver === 'undefined') return;

    const update = () => {
      setPageCount(Math.max(1, Math.ceil(page.scrollHeight / dimensions.height)));
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(page);
    return () => observer.disconnect();
  }, [mode, dimensions.height, showRuler]);

  if (mode === 'pageless') {
    return (
      <main
        ref={hostRef}
        className="cw-canvas cw-canvas--pageless"
        aria-label="Document canvas"
        style={reserveRight ? { paddingRight: reserveRight } : undefined}
      >
        <div className="cw-canvas__pageless">{children}</div>
      </main>
    );
  }

  const variables = {
    '--cw-page-width': `${dimensions.width}px`,
    '--cw-page-height': `${dimensions.height}px`,
  } as CSSProperties;

  return (
    <main
      ref={hostRef}
      className="cw-canvas cw-canvas--page"
      aria-label="Document canvas"
      style={reserveRight ? { paddingRight: reserveRight } : undefined}
    >
      <div className="cw-canvas__center">
        <div className="cw-canvas__inner" style={{ ...variables, zoom }}>
          {showRuler && <Ruler editor={editor} pageWidth={dimensions.width} />}
          <div className="cw-page" ref={pageRef} data-page-size={pageSize}>
            {pageCount > 1 && (
              <div className="cw-page__guides" aria-hidden="true">
                {Array.from({ length: pageCount - 1 }, (_, index) => (
                  <div
                    key={index}
                    className="cw-page__guide"
                    style={{ top: (index + 1) * dimensions.height }}
                  >
                    <span className="cw-page__guide-label">Page {index + 2}</span>
                  </div>
                ))}
              </div>
            )}
            {children}
          </div>
        </div>
      </div>
    </main>
  );
}
