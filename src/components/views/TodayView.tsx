import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowRight,
  Bookmark,
  Check,
  CheckSquare,
  Clock,
  FileText,
  Flame,
  Loader2,
  Mic,
  Network,
  Sparkles,
  Zap,
} from 'lucide-react';
import { todayIsoDate, updateResource, updateTask } from '../../db/database';
import { aiDigestResource, aiPlanDay } from '../../services/gemini';
import { extractWikilinks } from '../../services/localIntelligence';
import { isNativeDesktop } from '../../services/nativeBridge';
import type {
  AppSettings,
  DayPlanResult,
  EnergyLevel,
  NavView,
  Note,
  Resource,
  TaskItem,
} from '../../types/brain';
import { BrainDumpBox } from '../shared/BrainDumpBox';

interface TodayViewProps {
  notes: Note[];
  resources: Resource[];
  tasks: TaskItem[];
  settings: AppSettings;
  onNavigate: (view: NavView, itemId?: string) => void;
  onOpenVoiceHud: () => void;
  onNotify: (
    msg: string,
    options?: { undoLabel?: string; onUndo?: () => Promise<void> }
  ) => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  notes,
  resources,
  tasks,
  settings,
  onNavigate,
  onOpenVoiceHud,
  onNotify,
}) => {
  const [availableMinutes, setAvailableMinutes] = useState(120);
  const [energy, setEnergy] = useState<EnergyLevel>('medium');
  const [planning, setPlanning] = useState(false);
  const [plan, setPlan] = useState<DayPlanResult | null>(null);
  const [digestingId, setDigestingId] = useState<string | null>(null);

  const today = todayIsoDate();
  const aiName = settings.assistantName?.trim() || 'V.Y.O.M.';
  const desktop = isNativeDesktop();

  const greeting = useMemo(() => {
    const hr = new Date().getHours();
    if (hr < 12) return 'Good morning';
    if (hr < 17) return 'Good afternoon';
    return 'Good evening';
  }, []);

  const stats = useMemo(() => {
    const openTasks = tasks.filter((t) => t.status !== 'done');
    const dueTodayOrOverdue = openTasks.filter(
      (t) => t.dueDate && t.dueDate <= today
    ).length;
    const unreadRes = resources.filter((r) => r.status === 'inbox').length;
    const wikilinkCount = notes.reduce(
      (acc, n) => acc + extractWikilinks(n.content).length,
      0
    );
    return {
      dueTodayOrOverdue,
      notesCount: notes.length,
      unreadRes,
      connections: wikilinkCount,
    };
  }, [notes, resources, tasks, today]);

  const activeFocusList = useMemo(() => {
    if (plan) {
      return plan.items
        .map((item) => ({
          planItem: item,
          task: tasks.find((t) => t.id === item.taskId),
        }))
        .filter((x): x is { planItem: typeof x.planItem; task: TaskItem } =>
          Boolean(x.task)
        );
    }
    const open = tasks.filter((t) => t.status !== 'done');
    const sorted = [...open].sort((a, b) => {
      const aDue = a.dueDate && a.dueDate <= today ? 0 : 1;
      const bDue = b.dueDate && b.dueDate <= today ? 0 : 1;
      if (aDue !== bDue) return aDue - bDue;
      const rank = { urgent: 0, high: 1, medium: 2, low: 3 };
      return rank[a.priority] - rank[b.priority];
    });
    return sorted.slice(0, 5).map((task) => ({
      planItem: {
        taskId: task.id,
        reason:
          task.dueDate && task.dueDate < today
            ? 'Overdue — needs quick attention'
            : task.dueDate === today
            ? 'Due today'
            : `${task.priority} priority`,
        suggestedSlot: `${task.estimatedMinutes ?? 25}m`,
      },
      task,
    }));
  }, [plan, tasks, today]);

  const staleResources = useMemo(() => {
    return [...resources]
      .filter((r) => r.status === 'inbox')
      .sort((a, b) => a.updatedAt - b.updatedAt)
      .slice(0, 3);
  }, [resources]);

  const recentKnowledge = useMemo(() => {
    const items = [
      ...notes.map((n) => ({
        kind: 'note' as const,
        id: n.id,
        title: n.title,
        meta: `${n.folder} • ${n.tags.slice(0, 2).map((t) => `#${t}`).join(' ')}`,
        updatedAt: n.updatedAt,
      })),
      ...resources.map((r) => ({
        kind: 'resource' as const,
        id: r.id,
        title: r.title,
        meta: `${r.type} • ${r.status}`,
        updatedAt: r.updatedAt,
      })),
    ];
    return items.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 4);
  }, [notes, resources]);

  const handleBuildDayPlan = async () => {
    setPlanning(true);
    try {
      const res = await aiPlanDay(tasks, availableMinutes, energy, settings);
      setPlan(res);
    } finally {
      setPlanning(false);
    }
  };

  const handleQuickDigest = async (resource: Resource) => {
    setDigestingId(resource.id);
    try {
      const res = await aiDigestResource(resource, settings);
      await updateResource(resource.id, {
        title: res.fetchedTitle ?? resource.title,
        tldr: res.tldr,
        whyItMatters: res.whyItMatters,
        tags: res.tags,
        status: 'distilled',
      });
      onNotify(`Distilled "${res.fetchedTitle ?? resource.title}"`);
    } finally {
      setDigestingId(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 md:px-8 py-6 pb-24 md:pb-10 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-cyan-500 dark:text-cyan-400">
            {aiName} Command Center • {today}
            {desktop ? ' • Ctrl+Shift+Space to Summon' : ''}
          </p>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight mt-0.5">
            {greeting}, {settings.memory.name}
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            Drop thoughts, links, or screenshots — {aiName} organizes, connects, and keeps you moving.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={onOpenVoiceHud}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-cyan-500/35 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300 hover:bg-cyan-500/20 transition-colors"
          >
            <Mic className="w-3.5 h-3.5" />
            Voice HUD
          </button>

          <button
            type="button"
            onClick={() => onNavigate('copilot')}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium border border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/20 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Ask {aiName}
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Focus / Due',
            value: stats.dueTodayOrOverdue,
            icon: <CheckSquare className="w-4 h-4 text-emerald-400" />,
            onClick: () => onNavigate('tasks'),
          },
          {
            label: 'Smart Notes',
            value: stats.notesCount,
            icon: <FileText className="w-4 h-4 text-indigo-400" />,
            onClick: () => onNavigate('notes'),
          },
          {
            label: 'Inbox Links',
            value: stats.unreadRes,
            icon: <Bookmark className="w-4 h-4 text-cyan-400" />,
            onClick: () => onNavigate('resources'),
          },
          {
            label: 'Graph Links',
            value: stats.connections,
            icon: <Network className="w-4 h-4 text-violet-400" />,
            onClick: () => onNavigate('graph'),
          },
        ].map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={kpi.onClick}
            className="text-left rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#111114] p-3.5 hover:border-indigo-500/35 transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span>{kpi.label}</span>
              {kpi.icon}
            </div>
            <div className="text-2xl font-bold mt-1.5 tracking-tight">
              {kpi.value}
            </div>
          </button>
        ))}
      </div>

      {/* Universal Brain Dump */}
      <BrainDumpBox
        notes={notes}
        resources={resources}
        tasks={tasks}
        settings={settings}
        onSaved={(summary, undo) =>
          onNotify(summary, { undoLabel: 'Undo', onUndo: undo })
        }
      />

      {/* Two-Column Main Area */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#111114] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-amber-400" />
              <h2 className="text-sm font-semibold">Adaptive Daily Focus Architect</h2>
            </div>
            {plan && (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-500 dark:text-indigo-300">
                {plan.mode === 'gemini' ? 'Gemini Planned' : 'Smart Planned'}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-200/80 dark:border-white/[0.06]">
            <div className="flex items-center gap-1.5 text-xs">
              <Clock className="w-3.5 h-3.5 text-zinc-400" />
              <span className="text-zinc-500">Time:</span>
              {[
                { label: '30m', mins: 30 },
                { label: '2h', mins: 120 },
                { label: '4h', mins: 240 },
              ].map((opt) => (
                <button
                  key={opt.mins}
                  type="button"
                  onClick={() => setAvailableMinutes(opt.mins)}
                  className={`px-2 py-1 rounded-md text-xs font-medium ${
                    availableMinutes === opt.mins
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/5'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 text-xs ml-auto">
              <Zap className="w-3.5 h-3.5 text-zinc-400" />
              <span className="text-zinc-500">Energy:</span>
              {(['low', 'medium', 'high'] as EnergyLevel[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setEnergy(lvl)}
                  className={`px-2 py-1 rounded-md text-xs font-medium capitalize ${
                    energy === lvl
                      ? 'bg-violet-600 text-white'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/5'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={planning}
              onClick={handleBuildDayPlan}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
            >
              {planning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              Build Focus Plan
            </button>
          </div>

          {plan && (
            <p className="text-xs text-zinc-600 dark:text-zinc-300 bg-indigo-500/[0.07] border border-indigo-500/20 rounded-xl px-3 py-2">
              {plan.summary}
            </p>
          )}

          <div className="space-y-2">
            {activeFocusList.length === 0 ? (
              <div className="text-center py-8 text-sm text-zinc-500">
                No active tasks right now. Add one in Tasks or Brain Dump!
              </div>
            ) : (
              activeFocusList.map(({ planItem, task }) => {
                const isDone = task.status === 'done';
                return (
                  <div
                    key={task.id}
                    className="flex items-start gap-3 p-3 rounded-xl border border-zinc-200/80 dark:border-white/[0.06] bg-zinc-50/70 dark:bg-white/[0.02] hover:border-indigo-500/30 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        updateTask(task.id, { status: isDone ? 'todo' : 'done' })
                      }
                      className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        isDone
                          ? 'bg-emerald-500 border-emerald-500 text-white'
                          : 'border-zinc-300 dark:border-zinc-600 hover:border-indigo-500'
                      }`}
                      aria-label="Toggle task complete"
                    >
                      {isDone && <Check className="w-3.5 h-3.5" />}
                    </button>

                    <div className="flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => onNavigate('tasks', task.id)}
                        className={`text-left text-sm font-medium hover:text-indigo-500 transition-colors ${
                          isDone ? 'line-through opacity-50' : ''
                        }`}
                      >
                        {task.title}
                      </button>
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                        <span className="px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-white/[0.06]">
                          {planItem.suggestedSlot}
                        </span>
                        <span>{planItem.reason}</span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <div className="lg:col-span-5 space-y-5">
          <section className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#111114] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bookmark className="w-4 h-4 text-cyan-400" />
                <h2 className="text-sm font-semibold">Resurface &amp; Unread Radar</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('resources')}
                className="text-xs text-indigo-500 hover:underline"
              >
                View all
              </button>
            </div>

            {staleResources.length === 0 ? (
              <p className="text-xs text-zinc-500 py-3">
                Zero unread backlog — every saved resource has been distilled!
              </p>
            ) : (
              <div className="space-y-2.5">
                {staleResources.map((res) => (
                  <div
                    key={res.id}
                    className="p-3 rounded-xl border border-zinc-200/80 dark:border-white/[0.06] bg-zinc-50/70 dark:bg-white/[0.02] space-y-2"
                  >
                    <button
                      type="button"
                      onClick={() => onNavigate('resources', res.id)}
                      className="text-left text-xs font-semibold hover:text-cyan-400 line-clamp-2"
                    >
                      {res.title}
                    </button>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-zinc-500">
                        Saved {Math.max(1, Math.floor((Date.now() - res.createdAt) / 86400000))}d ago
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={digestingId === res.id}
                          onClick={() => handleQuickDigest(res)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 hover:bg-cyan-500/25"
                        >
                          {digestingId === res.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Sparkles className="w-3 h-3" />
                          )}
                          Quick Digest
                        </button>
                        <button
                          type="button"
                          onClick={() => updateResource(res.id, { status: 'archived' })}
                          className="p-1 rounded-md text-zinc-400 hover:text-zinc-200 hover:bg-white/5"
                          title="Archive resource"
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#111114] p-4 space-y-3">
            <h2 className="text-sm font-semibold">Jump Back In</h2>
            <div className="space-y-2">
              {recentKnowledge.map((item) => (
                <button
                  key={`${item.kind}-${item.id}`}
                  type="button"
                  onClick={() =>
                    onNavigate(
                      item.kind === 'note' ? 'notes' : 'resources',
                      item.id
                    )
                  }
                  className="w-full flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/[0.04] text-left transition-colors"
                >
                  {item.kind === 'note' ? (
                    <FileText className="w-4 h-4 text-indigo-400 shrink-0" />
                  ) : (
                    <Bookmark className="w-4 h-4 text-cyan-400 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-zinc-500 truncate">
                      {item.meta}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
