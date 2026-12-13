import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  ExternalLink,
  Layers,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  createNote,
  createResource,
  deleteResource,
  normalizeTags,
  updateResource,
} from '../../db/database';
import { aiDigestResource, aiSynthesizeResources } from '../../services/gemini';
import type {
  AppSettings,
  NavView,
  Resource,
  ResourceStatus,
  ResourceType,
  SynthesisResult,
} from '../../types/brain';
import { MarkdownView } from '../shared/MarkdownView';

interface ResourcesViewProps {
  resources: Resource[];
  settings: AppSettings;
  selectedId?: string;
  onNavigate: (view: NavView, itemId?: string) => void;
  onNotify: (msg: string) => void;
}

export const ResourcesView: React.FC<ResourcesViewProps> = ({
  resources,
  settings,
  selectedId,
  onNavigate,
  onNotify,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | ResourceStatus>('all');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);

  // Add form state
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [type, setType] = useState<ResourceType>('article');
  const [snippet, setSnippet] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [savingNew, setSavingNew] = useState(false);

  // Multi-select & synthesis
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [digestingId, setDigestingId] = useState<string | null>(null);
  const [synthesizing, setSynthesizing] = useState(false);
  const [synthesisModal, setSynthesisModal] = useState<SynthesisResult | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...resources]
      .filter((r) => {
        if (statusFilter !== 'all' && r.status !== statusFilter) return false;
        if (!q) return true;
        return (
          r.title.toLowerCase().includes(q) ||
          (r.url ?? '').toLowerCase().includes(q) ||
          r.personalNotes.toLowerCase().includes(q) ||
          r.tags.some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [resources, statusFilter, search]);

  const handleAddResource = async (withDigest: boolean) => {
    if (!title.trim() && !url.trim()) return;
    setSavingNew(true);
    try {
      const created = await createResource({
        title: title.trim() || url.trim(),
        url: url.trim() || undefined,
        snippet: snippet.trim() || undefined,
        type,
        status: 'inbox',
        tags: normalizeTags(tagsRaw.split(',')),
      });

      if (withDigest) {
        const digest = await aiDigestResource(created, settings);
        await updateResource(created.id, {
          tldr: digest.tldr,
          whyItMatters: digest.whyItMatters,
          tags: digest.tags,
          status: 'distilled',
        });
      }

      setTitle('');
      setUrl('');
      setSnippet('');
      setTagsRaw('');
      setAdding(false);
      onNotify(withDigest ? 'Saved & digested resource' : 'Saved resource to Inbox');
    } finally {
      setSavingNew(false);
    }
  };

  const handleDigest = async (resource: Resource) => {
    setDigestingId(resource.id);
    try {
      const res = await aiDigestResource(resource, settings);
      await updateResource(resource.id, {
        tldr: res.tldr,
        whyItMatters: res.whyItMatters,
        tags: res.tags,
        status: 'distilled',
      });
      onNotify(`Generated TL;DR for "${resource.title}"`);
    } finally {
      setDigestingId(null);
    }
  };

  const handleSynthesize = async () => {
    const chosen = resources.filter((r) => selectedIds.includes(r.id));
    if (chosen.length < 2) return;
    setSynthesizing(true);
    try {
      const result = await aiSynthesizeResources(chosen, settings);
      setSynthesisModal(result);
    } finally {
      setSynthesizing(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const domainOf = (u?: string) => {
    if (!u) return null;
    try {
      return new URL(u).hostname.replace(/^www\./, '');
    } catch {
      return null;
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 md:px-8 py-6 pb-24 md:pb-10 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Resources Hub</h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Save links, tools, videos &amp; snippets — generate TL;DRs or synthesize multiple sources into one brief.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add Resource
        </button>
      </div>

      {/* Add Form */}
      {adding && (
        <div className="rounded-2xl border border-indigo-500/30 bg-white dark:bg-[#111114] p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Resource title..."
              className="md:col-span-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
            <select
              value={type}
              onChange={(e) => setType(e.target.value as ResourceType)}
              className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-sm focus:outline-none"
            >
              <option value="article">Article</option>
              <option value="video">Video</option>
              <option value="tool">Tool</option>
              <option value="paper">Paper</option>
              <option value="repo">GitHub Repo</option>
              <option value="snippet">Snippet</option>
            </select>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
              className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
            <input
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              placeholder="Tags (comma separated)"
              className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
          </div>
          <textarea
            value={snippet}
            onChange={(e) => setSnippet(e.target.value)}
            rows={2}
            placeholder="Optional key quote, snippet, or why you saved this..."
            className="w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          />
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setAdding(false)}
              className="px-3 py-1.5 rounded-lg text-xs text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savingNew}
              onClick={() => handleAddResource(false)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5"
            >
              Save to Inbox
            </button>
            <button
              type="button"
              disabled={savingNew}
              onClick={() => handleAddResource(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white"
            >
              {savingNew ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              Save &amp; AI Digest
            </button>
          </div>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'inbox', 'reading', 'distilled', 'archived'] as const).map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                  statusFilter === st
                    ? 'bg-indigo-600 text-white'
                    : 'bg-zinc-100 dark:bg-white/[0.05] text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {st}
              </button>
            )
          )}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter resources..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          />
        </div>
      </div>

      {/* Multi-Select Floating Bar */}
      {selectedIds.length >= 2 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl border border-indigo-500/35 bg-indigo-500/10 text-xs">
          <span className="font-medium text-indigo-600 dark:text-indigo-300">
            {selectedIds.length} resources selected for synthesis
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-2.5 py-1 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={synthesizing}
              onClick={handleSynthesize}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold bg-indigo-600 hover:bg-indigo-500 text-white"
            >
              {synthesizing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Layers className="w-3.5 h-3.5" />
              )}
              Synthesize Selected
            </button>
          </div>
        </div>
      )}

      {/* Resource Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((res) => {
          const isChecked = selectedIds.includes(res.id);
          const isHighlighted = selectedId === res.id;
          const domain = domainOf(res.url);

          return (
            <div
              key={res.id}
              className={`rounded-2xl border p-4 bg-white dark:bg-[#111114] space-y-3 transition-colors ${
                isHighlighted
                  ? 'border-cyan-500/60 ring-2 ring-cyan-500/20'
                  : isChecked
                  ? 'border-indigo-500/50'
                  : 'border-zinc-200 dark:border-white/[0.08]'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <button
                  type="button"
                  onClick={() => toggleSelect(res.id)}
                  className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                    isChecked
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'border-zinc-300 dark:border-zinc-600'
                  }`}
                  title="Select for synthesis"
                >
                  {isChecked && <Check className="w-3 h-3" />}
                </button>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                    <Bookmark className="w-3 h-3 text-cyan-400" />
                    <span className="uppercase font-medium">{res.type}</span>
                    {domain && (
                      <>
                        <span>•</span>
                        <span className="truncate">{domain}</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-sm font-semibold mt-0.5 leading-snug">
                    {res.title}
                  </h3>
                </div>

                <select
                  value={res.status}
                  onChange={(e) =>
                    updateResource(res.id, {
                      status: e.target.value as ResourceStatus,
                    })
                  }
                  className="text-[11px] rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-2 py-1"
                >
                  <option value="inbox">Inbox</option>
                  <option value="reading">Reading</option>
                  <option value="distilled">Distilled</option>
                  <option value="archived">Archived</option>
                </select>
              </div>

              {res.tldr.length > 0 ? (
                <div className="rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-200/70 dark:border-white/[0.06] p-3 space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-500">
                    AI TL;DR
                  </div>
                  <ul className="list-disc ml-4 text-xs text-zinc-700 dark:text-zinc-300 space-y-1">
                    {res.tldr.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                  {res.whyItMatters && (
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 pt-1">
                      <span className="font-medium text-zinc-700 dark:text-zinc-300">
                        Why it matters:{' '}
                      </span>
                      {res.whyItMatters}
                    </p>
                  )}
                </div>
              ) : (
                res.snippet && (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2">
                    {res.snippet}
                  </p>
                )
              )}

              <textarea
                value={res.personalNotes}
                onChange={(e) =>
                  updateResource(res.id, { personalNotes: e.target.value })
                }
                rows={2}
                placeholder="Your takeaway or personal notes..."
                className="w-full rounded-xl border border-zinc-200/80 dark:border-white/[0.06] bg-transparent px-2.5 py-1.5 text-xs focus:outline-none focus:border-indigo-500/40 resize-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap gap-1">
                  {res.tags.slice(0, 4).map((t) => (
                    <span
                      key={t}
                      className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-white/[0.06] text-zinc-600 dark:text-zinc-400"
                    >
                      #{t}
                    </span>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={digestingId === res.id}
                    onClick={() => handleDigest(res)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/20"
                  >
                    {digestingId === res.id ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3" />
                    )}
                    {res.tldr.length > 0 ? 'Refresh Digest' : 'AI Digest'}
                  </button>

                  {res.url && (
                    <a
                      href={res.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-cyan-400 hover:bg-white/5"
                      title="Open URL"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={async () => {
                      await deleteResource(res.id);
                      onNotify('Resource deleted');
                    }}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10"
                    title="Delete resource"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Multi-Resource Synthesis Modal */}
      {synthesisModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSynthesisModal(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#141418] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-white/[0.08]">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-400" />
                <h3 className="text-sm font-semibold">{synthesisModal.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSynthesisModal(null)}
                className="p-1 text-zinc-400 hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              <MarkdownView content={synthesisModal.markdown} />
            </div>
            <div className="flex justify-end gap-2 px-5 py-3 border-t border-zinc-200 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setSynthesisModal(null)}
                className="px-3 py-1.5 rounded-lg text-xs text-zinc-500"
              >
                Close
              </button>
              <button
                type="button"
                onClick={async () => {
                  const created = await createNote({
                    title: synthesisModal.title,
                    content: synthesisModal.markdown,
                    folder: 'Synthesis',
                    tags: ['synthesis', 'research'],
                  });
                  setSynthesisModal(null);
                  setSelectedIds([]);
                  onNotify('Saved synthesis as a Smart Note');
                  onNavigate('notes', created.id);
                }}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white"
              >
                Save as Smart Note
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
