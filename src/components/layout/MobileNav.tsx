import React, { useState } from 'react';
import {
  Bookmark,
  Bot,
  CheckSquare,
  FileText,
  Mic,
  MoreHorizontal,
  Network,
  Plus,
  Search,
  Settings,
  X,
  Zap,
} from 'lucide-react';
import type { NavView } from '../../types/brain';

interface MobileNavProps {
  assistantName: string;
  activeView: NavView;
  onNavigate: (view: NavView) => void;
  onOpenBrainDump: () => void;
  onOpenPalette: () => void;
  onOpenVoiceHud: () => void;
}

export const MobileNav: React.FC<MobileNavProps> = ({
  assistantName,
  activeView,
  onNavigate,
  onOpenBrainDump,
  onOpenPalette,
  onOpenVoiceHud,
}) => {
  const [moreOpen, setMoreOpen] = useState(false);

  const aiName = assistantName.trim() || 'V.Y.O.M.';

  const primary: Array<{ id: NavView; label: string; icon: React.ReactNode }> = [
    { id: 'today', label: 'Today', icon: <Zap className="w-5 h-5" /> },
    { id: 'notes', label: 'Notes', icon: <FileText className="w-5 h-5" /> },
    { id: 'resources', label: 'Links', icon: <Bookmark className="w-5 h-5" /> },
    { id: 'tasks', label: 'Tasks', icon: <CheckSquare className="w-5 h-5" /> },
  ];

  const isMoreActive =
    activeView === 'graph' ||
    activeView === 'copilot' ||
    activeView === 'settings';

  return (
    <>
      {/* Mobile Top Mini Bar */}
      <header className="md:hidden flex items-center justify-between px-4 py-2.5 border-b border-zinc-200 dark:border-white/[0.08] bg-white/90 dark:bg-[#09090B]/90 backdrop-blur-md sticky top-0 z-20">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-gradient-to-br from-cyan-500 to-indigo-600 flex items-center justify-center text-white text-xs font-bold shrink-0">
            {aiName.charAt(0).toUpperCase()}
          </div>
          <span className="font-semibold text-sm truncate">{aiName}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenPalette}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400"
          >
            <Search className="w-3.5 h-3.5" />
            Search
          </button>
          <button
            type="button"
            onClick={onOpenVoiceHud}
            className="p-1.5 rounded-lg bg-cyan-500/15 text-cyan-400"
            aria-label="Voice HUD"
          >
            <Mic className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('copilot')}
            className="p-1.5 rounded-lg bg-indigo-600/15 text-indigo-500 dark:text-indigo-300"
            aria-label={`Ask ${aiName}`}
          >
            <Bot className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Floating Quick Capture Button */}
      <button
        type="button"
        onClick={onOpenBrainDump}
        className="md:hidden fixed right-4 bottom-20 z-30 w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-500 via-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-600/30 flex items-center justify-center active:scale-95 transition-transform"
        aria-label="Quick Brain Dump"
      >
        <Plus className="w-6 h-6" />
      </button>

      {/* More Sheet */}
      {moreOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-black/50 flex items-end"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-2xl bg-white dark:bg-[#141418] border-t border-zinc-200 dark:border-white/10 p-4 pb-8 space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                More Views
              </span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="p-1 text-zinc-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {[
              {
                id: 'copilot' as NavView,
                label: `Ask ${aiName} (AI Co-Pilot)`,
                icon: <Bot className="w-4 h-4 text-indigo-400" />,
              },
              {
                id: 'graph' as NavView,
                label: 'Interactive Knowledge Graph',
                icon: <Network className="w-4 h-4 text-cyan-400" />,
              },
              {
                id: 'settings' as NavView,
                label: 'Settings, Identity, Sync & Backup',
                icon: <Settings className="w-4 h-4 text-zinc-400" />,
              },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  setMoreOpen(false);
                }}
                className="w-full flex items-center gap-3 px-3.5 py-3 rounded-xl bg-zinc-50 dark:bg-white/[0.04] text-sm font-medium text-left"
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Bottom Tab Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-zinc-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0C0C0F]/95 backdrop-blur-md safe-pb">
        <div className="grid grid-cols-5">
          {primary.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex flex-col items-center justify-center py-2 gap-0.5 text-[11px] font-medium ${
                  active
                    ? 'text-indigo-600 dark:text-indigo-400'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={`flex flex-col items-center justify-center py-2 gap-0.5 text-[11px] font-medium ${
              isMoreActive
                ? 'text-indigo-600 dark:text-indigo-400'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <MoreHorizontal className="w-5 h-5" />
            <span>More</span>
          </button>
        </div>
      </nav>
    </>
  );
};
