import React, { useRef, useState } from 'react';
import {
  Bookmark,
  CheckSquare,
  FileText,
  ImagePlus,
  Loader2,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  createNote,
  createResource,
  createTask,
  deleteNote,
  deleteResource,
  deleteTask,
} from '../../db/database';
import { aiBrainDump } from '../../services/gemini';
import type {
  AppSettings,
  BrainDumpResult,
  ImageAttachment,
  Note,
  Resource,
  TaskItem,
} from '../../types/brain';

interface BrainDumpBoxProps {
  notes: Note[];
  resources: Resource[];
  tasks: TaskItem[];
  settings: AppSettings;
  compact?: boolean;
  onSaved?: (summary: string, undo: () => Promise<void>) => void;
}

const SAMPLE_DUMPS = [
  'Check out https://react.dev/reference/react/useOptimistic for instant UI updates. Remind me to benchmark mobile load speed tomorrow !high. Insight: Local-first apps feel fast because reads happen from IndexedDB without waiting on the network.',
  'Idea: Create a weekly Sunday review checklist linking [[Second Brain Operating System]]. Need to email design partner by Friday and save https://github.com/pmndrs/zustand as a state tool.',
];

export function fileToImageAttachment(file: File): Promise<ImageAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      resolve({
        name: file.name || 'capture.png',
        mimeType: file.type || 'image/png',
        base64,
        dataUrl,
      });
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

export const BrainDumpBox: React.FC<BrainDumpBoxProps> = ({
  notes,
  resources,
  tasks,
  settings,
  compact = false,
  onSaved,
}) => {
  const [input, setInput] = useState('');
  const [image, setImage] = useState<ImageAttachment | null>(null);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState<BrainDumpResult | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const aiName = settings.assistantName?.trim() || 'V.Y.O.M.';
  const hasUrl = /https?:\/\/\S+/i.test(input);

  const handleAnalyze = async () => {
    if ((!input.trim() && !image) || loading) return;
    setLoading(true);
    try {
      const result = await aiBrainDump(
        input,
        { notes, resources, tasks },
        settings,
        image ?? undefined
      );
      setDraft(result);
    } finally {
      setLoading(false);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imgItem = items.find((it) => it.type.startsWith('image/'));
    if (imgItem) {
      const file = imgItem.getAsFile();
      if (file) {
        const att = await fileToImageAttachment(file);
        setImage(att);
      }
    }
  };

  const handleSaveAll = async () => {
    if (!draft) return;
    const createdNoteIds: string[] = [];
    const createdResourceIds: string[] = [];
    const createdTaskIds: string[] = [];

    for (const n of draft.notes) {
      const created = await createNote({
        title: n.title,
        content: n.content,
        folder: n.folder || 'Inbox',
        tags: n.tags,
      });
      createdNoteIds.push(created.id);
    }

    for (const r of draft.resources) {
      const created = await createResource({
        title: r.title,
        url: r.url,
        snippet: r.snippet,
        type: r.type,
        status: 'inbox',
        tldr: r.tldr,
        tags: r.tags,
      });
      createdResourceIds.push(created.id);
    }

    for (const t of draft.tasks) {
      const created = await createTask({
        title: t.title,
        priority: t.priority,
        dueDate: t.dueDate,
        estimatedMinutes: t.estimatedMinutes,
        energy: t.energy,
        tags: t.tags,
      });
      createdTaskIds.push(created.id);
    }

    const total =
      createdNoteIds.length + createdResourceIds.length + createdTaskIds.length;

    setDraft(null);
    setInput('');
    setImage(null);

    onSaved?.(
      `Saved ${total} item(s): ${createdNoteIds.length} note, ${createdResourceIds.length} resource, ${createdTaskIds.length} task.`,
      async () => {
        for (const id of createdNoteIds) await deleteNote(id);
        for (const id of createdResourceIds) await deleteResource(id);
        for (const id of createdTaskIds) await deleteTask(id);
      }
    );
  };

  const totalDraftCount = draft
    ? draft.notes.length + draft.resources.length + draft.tasks.length
    : 0;

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#111114] p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-cyan-500 via-indigo-500 to-violet-500 flex items-center justify-center text-white shadow-sm">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Universal Brain Dump
            </h2>
            {!compact && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Drop messy thoughts, live URLs, reminders, or paste screenshots — {aiName} auto-reads &amp; organizes everything.
              </p>
            )}
          </div>
        </div>

        {!input && !image && (
          <div className="flex items-center gap-1.5">
            {SAMPLE_DUMPS.map((sample, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setInput(sample)}
                className="text-[11px] px-2.5 py-1 rounded-full border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-400 hover:text-cyan-400 hover:border-cyan-500/40 transition-colors"
              >
                Try sample {idx + 1}
              </button>
            ))}
          </div>
        )}
      </div>

      <textarea
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onPaste={handlePaste}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            handleAnalyze();
          }
        }}
        rows={3}
        placeholder="Paste a URL, screenshot (Ctrl+V), thought, or deadline... (Ctrl+Enter to split)"
        className="w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3.5 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 resize-y"
      />

      {image && (
        <div className="mt-2 inline-flex items-center gap-2.5 p-1.5 pr-2.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-xs">
          <img
            src={image.dataUrl}
            alt={image.name}
            className="w-10 h-10 rounded-lg object-cover"
          />
          <div className="min-w-0">
            <div className="font-medium truncate max-w-[180px]">{image.name}</div>
            <div className="text-[10px] text-cyan-500 dark:text-cyan-300">
              Vision attachment ready
            </div>
          </div>
          <button
            type="button"
            onClick={() => setImage(null)}
            className="p-1 text-zinc-400 hover:text-rose-400"
            aria-label="Remove attached image"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:border-cyan-500/40"
          >
            <ImagePlus className="w-3.5 h-3.5 text-cyan-400" />
            Attach Image
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) {
                const att = await fileToImageAttachment(file);
                setImage(att);
              }
              e.target.value = '';
            }}
          />
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400 hidden sm:inline">
            {loading && hasUrl
              ? 'Reading live webpage & splitting...'
              : settings.geminiApiKey.trim()
              ? `${aiName} • ${settings.geminiModel}`
              : 'Local Smart Parser active'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {draft && (
            <button
              type="button"
              onClick={() => setDraft(null)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
            >
              Discard Preview
            </button>
          )}
          <button
            type="button"
            disabled={(!input.trim() && !image) || loading}
            onClick={handleAnalyze}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white transition-colors shadow-sm"
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Wand2 className="w-3.5 h-3.5" />
            )}
            {loading ? 'Analyzing...' : 'Analyze & Split'}
          </button>
        </div>
      </div>

      {draft && (
        <div className="mt-4 pt-3.5 border-t border-zinc-200 dark:border-white/[0.08] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-indigo-500/15 text-indigo-500 dark:text-indigo-300">
                {draft.mode === 'gemini' ? 'Gemini' : 'Local Smart'}
              </span>
              <span>{draft.explanation}</span>
            </div>
            <button
              type="button"
              disabled={totalDraftCount === 0}
              onClick={handleSaveAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white transition-colors"
            >
              Save All ({totalDraftCount})
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {draft.tasks.map((t, idx) => (
              <div
                key={`t-${idx}`}
                className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] p-3 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckSquare className="w-3.5 h-3.5" /> Task
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        tasks: draft.tasks.filter((_, i) => i !== idx),
                      })
                    }
                    className="text-zinc-400 hover:text-rose-400"
                    aria-label="Remove draft task"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <input
                  value={t.title}
                  onChange={(e) => {
                    const next = [...draft.tasks];
                    next[idx] = { ...t, title: e.target.value };
                    setDraft({ ...draft, tasks: next });
                  }}
                  className="w-full bg-transparent font-medium text-zinc-900 dark:text-zinc-100 focus:outline-none border-b border-transparent focus:border-emerald-500/50 pb-0.5"
                />
                <div className="flex flex-wrap gap-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span className="px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/5">
                    {t.priority}
                  </span>
                  {t.dueDate && (
                    <span className="px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/5">
                      due {t.dueDate}
                    </span>
                  )}
                </div>
              </div>
            ))}

            {draft.resources.map((r, idx) => (
              <div
                key={`r-${idx}`}
                className="rounded-xl border border-cyan-500/25 bg-cyan-500/[0.06] p-3 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 font-semibold text-cyan-600 dark:text-cyan-400">
                    <Bookmark className="w-3.5 h-3.5" /> Resource ({r.type})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        resources: draft.resources.filter((_, i) => i !== idx),
                      })
                    }
                    className="text-zinc-400 hover:text-rose-400"
                    aria-label="Remove draft resource"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <input
                  value={r.title}
                  onChange={(e) => {
                    const next = [...draft.resources];
                    next[idx] = { ...r, title: e.target.value };
                    setDraft({ ...draft, resources: next });
                  }}
                  className="w-full bg-transparent font-medium text-zinc-900 dark:text-zinc-100 focus:outline-none border-b border-transparent focus:border-cyan-500/50 pb-0.5"
                />
                {r.url && (
                  <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                    {r.url}
                  </p>
                )}
              </div>
            ))}

            {draft.notes.map((n, idx) => (
              <div
                key={`n-${idx}`}
                className="rounded-xl border border-indigo-500/25 bg-indigo-500/[0.06] p-3 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 font-semibold text-indigo-600 dark:text-indigo-400">
                    <FileText className="w-3.5 h-3.5" /> Note
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        notes: draft.notes.filter((_, i) => i !== idx),
                      })
                    }
                    className="text-zinc-400 hover:text-rose-400"
                    aria-label="Remove draft note"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <input
                  value={n.title}
                  onChange={(e) => {
                    const next = [...draft.notes];
                    next[idx] = { ...n, title: e.target.value };
                    setDraft({ ...draft, notes: next });
                  }}
                  className="w-full bg-transparent font-medium text-zinc-900 dark:text-zinc-100 focus:outline-none border-b border-transparent focus:border-indigo-500/50 pb-0.5"
                />
                <p className="line-clamp-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                  {n.content.replace(/^#+\s*/m, '')}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
