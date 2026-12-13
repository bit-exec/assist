import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  CheckSquare,
  FileText,
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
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
  NavView,
  Note,
  ProposedAction,
  Resource,
  TaskItem,
} from '../../types/brain';
import type { SpeechRecognitionLike } from '../../types/native';
import { MarkdownView } from './MarkdownView';

interface VoiceHudModalProps {
  open: boolean;
  onClose: () => void;
  messages: ChatMessage[];
  notes: Note[];
  resources: Resource[];
  tasks: TaskItem[];
  settings: AppSettings;
  onNavigate: (view: NavView, itemId?: string) => void;
  onNotify: (msg: string) => void;
}

type VoicePhase = 'idle' | 'listening' | 'thinking' | 'speaking';

export const VoiceHudModal: React.FC<VoiceHudModalProps> = ({
  open,
  onClose,
  messages,
  notes,
  resources,
  tasks,
  settings,
  onNavigate,
  onNotify,
}) => {
  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [transcript, setTranscript] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [muted, setMuted] = useState(!settings.voiceAutoSpeak);
  const [latestReply, setLatestReply] = useState<ChatMessage | null>(null);
  const [errorNote, setErrorNote] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const transcriptRef = useRef('');

  const aiName = settings.assistantName?.trim() || 'V.Y.O.M.';

  const speechSupported = Boolean(
    typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition)
  );

  const stopSpeaking = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  useEffect(() => {
    if (!open) {
      recognitionRef.current?.abort();
      recognitionRef.current = null;
      stopSpeaking();
      setPhase('idle');
      setErrorNote(null);
    }
  }, [open]);

  const speakText = (markdown: string) => {
    if (
      muted ||
      typeof window === 'undefined' ||
      !('speechSynthesis' in window)
    ) {
      setPhase('idle');
      return;
    }
    stopSpeaking();
    const plain = markdown
      .replace(/```[\s\S]*?```/g, '')
      .replace(/[#*_`>\[\]]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 600);

    if (!plain) {
      setPhase('idle');
      return;
    }

    const utter = new SpeechSynthesisUtterance(plain);
    utter.rate = 1.03;
    utter.pitch = 0.98;
    utter.onstart = () => setPhase('speaking');
    utter.onend = () => setPhase('idle');
    utter.onerror = () => setPhase('idle');
    window.speechSynthesis.speak(utter);
  };

  const submitCommand = async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (!q) return;
    setPhase('thinking');
    setErrorNote(null);
    setManualInput('');

    try {
      await addChatMessage({
        role: 'user',
        content: q,
        mode: settings.geminiApiKey.trim() ? 'gemini' : 'local',
      });

      const reply = await aiAskCortex(
        q,
        messages,
        { notes, resources, tasks },
        settings
      );

      const saved = await addChatMessage({
        role: 'assistant',
        content: reply.content,
        citations: reply.citations,
        actions: reply.actions,
        mode: reply.mode,
      });

      setLatestReply(saved);
      speakText(reply.content);
    } catch (err) {
      setPhase('idle');
      setErrorNote(
        err instanceof Error ? err.message : 'Unable to process command.'
      );
    }
  };

  const toggleListening = () => {
    if (phase === 'listening') {
      recognitionRef.current?.stop();
      return;
    }
    stopSpeaking();

    const SpeechCtor =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechCtor) {
      setErrorNote(
        'Microphone speech recognition is not supported on this device runtime — type your command below.'
      );
      return;
    }

    setErrorNote(null);
    setTranscript('');
    transcriptRef.current = '';

    const rec = new SpeechCtor();
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.continuous = false;

    rec.onresult = (ev) => {
      let text = '';
      for (let i = 0; i < ev.results.length; i++) {
        text += ev.results[i][0].transcript;
      }
      transcriptRef.current = text;
      setTranscript(text);
    };

    rec.onerror = (ev) => {
      setPhase('idle');
      if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
        setErrorNote(`Mic error: ${ev.error}. You can type below anytime.`);
      }
    };

    rec.onend = () => {
      setPhase('idle');
      const finalText = transcriptRef.current.trim();
      if (finalText) {
        submitCommand(finalText);
      }
    };

    recognitionRef.current = rec;
    setPhase('listening');
    rec.start();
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
    setLatestReply((prev) =>
      prev && prev.id === msg.id ? { ...prev, actions: updatedActions } : prev
    );
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-3xl border border-cyan-500/25 bg-[#0B0C12] text-zinc-100 shadow-2xl shadow-cyan-500/10 overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top HUD Bar */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
            <span className="text-xs font-semibold tracking-widest uppercase text-cyan-300">
              {aiName} Voice HUD
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (!muted) stopSpeaking();
                setMuted((m) => !m);
              }}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/5"
              title={muted ? 'Unmute spoken replies' : 'Mute spoken replies'}
            >
              {muted ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-cyan-400" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/5"
              aria-label="Close Voice HUD"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Central Stark Orb */}
        <div className="py-6 px-5 flex flex-col items-center justify-center space-y-4 border-b border-white/[0.06]">
          <button
            type="button"
            onClick={toggleListening}
            className="relative w-28 h-28 rounded-full flex items-center justify-center focus:outline-none group"
            aria-label={phase === 'listening' ? 'Stop listening' : 'Tap to speak'}
          >
            <span
              className={`absolute inset-0 rounded-full border-2 transition-all duration-500 ${
                phase === 'listening'
                  ? 'border-cyan-400 scale-110 animate-ping opacity-40'
                  : phase === 'thinking'
                  ? 'border-indigo-400 animate-spin opacity-60 border-t-transparent'
                  : phase === 'speaking'
                  ? 'border-emerald-400 scale-105 animate-pulse opacity-60'
                  : 'border-cyan-500/30 group-hover:border-cyan-400/60'
              }`}
            />
            <span className="absolute inset-2 rounded-full border border-indigo-400/30" />
            <span
              className={`w-20 h-20 rounded-full flex items-center justify-center transition-all shadow-lg ${
                phase === 'listening'
                  ? 'bg-gradient-to-br from-cyan-500 to-indigo-600 shadow-cyan-500/40 scale-105'
                  : phase === 'speaking'
                  ? 'bg-gradient-to-br from-emerald-500 to-cyan-600 shadow-emerald-500/30'
                  : 'bg-gradient-to-br from-indigo-600/80 to-cyan-600/80 hover:from-indigo-500 hover:to-cyan-500'
              }`}
            >
              {phase === 'listening' ? (
                <MicOff className="w-7 h-7 text-white" />
              ) : (
                <Mic className="w-7 h-7 text-white" />
              )}
            </span>
          </button>

          <div className="text-center space-y-1">
            <div className="text-xs font-medium text-cyan-300 uppercase tracking-wider">
              {phase === 'listening'
                ? 'Listening... tap orb to send'
                : phase === 'thinking'
                ? `${aiName} is reasoning...`
                : phase === 'speaking'
                ? `${aiName} speaking...`
                : speechSupported
                ? `Tap orb to speak to ${aiName}`
                : `Type a command for ${aiName}`}
            </div>
            {transcript && (
              <p className="text-sm text-zinc-200 max-w-md italic">
                &ldquo;{transcript}&rdquo;
              </p>
            )}
            {errorNote && (
              <p className="text-xs text-amber-400 max-w-md">{errorNote}</p>
            )}
          </div>

          <div className="flex flex-wrap justify-center gap-1.5">
            {[
              'What should I focus on today?',
              'Run my weekly review',
              'Summarize unread resources',
            ].map((hint) => (
              <button
                key={hint}
                type="button"
                onClick={() => submitCommand(hint)}
                className="px-2.5 py-1 rounded-full text-[11px] bg-white/[0.05] hover:bg-cyan-500/15 border border-white/10 text-zinc-300 transition-colors"
              >
                {hint}
              </button>
            ))}
          </div>
        </div>

        {/* Latest Reply Area */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {latestReply ? (
            <div className="space-y-3">
              <MarkdownView
                content={latestReply.content}
                className="text-sm text-zinc-200"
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

              {latestReply.citations && latestReply.citations.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-white/10">
                  {latestReply.citations.map((c) => (
                    <button
                      key={`${c.kind}-${c.id}`}
                      type="button"
                      onClick={() => {
                        onNavigate(
                          c.kind === 'note'
                            ? 'notes'
                            : c.kind === 'resource'
                            ? 'resources'
                            : 'tasks',
                          c.id
                        );
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] bg-cyan-500/15 text-cyan-300"
                    >
                      {c.kind === 'note' && <FileText className="w-3 h-3" />}
                      {c.kind === 'resource' && <Bookmark className="w-3 h-3" />}
                      {c.kind === 'task' && <CheckSquare className="w-3 h-3" />}
                      {c.title}
                    </button>
                  ))}
                </div>
              )}

              {latestReply.actions && latestReply.actions.length > 0 && (
                <div className="space-y-1.5">
                  {latestReply.actions.map((act) => (
                    <div
                      key={act.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs"
                    >
                      <span>{act.label}</span>
                      <button
                        type="button"
                        disabled={act.applied}
                        onClick={() => handleApplyAction(latestReply, act)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold ${
                          act.applied
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'bg-cyan-600 hover:bg-cyan-500 text-white'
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
          ) : (
            <p className="text-xs text-center text-zinc-500 py-4">
              {aiName} is standing by. Ask about your priorities, saved articles, or tell me to create tasks and notes hands-free.
            </p>
          )}
        </div>

        {/* Manual Fallback Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitCommand(manualInput);
          }}
          className="p-3 border-t border-white/[0.08] flex gap-2 bg-black/30"
        >
          <input
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            placeholder={`Or type a command to ${aiName}...`}
            className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
          />
          <button
            type="submit"
            disabled={!manualInput.trim() || phase === 'thinking'}
            className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white"
            aria-label="Send command"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
