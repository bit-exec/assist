import { db, offsetIsoDate, todayIsoDate } from './database';
import type { ChatMessage, Note, Resource, TaskItem } from '../types/brain';

export async function seedDatabaseIfEmpty(force = false): Promise<boolean> {
  if (!force) {
    const marker = await db.kv.get('seeded');
    if (marker?.value) return false;
    const count =
      (await db.notes.count()) +
      (await db.resources.count()) +
      (await db.tasks.count());
    if (count > 0) {
      await db.kv.put({ key: 'seeded', value: true });
      return false;
    }
  }

  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  const notes: Note[] = [
    {
      id: 'note-os',
      title: 'Second Brain Operating System',
      folder: 'Systems',
      pinned: true,
      tags: ['pkm', 'workflow', 'cortex', 'productivity'],
      summary:
        'Core operating principles for capturing fast, distilling knowledge, and turning notes into weekly execution.',
      content: `# Second Brain Operating System

A Second Brain should never become a graveyard of unread links. Every capture flows through **Capture -> Distill -> Connect -> Act**.

## Daily Ritual
1. **Morning Triage**: Drop loose thoughts into the Universal Brain Dump, then build a realistic Focus Queue using [[Deep Work & Energy Protocol]].
2. **Evergreen Connections**: Link new insights to active projects like [[Product Launch Strategy]] and [[AI Agents & Tool Use Notes]].
3. **Weekly Review**: Archive stale inbox items and promote top takeaways into concrete tasks.

## Key Rule
> Store knowledge by *where you will use it*, not by where you found it.`,
      createdAt: now - 6 * dayMs,
      updatedAt: now - 1 * dayMs,
    },
    {
      id: 'note-launch',
      title: 'Product Launch Strategy',
      folder: 'Projects',
      pinned: true,
      tags: ['launch', 'product', 'strategy', 'marketing'],
      summary:
        'Focused 3-week launch blueprint covering landing page clarity, beta feedback loops, and launch-day checklist.',
      content: `# Product Launch Strategy

Our goal is a crisp, high-signal launch rather than a noisy feature dump.

## Core Positioning
- **Problem**: People drown in scattered tabs, notes apps, and overdue to-do lists.
- **Solution**: One active workspace that connects notes, resources, and daily execution.
- Related research: [[AI Agents & Tool Use Notes]] and [[Second Brain Operating System]].

## Pre-Launch Checklist
- [ ] Sharpen hero headline and 30-second demo GIF
- [ ] Collect 10 beta user quotes
- [ ] Finalize onboarding checklist for new users
- [ ] Prepare launch thread & community posts`,
      createdAt: now - 5 * dayMs,
      updatedAt: now - 2 * dayMs,
    },
    {
      id: 'note-deepwork',
      title: 'Deep Work & Energy Protocol',
      folder: 'Systems',
      pinned: false,
      tags: ['focus', 'energy', 'productivity', 'habits'],
      summary:
        'Matching task cognitive load to daily energy windows protects deep creative output.',
      content: `# Deep Work & Energy Protocol

Time management fails when it ignores **energy management**.

## Energy Matching
- **High Energy (Morning)**: Architecture, writing, hard problem solving.
- **Medium Energy (Afternoon)**: Code reviews, synthesizing resources, planning.
- **Low Energy (Late Day)**: Inbox triage, quick admin tasks, tagging notes.

Pairs directly with the Adaptive Focus Planner inside [[Second Brain Operating System]].`,
      createdAt: now - 4 * dayMs,
      updatedAt: now - 2 * dayMs,
    },
    {
      id: 'note-agents',
      title: 'AI Agents & Tool Use Notes',
      folder: 'Research',
      pinned: false,
      tags: ['ai', 'gemini', 'agents', 'rag'],
      summary:
        'Patterns for reliable agentic workflows: grounded retrieval with citations, structured JSON outputs, and human-in-the-loop actions.',
      content: `# AI Agents & Tool Use Notes

Reliable AI assistants combine **grounded context** with **explicit user-approved actions**.

## Patterns That Work
1. **Hybrid Retrieval**: Combine local keyword/tag matching with semantic reasoning so answers stay fast and private.
2. **Structured Schemas**: Use strict JSON schemas for Brain Dump splitting and task roadmaps.
3. **Action Proposals**: Let the AI propose tasks or notes with 1-click *Apply* instead of silently mutating data.

Feeds into [[Product Launch Strategy]] and [[2026 Learning Roadmap]].`,
      createdAt: now - 3 * dayMs,
      updatedAt: now - 8 * 60 * 60 * 1000,
    },
    {
      id: 'note-learning',
      title: '2026 Learning Roadmap',
      folder: 'Growth',
      pinned: false,
      tags: ['learning', 'ai', 'design', 'reading'],
      summary:
        'Quarterly focus areas: Local-first sync engines, Gemini multimodal workflows, and high-craft UI interaction design.',
      content: `# 2026 Learning Roadmap

## Q1–Q2 Focus Tracks
- **Local-First Architecture**: IndexedDB, CRDTs, and offline-first PWAs.
- **Applied AI Engineering**: Grounded Q&A, structured extraction, and evaluation loops (see [[AI Agents & Tool Use Notes]]).
- **Interaction Design**: Keyboard-first command palettes and mobile thumb ergonomics.`,
      createdAt: now - 7 * dayMs,
      updatedAt: now - 3 * dayMs,
    },
  ];

  const resources: Resource[] = [
    {
      id: 'res-local-first',
      title: 'Local-First Software: You Own Your Data, in spite of the Cloud',
      url: 'https://www.inkandswitch.com/local-first/',
      type: 'paper',
      status: 'distilled',
      tldr: [
        'Local-first apps keep primary data on your device so reads/writes happen in milliseconds even offline.',
        'Cloud sync acts as a background replica rather than a single point of failure.',
        'Long-term ownership means users can export human-readable backups anytime.',
      ],
      whyItMatters:
        'Core architectural inspiration for keeping Cortex instant on both laptop and phone.',
      personalNotes:
        'IndexedDB + Dexie gives us instant local reactivity today, with clean JSON/Markdown export.',
      tags: ['local-first', 'architecture', 'offline', 'pkm'],
      createdAt: now - 8 * dayMs,
      updatedAt: now - 2 * dayMs,
    },
    {
      id: 'res-gemini-docs',
      title: 'Google Gemini API — Structured Outputs & Long Context Guide',
      url: 'https://ai.google.dev/gemini-api/docs',
      type: 'article',
      status: 'reading',
      tldr: [
        'Gemini 2.5 Flash delivers low-latency structured JSON responses ideal for real-time triage.',
        'System instructions + responseMimeType make extraction pipelines predictable.',
      ],
      whyItMatters:
        'Powers Cortex Brain Dump, Resource Digests, and Ask Your Brain citations.',
      personalNotes: 'Test both Flash for speed and Pro for deep synthesis.',
      tags: ['gemini', 'ai', 'agents', 'api'],
      createdAt: now - 4 * dayMs,
      updatedAt: now - 1 * dayMs,
    },
    {
      id: 'res-tiago',
      title: 'PARA & Progressive Summarization Field Guide',
      url: 'https://fortelabs.com/blog/para/',
      type: 'article',
      status: 'inbox',
      tldr: [],
      whyItMatters: 'Helps organize notes by actionability rather than broad topics.',
      personalNotes: '',
      tags: ['pkm', 'workflow', 'productivity'],
      createdAt: now - 12 * dayMs, // Intentionally older so Resurface Radar highlights it!
      updatedAt: now - 12 * dayMs,
    },
    {
      id: 'res-linear-design',
      title: 'Designing High-Speed Command Palettes & Keyboard Flows',
      url: 'https://linear.app/method',
      type: 'tool',
      status: 'distilled',
      tldr: [
        'Every frequent action should be reachable from Ctrl+K without touching the mouse.',
        'Optimistic local state updates eliminate perceived lag.',
        'Subtle 1px borders and restrained color hierarchy reduce cognitive noise.',
      ],
      whyItMatters: 'Guides Cortex UI polish on desktop and quick-capture flows on mobile.',
      personalNotes: 'Keep mobile bottom bar thumb-friendly with floating + button.',
      tags: ['design', 'ui', 'productivity', 'keyboard'],
      createdAt: now - 5 * dayMs,
      updatedAt: now - 3 * dayMs,
    },
    {
      id: 'res-pwa-guide',
      title: 'MDN Progressive Web Apps & Offline Caching Patterns',
      url: 'https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps',
      type: 'article',
      status: 'inbox',
      tldr: [],
      personalNotes: 'Check iOS Safari Add-to-Home-Screen viewport & manifest behavior.',
      tags: ['pwa', 'mobile', 'offline'],
      createdAt: now - 9 * dayMs,
      updatedAt: now - 9 * dayMs,
    },
  ];

  const today = todayIsoDate();
  const tomorrow = offsetIsoDate(1);
  const inThreeDays = offsetIsoDate(3);
  const yesterday = offsetIsoDate(-1);

  const tasks: TaskItem[] = [
    {
      id: 'task-brain-dump',
      title: 'Try dropping 3 messy thoughts into Universal Brain Dump',
      description:
        'Test how Cortex splits URLs, reminders, and ideas into structured items automatically.',
      status: 'todo',
      priority: 'high',
      dueDate: today,
      estimatedMinutes: 10,
      energy: 'low',
      tags: ['cortex', 'workflow'],
      subtasks: [
        { id: 'st-1', title: 'Paste a mix of a link, a to-do, and a note', done: false },
        { id: 'st-2', title: 'Review & save the generated items', done: false },
      ],
      linkedNoteIds: ['note-os'],
      linkedResourceIds: [],
      createdAt: now - 2 * dayMs,
      updatedAt: now - 1 * dayMs,
    },
    {
      id: 'task-landing-copy',
      title: 'Draft crisp hero positioning & 30s demo script',
      description:
        'Use notes from Product Launch Strategy to outline the core value proposition.',
      status: 'in_progress',
      priority: 'urgent',
      dueDate: today,
      estimatedMinutes: 45,
      energy: 'high',
      tags: ['launch', 'product', 'marketing'],
      subtasks: [
        { id: 'st-3', title: 'Write 3 headline variations', done: true },
        { id: 'st-4', title: 'Outline 4-scene screen recording', done: false },
      ],
      linkedNoteIds: ['note-launch'],
      linkedResourceIds: ['res-linear-design'],
      createdAt: now - 3 * dayMs,
      updatedAt: now - 4 * 60 * 60 * 1000,
    },
    {
      id: 'task-gemini-key',
      title: 'Connect Google Gemini API key in Settings (optional)',
      description:
        'Add your free or paid Gemini API key to unlock live LLM synthesis, or continue in Local Smart Mode.',
      status: 'todo',
      priority: 'medium',
      dueDate: today,
      estimatedMinutes: 5,
      energy: 'low',
      tags: ['gemini', 'ai', 'setup'],
      subtasks: [],
      linkedNoteIds: ['note-agents'],
      linkedResourceIds: ['res-gemini-docs'],
      createdAt: now - 2 * dayMs,
      updatedAt: now - 2 * dayMs,
    },
    {
      id: 'task-pwa-phone',
      title: 'Install V.Y.O.M. on smartphone for cross-device capture',
      description:
        'Build the Android app or connect Supabase Cloud Sync so phone and laptop stay synced in real time.',
      status: 'todo',
      priority: 'medium',
      dueDate: tomorrow,
      estimatedMinutes: 10,
      energy: 'low',
      tags: ['pwa', 'mobile'],
      subtasks: [],
      linkedNoteIds: [],
      linkedResourceIds: ['res-pwa-guide'],
      createdAt: now - 1 * dayMs,
      updatedAt: now - 1 * dayMs,
    },
    {
      id: 'task-synthesize',
      title: 'Synthesize PKM & Local-First articles into a master brief',
      description:
        'Select 2+ resources in the Resources Hub and run Synthesize Selected.',
      status: 'todo',
      priority: 'high',
      dueDate: inThreeDays,
      estimatedMinutes: 30,
      energy: 'medium',
      tags: ['pkm', 'local-first', 'reading'],
      subtasks: [],
      linkedNoteIds: ['note-os', 'note-learning'],
      linkedResourceIds: ['res-local-first', 'res-tiago'],
      createdAt: now - 4 * dayMs,
      updatedAt: now - 4 * dayMs,
    },
    {
      id: 'task-overdue-demo',
      title: 'Review unread inbox resources and archive what no longer fits',
      description: 'Keep the knowledge hub focused and clutter-free.',
      status: 'todo',
      priority: 'low',
      dueDate: yesterday,
      estimatedMinutes: 15,
      energy: 'low',
      tags: ['workflow', 'pkm'],
      subtasks: [],
      linkedNoteIds: ['note-os'],
      linkedResourceIds: ['res-tiago'],
      createdAt: now - 5 * dayMs,
      updatedAt: now - 5 * dayMs,
    },
    {
      id: 'task-done-setup',
      title: 'Initialize V.Y.O.M. Second Brain workspace',
      status: 'done',
      priority: 'medium',
      dueDate: yesterday,
      estimatedMinutes: 15,
      energy: 'medium',
      tags: ['cortex'],
      subtasks: [],
      linkedNoteIds: ['note-os'],
      linkedResourceIds: [],
      createdAt: now - 6 * dayMs,
      updatedAt: now - 2 * dayMs,
      completedAt: now - 2 * dayMs,
    },
  ];

  const welcomeMessage: ChatMessage = {
    id: 'msg-welcome',
    role: 'assistant',
    mode: 'local',
    createdAt: now - 1000,
    content: `Welcome to **V.Y.O.M.**, your personal super-intelligent Second Brain.

I search across your **notes**, **saved resources**, and **tasks** to answer questions with clickable citations, read live web links, analyze screenshots & whiteboards, and propose actions you can apply in one click.

Try asking me:
- *"What should I focus on today based on my priorities?"*
- *"Summarize my Product Launch Strategy and related resources"*
- *"Run a weekly review of my workspace"*
- *"Create a task to sync my phone and laptop tomorrow"*

*(Tip: Rename me anytime in **Settings → AI Identity**, and add your Google Gemini API key for full Vision & reasoning!)*`,
    citations: [
      { kind: 'note', id: 'note-os', title: 'Second Brain Operating System' },
      { kind: 'note', id: 'note-launch', title: 'Product Launch Strategy' },
    ],
  };

  await db.transaction(
    'rw',
    [db.notes, db.resources, db.tasks, db.chatMessages, db.kv],
    async () => {
      if (force) {
        await db.notes.clear();
        await db.resources.clear();
        await db.tasks.clear();
        await db.chatMessages.clear();
      }
      await db.notes.bulkPut(notes);
      await db.resources.bulkPut(resources);
      await db.tasks.bulkPut(tasks);
      await db.chatMessages.put(welcomeMessage);
      await db.kv.put({ key: 'seeded', value: true });
    }
  );

  return true;
}
