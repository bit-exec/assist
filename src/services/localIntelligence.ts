import { createId, normalizeTags, offsetIsoDate, todayIsoDate } from '../db/database';
import type {
  BrainDumpDraftNote,
  BrainDumpDraftResource,
  BrainDumpDraftTask,
  BrainDumpResult,
  ChatCitation,
  DayPlanResult,
  EnergyLevel,
  GoalRoadmapResult,
  Note,
  ProposedAction,
  RelatedItem,
  Resource,
  ResourceType,
  Subtask,
  SynthesisResult,
  TaskItem,
  TaskPriority,
  UserMemory,
} from '../types/brain';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'your', 'have', 'into',
  'about', 'what', 'when', 'where', 'which', 'will', 'would', 'could', 'should',
  'there', 'their', 'they', 'them', 'then', 'than', 'also', 'just', 'more',
  'some', 'such', 'like', 'make', 'made', 'been', 'being', 'over', 'very',
  'note', 'notes', 'task', 'tasks', 'item', 'items', 'here', 'help', 'using',
]);

export function extractWikilinks(markdown: string): string[] {
  const matches = markdown.matchAll(/\[\[([^\]]+)\]\]/g);
  const seen = new Set<string>();
  for (const m of matches) {
    const clean = m[1].split('|')[0].trim();
    if (clean) seen.add(clean);
  }
  return Array.from(seen);
}

export function extractHashtags(text: string): string[] {
  const matches = text.matchAll(/(?:^|\s)#([a-zA-Z0-9_-]{2,30})/g);
  const tags: string[] = [];
  for (const m of matches) {
    tags.push(m[1]);
  }
  return normalizeTags(tags);
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

export function parseNaturalDate(text: string): {
  dueDate?: string;
  cleanedText: string;
} {
  let cleaned = text;
  let dueDate: string | undefined;

  const isoMatch = cleaned.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (isoMatch) {
    dueDate = isoMatch[1];
    cleaned = cleaned.replace(isoMatch[0], '');
  } else if (/\btoday\b/i.test(cleaned)) {
    dueDate = todayIsoDate();
    cleaned = cleaned.replace(/\b(by\s+)?today\b/i, '');
  } else if (/\btomorrow\b/i.test(cleaned)) {
    dueDate = offsetIsoDate(1);
    cleaned = cleaned.replace(/\b(by\s+)?tomorrow\b/i, '');
  } else if (/\bnext\s+week\b/i.test(cleaned)) {
    dueDate = offsetIsoDate(7);
    cleaned = cleaned.replace(/\bnext\s+week\b/i, '');
  } else {
    const weekdays = [
      'sunday',
      'monday',
      'tuesday',
      'wednesday',
      'thursday',
      'friday',
      'saturday',
    ];
    const dayRegex = /\b(?:by\s+|on\s+|this\s+|next\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i;
    const match = cleaned.match(dayRegex);
    if (match) {
      const targetIdx = weekdays.indexOf(match[1].toLowerCase());
      const now = new Date();
      let diff = (targetIdx - now.getDay() + 7) % 7;
      if (diff === 0) diff = 7;
      dueDate = offsetIsoDate(diff);
      cleaned = cleaned.replace(match[0], '');
    }
  }

  return {
    dueDate,
    cleanedText: cleaned.replace(/\s{2,}/g, ' ').trim(),
  };
}

export function parsePriorityFromText(text: string): {
  priority: TaskPriority;
  cleanedText: string;
} {
  let priority: TaskPriority = 'medium';
  let cleaned = text;
  if (/!urgent|\burgent\b|\basap\b/i.test(cleaned)) {
    priority = 'urgent';
    cleaned = cleaned.replace(/!urgent\b/gi, '');
  } else if (/!high|\bhigh priority\b|\bimportant\b/i.test(cleaned)) {
    priority = 'high';
    cleaned = cleaned.replace(/!high\b/gi, '');
  } else if (/!low|\blow priority\b|\bsomeday\b/i.test(cleaned)) {
    priority = 'low';
    cleaned = cleaned.replace(/!low\b/gi, '');
  }
  return {
    priority,
    cleanedText: cleaned.replace(/\s{2,}/g, ' ').trim(),
  };
}

export function computeSimilarity(
  textA: string,
  textB: string,
  tagsA: string[] = [],
  tagsB: string[] = []
): { score: number; sharedTags: string[] } {
  const tokensA = new Set(tokenize(textA));
  const tokensB = new Set(tokenize(textB));

  let overlap = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) overlap++;
  }

  const union = tokensA.size + tokensB.size - overlap;
  const textScore = union > 0 ? overlap / Math.sqrt(tokensA.size * tokensB.size + 1) : 0;

  const setB = new Set(tagsB.map((t) => t.toLowerCase()));
  const sharedTags = tagsA
    .map((t) => t.toLowerCase())
    .filter((t) => setB.has(t));

  const tagBoost = sharedTags.length * 0.25;
  return {
    score: textScore + tagBoost,
    sharedTags,
  };
}

export function findRelatedItems(
  sourceText: string,
  sourceTags: string[],
  excludeId: string | undefined,
  allNotes: Note[],
  allResources: Resource[],
  allTasks: TaskItem[],
  limit = 6
): RelatedItem[] {
  const results: RelatedItem[] = [];

  for (const n of allNotes) {
    if (n.id === excludeId) continue;
    const { score, sharedTags } = computeSimilarity(
      sourceText,
      `${n.title} ${n.content}`,
      sourceTags,
      n.tags
    );
    if (score > 0.08 || sharedTags.length > 0) {
      results.push({
        kind: 'note',
        id: n.id,
        title: n.title,
        subtitle: n.folder,
        score,
        sharedTags,
      });
    }
  }

  for (const r of allResources) {
    if (r.id === excludeId) continue;
    const { score, sharedTags } = computeSimilarity(
      sourceText,
      `${r.title} ${r.url ?? ''} ${r.personalNotes} ${r.tldr.join(' ')}`,
      sourceTags,
      r.tags
    );
    if (score > 0.08 || sharedTags.length > 0) {
      results.push({
        kind: 'resource',
        id: r.id,
        title: r.title,
        subtitle: `${r.type} • ${r.status}`,
        score,
        sharedTags,
      });
    }
  }

  for (const t of allTasks) {
    if (t.id === excludeId) continue;
    const { score, sharedTags } = computeSimilarity(
      sourceText,
      `${t.title} ${t.description ?? ''}`,
      sourceTags,
      t.tags
    );
    if (score > 0.08 || sharedTags.length > 0) {
      results.push({
        kind: 'task',
        id: t.id,
        title: t.title,
        subtitle: `${t.priority} • ${t.status === 'done' ? 'done' : t.dueDate ?? 'open'}`,
        score,
        sharedTags,
      });
    }
  }

  return results.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function localAutoTag(text: string, existingTags: string[] = []): string[] {
  const explicit = extractHashtags(text);
  const tokens = tokenize(text);
  const counts = new Map<string, number>();

  for (const t of tokens) {
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }

  const matchedExisting = existingTags.filter((tag) =>
    text.toLowerCase().includes(tag.toLowerCase().replace(/-/g, ' '))
  );

  const topKeywords = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([word]) => word);

  return normalizeTags([...explicit, ...matchedExisting, ...topKeywords]).slice(0, 5);
}

function inferResourceType(url: string): ResourceType {
  const lower = url.toLowerCase();
  if (lower.includes('youtube.com') || lower.includes('youtu.be') || lower.includes('vimeo.com')) {
    return 'video';
  }
  if (lower.includes('github.com') || lower.includes('gitlab.com')) {
    return 'repo';
  }
  if (lower.includes('arxiv.org') || lower.includes('scholar.google') || lower.includes('pdf')) {
    return 'paper';
  }
  return 'article';
}

function titleFromUrl(url: string): string {
  try {
    const u = new URL(url);
    const segments = u.pathname
      .split('/')
      .filter(Boolean)
      .pop();
    const host = u.hostname.replace(/^www\./, '');
    if (segments && segments.length > 2) {
      const pretty = decodeURIComponent(segments)
        .replace(/[-_]+/g, ' ')
        .replace(/\.\w+$/, '');
      return `${pretty.charAt(0).toUpperCase() + pretty.slice(1)} (${host})`;
    }
    return `Saved Resource from ${host}`;
  } catch {
    return 'Saved Web Resource';
  }
}

export function localBrainDump(
  input: string,
  existingTags: string[] = []
): BrainDumpResult {
  const rawChunks = input
    .split(/\n+|(?<=[.!?])\s+(?=[A-Z0-9-])|;\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const notes: BrainDumpDraftNote[] = [];
  const resources: BrainDumpDraftResource[] = [];
  const tasks: BrainDumpDraftTask[] = [];
  const noteLines: string[] = [];

  const taskPattern =
    /^(?:[-*]\s*\[\s*\]\s*|todo:?|task:?|remind(?:er)?(?:\s+me)?(?:\s+to)?|need\s+to|remember\s+to|don't\s+forget\s+to|must\s+|should\s+|call\s+|email\s+|dm\s+|ask\s+|fix\s+|build\s+|ship\s+|review\s+|finish\s+|buy\s+|write\s+|prepare\s+|check\s+|benchmark\s+|schedule\s+)/i;

  for (const chunk of rawChunks) {
    const urlMatch = chunk.match(/https?:\/\/[^\s)]+/i);
    if (urlMatch) {
      const url = urlMatch[0].replace(/[.,;!?]+$/, '');
      const remaining = chunk
        .replace(urlMatch[0], '')
        .replace(/^(check out|read|watch|save|bookmark|see)\s*/i, '')
        .trim();
      const title =
        remaining.length > 4
          ? remaining.replace(/^[-:–]\s*/, '').slice(0, 90)
          : titleFromUrl(url);
      resources.push({
        title: title.charAt(0).toUpperCase() + title.slice(1),
        url,
        snippet: chunk,
        type: inferResourceType(url),
        tags: localAutoTag(`${title} ${url}`, existingTags),
        tldr: [
          `Captured from Brain Dump: ${remaining || url}`,
          'Pending full reading and synthesis.',
        ],
      });
      continue;
    }

    if (
      taskPattern.test(chunk) ||
      /\b(today|tomorrow|next week|by friday|by monday|!urgent|!high|!low)\b/i.test(chunk)
    ) {
      const { dueDate, cleanedText: dCleaned } = parseNaturalDate(chunk);
      const { priority, cleanedText: pCleaned } = parsePriorityFromText(dCleaned);
      const title = pCleaned
        .replace(/^[-*]\s*\[\s*\]\s*/, '')
        .replace(/^(?:todo:?|task:?|remind(?:\s+me)?\s+to|need\s+to|remember\s+to)\s+/i, '')
        .replace(/^[,\s-]+/, '')
        .trim();

      if (title) {
        tasks.push({
          title: title.charAt(0).toUpperCase() + title.slice(1),
          priority,
          dueDate,
          estimatedMinutes: title.length > 55 ? 40 : 20,
          energy: priority === 'urgent' || priority === 'high' ? 'high' : 'medium',
          tags: localAutoTag(chunk, existingTags),
        });
        continue;
      }
    }

    noteLines.push(chunk);
  }

  if (noteLines.length > 0) {
    const joined = noteLines.join('\n\n');
    const firstSentence = noteLines[0].replace(/^#+\s*/, '').slice(0, 64);
    const title =
      firstSentence.length > 48
        ? `${firstSentence.slice(0, 48).trim()}...`
        : firstSentence;
    notes.push({
      title: title || 'Captured Thought',
      content: `# ${title || 'Captured Thought'}\n\n${joined}`,
      folder: 'Inbox',
      tags: localAutoTag(joined, existingTags),
    });
  }

  return {
    notes,
    resources,
    tasks,
    explanation: `Local Smart Parser split your brain dump into ${notes.length} note(s), ${resources.length} resource(s), and ${tasks.length} task(s).`,
    mode: 'local',
  };
}

export function localSummarizeNote(note: Note): string {
  const lines = note.content
    .split('\n')
    .map((l) => l.replace(/^#+\s*|^[-*]\s*(\[\s*[xX ]?\s*\]\s*)?|^>\s*/, '').trim())
    .filter((l) => l.length > 20);

  if (lines.length === 0) {
    return `Concise note titled "${note.title}" in folder ${note.folder}.`;
  }
  return lines.slice(0, 2).join(' ').slice(0, 240);
}

export function localExtractTasksFromNote(note: Note): string[] {
  const candidates: string[] = [];
  const lines = note.content.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    const unchecked = trimmed.match(/^[-*]\s*\[\s*\]\s*(.+)$/);
    if (unchecked) {
      candidates.push(unchecked[1].trim());
      continue;
    }
    if (/^(?:todo|action|next step|need to|must|should)[:\s]/i.test(trimmed)) {
      candidates.push(trimmed.replace(/^[-*]\s*/, ''));
    }
  }
  if (candidates.length === 0) {
    candidates.push(`Review & act on "${note.title}"`);
  }
  return candidates.slice(0, 6);
}

export function localDigestResource(resource: Resource): {
  tldr: string[];
  whyItMatters: string;
  tags: string[];
} {
  const source = `${resource.title}. ${resource.snippet ?? ''} ${resource.personalNotes}`.trim();
  const sentences = source
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 15);

  const tldr =
    sentences.length >= 2
      ? sentences.slice(0, 3)
      : [
          `Key focus: ${resource.title}`,
          resource.url
            ? `Reference link saved from ${(() => {
                try {
                  return new URL(resource.url).hostname.replace(/^www\./, '');
                } catch {
                  return 'web';
                }
              })()}`
            : 'Captured snippet ready for deeper review.',
          'Next step: Read and link key takeaways to an active project note.',
        ];

  return {
    tldr,
    whyItMatters:
      resource.whyItMatters ||
      `Relevant to your ${(resource.tags[0] ?? 'knowledge')} workflow and upcoming projects.`,
    tags:
      resource.tags.length > 0
        ? resource.tags
        : localAutoTag(`${resource.title} ${resource.snippet ?? ''}`),
  };
}

export function localSynthesizeResources(resources: Resource[]): SynthesisResult {
  const tags = normalizeTags(resources.flatMap((r) => r.tags));
  const title = `Synthesis: ${resources
    .slice(0, 2)
    .map((r) => r.title.slice(0, 28))
    .join(' + ')}${resources.length > 2 ? ` (+${resources.length - 2})` : ''}`;

  const sections = resources
    .map((r, idx) => {
      const bullets =
        r.tldr.length > 0
          ? r.tldr.map((b) => `  - ${b}`).join('\n')
          : `  - ${r.personalNotes || r.snippet || 'No TL;DR yet — review source link.'}`;
      return `### ${idx + 1}. ${r.title}\n- **Type**: ${r.type} | **Status**: ${r.status}${
        r.url ? ` | [Source](${r.url})` : ''
      }\n${bullets}`;
    })
    .join('\n\n');

  const markdown = `# ${title}

## Shared Themes
${tags.length > 0 ? tags.map((t) => `- \`#${t}\``).join('\n') : '- General research & cross-project insights'}

## Source Breakdown
${sections}

## Unified Action Takeaways
- [ ] Extract the single highest-leverage pattern across these ${resources.length} resources
- [ ] Link these insights into your active project notes
- [ ] Archive completed sources to keep your inbox clean`;

  return { title, markdown, mode: 'local' };
}

export function localBreakdownTask(task: TaskItem): Subtask[] {
  const lower = task.title.toLowerCase();
  let steps: string[];

  if (/\b(write|draft|blog|post|copy|doc|article)\b/.test(lower)) {
    steps = [
      'Gather 3 bullet points from related notes',
      'Create a rough 5-minute outline (no editing)',
      'Write the core draft in one focused sprint',
      'Edit for clarity and punchy opening hook',
    ];
  } else if (/\b(build|code|implement|fix|debug|feature|app)\b/.test(lower)) {
    steps = [
      'Clarify acceptance criteria and edge cases',
      'Inspect existing files and dependencies',
      'Implement core logic in small working steps',
      'Verify build, mobile layout, and edge cases',
    ];
  } else if (/\b(research|learn|read|study|review|synthesize)\b/.test(lower)) {
    steps = [
      'Skim headings and extract 3 key questions',
      'Capture highlights and personal takeaways',
      'Link insight to an active note or project',
      'Define one concrete action from what you learned',
    ];
  } else {
    steps = [
      `Define what "done" looks like for "${task.title.slice(0, 36)}"`,
      'Complete the smallest 5-minute starter step',
      'Finish the main execution block',
      'Review and mark complete',
    ];
  }

  return steps.map((title) => ({
    id: createId(),
    title,
    done: false,
  }));
}

export function localHelpMeStart(
  task: TaskItem,
  relatedNotes: Note[],
  relatedResources: Resource[]
): string {
  const noteRefs =
    relatedNotes.length > 0
      ? relatedNotes.map((n) => `- Note: **${n.title}**`).join('\n')
      : '- No directly linked notes yet — jot down 2 bullets before starting.';

  const resRefs =
    relatedResources.length > 0
      ? relatedResources.map((r) => `- Resource: **${r.title}**`).join('\n')
      : '';

  return `### 5-Minute Unblocker for "${task.title}"

1. **First Micro-Step (2 mins)**: Open a blank scratch block and write 3 raw bullets for what matters most right now.
2. **Relevant Context from Your Brain**:
${noteRefs}${resRefs ? `\n${resRefs}` : ''}
3. **Momentum Target**: Set a ${Math.min(task.estimatedMinutes ?? 20, 20)}-minute timer and aim for a rough first version, not perfection.`;
}

export function localPlanGoalRoadmap(
  goal: string,
  allNotes: Note[],
  allResources: Resource[]
): GoalRoadmapResult {
  const tags = localAutoTag(goal);
  const related = findRelatedItems(goal, tags, undefined, allNotes, allResources, [], 4);
  const linksText =
    related.length > 0
      ? related.map((r) => `- ${r.kind.toUpperCase()}: [[${r.title}]]`).join('\n')
      : '- Capture supporting research in Resources as you go.';

  return {
    milestoneNote: {
      title: `Roadmap: ${goal.slice(0, 60)}`,
      tags,
      content: `# Roadmap: ${goal}

## Phases
1. **Clarity & Scope (Days 1–2)**: Define measurable outcome and constraints.
2. **Core Execution (Days 3–10)**: Ship the smallest end-to-end version first.
3. **Polish & Review (Days 11–14)**: Gather feedback, refine, and document lessons.

## Existing Brain Context
${linksText}`,
    },
    tasks: [
      {
        title: `Define success metrics & scope for: ${goal.slice(0, 45)}`,
        description: 'Write a 5-bullet spec inside the milestone note.',
        priority: 'high',
        estimatedMinutes: 25,
        energy: 'high',
        dueDate: todayIsoDate(),
        tags,
      },
      {
        title: `Audit existing notes & resources related to ${tags[0] ?? 'this goal'}`,
        description: 'Pull useful snippets so you do not start from scratch.',
        priority: 'medium',
        estimatedMinutes: 20,
        energy: 'low',
        dueDate: offsetIsoDate(1),
        tags,
      },
      {
        title: `Build / draft v1 core deliverable for ${goal.slice(0, 40)}`,
        description: 'Focus on the 20% that creates 80% of the value.',
        priority: 'urgent',
        estimatedMinutes: 60,
        energy: 'high',
        dueDate: offsetIsoDate(3),
        tags,
      },
      {
        title: 'Run self-review, test edge cases & gather feedback',
        description: 'Identify blockers and refine rough edges.',
        priority: 'medium',
        estimatedMinutes: 30,
        energy: 'medium',
        dueDate: offsetIsoDate(6),
        tags,
      },
      {
        title: 'Finalize, ship, and record lessons learned in Cortex',
        description: 'Close the loop so your Second Brain gets smarter.',
        priority: 'high',
        estimatedMinutes: 25,
        energy: 'medium',
        dueDate: offsetIsoDate(10),
        tags,
      },
    ],
    mode: 'local',
  };
}

export function localPlanDay(
  tasks: TaskItem[],
  availableMinutes: number,
  energyLevel: EnergyLevel
): DayPlanResult {
  const today = todayIsoDate();
  const active = tasks.filter((t) => t.status !== 'done');

  const priorityWeight: Record<TaskPriority, number> = {
    urgent: 40,
    high: 28,
    medium: 16,
    low: 8,
  };

  const scored = active
    .map((t) => {
      let score = priorityWeight[t.priority];
      if (t.dueDate && t.dueDate < today) score += 32;
      else if (t.dueDate === today) score += 24;
      else if (t.dueDate && t.dueDate <= offsetIsoDate(2)) score += 10;

      if ((t.energy ?? 'medium') === energyLevel) score += 14;
      if (energyLevel === 'low' && (t.estimatedMinutes ?? 25) <= 20) score += 12;

      return { task: t, score };
    })
    .sort((a, b) => b.score - a.score);

  const selected: DayPlanResult['items'] = [];
  let usedMinutes = 0;

  for (const { task } of scored) {
    const mins = task.estimatedMinutes ?? 25;
    if (usedMinutes + mins <= availableMinutes || selected.length === 0) {
      const reasons: string[] = [];
      if (task.dueDate && task.dueDate < today) reasons.push('overdue');
      else if (task.dueDate === today) reasons.push('due today');
      if (task.priority === 'urgent' || task.priority === 'high') {
        reasons.push(`${task.priority} priority`);
      }
      if ((task.energy ?? 'medium') === energyLevel) {
        reasons.push(`matches your ${energyLevel} energy`);
      }

      selected.push({
        taskId: task.id,
        reason:
          reasons.length > 0
            ? `Chosen because it's ${reasons.join(', ')}.`
            : 'High leverage next step.',
        suggestedSlot: `${mins}m block`,
      });
      usedMinutes += mins;
      if (usedMinutes >= availableMinutes || selected.length >= 6) break;
    }
  }

  return {
    items: selected,
    summary:
      selected.length > 0
        ? `Built a realistic ${usedMinutes}-minute queue for your ${energyLevel}-energy window (${selected.length} tasks).`
        : 'All caught up! Add tasks or capture thoughts in the Brain Dump above.',
    mode: 'local',
  };
}

export function localAskCortex(
  question: string,
  notes: Note[],
  resources: Resource[],
  tasks: TaskItem[],
  memory: UserMemory
): {
  content: string;
  citations: ChatCitation[];
  actions: ProposedAction[];
  mode: 'local';
} {
  const q = question.trim();
  const lower = q.toLowerCase();

  // Intent: Create Task directly
  if (/^(create|add|make)\s+(a\s+)?task\b/i.test(lower)) {
    const raw = q.replace(/^(create|add|make)\s+(a\s+)?task\s*(to|:)?\s*/i, '');
    const { dueDate, cleanedText } = parseNaturalDate(raw);
    const { priority, cleanedText: finalTitle } = parsePriorityFromText(cleanedText);
    const title = finalTitle || 'Follow-up task from Cortex';
    return {
      mode: 'local',
      content: `I prepared a new task for you${dueDate ? ` scheduled for **${dueDate}**` : ''}. Click **Apply** below to add it to your workspace.`,
      citations: [],
      actions: [
        {
          id: createId(),
          type: 'create_task',
          label: `Create task: "${title}"`,
          payload: {
            title: title.charAt(0).toUpperCase() + title.slice(1),
            priority,
            dueDate,
            estimatedMinutes: 25,
            tags: localAutoTag(title),
          },
        },
      ],
    };
  }

  // Intent: Weekly Review
  if (lower.includes('weekly review') || lower.includes('review my week')) {
    const openTasks = tasks.filter((t) => t.status !== 'done');
    const doneTasks = tasks.filter((t) => t.status === 'done');
    const inboxResources = resources.filter((r) => r.status === 'inbox');
    const today = todayIsoDate();
    const overdue = openTasks.filter((t) => t.dueDate && t.dueDate < today);

    const citations: ChatCitation[] = [
      ...notes.slice(0, 2).map((n) => ({ kind: 'note' as const, id: n.id, title: n.title })),
      ...inboxResources
        .slice(0, 2)
        .map((r) => ({ kind: 'resource' as const, id: r.id, title: r.title })),
    ];

    return {
      mode: 'local',
      content: `### Weekly Review Snapshot for ${memory.name}

- **Completed**: ${doneTasks.length} task(s) finished
- **Active Queue**: ${openTasks.length} open task(s) (${overdue.length} overdue)
- **Knowledge Base**: ${notes.length} notes & ${resources.length} resources (${inboxResources.length} still in Inbox)

**Recommended Next Moves**:
1. Triage your **${inboxResources.length} unread inbox resource(s)** — digest or archive what no longer aligns with *${memory.activeGoals[0] ?? 'your goals'}*.
2. ${overdue.length > 0 ? `Reschedule or break down overdue item: **${overdue[0].title}**.` : 'Keep momentum on your top priority tasks for today.'}`,
      citations,
      actions: [
        {
          id: createId(),
          type: 'create_note',
          label: `Save Weekly Review note (${today})`,
          payload: {
            title: `Weekly Review — ${today}`,
            folder: 'Reviews',
            tags: ['weekly-review', 'reflection'],
            content: `# Weekly Review (${today})\n\n- Tasks Completed: ${doneTasks.length}\n- Open Tasks: ${openTasks.length}\n- Inbox Resources to Triage: ${inboxResources.length}\n\n## Top Focus for Next Week\n- ${memory.activeGoals[0] ?? 'Ship high-leverage work'}`,
          },
        },
      ],
    };
  }

  // Intent: Plan my day / focus
  if (lower.includes('plan my day') || lower.includes('focus on today') || lower.includes('what should i do')) {
    const plan = localPlanDay(tasks, 120, 'medium');
    const chosenTasks = plan.items
      .map((item) => ({
        item,
        task: tasks.find((t) => t.id === item.taskId),
      }))
      .filter((x): x is { item: typeof x.item; task: TaskItem } => Boolean(x.task));

    return {
      mode: 'local',
      content: `### Recommended Focus Queue\n\n${plan.summary}\n\n${chosenTasks
        .map(
          ({ item, task }, i) =>
            `${i + 1}. **${task.title}** *(${item.suggestedSlot}, ${task.priority})* — ${item.reason}`
        )
        .join('\n')}`,
      citations: chosenTasks.map(({ task }) => ({
        kind: 'task',
        id: task.id,
        title: task.title,
      })),
      actions: [],
    };
  }

  // Intent: Hidden connections / unread resources
  if (lower.includes('connection') || lower.includes('cluster') || lower.includes('unread')) {
    const inbox = resources.filter((r) => r.status === 'inbox');
    const tagCounts = new Map<string, number>();
    for (const n of notes) n.tags.forEach((t) => tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1));
    for (const r of resources) r.tags.forEach((t) => tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1));
    const topClusters = Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);

    return {
      mode: 'local',
      content: `### Knowledge Patterns & Unread Radar

**Strongest Idea Clusters**:
${topClusters.map(([tag, count]) => `- \`#${tag}\` appears across **${count}** items`).join('\n')}

**Unread Resources (${inbox.length})**:
${inbox.length > 0 ? inbox.map((r) => `- **${r.title}** (${r.type})`).join('\n') : '- Inbox is completely clear!'}`,
      citations: [
        ...inbox.slice(0, 3).map((r) => ({ kind: 'resource' as const, id: r.id, title: r.title })),
        ...notes.slice(0, 2).map((n) => ({ kind: 'note' as const, id: n.id, title: n.title })),
      ],
      actions: [],
    };
  }

  // General Grounded Search across Notes, Resources, Tasks
  const related = findRelatedItems(q, localAutoTag(q), undefined, notes, resources, tasks, 5);
  if (related.length === 0) {
    return {
      mode: 'local',
      content: `I searched across your ${notes.length} notes, ${resources.length} resources, and ${tasks.length} tasks, and didn't find a direct match for **"${q}"** in Local Smart Mode.\n\nYou can create a new note or task for this right away using the action below, or add a Gemini API key in **Settings** for deep semantic reasoning.`,
      citations: [],
      actions: [
        {
          id: createId(),
          type: 'create_note',
          label: `Create note: "${q.slice(0, 45)}"`,
          payload: {
            title: q.slice(0, 60),
            content: `# ${q.slice(0, 60)}\n\n`,
            folder: 'Inbox',
            tags: localAutoTag(q),
          },
        },
      ],
    };
  }

  const lines = related.map((item) => {
    if (item.kind === 'note') {
      const n = notes.find((x) => x.id === item.id);
      const snippet = n?.summary || localSummarizeNote(n!);
      return `- **Note — ${item.title}**: ${snippet}`;
    }
    if (item.kind === 'resource') {
      const r = resources.find((x) => x.id === item.id);
      const snippet = r?.tldr[0] || r?.whyItMatters || r?.personalNotes || r?.url || '';
      return `- **Resource — ${item.title}**: ${snippet}`;
    }
    const t = tasks.find((x) => x.id === item.id);
    return `- **Task — ${item.title}** (${t?.status}, ${t?.priority}${t?.dueDate ? `, due ${t.dueDate}` : ''})`;
  });

  return {
    mode: 'local',
    content: `Here is what I found in your Second Brain related to **"${q}"**:\n\n${lines.join('\n')}\n\n*(Click any citation pill below to jump straight to that item.)*`,
    citations: related.map((r) => ({ kind: r.kind, id: r.id, title: r.title })),
    actions: [],
  };
}
