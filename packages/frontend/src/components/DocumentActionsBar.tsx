import { MessageSquare, Share2, Sparkles } from 'lucide-react';
import { ToolbarButton } from './ui/ToolbarPrimitives';

export interface DocumentActionsBarProps {
  commentsOpen: boolean;
  commentCount: number;
  onToggleComments: () => void;
  aiEnabled: boolean;
  aiOpen: boolean;
  onToggleAi: () => void;
  onOpenShare: () => void;
}

export function DocumentActionsBar({
  commentsOpen,
  commentCount,
  onToggleComments,
  aiEnabled,
  aiOpen,
  onToggleAi,
  onOpenShare,
}: DocumentActionsBarProps) {
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onMouseDown={(event) => event.preventDefault()}
        onClick={onOpenShare}
        className="inline-flex h-8 items-center gap-1.5 rounded bg-indigo-600 px-2.5 text-sm font-medium text-white hover:bg-indigo-500"
      >
        <Share2 className="h-4 w-4" />
        <span className="hidden sm:inline">Share</span>
      </button>

      {aiEnabled && (
        <ToolbarButton
          label={aiOpen ? 'Hide AI assistant' : 'Show AI assistant'}
          active={aiOpen}
          pressed={aiOpen}
          onClick={onToggleAi}
        >
          <Sparkles className="h-4 w-4" />
        </ToolbarButton>
      )}

      <ToolbarButton
        label={commentsOpen ? 'Hide comments' : 'Show comments'}
        active={commentsOpen}
        pressed={commentsOpen}
        onClick={onToggleComments}
      >
        <span className="relative flex items-center">
          <MessageSquare className="h-4 w-4" />
          {commentCount > 0 && (
            <span className="ml-0.5 rounded-full bg-indigo-600 px-1.5 text-[10px] font-semibold leading-4 text-white">
              {commentCount}
            </span>
          )}
        </span>
      </ToolbarButton>
    </div>
  );
}
