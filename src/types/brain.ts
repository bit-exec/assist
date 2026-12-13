export type NavView =
  | 'today'
  | 'notes'
  | 'resources'
  | 'tasks'
  | 'graph'
  | 'copilot'
  | 'settings';

export interface Note {
  id: string;
  title: string;
  content: string;
  summary?: string;
  tags: string[];
  folder: string;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export type ResourceType =
  | 'article'
  | 'video'
  | 'tool'
  | 'paper'
  | 'repo'
  | 'snippet';

export type ResourceStatus = 'inbox' | 'reading' | 'distilled' | 'archived';

export interface Resource {
  id: string;
  title: string;
  url?: string;
  snippet?: string;
  type: ResourceType;
  status: ResourceStatus;
  tldr: string[];
  whyItMatters?: string;
  personalNotes: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type TaskPriority = 'urgent' | 'high' | 'medium' | 'low';
export type EnergyLevel = 'low' | 'medium' | 'high';

export interface TaskItem {
  id: string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate?: string; // YYYY-MM-DD
  estimatedMinutes?: number;
  energy?: EnergyLevel;
  tags: string[];
  subtasks: Subtask[];
  linkedNoteIds: string[];
  linkedResourceIds: string[];
  starterGuide?: string;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
}

export interface ChatCitation {
  kind: 'note' | 'resource' | 'task';
  id: string;
  title: string;
}

export type ProposedAction =
  | {
      id: string;
      type: 'create_task';
      label: string;
      applied?: boolean;
      payload: {
        title: string;
        priority?: TaskPriority;
        dueDate?: string;
        estimatedMinutes?: number;
        energy?: EnergyLevel;
        tags?: string[];
      };
    }
  | {
      id: string;
      type: 'create_note';
      label: string;
      applied?: boolean;
      payload: {
        title: string;
        content: string;
        folder?: string;
        tags?: string[];
      };
    }
  | {
      id: string;
      type: 'create_resource';
      label: string;
      applied?: boolean;
      payload: {
        title: string;
        url?: string;
        snippet?: string;
        type?: ResourceType;
        tags?: string[];
      };
    }
  | {
      id: string;
      type: 'update_task_status';
      label: string;
      applied?: boolean;
      payload: {
        taskId: string;
        status: TaskStatus;
      };
    };

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: ChatCitation[];
  actions?: ProposedAction[];
  createdAt: number;
  mode: 'gemini' | 'local';
}

export interface UserMemory {
  name: string;
  role: string;
  activeGoals: string[];
  preferences: string;
  updatedAt: number;
}

export type GeminiModel = 'gemini-2.5-flash' | 'gemini-2.5-pro';

export interface ImageAttachment {
  name: string;
  mimeType: string;
  base64: string;
  dataUrl: string;
}

export interface AppSettings {
  assistantName: string;
  voiceAutoSpeak: boolean;
  desktopReminders: boolean;
  geminiApiKey: string;
  geminiModel: GeminiModel;
  theme: 'dark' | 'light';
  supabaseUrl: string;
  supabaseAnonKey: string;
  memory: UserMemory;
}

export interface BrainDumpDraftNote {
  title: string;
  content: string;
  folder: string;
  tags: string[];
}

export interface BrainDumpDraftResource {
  title: string;
  url?: string;
  snippet?: string;
  type: ResourceType;
  tags: string[];
  tldr: string[];
}

export interface BrainDumpDraftTask {
  title: string;
  priority: TaskPriority;
  dueDate?: string;
  estimatedMinutes?: number;
  energy?: EnergyLevel;
  tags: string[];
}

export interface BrainDumpResult {
  notes: BrainDumpDraftNote[];
  resources: BrainDumpDraftResource[];
  tasks: BrainDumpDraftTask[];
  explanation: string;
  mode: 'gemini' | 'local';
}

export interface RelatedItem {
  kind: 'note' | 'resource' | 'task';
  id: string;
  title: string;
  subtitle: string;
  score: number;
  sharedTags: string[];
}

export interface DayPlanItem {
  taskId: string;
  reason: string;
  suggestedSlot: string;
}

export interface DayPlanResult {
  items: DayPlanItem[];
  summary: string;
  mode: 'gemini' | 'local';
}

export interface GoalRoadmapResult {
  milestoneNote: {
    title: string;
    content: string;
    tags: string[];
  };
  tasks: Array<{
    title: string;
    description: string;
    priority: TaskPriority;
    estimatedMinutes: number;
    energy: EnergyLevel;
    dueDate?: string;
    tags: string[];
  }>;
  mode: 'gemini' | 'local';
}

export interface SynthesisResult {
  title: string;
  markdown: string;
  mode: 'gemini' | 'local';
}

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'info' | 'success' | 'warning' | 'error';
  undoLabel?: string;
  onUndo?: () => void | Promise<void>;
}
