import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Compass,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import {
  createNote,
  createTask,
  deleteTask,
  todayIsoDate,
  updateTask,
} from '../../db/database';
import {
  aiBreakdownTask,
  aiHelpMeStartTask,
  aiPlanGoalRoadmap,
} from '../../services/gemini';
import {
  localAutoTag,
  parseNaturalDate,
  parsePriorityFromText,
} from '../../services/localIntelligence';
import type {
  AppSettings,
  EnergyLevel,
  GoalRoadmapResult,
  NavView,
  Note,
  Resource,
  TaskItem,
  TaskPriority,
} from '../../types/brain';
import { MarkdownView } from '../shared/MarkdownView';

interface TasksViewProps {
  tasks: TaskItem[];
  notes: Note[];
  resources: Resource[];
  settings: AppSettings;
  selectedId?: string;
  onNavigate: (view: NavView, itemId?: string) => void;
  onNotify: (msg: string) => void;
}

type TaskFilter = 'today' | 'upcoming' | 'inbox' | 'active' | 'done';

export const TasksView: React.FC<TasksViewProps> = ({
  tasks,
  notes,
  resources,
  settings,
  selectedId,
  onNavigate,
  onNotify,
}) => {
  const [filter, setFilter] = useState<TaskFilter>('active');
  const [quickInput, setQuickInput] = useState('');
  const [expandedId, setExpandedId] = useState<string | undefined>(selectedId);
  const [busyTaskAction, setBusyTaskAction] = useState<string | null>(null);

  // Goal-to-Roadmap Modal
  const [roadmapOpen, setRoadmapOpen] = useState(false);
  const [goalInput, setGoalInput] = useState('');
  const [generatingRoadmap, setGeneratingRoadmap] = useState(false);
  const [roadmapPreview, setRoadmapPreview] = useState<GoalRoadmapResult | null>(
    null
  );

  const today = todayIsoDate();

  const filteredTasks = useMemo(() => {
    const priorityRank: Record<TaskPriority, number> = {
      urgent: 0,
      high: 1,
      medium: 2,
      low: 3,
    };

    return [...tasks]
      .filter((t) => {
        if (filter === 'done') return t.status === 'done';
        if (t.status === 'done') return false;
        if (filter === 'today') return Boolean(t.dueDate && t.dueDate <= today);
        if (filter === 'upcoming') return Boolean(t.dueDate && t.dueDate > today);
        if (filter === 'inbox') return !t.dueDate;
        return true;
      })
      .sort((a, b) => {
        if (priorityRank[a.priority] !== priorityRank[b.priority]) {
          return priorityRank[a.priority] - priorityRank[b.priority];
        }
        return (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999');
      });
  }, [tasks, filter, today]);

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickInput.trim()) return;
    const { dueDate, cleanedText: dClean } = parseNaturalDate(quickInput);
    const { priority, cleanedText: title } = parsePriorityFromText(dClean);
    const created = await createTask({
      title: title || quickInput.trim(),
      dueDate,
      priority,
      tags: localAutoTag(quickInput),
    });
    setQuickInput('');
    setExpandedId(created.id);
    onNotify(`Added task${dueDate ? ` (due ${dueDate})` : ''}`);
  };

  const handleBreakdown = async (task: TaskItem) => {
    setBusyTaskAction(`bd-${task.id}`);
    try {
      const { subtasks } = await aiBreakdownTask(task, settings);
      await updateTask(task.id, {
        subtasks: [...task.subtasks, ...subtasks],
      });
      setExpandedId(task.id);
      onNotify(`Added ${subtasks.length} micro-steps`);
    } finally {
      setBusyTaskAction(null);
    }
  };

  const handleHelpMeStart = async (task: TaskItem) => {
    setBusyTaskAction(`start-${task.id}`);
    try {
      const { guide } = await aiHelpMeStartTask(
        task,
        { notes, resources, tasks },
        settings
      );
      await updateTask(task.id, { starterGuide: guide });
      setExpandedId(task.id);
      onNotify('Generated 5-minute starter guide');
    } finally {
      setBusyTaskAction(null);
    }
  };

  const handleGenerateRoadmap = async () => {
    if (!goalInput.trim()) return;
    setGeneratingRoadmap(true);
    try {
      const res = await aiPlanGoalRoadmap(
        goalInput,
        { notes, resources, tasks },
        settings
      );
      setRoadmapPreview(res);
    } finally {
      setGeneratingRoadmap(false);
    }
  };

  const handleCommitRoadmap = async () => {
    if (!roadmapPreview) return;
    const note = await createNote({
      title: roadmapPreview.milestoneNote.title,
      content: roadmapPreview.milestoneNote.content,
      folder: 'Roadmaps',
      tags: roadmapPreview.milestoneNote.tags,
      pinned: true,
    });
    for (const t of roadmapPreview.tasks) {
      await createTask({
        title: t.title,
        description: t.description,
        priority: t.priority,
        estimatedMinutes: t.estimatedMinutes,
        energy: t.energy,
        dueDate: t.dueDate,
        tags: t.tags,
        linkedNoteIds: [note.id],
      });
    }
    setRoadmapOpen(false);
    setRoadmapPreview(null);
    setGoalInput('');
    onNotify(`Created roadmap note + ${roadmapPreview.tasks.length} tasks!`);
  };

  const priorityBadge = (p: TaskPriority) => {
    const map: Record<TaskPriority, string> = {
      urgent: 'bg-rose-500/15 text-rose-500 border-rose-500/25',
      high: 'bg-amber-500/15 text-amber-500 border-amber-500/25',
      medium: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/25',
      low: 'bg-zinc-500/15 text-zinc-400 border-zinc-500/20',
    };
    return map[p];
  };

  return (
    <div className="max-w-4xl mx-auto px-4 md:px-8 py-6 pb-24 md:pb-10 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Intelligent Tasks</h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Type natural dates like &quot;tomorrow&quot; or &quot;!high&quot;, break down big tasks, or turn a goal into a roadmap.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setRoadmapOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white shadow-sm"
        >
          <Compass className="w-4 h-4" />
          Goal → Roadmap
        </button>
      </div>

      {/* Quick Add */}
      <form onSubmit={handleQuickAdd} className="flex gap-2">
        <input
          value={quickInput}
          onChange={(e) => setQuickInput(e.target.value)}
          placeholder='Add a task... e.g. "Review architecture notes tomorrow !high"'
          className="flex-1 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
        />
        <button
          type="submit"
          disabled={!quickInput.trim()}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white"
        >
          <Plus className="w-4 h-4" />
          Add
        </button>
      </form>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { id: 'active', label: 'All Active' },
            { id: 'today', label: 'Today & Overdue' },
            { id: 'upcoming', label: 'Upcoming' },
            { id: 'inbox', label: 'No Due Date' },
            { id: 'done', label: 'Completed' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              filter === tab.id
                ? 'bg-indigo-600 text-white'
                : 'bg-zinc-100 dark:bg-white/[0.05] text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Task List */}
      <div className="space-y-2.5">
        {filteredTasks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-white/10 py-12 text-center text-sm text-zinc-500">
            Nothing in this view right now.
          </div>
        ) : (
          filteredTasks.map((task) => {
            const isDone = task.status === 'done';
            const isOpen = expandedId === task.id || selectedId === task.id;
            const doneSub = task.subtasks.filter((s) => s.done).length;

            return (
              <div
                key={task.id}
                className={`rounded-2xl border bg-white dark:bg-[#111114] transition-colors ${
                  selectedId === task.id
                    ? 'border-indigo-500/50'
                    : 'border-zinc-200 dark:border-white/[0.08]'
                }`}
              >
                <div className="flex items-start gap-3 p-3.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateTask(task.id, { status: isDone ? 'todo' : 'done' })
                    }
                    className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                      isDone
                        ? 'bg-emerald-500 border-emerald-500 text-white'
                        : 'border-zinc-300 dark:border-zinc-600 hover:border-indigo-500'
                    }`}
                    aria-label="Toggle task done"
                  >
                    {isDone && <Check className="w-3.5 h-3.5" />}
                  </button>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(isOpen ? undefined : task.id)
                        }
                        className={`text-left text-sm font-medium ${
                          isDone ? 'line-through opacity-50' : ''
                        }`}
                      >
                        {task.title}
                      </button>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded border uppercase font-semibold ${priorityBadge(
                          task.priority
                        )}`}
                      >
                        {task.priority}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {task.dueDate && (
                        <span
                          className={`inline-flex items-center gap-1 ${
                            task.dueDate < today && !isDone
                              ? 'text-rose-400 font-medium'
                              : ''
                          }`}
                        >
                          <Calendar className="w-3 h-3" />
                          {task.dueDate}
                        </span>
                      )}
                      {task.estimatedMinutes && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {task.estimatedMinutes}m
                        </span>
                      )}
                      {task.energy && (
                        <span className="inline-flex items-center gap-1 capitalize">
                          <Zap className="w-3 h-3" />
                          {task.energy}
                        </span>
                      )}
                      {task.subtasks.length > 0 && (
                        <span>
                          {doneSub}/{task.subtasks.length} steps
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {!isDone && (
                      <>
                        <button
                          type="button"
                          disabled={busyTaskAction !== null}
                          onClick={() => handleBreakdown(task)}
                          className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-indigo-500/12 text-indigo-500 dark:text-indigo-300 hover:bg-indigo-500/20"
                          title="AI Break Down into subtasks"
                        >
                          {busyTaskAction === `bd-${task.id}` ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Wand2 className="w-3 h-3" />
                          )}
                          Break Down
                        </button>
                        <button
                          type="button"
                          disabled={busyTaskAction !== null}
                          onClick={() => handleHelpMeStart(task)}
                          className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-violet-500/12 text-violet-500 dark:text-violet-300 hover:bg-violet-500/20"
                          title="Generate a 5-minute unblocker using your notes"
                        >
                          {busyTaskAction === `start-${task.id}` ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Sparkles className="w-3 h-3" />
                          )}
                          Help Me Start
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? undefined : task.id)}
                      className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/5"
                    >
                      {isOpen ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="px-4 pb-4 pt-2 border-t border-zinc-200/70 dark:border-white/[0.06] space-y-3 text-xs">
                    {/* Mobile AI Buttons */}
                    {!isDone && (
                      <div className="flex sm:hidden flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleBreakdown(task)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-medium bg-indigo-500/15 text-indigo-400"
                        >
                          <Wand2 className="w-3 h-3" /> Break Down
                        </button>
                        <button
                          type="button"
                          onClick={() => handleHelpMeStart(task)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-medium bg-violet-500/15 text-violet-400"
                        >
                          <Sparkles className="w-3 h-3" /> Help Me Start
                        </button>
                      </div>
                    )}

                    {/* Metadata Controls */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <label className="space-y-1">
                        <span className="text-[10px] text-zinc-500">Priority</span>
                        <select
                          value={task.priority}
                          onChange={(e) =>
                            updateTask(task.id, {
                              priority: e.target.value as TaskPriority,
                            })
                          }
                          className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-2 py-1"
                        >
                          <option value="urgent">Urgent</option>
                          <option value="high">High</option>
                          <option value="medium">Medium</option>
                          <option value="low">Low</option>
                        </select>
                      </label>

                      <label className="space-y-1">
                        <span className="text-[10px] text-zinc-500">Due Date</span>
                        <input
                          type="date"
                          value={task.dueDate ?? ''}
                          onChange={(e) =>
                            updateTask(task.id, {
                              dueDate: e.target.value || undefined,
                            })
                          }
                          className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-2 py-1"
                        />
                      </label>

                      <label className="space-y-1">
                        <span className="text-[10px] text-zinc-500">Energy</span>
                        <select
                          value={task.energy ?? 'medium'}
                          onChange={(e) =>
                            updateTask(task.id, {
                              energy: e.target.value as EnergyLevel,
                            })
                          }
                          className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-2 py-1"
                        >
                          <option value="low">Low</option>
                          <option value="medium">Medium</option>
                          <option value="high">High</option>
                        </select>
                      </label>

                      <label className="space-y-1">
                        <span className="text-[10px] text-zinc-500">Est. Mins</span>
                        <input
                          type="number"
                          min={5}
                          step={5}
                          value={task.estimatedMinutes ?? 25}
                          onChange={(e) =>
                            updateTask(task.id, {
                              estimatedMinutes: Number(e.target.value) || 25,
                            })
                          }
                          className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-2 py-1"
                        />
                      </label>
                    </div>

                    {/* Subtasks */}
                    {task.subtasks.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold text-zinc-500">
                          Subtasks
                        </div>
                        {task.subtasks.map((st) => (
                          <label
                            key={st.id}
                            className="flex items-center gap-2 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={st.done}
                              onChange={() => {
                                const next = task.subtasks.map((x) =>
                                  x.id === st.id ? { ...x, done: !x.done } : x
                                );
                                updateTask(task.id, { subtasks: next });
                              }}
                              className="rounded accent-indigo-500"
                            />
                            <span className={st.done ? 'line-through opacity-50' : ''}>
                              {st.title}
                            </span>
                          </label>
                        ))}
                      </div>
                    )}

                    {/* Starter Guide */}
                    {task.starterGuide && (
                      <div className="rounded-xl border border-violet-500/25 bg-violet-500/[0.06] p-3">
                        <MarkdownView
                          content={task.starterGuide}
                          className="text-xs"
                        />
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1">
                      <div className="flex flex-wrap gap-1.5">
                        {task.linkedNoteIds.map((nid) => {
                          const n = notes.find((x) => x.id === nid);
                          if (!n) return null;
                          return (
                            <button
                              key={nid}
                              type="button"
                              onClick={() => onNavigate('notes', nid)}
                              className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-400 hover:underline"
                            >
                              Note: {n.title}
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={async () => {
                          await deleteTask(task.id);
                          onNotify('Task deleted');
                        }}
                        className="inline-flex items-center gap-1 text-rose-400 hover:underline"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Goal-to-Roadmap Modal */}
      {roadmapOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setRoadmapOpen(false)}
        >
          <div
            className="w-full max-w-xl max-h-[85vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#141418] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-white/[0.08]">
              <div className="flex items-center gap-2">
                <Compass className="w-4 h-4 text-indigo-400" />
                <h3 className="text-sm font-semibold">Goal → Actionable Roadmap</h3>
              </div>
              <button
                type="button"
                onClick={() => setRoadmapOpen(false)}
                className="p-1 text-zinc-400 hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="flex gap-2">
                <input
                  value={goalInput}
                  onChange={(e) => setGoalInput(e.target.value)}
                  placeholder='e.g. "Launch my personal portfolio & AI blog in 2 weeks"'
                  className="flex-1 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
                <button
                  type="button"
                  disabled={!goalInput.trim() || generatingRoadmap}
                  onClick={handleGenerateRoadmap}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white"
                >
                  {generatingRoadmap ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  Generate
                </button>
              </div>

              {roadmapPreview && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/[0.06] p-3.5">
                    <div className="text-xs font-semibold text-indigo-400 mb-1">
                      Milestone Note: {roadmapPreview.milestoneNote.title}
                    </div>
                    <MarkdownView
                      content={roadmapPreview.milestoneNote.content}
                      className="text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-zinc-500">
                      Sequenced Tasks ({roadmapPreview.tasks.length})
                    </div>
                    {roadmapPreview.tasks.map((t, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-xl border border-zinc-200 dark:border-white/10 text-xs flex items-center justify-between gap-2"
                      >
                        <span className="font-medium">{t.title}</span>
                        <span className="text-[10px] text-zinc-500 shrink-0">
                          {t.estimatedMinutes}m • {t.dueDate}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {roadmapPreview && (
              <div className="flex justify-end gap-2 px-5 py-3 border-t border-zinc-200 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={handleCommitRoadmap}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
                >
                  Save Note &amp; Create {roadmapPreview.tasks.length} Tasks
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
