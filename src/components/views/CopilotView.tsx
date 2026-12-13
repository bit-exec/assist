import React, { useEffect, useRef, useState } from 'react';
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
  Trash2,
  X,
} from 'lucide-react';
import {
  addChatMessage,
  clearChatMessages,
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
import { fileToImageAttachment } from '../shared/BrainDumpBox';
import { MarkdownView } from '../shared/MarkdownView';

interface CopilotViewProps {
  messages: ChatMessage[];
  notes: Note[];
  resources: Resource[];
  tasks: TaskItem[];
  settings: AppSettings;
  onNavigate: (view: NavView, itemId?: string) => void;
  onOpenVoiceHud: () => void;
  onNotify: (msg: string) => void;
}

const STARTER_PROMPTS = [
  'What should I focus on today based on my priorities?',
  'Find hidden connections & summarize my unread resources',
  'Run a weekly review of my workspace',
  'Create a task to organize my notes tomorrow !medium',
];

export const CopilotView: React.FC<CopilotViewProps> = ({
  messages,
  notes,
  resources,
  tasks,
  settings,
  onNavigate,
  onOpenVoiceHud,
  onNotify,
}) => {
  const [input, setInput] = useState('');
  const [image, setImage] = useState<ImageAttachment | null>(null);
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const aiName = settings.assistantName?.trim() || 'V.Y.O.M.';

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading]);

  const handleSend = async (text?: string) => {
    const q = (text ?? input).trim() || (image ? `Analyze image ${image.name}` : '');
    if (!q || loading) return;
    const attached = image ?? undefined;
    if (!text) {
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

    await updateChatMessage(msg.id, {
      actions: (msg.actions ?? []).map((a) =>
        a.id === action.id ? { ...a, applied: true } : a
      ),
    });
  };

  return (
    <div className="h-full flex flex-col max-w-4xl mx-auto px-4 md:px-8 pt-5 pb-20 md:pb-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-zinc-200 dark:border-white/[0.08]">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500 via-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-sm">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight">Ask {aiName}</h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {settings.geminiApiKey.trim()
                ? `Gemini (${settings.geminiModel}) grounded in ${notes.length} notes, ${resources.length} links & ${tasks.length} tasks`
                : `Local Smart Mode grounded in ${notes.length} notes, ${resources.length} links & ${tasks.length} tasks`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenVoiceHud}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-cyan-500/15 text-cyan-500 dark:text-cyan-300 hover:bg-cyan-500/25"
          >
            <Mic className="w-3.5 h-3.5" />
            Voice HUD
          </button>
          <button
            type="button"
            onClick={async () => {
              await clearChatMessages();
              onNotify('Cleared chat history');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-zinc-500 hover:text-rose-400 hover:bg-zinc-100 dark:hover:bg-white/5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto py-4 space-y-4">
        {messages.length === 0 && (
          <div className="py-12 text-center space-y-4">
            <p className="text-sm text-zinc-500">
              Ask {aiName} across everything you have saved, drop an image, or pick a prompt:
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {STARTER_PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => handleSend(p)}
                  className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] text-xs hover:border-indigo-500/40 transition-colors"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex ${
              msg.role === 'user' ? 'justify-end' : 'justify-start'
            }`}
          >
            <div
              className={`max-w-[88%] md:max-w-[78%] rounded-2xl px-4 py-3 text-sm ${
                msg.role === 'user'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/[0.08]'
              }`}
            >
              {msg.role === 'user' ? (
                <p className="whitespace-pre-wrap">{msg.content}</p>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-400">
                    <Sparkles className="w-3 h-3 text-cyan-400" />
                    <span>
                      {aiName} •{' '}
                      {msg.mode === 'gemini' ? 'Gemini AI' : 'Local Smart'}
                    </span>
                  </div>

                  <MarkdownView
                    content={msg.content}
                    onWikilinkClick={(title) => {
                      const found = notes.find(
                        (n) => n.title.toLowerCase() === title.toLowerCase()
                      );
                      if (found) onNavigate('notes', found.id);
                    }}
                  />

                  {msg.citations && msg.citations.length > 0 && (
                    <div className="pt-2 border-t border-zinc-200/80 dark:border-white/[0.08] flex flex-wrap gap-1.5">
                      {msg.citations.map((c) => (
                        <button
                          key={`${c.kind}-${c.id}`}
                          type="button"
                          onClick={() =>
                            onNavigate(
                              c.kind === 'note'
                                ? 'notes'
                                : c.kind === 'resource'
                                ? 'resources'
                                : 'tasks',
                              c.id
                            )
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/20"
                        >
                          {c.kind === 'note' && <FileText className="w-3 h-3" />}
                          {c.kind === 'resource' && <Bookmark className="w-3 h-3" />}
                          {c.kind === 'task' && <CheckSquare className="w-3 h-3" />}
                          <span>{c.title}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {msg.actions && msg.actions.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {msg.actions.map((act) => (
                        <div
                          key={act.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-200 dark:border-white/10 text-xs"
                        >
                          <span>{act.label}</span>
                          <button
                            type="button"
                            disabled={act.applied}
                            onClick={() => handleApplyAction(msg, act)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold shrink-0 ${
                              act.applied
                                ? 'bg-emerald-500/15 text-emerald-500'
                                : 'bg-indigo-600 hover:bg-indigo-500 text-white'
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
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
            {aiName} is synthesizing across your Second Brain...
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input Bar */}
      <div className="pt-2 space-y-2">
        {image && (
          <div className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs">
            <img
              src={image.dataUrl}
              alt={image.name}
              className="w-8 h-8 rounded object-cover"
            />
            <span className="truncate max-w-[200px]">{image.name}</span>
            <button
              type="button"
              onClick={() => setImage(null)}
              className="text-zinc-400 hover:text-rose-400"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="flex flex-wrap gap-1.5">
          {STARTER_PROMPTS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => handleSend(chip)}
              className="px-2.5 py-1 rounded-lg text-[11px] bg-zinc-100 dark:bg-white/[0.05] text-zinc-600 dark:text-zinc-300 hover:text-indigo-500 truncate max-w-xs"
            >
              {chip}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex gap-2"
        >
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="px-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] text-zinc-500 hover:text-cyan-400"
            title="Attach screenshot or image"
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
            placeholder={`Ask ${aiName} anything, attach an image, or create tasks...`}
            className="flex-1 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          />
          <button
            type="submit"
            disabled={(!input.trim() && !image) || loading}
            className="inline-flex items-center gap-1.5 px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-sm font-medium"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
