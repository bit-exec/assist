import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  ChatMessage,
  Note,
  Resource,
  TaskItem,
  TaskStatus,
} from '../types/brain';

export interface KVEntry {
  key: string;
  value: unknown;
}

class CortexDB extends Dexie {
  notes!: Table<Note, string>;
  resources!: Table<Resource, string>;
  tasks!: Table<TaskItem, string>;
  chatMessages!: Table<ChatMessage, string>;
  kv!: Table<KVEntry, string>;

  constructor() {
    super('cortex_second_brain_db');
    this.version(1).stores({
      notes: 'id, title, folder, pinned, updatedAt, *tags',
      resources: 'id, title, status, type, updatedAt, *tags',
      tasks: 'id, status, priority, dueDate, updatedAt, *tags',
      chatMessages: 'id, createdAt',
      kv: 'key',
    });
  }
}

export const db = new CortexDB();

export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function offsetIsoDate(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const DEFAULT_SETTINGS: AppSettings = {
  assistantName: 'V.Y.O.M.',
  voiceAutoSpeak: true,
  desktopReminders: true,
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  theme: 'dark',
  supabaseUrl: 'https://jbotgiuloaukyrggiwct.supabase.co',
  supabaseAnonKey: 'sb_publishable_pNUI6smjbKWr8AhCBDIuIw_qx2gNW-3',
  memory: {
    name: 'Explorer',
    role: 'Builder & Lifelong Learner',
    activeGoals: [
      'Build a smooth cross-platform Second Brain workflow',
      'Ship meaningful creative & technical projects consistently',
      'Turn saved articles and ideas into real action',
    ],
    preferences:
      'Prefer concise, actionable bullets, concrete next steps, and linking new ideas back to existing notes.',
    updatedAt: Date.now(),
  },
};

export async function getSettings(): Promise<AppSettings> {
  const entry = await db.kv.get('settings');
  if (!entry || !entry.value || typeof entry.value !== 'object') {
    return DEFAULT_SETTINGS;
  }
  const saved = entry.value as Partial<AppSettings>;
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    supabaseUrl: saved.supabaseUrl?.trim() || DEFAULT_SETTINGS.supabaseUrl,
    supabaseAnonKey:
      saved.supabaseAnonKey?.trim() || DEFAULT_SETTINGS.supabaseAnonKey,
    memory: {
      ...DEFAULT_SETTINGS.memory,
      ...(saved.memory ?? {}),
      activeGoals: Array.isArray(saved.memory?.activeGoals)
        ? saved.memory.activeGoals
        : DEFAULT_SETTINGS.memory.activeGoals,
    },
  };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await db.kv.put({ key: 'settings', value: settings });
  try {
    localStorage.setItem('cortex_theme', settings.theme);
  } catch {
    // ignore storage quota errors
  }
}

// Notes CRUD
export async function createNote(
  input: Partial<Note> & Pick<Note, 'title' | 'content'>
): Promise<Note> {
  const now = Date.now();
  const note: Note = {
    id: input.id ?? createId(),
    title: input.title.trim() || 'Untitled Note',
    content: input.content,
    summary: input.summary,
    tags: normalizeTags(input.tags ?? []),
    folder: input.folder?.trim() || 'General',
    pinned: Boolean(input.pinned),
    createdAt: input.createdAt ?? now,
    updatedAt: input.updatedAt ?? now,
  };
  await db.notes.put(note);
  return note;
}

export async function updateNote(
  id: string,
  patch: Partial<Omit<Note, 'id' | 'createdAt'>>
): Promise<void> {
  const cleanPatch = {
    ...patch,
    ...(patch.tags ? { tags: normalizeTags(patch.tags) } : {}),
    updatedAt: Date.now(),
  };
  await db.notes.update(id, cleanPatch);
}

export async function deleteNote(id: string): Promise<void> {
  await db.notes.delete(id);
}

// Resources CRUD
export async function createResource(
  input: Partial<Resource> & Pick<Resource, 'title'>
): Promise<Resource> {
  const now = Date.now();
  const resource: Resource = {
    id: input.id ?? createId(),
    title: input.title.trim() || 'Untitled Resource',
    url: input.url?.trim() || undefined,
    snippet: input.snippet?.trim() || undefined,
    type: input.type ?? 'article',
    status: input.status ?? 'inbox',
    tldr: input.tldr ?? [],
    whyItMatters: input.whyItMatters,
    personalNotes: input.personalNotes ?? '',
    tags: normalizeTags(input.tags ?? []),
    createdAt: input.createdAt ?? now,
    updatedAt: input.updatedAt ?? now,
  };
  await db.resources.put(resource);
  return resource;
}

export async function updateResource(
  id: string,
  patch: Partial<Omit<Resource, 'id' | 'createdAt'>>
): Promise<void> {
  await db.resources.update(id, {
    ...patch,
    ...(patch.tags ? { tags: normalizeTags(patch.tags) } : {}),
    updatedAt: Date.now(),
  });
}

export async function deleteResource(id: string): Promise<void> {
  await db.resources.delete(id);
}

// Tasks CRUD
export async function createTask(
  input: Partial<TaskItem> & Pick<TaskItem, 'title'>
): Promise<TaskItem> {
  const now = Date.now();
  const status: TaskStatus = input.status ?? 'todo';
  const task: TaskItem = {
    id: input.id ?? createId(),
    title: input.title.trim() || 'Untitled Task',
    description: input.description,
    status,
    priority: input.priority ?? 'medium',
    dueDate: input.dueDate || undefined,
    estimatedMinutes: input.estimatedMinutes ?? 25,
    energy: input.energy ?? 'medium',
    tags: normalizeTags(input.tags ?? []),
    subtasks: input.subtasks ?? [],
    linkedNoteIds: input.linkedNoteIds ?? [],
    linkedResourceIds: input.linkedResourceIds ?? [],
    starterGuide: input.starterGuide,
    createdAt: input.createdAt ?? now,
    updatedAt: input.updatedAt ?? now,
    completedAt: status === 'done' ? input.completedAt ?? now : undefined,
  };
  await db.tasks.put(task);
  return task;
}

export async function updateTask(
  id: string,
  patch: Partial<Omit<TaskItem, 'id' | 'createdAt'>>
): Promise<void> {
  const existing = await db.tasks.get(id);
  if (!existing) return;
  const nextStatus = patch.status ?? existing.status;
  const completedAt =
    nextStatus === 'done'
      ? existing.completedAt ?? Date.now()
      : undefined;

  await db.tasks.update(id, {
    ...patch,
    ...(patch.tags ? { tags: normalizeTags(patch.tags) } : {}),
    completedAt,
    updatedAt: Date.now(),
  });
}

export async function deleteTask(id: string): Promise<void> {
  await db.tasks.delete(id);
}

// Chat Messages
export async function addChatMessage(
  msg: Omit<ChatMessage, 'id' | 'createdAt'> & { id?: string; createdAt?: number }
): Promise<ChatMessage> {
  const full: ChatMessage = {
    id: msg.id ?? createId(),
    createdAt: msg.createdAt ?? Date.now(),
    role: msg.role,
    content: msg.content,
    citations: msg.citations,
    actions: msg.actions,
    mode: msg.mode,
  };
  await db.chatMessages.put(full);
  return full;
}

export async function updateChatMessage(
  id: string,
  patch: Partial<ChatMessage>
): Promise<void> {
  await db.chatMessages.update(id, patch);
}

export async function clearChatMessages(): Promise<void> {
  await db.chatMessages.clear();
}

export function normalizeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  for (const raw of tags) {
    const clean = raw
      .trim()
      .toLowerCase()
      .replace(/^#+/, '')
      .replace(/\s+/g, '-');
    if (clean) seen.add(clean);
  }
  return Array.from(seen);
}

// Backup & Export
export interface CortexBackupPayload {
  version: 1;
  exportedAt: number;
  notes: Note[];
  resources: Resource[];
  tasks: TaskItem[];
  settings?: AppSettings;
}

export async function exportAllDataJson(): Promise<string> {
  const [notes, resources, tasks, settings] = await Promise.all([
    db.notes.toArray(),
    db.resources.toArray(),
    db.tasks.toArray(),
    getSettings(),
  ]);
  const payload: CortexBackupPayload = {
    version: 1,
    exportedAt: Date.now(),
    notes,
    resources,
    tasks,
    settings: {
      ...settings,
      geminiApiKey: '', // Never export secret API keys by default
    },
  };
  return JSON.stringify(payload, null, 2);
}

export async function importAllDataJson(
  jsonText: string,
  mode: 'merge' | 'replace' = 'merge'
): Promise<{ notes: number; resources: number; tasks: number }> {
  const parsed = JSON.parse(jsonText) as Partial<CortexBackupPayload>;
  if (
    !parsed ||
    !Array.isArray(parsed.notes) ||
    !Array.isArray(parsed.resources) ||
    !Array.isArray(parsed.tasks)
  ) {
    throw new Error('Invalid Cortex backup file structure.');
  }

  await db.transaction(
    'rw',
    [db.notes, db.resources, db.tasks, db.kv],
    async () => {
      if (mode === 'replace') {
        await db.notes.clear();
        await db.resources.clear();
        await db.tasks.clear();
      }
      if (parsed.notes && parsed.notes.length > 0) {
        await db.notes.bulkPut(parsed.notes);
      }
      if (parsed.resources && parsed.resources.length > 0) {
        await db.resources.bulkPut(parsed.resources);
      }
      if (parsed.tasks && parsed.tasks.length > 0) {
        await db.tasks.bulkPut(parsed.tasks);
      }
      if (parsed.settings) {
        const current = await getSettings();
        await saveSettings({
          ...current,
          ...parsed.settings,
          geminiApiKey: current.geminiApiKey,
        });
      }
      await db.kv.put({ key: 'seeded', value: true });
    }
  );

  return {
    notes: parsed.notes.length,
    resources: parsed.resources.length,
    tasks: parsed.tasks.length,
  };
}

export async function exportNotesAsMarkdown(): Promise<string> {
  const notes = await db.notes.orderBy('updatedAt').reverse().toArray();
  return notes
    .map((n) => {
      const tags = n.tags.map((t) => `#${t}`).join(' ');
      return `# ${n.title}\n\n- Folder: ${n.folder}\n- Tags: ${tags || 'none'}\n- Updated: ${new Date(n.updatedAt).toISOString()}\n\n${n.content}\n\n---\n`;
    })
    .join('\n');
}

export async function clearAllData(): Promise<void> {
  await db.transaction(
    'rw',
    [db.notes, db.resources, db.tasks, db.chatMessages, db.kv],
    async () => {
      await db.notes.clear();
      await db.resources.clear();
      await db.tasks.clear();
      await db.chatMessages.clear();
      await db.kv.put({ key: 'seeded', value: true });
    }
  );
}
