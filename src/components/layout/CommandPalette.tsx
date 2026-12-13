import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Bot,
  CheckSquare,
  FileText,
  Mic,
  Moon,
  Network,
  Plus,
  Search,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { NavView, Note, Resource, TaskItem } from '../../types/brain';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  assistantName: string;
  notes: Note[];
  resources: Resource[];
  tasks: TaskItem[];
  theme: 'dark' | 'light';
  onNavigate: (view: NavView, itemId?: string) => void;
  onNewNote: () => void;
  onOpenBrainDump: () => void;
  onOpenVoiceHud: () => void;
  onToggleTheme: () => void;
}

interface PaletteEntry {
  id: string;
  label: string;
  sublabel: string;
  group: string;
  icon: React.ReactNode;
  run: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  assistantName,
  notes,
  resources,
  tasks,
  theme,
  onNavigate,
  onNewNote,
  onOpenBrainDump,
  onOpenVoiceHud,
  onToggleTheme,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const aiName = assistantName.trim() || 'V.Y.O.M.';

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
    }
  }, [open]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const q = query.trim().toLowerCase();

    const commands: PaletteEntry[] = [
      {
        id: 'cmd-voice',
        label: `Open ${aiName} Voice HUD`,
        sublabel: 'Hands-free voice command & spoken intelligence',
        group: 'Actions',
        icon: <Mic className="w-4 h-4 text-cyan-400" />,
        run: () => {
          onClose();
          onOpenVoiceHud();
        },
      },
      {
        id: 'cmd-dump',
        label: 'Open Universal Brain Dump',
        sublabel: 'Auto-split thoughts, live URLs, screenshots & tasks',
        group: 'Actions',
        icon: <Sparkles className="w-4 h-4 text-indigo-400" />,
        run: () => {
          onClose();
          onOpenBrainDump();
        },
      },
      {
        id: 'cmd-newnote',
        label: 'Create New Note',
        sublabel: 'Open blank smart markdown note',
        group: 'Actions',
        icon: <Plus className="w-4 h-4 text-indigo-400" />,
        run: () => {
          onClose();
          onNewNote();
        },
      },
      {
        id: 'cmd-copilot',
        label: `Ask ${aiName} Co-Pilot`,
        sublabel: 'Chat across your entire Second Brain',
        group: 'Navigation',
        icon: <Bot className="w-4 h-4 text-violet-400" />,
        run: () => {
          onClose();
          onNavigate('copilot');
        },
      },
      {
        id: 'cmd-graph',
        label: 'Open Knowledge Graph',
        sublabel: 'Explore visual connections',
        group: 'Navigation',
        icon: <Network className="w-4 h-4 text-cyan-400" />,
        run: () => {
          onClose();
          onNavigate('graph');
        },
      },
      {
        id: 'cmd-theme',
        label: `Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`,
        sublabel: 'Toggle workspace appearance',
        group: 'Preferences',
        icon:
          theme === 'dark' ? (
            <Sun className="w-4 h-4 text-amber-400" />
          ) : (
            <Moon className="w-4 h-4 text-indigo-400" />
          ),
        run: () => {
          onToggleTheme();
          onClose();
        },
      },
    ];

    const noteItems: PaletteEntry[] = notes.map((n) => ({
      id: `note-${n.id}`,
      label: n.title,
      sublabel: `Note • ${n.folder} ${n.tags.slice(0, 3).map((t) => `#${t}`).join(' ')}`,
      group: 'Notes',
      icon: <FileText className="w-4 h-4 text-indigo-400" />,
      run: () => {
        onClose();
        onNavigate('notes', n.id);
      },
    }));

    const resItems: PaletteEntry[] = resources.map((r) => ({
      id: `res-${r.id}`,
      label: r.title,
      sublabel: `Resource • ${r.type} • ${r.status}`,
      group: 'Resources',
      icon: <Bookmark className="w-4 h-4 text-cyan-400" />,
      run: () => {
        onClose();
        onNavigate('resources', r.id);
      },
    }));

    const taskItems: PaletteEntry[] = tasks.map((t) => ({
      id: `task-${t.id}`,
      label: t.title,
      sublabel: `Task • ${t.priority}${t.dueDate ? ` • ${t.dueDate}` : ''}`,
      group: 'Tasks',
      icon: <CheckSquare className="w-4 h-4 text-emerald-400" />,
      run: () => {
        onClose();
        onNavigate('tasks', t.id);
      },
    }));

    const all = [...commands, ...noteItems, ...resItems, ...taskItems];
    if (!q) return all.slice(0, 14);
    return all
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.sublabel.toLowerCase().includes(q)
      )
      .slice(0, 16);
  }, [
    query,
    aiName,
    notes,
    resources,
    tasks,
    theme,
    onClose,
    onNavigate,
    onNewNote,
    onOpenBrainDump,
    onOpenVoiceHud,
    onToggleTheme,
  ]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => Math.min(i + 1, Math.max(entries.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && entries[selectedIndex]) {
      e.preventDefault();
      entries[selectedIndex].run();
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-start justify-center pt-[12vh] px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#141418] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-zinc-200 dark:border-white/[0.08]">
          <Search className="w-4 h-4 text-zinc-400 shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search notes, resources, tasks, or type a command..."
            className="flex-1 bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
          />
          <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-white/[0.07] text-zinc-500 font-mono">
            ESC
          </kbd>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2 space-y-0.5">
          {entries.length === 0 ? (
            <div className="py-10 text-center text-sm text-zinc-500">
              No matching items or commands.
            </div>
          ) : (
            entries.map((entry, idx) => {
              const selected = idx === selectedIndex;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={entry.run}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                    selected
                      ? 'bg-indigo-600/12 dark:bg-indigo-500/15 text-zinc-900 dark:text-zinc-100'
                      : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="shrink-0">{entry.icon}</div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{entry.label}</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      {entry.sublabel}
                    </div>
                  </div>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-white/[0.06] text-zinc-500">
                    {entry.group}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
