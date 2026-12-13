import React from 'react';
import { CheckCircle2, Info, RotateCcw, AlertTriangle, X } from 'lucide-react';
import type { ToastItem } from '../../types/brain';

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({
  toasts,
  onDismiss,
}) => {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-20 md:bottom-5 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none">
      {toasts.map((toast) => {
        const icon =
          toast.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : toast.tone === 'warning' || toast.tone === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-indigo-400 shrink-0" />
          );

        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-zinc-900/95 dark:bg-zinc-900/95 text-zinc-100 border border-white/10 shadow-2xl backdrop-blur-md text-sm"
          >
            {icon}
            <span className="flex-1 leading-snug">{toast.message}</span>
            {toast.onUndo && (
              <button
                type="button"
                onClick={async () => {
                  await toast.onUndo?.();
                  onDismiss(toast.id);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-indigo-500/20 text-indigo-300 hover:bg-indigo-500/30 transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                {toast.undoLabel ?? 'Undo'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="p-1 text-zinc-400 hover:text-zinc-200 transition-colors"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
