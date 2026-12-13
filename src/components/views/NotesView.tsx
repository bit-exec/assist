import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  CheckSquare,
  Columns,
  Eye,
  FileText,
  Folder,
  Link2,
  Loader2,
  Pin,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  createNote,
  createTask,
  deleteNote,
  normalizeTags,
  updateNote,
} from '../../db/database';
import {
  aiAutoTagAndPolishNote,
  aiExtractTasksFromNote,
  aiSummarizeNote,
} from '../../services/gemini';
import { extractWikilinks, findRelatedItems } from '../../services/localIntelligence';
import type {
  AppSettings,
  NavView,
  Note,
  Resource,
  TaskItem,
} from '../../types/brain';
import { MarkdownView } from '../shared/MarkdownView';

interface NotesViewProps {
  notes: Note[];
  resources: Resource[];
  tasks: TaskItem[];
  settings: AppSettings;
  selectedId?: string;
  onSelectId: (id?: string) => void;
  onNavigate: (view: NavView, itemId?: string) => void;
  onNotify: (msg: string) => void;
}

export const NotesView: React.FC<NotesViewProps> = ({
  notes,
  resources,
  tasks,
  settings,
  selectedId,
  onSelectId,
  onNavigate,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('All');
  const [mode, setMode] = useState<'edit' | 'split' | 'preview'>('split');
  const [tagInput, setTagInput] = useState('');
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [showAmbient, setShowAmbient] = useState(true);

  const folders = useMemo(() => {
    const set = new Set<string>(['All']);
    notes.forEach((n) => set.add(n.folder || 'General'));
    return Array.from(set);
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...notes]
      .filter((n) => {
        if (folderFilter !== 'All' && n.folder !== folderFilter) return false;
        if (!q) return true;
        return (
          n.title.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt - a.updatedAt;
      });
  }, [notes, search, folderFilter]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === selectedId) ?? filteredNotes[0],
    [notes, selectedId, filteredNotes]
  );

  // Sync tag input when active note switches
  useEffect(() => {
    setTagInput(activeNote ? activeNote.tags.join(', ') : '');
  }, [activeNote?.id]);

  // Live Ambient Related Memory
  const relatedItems = useMemo(() => {
    if (!activeNote) return [];
    return findRelatedItems(
      `${activeNote.title} ${activeNote.content}`,
      activeNote.tags,
      activeNote.id,
      notes,
      resources,
      tasks,
      6
    );
  }, [activeNote, notes, resources, tasks]);

  // Incoming Backlinks
  const backlinks = useMemo(() => {
    if (!activeNote) return [];
    const targetLower = activeNote.title.toLowerCase();
    return notes.filter(
      (n) =>
        n.id !== activeNote.id &&
        extractWikilinks(n.content).some((w) => w.toLowerCase() === targetLower)
    );
  }, [activeNote, notes]);

  const handleCreateNote = async () => {
    const created = await createNote({
      title: 'Untitled Note',
      content: '# Untitled Note\n\nStart writing or link another note with [[Second Brain Operating System]]...',
      folder: folderFilter === 'All' ? 'General' : folderFilter,
      tags: [],
    });
    onSelectId(created.id);
    setMode('edit');
  };

  const handleWikilinkClick = async (targetTitle: string) => {
    const found = notes.find(
      (n) => n.title.toLowerCase() === targetTitle.toLowerCase()
    );
    if (found) {
      onSelectId(found.id);
      return;
    }
    const created = await createNote({
      title: targetTitle,
      content: `# ${targetTitle}\n\nCreated from wikilink.`,
      folder: 'Inbox',
      tags: [],
    });
    onSelectId(created.id);
    onNotify(`Created linked note "${targetTitle}"`);
  };

  const handleAiSummarize = async () => {
    if (!activeNote) return;
    setAiBusy('summarize');
    try {
      const { summary } = await aiSummarizeNote(activeNote, settings);
      await updateNote(activeNote.id, { summary });
      onNotify('Note summary updated');
    } finally {
      setAiBusy(null);
    }
  };

  const handleAiExtractTasks = async () => {
    if (!activeNote) return;
    setAiBusy('tasks');
    try {
      const { tasks: extracted } = await aiExtractTasksFromNote(activeNote, settings);
      for (const title of extracted) {
        await createTask({
          title,
          linkedNoteIds: [activeNote.id],
          tags: activeNote.tags.slice(0, 3),
        });
      }
      onNotify(`Created ${extracted.length} task(s) from this note`);
    } finally {
      setAiBusy(null);
    }
  };

  const handleAiAutoTag = async () => {
    if (!activeNote) return;
    setAiBusy('tag');
    try {
      const existingAll = Array.from(new Set(notes.flatMap((n) => n.tags)));
      const { tags } = await aiAutoTagAndPolishNote(
        activeNote,
        'autotag',
        existingAll,
        settings
      );
      if (tags && tags.length > 0) {
        const merged = normalizeTags([...activeNote.tags, ...tags]);
        await updateNote(activeNote.id, { tags: merged });
        setTagInput(merged.join(', '));
        onNotify('Updated smart tags');
      }
    } finally {
      setAiBusy(null);
    }
  };

  const handleAiPolish = async () => {
    if (!activeNote) return;
    setAiBusy('polish');
    try {
      const { content } = await aiAutoTagAndPolishNote(
        activeNote,
        'polish',
        [],
        settings
      );
      if (content) {
        await updateNote(activeNote.id, { content });
        onNotify('Polished note structure');
      }
    } finally {
      setAiBusy(null);
    }
  };

  return (
    <div className="h-full flex overflow-hidden pb-16 md:pb-0">
      {/* Left Note List */}
      <div
        className={`${
          selectedId ? 'hidden md:flex' : 'flex'
        } w-full md:w-72 lg:w-80 shrink-0 flex-col border-r border-zinc-200 dark:border-white/[0.08] bg-zinc-50/40 dark:bg-[#0B0B0E]`}
      >
        <div className="p-3 border-b border-zinc-200 dark:border-white/[0.08] space-y-2.5">
          <div className="flex items-center justify-between">
            <h1 className="text-base font-semibold">Smart Notes</h1>
            <button
              type="button"
              onClick={handleCreateNote}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              New
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes or #tags..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#141418] text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
          </div>

          <div className="flex gap-1 overflow-x-auto pb-0.5">
            {folders.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFolderFilter(f)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap ${
                  folderFilter === f
                    ? 'bg-indigo-600/15 text-indigo-600 dark:text-indigo-300'
                    : 'text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-white/5'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filteredNotes.length === 0 ? (
            <div className="text-center py-10 text-xs text-zinc-500">
              No notes match your filter.
            </div>
          ) : (
            filteredNotes.map((n) => {
              const isSelected = activeNote?.id === n.id;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onSelectId(n.id)}
                  className={`w-full text-left p-3 rounded-xl border transition-colors ${
                    isSelected
                      ? 'bg-white dark:bg-[#141418] border-indigo-500/35 shadow-xs'
                      : 'border-transparent hover:bg-zinc-200/50 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">
                      {n.title}
                    </span>
                    {n.pinned && <Pin className="w-3 h-3 text-amber-400 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-2 mt-1">
                    {n.summary || n.content.replace(/^#+\s*/m, '')}
                  </p>
                  {n.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {n.tags.slice(0, 3).map((t) => (
                        <span
                          key={t}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-white/[0.06] text-zinc-600 dark:text-zinc-400"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Main Editor + Ambient Sidebar */}
      {activeNote ? (
        <div
          className={`${
            selectedId ? 'flex' : 'hidden md:flex'
          } flex-1 min-w-0 flex-col bg-white dark:bg-[#09090B]`}
        >
          {/* Editor Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-zinc-200 dark:border-white/[0.08]">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => onSelectId(undefined)}
                className="md:hidden p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/5"
                aria-label="Back to notes list"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <Folder className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <input
                value={activeNote.folder}
                onChange={(e) =>
                  updateNote(activeNote.id, { folder: e.target.value })
                }
                className="w-24 bg-transparent text-xs text-zinc-500 dark:text-zinc-400 focus:outline-none focus:text-zinc-900 dark:focus:text-zinc-100"
                title="Folder"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* View Mode Switcher */}
              <div className="flex items-center rounded-lg border border-zinc-200 dark:border-white/10 p-0.5 text-[11px]">
                {(
                  [
                    { id: 'edit', label: 'Edit' },
                    { id: 'split', label: 'Split', icon: <Columns className="w-3 h-3" /> },
                    { id: 'preview', label: 'Read', icon: <Eye className="w-3 h-3" /> },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium ${
                      mode === m.id
                        ? 'bg-indigo-600 text-white'
                        : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() =>
                  updateNote(activeNote.id, { pinned: !activeNote.pinned })
                }
                className={`p-1.5 rounded-lg border border-zinc-200 dark:border-white/10 ${
                  activeNote.pinned
                    ? 'text-amber-400 bg-amber-500/10'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
                title="Pin note"
              >
                <Pin className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setShowAmbient((v) => !v)}
                className={`hidden xl:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs ${
                  showAmbient
                    ? 'border-indigo-500/35 bg-indigo-500/10 text-indigo-500 dark:text-indigo-300'
                    : 'border-zinc-200 dark:border-white/10 text-zinc-500'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" />
                Ambient
              </button>

              <button
                type="button"
                onClick={async () => {
                  await deleteNote(activeNote.id);
                  onSelectId(undefined);
                  onNotify('Note deleted');
                }}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10"
                title="Delete note"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* AI Toolbar */}
          <div className="flex flex-wrap items-center gap-1.5 px-4 py-2 border-b border-zinc-200/70 dark:border-white/[0.06] bg-zinc-50/60 dark:bg-[#0D0D11]">
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-500 mr-1">
              <Sparkles className="w-3 h-3" /> AI Tools:
            </span>
            {[
              { id: 'summarize', label: 'Summarize', run: handleAiSummarize },
              { id: 'tasks', label: 'Extract Tasks', run: handleAiExtractTasks },
              { id: 'tag', label: 'Auto-Tag', run: handleAiAutoTag },
              { id: 'polish', label: 'Polish Markdown', run: handleAiPolish },
            ].map((btn) => (
              <button
                key={btn.id}
                type="button"
                disabled={aiBusy !== null}
                onClick={btn.run}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#141418] hover:border-indigo-500/40 transition-colors"
              >
                {aiBusy === btn.id ? (
                  <Loader2 className="w-3 h-3 animate-spin text-indigo-500" />
                ) : (
                  <Wand2 className="w-3 h-3 text-indigo-400" />
                )}
                {btn.label}
              </button>
            ))}
          </div>

          {/* Content + Ambient Split */}
          <div className="flex-1 min-h-0 flex overflow-hidden">
            <div className="flex-1 min-w-0 flex flex-col overflow-y-auto p-4 md:p-6 space-y-3">
              <input
                value={activeNote.title}
                onChange={(e) =>
                  updateNote(activeNote.id, { title: e.target.value })
                }
                placeholder="Note title..."
                className="w-full bg-transparent text-xl md:text-2xl font-bold tracking-tight focus:outline-none"
              />

              <div className="flex items-center gap-2 text-xs">
                <Tag className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <input
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onBlur={() =>
                    updateNote(activeNote.id, {
                      tags: normalizeTags(tagInput.split(',')),
                    })
                  }
                  placeholder="tags separated by commas (e.g. ai, launch, workflow)"
                  className="flex-1 bg-transparent text-zinc-600 dark:text-zinc-400 focus:outline-none"
                />
              </div>

              {activeNote.summary && (
                <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/[0.06] px-3.5 py-2.5 text-xs text-zinc-700 dark:text-zinc-300">
                  <span className="font-semibold text-indigo-500 dark:text-indigo-300">
                    Summary:{' '}
                  </span>
                  {activeNote.summary}
                </div>
              )}

              <div
                className={`flex-1 min-h-[320px] grid gap-4 ${
                  mode === 'split' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
                }`}
              >
                {mode !== 'preview' && (
                  <textarea
                    value={activeNote.content}
                    onChange={(e) =>
                      updateNote(activeNote.id, { content: e.target.value })
                    }
                    placeholder="Write in Markdown... Link any note with [[Note Title]]"
                    className="w-full h-full min-h-[320px] rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-[#111114] p-4 font-mono text-[13px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/30 resize-none"
                  />
                )}
                {mode !== 'edit' && (
                  <div className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-zinc-50/40 dark:bg-[#111114]/60 p-4 overflow-y-auto">
                    <MarkdownView
                      content={activeNote.content}
                      onWikilinkClick={handleWikilinkClick}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Ambient Related Memory Panel */}
            {showAmbient && (
              <aside className="hidden xl:flex w-72 shrink-0 flex-col border-l border-zinc-200 dark:border-white/[0.08] bg-zinc-50/50 dark:bg-[#0C0C0F] p-4 overflow-y-auto space-y-5">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-200 mb-2.5">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                    Ambient Related Memory
                  </div>
                  {relatedItems.length === 0 ? (
                    <p className="text-xs text-zinc-500">
                      Add tags or write more to surface related brain items automatically.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {relatedItems.map((item) => (
                        <button
                          key={`${item.kind}-${item.id}`}
                          type="button"
                          onClick={() =>
                            onNavigate(
                              item.kind === 'note'
                                ? 'notes'
                                : item.kind === 'resource'
                                ? 'resources'
                                : 'tasks',
                              item.id
                            )
                          }
                          className="w-full text-left p-2.5 rounded-xl border border-zinc-200/80 dark:border-white/[0.06] bg-white dark:bg-[#141418] hover:border-indigo-500/40 transition-colors"
                        >
                          <div className="flex items-center gap-1.5 text-xs font-medium">
                            {item.kind === 'note' && (
                              <FileText className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                            )}
                            {item.kind === 'resource' && (
                              <Bookmark className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                            )}
                            {item.kind === 'task' && (
                              <CheckSquare className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            )}
                            <span className="truncate">{item.title}</span>
                          </div>
                          <div className="text-[10px] text-zinc-500 mt-1 truncate">
                            {item.subtitle}
                            {item.sharedTags.length > 0
                              ? ` • #${item.sharedTags.join(' #')}`
                              : ''}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-200 mb-2">
                    <Link2 className="w-3.5 h-3.5 text-violet-400" />
                    Incoming Backlinks ({backlinks.length})
                  </div>
                  {backlinks.length === 0 ? (
                    <p className="text-xs text-zinc-500">
                      No other notes link to [[{activeNote.title}]] yet.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {backlinks.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => onSelectId(b.id)}
                          className="w-full text-left px-2.5 py-2 rounded-lg text-xs bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-white/[0.06] hover:border-indigo-500/40 truncate"
                        >
                          [[{b.title}]]
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </aside>
            )}
          </div>
        </div>
      ) : (
        <div className="hidden md:flex flex-1 items-center justify-center text-sm text-zinc-500">
          Select a note or create a new one.
        </div>
      )}
    </div>
  );
};
