import { createId } from '../db/database';
import type {
  AppSettings,
  BrainDumpResult,
  ChatCitation,
  ChatMessage,
  DayPlanResult,
  EnergyLevel,
  GoalRoadmapResult,
  ImageAttachment,
  Note,
  ProposedAction,
  Resource,
  Subtask,
  SynthesisResult,
  TaskItem,
} from '../types/brain';
import {
  findRelatedItems,
  localAskCortex,
  localAutoTag,
  localBrainDump,
  localBreakdownTask,
  localDigestResource,
  localExtractTasksFromNote,
  localHelpMeStart,
  localPlanDay,
  localPlanGoalRoadmap,
  localSummarizeNote,
  localSynthesizeResources,
} from './localIntelligence';
import { fetchLiveWebpage } from './nativeBridge';

export interface WorkspaceContext {
  notes: Note[];
  resources: Resource[];
  tasks: TaskItem[];
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function assistantName(settings: AppSettings): string {
  return settings.assistantName?.trim() || 'V.Y.O.M.';
}

function buildPersonaBlock(settings: AppSettings): string {
  const { memory } = settings;
  const name = assistantName(settings);
  return `You are ${name}, a personal super-intelligent AI Second Brain and co-pilot (reminiscent of Iron Man's JARVIS: calm, fiercely capable, proactive, concise, and tailored to the user).
User Profile:
- Name: ${memory.name}
- Role: ${memory.role}
- Active Goals: ${memory.activeGoals.join(' | ')}
- Working Preferences: ${memory.preferences}`;
}

async function requestGemini(
  apiKey: string,
  model: string,
  systemInstruction: string,
  userPrompt: string,
  expectJson = false,
  image?: ImageAttachment
): Promise<string> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

  const parts: Array<Record<string, unknown>> = [{ text: userPrompt }];
  if (image) {
    parts.push({
      inlineData: {
        mimeType: image.mimeType,
        data: image.base64,
      },
    });
  }

  const body: Record<string, unknown> = {
    systemInstruction: {
      parts: [{ text: systemInstruction }],
    },
    contents: [
      {
        role: 'user',
        parts,
      },
    ],
    generationConfig: {
      temperature: expectJson ? 0.25 : 0.5,
      ...(expectJson ? { responseMimeType: 'application/json' } : {}),
    },
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const text = data.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? '')
    .join('')
    .trim();

  if (!text) {
    throw new Error('Gemini returned an empty response.');
  }
  return text;
}

async function callGeminiJson<T>(
  settings: AppSettings,
  systemInstruction: string,
  prompt: string,
  image?: ImageAttachment
): Promise<T> {
  const text = await requestGemini(
    settings.geminiApiKey,
    settings.geminiModel,
    systemInstruction,
    prompt,
    true,
    image
  );
  return JSON.parse(stripJsonFences(text)) as T;
}

export async function testGeminiConnection(
  apiKey: string,
  model: string
): Promise<{ ok: boolean; message: string }> {
  if (!apiKey.trim()) {
    return { ok: false, message: 'Please enter a Gemini API key first.' };
  }
  try {
    const reply = await requestGemini(
      apiKey,
      model,
      'Reply in 6 words or fewer.',
      'Confirm systems are online.',
      false
    );
    return { ok: true, message: `Online (${model}): "${reply}"` };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Connection failed.',
    };
  }
}

async function enrichUrlsInText(input: string): Promise<{
  fetchedPages: Array<{
    url: string;
    title?: string;
    description?: string;
    excerpt?: string;
  }>;
}> {
  const urls = Array.from(new Set(input.match(/https?:\/\/[^\s)]+/gi) ?? [])).slice(
    0,
    2
  );
  if (urls.length === 0) return { fetchedPages: [] };

  const results = await Promise.all(
    urls.map(async (rawUrl) => {
      const cleanUrl = rawUrl.replace(/[.,;!?]+$/, '');
      const res = await fetchLiveWebpage(cleanUrl);
      if (!res.ok) return null;
      return {
        url: cleanUrl,
        title: res.title,
        description: res.description,
        excerpt: res.excerpt?.slice(0, 1800),
      };
    })
  );

  return {
    fetchedPages: results.filter(
      (x): x is NonNullable<typeof x> => Boolean(x)
    ),
  };
}

export async function aiBrainDump(
  input: string,
  context: WorkspaceContext,
  settings: AppSettings,
  image?: ImageAttachment
): Promise<BrainDumpResult> {
  const existingTags = Array.from(
    new Set([
      ...context.notes.flatMap((n) => n.tags),
      ...context.resources.flatMap((r) => r.tags),
      ...context.tasks.flatMap((t) => t.tags),
    ])
  ).slice(0, 30);

  const { fetchedPages } = await enrichUrlsInText(input);

  if (!settings.geminiApiKey.trim()) {
    const local = localBrainDump(input, existingTags);
    // Enrich any parsed URL resources with real fetched titles/descriptions
    if (fetchedPages.length > 0) {
      local.resources = local.resources.map((r) => {
        const match = fetchedPages.find((p) => p.url === r.url);
        if (!match) return r;
        return {
          ...r,
          title: match.title || r.title,
          tldr: [
            match.description || r.tldr[0] || 'Fetched live webpage content.',
            match.excerpt
              ? match.excerpt.slice(0, 180) + '...'
              : 'Ready for review.',
          ],
        };
      });
    }
    if (image) {
      local.notes.push({
        title: `Visual Capture: ${image.name.replace(/\.\w+$/, '')}`,
        content: `# Visual Capture (${image.name})\n\n${input.trim() || 'Captured image/screenshot.'}\n\n*(Tip: Add a Google Gemini API key in Settings to extract full OCR text, diagrams, and action items from images automatically.)*`,
        folder: 'Inbox',
        tags: ['visual-capture'],
      });
    }
    return local;
  }

  try {
    const today = new Date().toISOString().slice(0, 10);
    const webBlock =
      fetchedPages.length > 0
        ? `\n\nFetched Live Webpage Metadata:\n${JSON.stringify(fetchedPages)}`
        : '';

    const parsed = await callGeminiJson<Omit<BrainDumpResult, 'mode'>>(
      settings,
      `${buildPersonaBlock(settings)}
Split messy thoughts, URLs, and any attached image/screenshot/whiteboard into structured notes, web resources, and actionable tasks.
Today is ${today}. Existing workspace tags: ${existingTags.join(', ')}.
Return STRICT JSON matching:
{
  "notes": [{"title": string, "content": string, "folder": string, "tags": string[]}],
  "resources": [{"title": string, "url"?: string, "snippet"?: string, "type": "article"|"video"|"tool"|"paper"|"repo"|"snippet", "tags": string[], "tldr": string[]}],
  "tasks": [{"title": string, "priority": "urgent"|"high"|"medium"|"low", "dueDate"?: "YYYY-MM-DD", "estimatedMinutes": number, "energy": "low"|"medium"|"high", "tags": string[]}],
  "explanation": string
}`,
      `${input.trim() || 'Extract structured notes, insights, and tasks from this attached image.'}${webBlock}`,
      image
    );

    return {
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
      resources: Array.isArray(parsed.resources) ? parsed.resources : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      explanation:
        parsed.explanation ||
        `Structured via ${assistantName(settings)} (${settings.geminiModel}).`,
      mode: 'gemini',
    };
  } catch {
    return localBrainDump(input, existingTags);
  }
}

export async function aiSummarizeNote(
  note: Note,
  settings: AppSettings
): Promise<{ summary: string; mode: 'gemini' | 'local' }> {
  if (!settings.geminiApiKey.trim()) {
    return { summary: localSummarizeNote(note), mode: 'local' };
  }
  try {
    const summary = await requestGemini(
      settings.geminiApiKey,
      settings.geminiModel,
      `${buildPersonaBlock(settings)}\nSummarize the note in 2-3 crisp, insightful sentences.`,
      `Title: ${note.title}\n\n${note.content}`
    );
    return { summary, mode: 'gemini' };
  } catch {
    return { summary: localSummarizeNote(note), mode: 'local' };
  }
}

export async function aiExtractTasksFromNote(
  note: Note,
  settings: AppSettings
): Promise<{ tasks: string[]; mode: 'gemini' | 'local' }> {
  if (!settings.geminiApiKey.trim()) {
    return { tasks: localExtractTasksFromNote(note), mode: 'local' };
  }
  try {
    const data = await callGeminiJson<{ tasks: string[] }>(
      settings,
      'Extract concrete actionable tasks from this note. Return JSON {"tasks": string[]}.',
      `Title: ${note.title}\n\n${note.content}`
    );
    return {
      tasks:
        Array.isArray(data.tasks) && data.tasks.length > 0
          ? data.tasks
          : localExtractTasksFromNote(note),
      mode: 'gemini',
    };
  } catch {
    return { tasks: localExtractTasksFromNote(note), mode: 'local' };
  }
}

export async function aiAutoTagAndPolishNote(
  note: Note,
  action: 'autotag' | 'polish',
  existingTags: string[],
  settings: AppSettings
): Promise<{ tags?: string[]; content?: string; mode: 'gemini' | 'local' }> {
  if (!settings.geminiApiKey.trim()) {
    if (action === 'autotag') {
      return {
        tags: localAutoTag(`${note.title} ${note.content}`, existingTags),
        mode: 'local',
      };
    }
    return {
      content: note.content.trim().replace(/\n{3,}/g, '\n\n'),
      mode: 'local',
    };
  }

  try {
    if (action === 'autotag') {
      const data = await callGeminiJson<{ tags: string[] }>(
        settings,
        `Suggest 3-5 lowercase hyphenated tags for this note. Prefer existing tags when relevant: ${existingTags.join(', ')}. Return JSON {"tags": string[]}.`,
        `Title: ${note.title}\n\n${note.content}`
      );
      return { tags: data.tags ?? [], mode: 'gemini' };
    }

    const polished = await requestGemini(
      settings.geminiApiKey,
      settings.geminiModel,
      'Polish and structure this markdown note cleanly with clear headings and bullets while preserving all facts, [[wikilinks]], and voice. Return only markdown.',
      note.content
    );
    return { content: polished, mode: 'gemini' };
  } catch {
    return action === 'autotag'
      ? { tags: localAutoTag(`${note.title} ${note.content}`, existingTags), mode: 'local' }
      : { content: note.content, mode: 'local' };
  }
}

export async function aiDigestResource(
  resource: Resource,
  settings: AppSettings
): Promise<{
  tldr: string[];
  whyItMatters: string;
  tags: string[];
  fetchedTitle?: string;
  mode: 'gemini' | 'local';
}> {
  // Fetch actual webpage text natively when a URL is present
  const web = resource.url ? await fetchLiveWebpage(resource.url) : null;
  const enrichedResource: Resource =
    web && web.ok
      ? {
          ...resource,
          title:
            resource.title === resource.url && web.title
              ? web.title
              : resource.title,
          snippet: [
            resource.snippet ?? '',
            web.description ?? '',
            web.excerpt?.slice(0, 2400) ?? '',
          ]
            .filter(Boolean)
            .join('\n'),
        }
      : resource;

  if (!settings.geminiApiKey.trim()) {
    const local = localDigestResource(enrichedResource);
    return {
      ...local,
      fetchedTitle: web?.ok ? web.title : undefined,
      mode: 'local',
    };
  }

  try {
    const data = await callGeminiJson<{
      tldr: string[];
      whyItMatters: string;
      tags: string[];
    }>(
      settings,
      `${buildPersonaBlock(settings)}
Create a concise 3-bullet TL;DR based on the webpage content below, explain why this resource matters to the user's goals, and suggest 3-5 lowercase tags.
Return JSON: {"tldr": string[], "whyItMatters": string, "tags": string[]}`,
      `Title: ${enrichedResource.title}\nURL: ${enrichedResource.url ?? 'none'}\nType: ${enrichedResource.type}\nFetched Content & Notes:\n${enrichedResource.snippet ?? ''} ${enrichedResource.personalNotes}`
    );
    return {
      tldr: Array.isArray(data.tldr) ? data.tldr : [],
      whyItMatters: data.whyItMatters || '',
      tags: Array.isArray(data.tags) ? data.tags : resource.tags,
      fetchedTitle: web?.ok ? web.title : undefined,
      mode: 'gemini',
    };
  } catch {
    return {
      ...localDigestResource(enrichedResource),
      fetchedTitle: web?.ok ? web.title : undefined,
      mode: 'local',
    };
  }
}

export async function aiSynthesizeResources(
  resources: Resource[],
  settings: AppSettings
): Promise<SynthesisResult> {
  if (!settings.geminiApiKey.trim()) {
    return localSynthesizeResources(resources);
  }
  try {
    const itemsText = resources
      .map(
        (r, i) =>
          `${i + 1}. ${r.title} (${r.type})\nURL: ${r.url ?? 'N/A'}\nTLDR: ${r.tldr.join(' | ')}\nNotes: ${r.personalNotes} ${r.snippet ?? ''}`
      )
      .join('\n\n');

    const data = await callGeminiJson<{ title: string; markdown: string }>(
      settings,
      `${buildPersonaBlock(settings)}
Synthesize these saved resources into a unified brief in Markdown: key patterns, contrasts/tensions, and concrete action items tailored to the user.
Return JSON: {"title": string, "markdown": string}`,
      itemsText
    );

    return {
      title: data.title || 'Synthesized Brief',
      markdown: data.markdown,
      mode: 'gemini',
    };
  } catch {
    return localSynthesizeResources(resources);
  }
}

export async function aiBreakdownTask(
  task: TaskItem,
  settings: AppSettings
): Promise<{ subtasks: Subtask[]; mode: 'gemini' | 'local' }> {
  if (!settings.geminiApiKey.trim()) {
    return { subtasks: localBreakdownTask(task), mode: 'local' };
  }
  try {
    const data = await callGeminiJson<{ steps: string[] }>(
      settings,
      `Break this task into 4-6 crisp, concrete micro-subtasks (under 15 mins each). Return JSON {"steps": string[]}.`,
      `Task: ${task.title}\nDetails: ${task.description ?? ''}`
    );
    const subtasks: Subtask[] = (data.steps ?? [])
      .filter(Boolean)
      .slice(0, 7)
      .map((title) => ({ id: createId(), title, done: false }));

    return {
      subtasks: subtasks.length > 0 ? subtasks : localBreakdownTask(task),
      mode: 'gemini',
    };
  } catch {
    return { subtasks: localBreakdownTask(task), mode: 'local' };
  }
}

export async function aiHelpMeStartTask(
  task: TaskItem,
  context: WorkspaceContext,
  settings: AppSettings
): Promise<{ guide: string; mode: 'gemini' | 'local' }> {
  const related = findRelatedItems(
    `${task.title} ${task.description ?? ''}`,
    task.tags,
    task.id,
    context.notes,
    context.resources,
    [],
    4
  );
  const relNotes = context.notes.filter(
    (n) =>
      related.some((r) => r.kind === 'note' && r.id === n.id) ||
      task.linkedNoteIds.includes(n.id)
  );
  const relRes = context.resources.filter(
    (res) =>
      related.some((r) => r.kind === 'resource' && r.id === res.id) ||
      task.linkedResourceIds.includes(res.id)
  );

  if (!settings.geminiApiKey.trim()) {
    return { guide: localHelpMeStart(task, relNotes, relRes), mode: 'local' };
  }

  try {
    const contextBlock = [
      ...relNotes.map((n) => `Note "${n.title}": ${n.content.slice(0, 450)}`),
      ...relRes.map(
        (r) => `Resource "${r.title}": ${r.tldr.join('; ') || r.personalNotes}`
      ),
    ].join('\n\n');

    const guide = await requestGemini(
      settings.geminiApiKey,
      settings.geminiModel,
      `${buildPersonaBlock(settings)}
Help the user overcome friction and start this task right now. Produce a short Markdown starter guide: (1) an exact 2-minute first step, (2) a starting outline or checklist using their own notes/resources if relevant, and (3) a crisp push forward.`,
      `Task: ${task.title}\nDescription: ${task.description ?? 'None'}\n\nRelated Brain Context:\n${contextBlock || 'None'}`
    );
    return { guide, mode: 'gemini' };
  } catch {
    return { guide: localHelpMeStart(task, relNotes, relRes), mode: 'local' };
  }
}

export async function aiPlanGoalRoadmap(
  goal: string,
  context: WorkspaceContext,
  settings: AppSettings
): Promise<GoalRoadmapResult> {
  if (!settings.geminiApiKey.trim()) {
    return localPlanGoalRoadmap(goal, context.notes, context.resources);
  }
  try {
    const today = new Date().toISOString().slice(0, 10);
    const related = findRelatedItems(
      goal,
      localAutoTag(goal),
      undefined,
      context.notes,
      context.resources,
      [],
      5
    );
    const data = await callGeminiJson<Omit<GoalRoadmapResult, 'mode'>>(
      settings,
      `${buildPersonaBlock(settings)}
Turn this user goal into a realistic roadmap: 1 milestone note (Markdown) + 5-6 sequenced actionable tasks starting from ${today}.
Related items in user's brain: ${related.map((r) => `${r.kind}:${r.title}`).join(', ') || 'None'}
Return JSON:
{
  "milestoneNote": {"title": string, "content": string, "tags": string[]},
  "tasks": [{"title": string, "description": string, "priority": "urgent"|"high"|"medium"|"low", "estimatedMinutes": number, "energy": "low"|"medium"|"high", "dueDate": "YYYY-MM-DD", "tags": string[]}]
}`,
      goal
    );

    if (!data.milestoneNote || !Array.isArray(data.tasks)) {
      throw new Error('Incomplete roadmap JSON');
    }
    return { ...data, mode: 'gemini' };
  } catch {
    return localPlanGoalRoadmap(goal, context.notes, context.resources);
  }
}

export async function aiPlanDay(
  tasks: TaskItem[],
  availableMinutes: number,
  energyLevel: EnergyLevel,
  settings: AppSettings
): Promise<DayPlanResult> {
  const active = tasks.filter((t) => t.status !== 'done');
  if (!settings.geminiApiKey.trim() || active.length === 0) {
    return localPlanDay(tasks, availableMinutes, energyLevel);
  }

  try {
    const today = new Date().toISOString().slice(0, 10);
    const taskList = active.slice(0, 25).map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      dueDate: t.dueDate ?? null,
      estimatedMinutes: t.estimatedMinutes ?? 25,
      energy: t.energy ?? 'medium',
    }));

    const data = await callGeminiJson<Omit<DayPlanResult, 'mode'>>(
      settings,
      `${buildPersonaBlock(settings)}
You are an adaptive daily planner. Today is ${today}. Pick the best tasks that fit within ${availableMinutes} minutes for someone currently at "${energyLevel}" energy.
Only use taskIds from the provided list. Return JSON:
{"items": [{"taskId": string, "reason": string, "suggestedSlot": string}], "summary": string}`,
      JSON.stringify(taskList)
    );

    const validIds = new Set(active.map((t) => t.id));
    const filtered = (data.items ?? []).filter((x) => validIds.has(x.taskId));
    if (filtered.length === 0) {
      return localPlanDay(tasks, availableMinutes, energyLevel);
    }
    return { items: filtered, summary: data.summary, mode: 'gemini' };
  } catch {
    return localPlanDay(tasks, availableMinutes, energyLevel);
  }
}

export async function aiAskCortex(
  question: string,
  history: ChatMessage[],
  context: WorkspaceContext,
  settings: AppSettings,
  image?: ImageAttachment
): Promise<{
  content: string;
  citations: ChatCitation[];
  actions: ProposedAction[];
  mode: 'gemini' | 'local';
}> {
  if (!settings.geminiApiKey.trim()) {
    const local = localAskCortex(
      question,
      context.notes,
      context.resources,
      context.tasks,
      settings.memory
    );
    if (image) {
      local.content = `I received your image (**${image.name}**).\n\n${local.content}\n\n*(Add your Gemini API key in **Settings** to analyze screenshots, diagrams, and photos directly with Vision.)*`;
    }
    return local;
  }

  try {
    const related = findRelatedItems(
      question,
      localAutoTag(question),
      undefined,
      context.notes,
      context.resources,
      context.tasks,
      8
    );

    const noteSet = new Map<string, Note>();
    for (const r of related) {
      if (r.kind === 'note') {
        const n = context.notes.find((x) => x.id === r.id);
        if (n) noteSet.set(n.id, n);
      }
    }
    for (const n of context.notes.slice(0, 5)) noteSet.set(n.id, n);

    const resSet = new Map<string, Resource>();
    for (const r of related) {
      if (r.kind === 'resource') {
        const item = context.resources.find((x) => x.id === r.id);
        if (item) resSet.set(item.id, item);
      }
    }
    for (const r of context.resources.slice(0, 5)) resSet.set(r.id, r);

    const taskSlice = context.tasks.slice(0, 15);

    const brainSnapshot = {
      today: new Date().toISOString().slice(0, 10),
      notes: Array.from(noteSet.values()).map((n) => ({
        id: n.id,
        title: n.title,
        tags: n.tags,
        excerpt: n.content.slice(0, 500),
      })),
      resources: Array.from(resSet.values()).map((r) => ({
        id: r.id,
        title: r.title,
        status: r.status,
        type: r.type,
        url: r.url,
        tldr: r.tldr,
        tags: r.tags,
      })),
      tasks: taskSlice.map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        priority: t.priority,
        dueDate: t.dueDate,
        tags: t.tags,
      })),
    };

    const recentHistory = history
      .slice(-6)
      .map((m) => `${m.role.toUpperCase()}: ${m.content.slice(0, 350)}`)
      .join('\n');

    const data = await callGeminiJson<{
      content: string;
      citations?: ChatCitation[];
      actions?: Array<{
        type: ProposedAction['type'];
        label: string;
        payload: Record<string, unknown>;
      }>;
    }>(
      settings,
      `${buildPersonaBlock(settings)}
Answer accurately using the user's workspace snapshot (and any attached image). Cite items you used by exact kind ("note"|"resource"|"task"), id, and title.
When helpful, propose 1-3 concrete workspace actions ("create_task", "create_note", "create_resource", or "update_task_status") the user can apply in one click.
Return STRICT JSON:
{
  "content": "Markdown response",
  "citations": [{"kind": "note"|"resource"|"task", "id": string, "title": string}],
  "actions": [{"type": "create_task"|"create_note"|"create_resource"|"update_task_status", "label": string, "payload": object}]
}`,
      `Recent Conversation:\n${recentHistory}\n\nWorkspace Snapshot:\n${JSON.stringify(
        brainSnapshot
      )}\n\nUser Request: ${question}`,
      image
    );

    const validCitations = (data.citations ?? []).filter((c) => {
      if (c.kind === 'note') return context.notes.some((n) => n.id === c.id);
      if (c.kind === 'resource') return context.resources.some((r) => r.id === c.id);
      if (c.kind === 'task') return context.tasks.some((t) => t.id === c.id);
      return false;
    });

    const actions: ProposedAction[] = (data.actions ?? [])
      .filter((a) => a && a.type && a.label && a.payload)
      .map((a) => ({
        id: createId(),
        type: a.type,
        label: a.label,
        payload: a.payload as never,
      }));

    return {
      content: data.content || 'Here is what I found in your Second Brain.',
      citations: validCitations,
      actions,
      mode: 'gemini',
    };
  } catch {
    return localAskCortex(
      question,
      context.notes,
      context.resources,
      context.tasks,
      settings.memory
    );
  }
}
