import React, { useRef, useState } from 'react';
import {
  Bookmark,
  Bot,
  Check,
  CheckSquare,
  FileText,
  ImagePlus,
  Loader2,
  Mic,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import {
  addChatMessage,
  createNote,
  createResource,
  createTask,
  updateChatMessage,
  updateTask,
} from '../../db/database';
import { aiAskCortex } from '../../services/gemini';
import type {
  AppSettings,
  ChatMessage,
  ImageAttachment,
  NavView,
  Note,
  ProposedAction,
  Resource,
  TaskItem,
} from '../../types/brain';
import { fileToImageAttachment } from './BrainDumpBox';
import { MarkdownView } from './MarkdownView';

interface CopilotDrawerProps {
  open: boolean;
  onClose: () => void;
  onOpenVoiceHud: () => void;
  messages: ChatMessage[];
  notes: Note[];
  resources: Resource[];
  tasks: TaskItem[];
  settings: AppSettings;
  onNavigate: (view: NavView, itemId?: string) => void;
  onNotify: (msg: string) => void;
}

export const CopilotDrawer: React.FC<CopilotDrawerProps> = ({
  open,
  onClose,
  onOpenVoiceHud,
  messages,
  notes,
  resources,
  tasks,
  settings,
  onNavigate,
  onNotify,
}) => {
  const [input, setInput] = useState('');
  const [image, setImage] = useState<ImageAttachment | null>(null);
  const [loading, setLoading] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const aiName = settings.assistantName?.trim() || 'V.Y.O.M.';

  const handleSend = async (promptText?: string) => {
    const q = (promptText ?? input).trim() || (image ? `Analyze image ${image.name}` : '');
    if (!q || loading) return;
    const attached = image ?? undefined;
    if (!promptText) {
      setInput('');
      setImage(null);
    }
    setLoading(true);

    try {
      await addChatMessage({
        role: 'user',
        content: attached ? `${q}\n\n[Attached Image: ${attached.name}]` : q,
        mode: settings.geminiApiKey.trim() ? 'gemini' : 'local',
      });

      const reply = await aiAskCortex(
        q,
        messages,
        { notes, resources, tasks },
        settings,
        attached
      );

      await addChatMessage({
        role: 'assistant',
        content: reply.content,
        citations: reply.citations,
        actions: reply.actions,
        mode: reply.mode,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleApplyAction = async (msg: ChatMessage, action: ProposedAction) => {
    if (action.applied) return;
    if (action.type === 'create_task') {
      await createTask(action.payload);
      onNotify(`Created task "${action.payload.title}"`);
    } else if (action.type === 'create_note') {
      await createNote({
        title: action.payload.title,
        content: action.payload.content,
        folder: action.payload.folder ?? 'Inbox',
        tags: action.payload.tags ?? [],
      });
      onNotify(`Created note "${action.payload.title}"`);
    } else if (action.type === 'create_resource') {
      await createResource({
        title: action.payload.title,
        url: action.payload.url,
        snippet: action.payload.snippet,
        type: action.payload.type ?? 'article',
        tags: action.payload.tags ?? [],
      });
      onNotify(`Saved resource "${action.payload.title}"`);
    } else if (action.type === 'update_task_status') {
      await updateTask(action.payload.taskId, { status: action.payload.status });
      onNotify('Updated task status');
    }

    const updatedActions = (msg.actions ?? []).map((a) =>
      a.id === action.id ? { ...a, applied: true } : a
    );
    await updateChatMessage(msg.id, { actions: updatedActions });
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50 backdrop-blur-xs">
      <div className="w-full max-w-md h-full bg-white dark:bg-[#111114] border-l border-zinc-200 dark:border-white/10 flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-200 dark:border-white/[0.08]">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-cyan-500 to-indigo-600 text-white flex items-center justify-center">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold">Ask {aiName}</h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {settings.geminiApiKey.trim()
                  ? `Connected to ${settings.geminiModel}`
                  : 'Local Smart Mode'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenVoiceHud();
              }}
              className="p-1.5 rounded-lg text-cyan-400 hover:bg-cyan-500/10"
              title="Open Voice HUD"
            >
              <Mic className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigate('copilot');
              }}
              className="text-xs px-2.5 py-1 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/5"
            >
              Full View
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5"
              aria-label="Close Co-Pilot drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {messages.slice(-12).map((msg) => (
            <div
              key={msg.id}
              className={`rounded-xl p-3 text-sm ${
                msg.role === 'user'
                  ? 'ml-8 bg-indigo-600 text-white'
                  : 'mr-2 bg-zinc-100 dark:bg-white/[0.04] border border-zinc-200/80 dark:border-white/[0.07]'
              }`}
            >
              {msg.role === 'user' ? (
                <p className="whitespace-pre-wrap">{msg.content}</p>
              ) : (
                <>
                  <MarkdownView
                    content={msg.content}
                    className="text-[13px]"
                    onWikilinkClick={(title) => {
                      const found = notes.find(
                        (n) => n.title.toLowerCase() === title.toLowerCase()
                      );
                      if (found) {
                        onNavigate('notes', found.id);
                        onClose();
                      }
                    }}
                  />
                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-2.5 pt-2 border-t border-zinc-200 dark:border-white/10 flex flex-wrap gap-1.5">
                      {msg.citations.map((c) => (
                        <button
                          key={`${c.kind}-${c.id}`}
                          type="button"
                          onClick={() => {
                            const targetView: NavView =
                              c.kind === 'note'
                                ? 'notes'
                                : c.kind === 'resource'
                                ? 'resources'
                                : 'tasks';
                            onNavigate(targetView, c.id);
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/25 transition-colors"
                        >
                          {c.kind === 'note' && <FileText className="w-3 h-3" />}
                          {c.kind === 'resource' && <Bookmark className="w-3 h-3" />}
                          {c.kind === 'task' && <CheckSquare className="w-3 h-3" />}
                          <span className="truncate max-w-[170px]">{c.title}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {msg.actions && msg.actions.length > 0 && (
                    <div className="mt-2 space-y-1.5">
                      {msg.actions.map((act) => (
                        <div
                          key={act.id}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#09090B] border border-zinc-200 dark:border-white/10 text-xs"
                        >
                          <span className="truncate">{act.label}</span>
                          <button
                            type="button"
                            disabled={act.applied}
                            onClick={() => handleApplyAction(msg, act)}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium shrink-0 ${
                              act.applied
                                ? 'bg-emerald-500/15 text-emerald-500'
                                : 'bg-indigo-600 text-white hover:bg-indigo-500'
                            }`}
                          >
                            {act.applied ? (
                              <>
                                <Check className="w-3 h-3" /> Applied
                              </>
                            ) : (
                              'Apply'
                            )}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
          {loading && (
            <div className="flex items-center gap-2 text-xs text-zinc-500 px-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />
              {aiName} is thinking...
            </div>
          )}
        </div>

        <div className="p-3 border-t border-zinc-200 dark:border-white/[0.08] space-y-2">
          {image && (
            <div className="inline-flex items-center gap-2 px-2 py-1 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-xs">
              <img
                src={image.dataUrl}
                alt={image.name}
                className="w-6 h-6 rounded object-cover"
              />
              <span className="truncate max-w-[180px]">{image.name}</span>
              <button
                type="button"
                onClick={() => setImage(null)}
                className="text-zinc-400 hover:text-rose-400"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {['Plan my day', 'Unread resources', 'Weekly review'].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => handleSend(chip)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] bg-zinc-100 dark:bg-white/[0.05] text-zinc-600 dark:text-zinc-300 hover:text-indigo-500"
              >
                <Sparkles className="w-3 h-3" />
                {chip}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-1.5"
          >
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="p-2 rounded-xl border border-zinc-200 dark:border-white/10 text-zinc-500 hover:text-cyan-400"
              title="Attach screenshot or photo"
            >
              <ImagePlus className="w-4 h-4" />
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) setImage(await fileToImageAttachment(file));
                e.target.value = '';
              }}
            />
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask ${aiName} anything...`}
              className="flex-1 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
            <button
              type="submit"
              disabled={(!input.trim() && !image) || loading}
              className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white transition-colors"
              aria-label="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
