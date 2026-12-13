import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  CheckSquare,
  FileText,
  Hash,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { extractWikilinks } from '../../services/localIntelligence';
import type { NavView, Note, Resource, TaskItem } from '../../types/brain';

interface GraphViewProps {
  notes: Note[];
  resources: Resource[];
  tasks: TaskItem[];
  onNavigate: (view: NavView, itemId?: string) => void;
}

type NodeKind = 'note' | 'resource' | 'task' | 'tag';

interface GraphNode {
  id: string;
  rawId: string;
  kind: NodeKind;
  label: string;
  subtitle: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

interface GraphEdge {
  source: string;
  target: string;
}

const COLORS: Record<NodeKind, string> = {
  note: '#818CF8',
  resource: '#22D3EE',
  task: '#34D399',
  tag: '#A1A1AA',
};

export const GraphView: React.FC<GraphViewProps> = ({
  notes,
  resources,
  tasks,
  onNavigate,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showNotes, setShowNotes] = useState(true);
  const [showResources, setShowResources] = useState(true);
  const [showTasks, setShowTasks] = useState(true);
  const [showTags, setShowTags] = useState(true);
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [zoom, setZoom] = useState(1);

  const cameraRef = useRef({ x: 0, y: 0, zoom: 1 });
  const nodesRef = useRef<GraphNode[]>([]);
  const edgesRef = useRef<GraphEdge[]>([]);
  const draggingNodeRef = useRef<GraphNode | null>(null);
  const panningRef = useRef<{ startX: number; startY: number; camX: number; camY: number } | null>(null);
  const hoveredIdRef = useRef<string | null>(null);

  useEffect(() => {
    cameraRef.current.zoom = zoom;
  }, [zoom]);

  // Build graph data when items or filters change
  const graphData = useMemo(() => {
    const nodes: GraphNode[] = [];
    const edges: GraphEdge[] = [];
    const tagSet = new Set<string>();
    const nodeMap = new Map<string, GraphNode>();

    const place = (idx: number, total: number, ring = 140) => {
      const angle = (idx / Math.max(total, 1)) * Math.PI * 2;
      return {
        x: Math.cos(angle) * ring + (Math.random() - 0.5) * 30,
        y: Math.sin(angle) * ring + (Math.random() - 0.5) * 30,
      };
    };

    if (showNotes) {
      notes.forEach((n, idx) => {
        const pos = place(idx, notes.length, 130);
        const node: GraphNode = {
          id: `note:${n.id}`,
          rawId: n.id,
          kind: 'note',
          label: n.title,
          subtitle: `Note • ${n.folder}`,
          ...pos,
          vx: 0,
          vy: 0,
          radius: n.pinned ? 11 : 9,
        };
        nodes.push(node);
        nodeMap.set(node.id, node);
        if (showTags) n.tags.forEach((t) => tagSet.add(t));
      });
    }

    if (showResources) {
      resources.forEach((r, idx) => {
        const pos = place(idx, resources.length, 210);
        const node: GraphNode = {
          id: `resource:${r.id}`,
          rawId: r.id,
          kind: 'resource',
          label: r.title,
          subtitle: `Resource • ${r.type} (${r.status})`,
          ...pos,
          vx: 0,
          vy: 0,
          radius: 8,
        };
        nodes.push(node);
        nodeMap.set(node.id, node);
        if (showTags) r.tags.forEach((t) => tagSet.add(t));
      });
    }

    if (showTasks) {
      tasks
        .filter((t) => t.status !== 'done')
        .forEach((t, idx) => {
          const pos = place(idx, tasks.length, 260);
          const node: GraphNode = {
            id: `task:${t.id}`,
            rawId: t.id,
            kind: 'task',
            label: t.title,
            subtitle: `Task • ${t.priority}${t.dueDate ? ` • ${t.dueDate}` : ''}`,
            ...pos,
            vx: 0,
            vy: 0,
            radius: 7.5,
          };
          nodes.push(node);
          nodeMap.set(node.id, node);
          if (showTags) t.tags.forEach((tg) => tagSet.add(tg));
        });
    }

    if (showTags) {
      const tagsArr = Array.from(tagSet);
      tagsArr.forEach((tag, idx) => {
        const pos = place(idx, tagsArr.length, 95);
        const node: GraphNode = {
          id: `tag:${tag}`,
          rawId: tag,
          kind: 'tag',
          label: `#${tag}`,
          subtitle: 'Topic Tag',
          ...pos,
          vx: 0,
          vy: 0,
          radius: 5.5,
        };
        nodes.push(node);
        nodeMap.set(node.id, node);
      });
    }

    // Wikilink edges between notes
    if (showNotes) {
      for (const n of notes) {
        const links = extractWikilinks(n.content);
        for (const targetTitle of links) {
          const target = notes.find(
            (x) => x.title.toLowerCase() === targetTitle.toLowerCase()
          );
          if (target && target.id !== n.id) {
            edges.push({ source: `note:${n.id}`, target: `note:${target.id}` });
          }
        }
      }
    }

    // Task explicit links
    if (showTasks) {
      for (const t of tasks) {
        if (!nodeMap.has(`task:${t.id}`)) continue;
        for (const nid of t.linkedNoteIds) {
          if (nodeMap.has(`note:${nid}`)) {
            edges.push({ source: `task:${t.id}`, target: `note:${nid}` });
          }
        }
        for (const rid of t.linkedResourceIds) {
          if (nodeMap.has(`resource:${rid}`)) {
            edges.push({ source: `task:${t.id}`, target: `resource:${rid}` });
          }
        }
      }
    }

    // Tag edges
    if (showTags) {
      if (showNotes) {
        for (const n of notes) {
          for (const tg of n.tags) {
            edges.push({ source: `note:${n.id}`, target: `tag:${tg}` });
          }
        }
      }
      if (showResources) {
        for (const r of resources) {
          for (const tg of r.tags) {
            edges.push({ source: `resource:${r.id}`, target: `tag:${tg}` });
          }
        }
      }
      if (showTasks) {
        for (const t of tasks) {
          if (!nodeMap.has(`task:${t.id}`)) continue;
          for (const tg of t.tags) {
            edges.push({ source: `task:${t.id}`, target: `tag:${tg}` });
          }
        }
      }
    }

    return { nodes, edges };
  }, [notes, resources, tasks, showNotes, showResources, showTasks, showTags]);

  useEffect(() => {
    nodesRef.current = graphData.nodes.map((n) => ({ ...n }));
    edgesRef.current = graphData.edges;
  }, [graphData]);

  // Physics + Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = parent.clientWidth * dpr;
      canvas.height = parent.clientHeight * dpr;
      canvas.style.width = `${parent.clientWidth}px`;
      canvas.style.height = `${parent.clientHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const step = () => {
      const nodes = nodesRef.current;
      const edges = edgesRef.current;
      const nodeById = new Map(nodes.map((n) => [n.id, n]));

      // Force simulation
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        // Gentle center gravity
        a.vx -= a.x * 0.0022;
        a.vy -= a.y * 0.0022;

        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = b.x - a.x || 0.01;
          const dy = b.y - a.y || 0.01;
          const distSq = dx * dx + dy * dy + 25;
          const repulse = 1150 / distSq;
          const fx = (dx / Math.sqrt(distSq)) * repulse;
          const fy = (dy / Math.sqrt(distSq)) * repulse;
          a.vx -= fx;
          a.vy -= fy;
          b.vx += fx;
          b.vy += fy;
        }
      }

      for (const e of edges) {
        const a = nodeById.get(e.source);
        const b = nodeById.get(e.target);
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const desired = a.kind === 'tag' || b.kind === 'tag' ? 75 : 115;
        const pull = (dist - desired) * 0.016;
        const fx = (dx / dist) * pull;
        const fy = (dy / dist) * pull;
        a.vx += fx;
        a.vy += fy;
        b.vx -= fx;
        b.vy -= fy;
      }

      for (const n of nodes) {
        if (draggingNodeRef.current?.id === n.id) continue;
        n.vx *= 0.84;
        n.vy *= 0.84;
        n.x += n.vx;
        n.y += n.vy;
      }

      // Draw
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const isDark = document.documentElement.classList.contains('dark');
      ctx.clearRect(0, 0, width, height);

      ctx.save();
      ctx.translate(
        width / 2 + cameraRef.current.x,
        height / 2 + cameraRef.current.y
      );
      ctx.scale(cameraRef.current.zoom, cameraRef.current.zoom);

      const hoveredId = hoveredIdRef.current;

      // Edges
      for (const e of edges) {
        const a = nodeById.get(e.source);
        const b = nodeById.get(e.target);
        if (!a || !b) continue;
        const highlighted =
          hoveredId && (hoveredId === a.id || hoveredId === b.id);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = highlighted
          ? 'rgba(129, 140, 248, 0.85)'
          : isDark
          ? 'rgba(255, 255, 255, 0.1)'
          : 'rgba(24, 24, 27, 0.12)';
        ctx.lineWidth = highlighted ? 1.8 : 1;
        ctx.stroke();
      }

      // Nodes + Labels
      for (const n of nodes) {
        const isHovered = hoveredId === n.id;
        const color = COLORS[n.kind];

        ctx.beginPath();
        ctx.arc(n.x, n.y, isHovered ? n.radius + 2.5 : n.radius, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();

        if (isHovered || selectedNode?.id === n.id) {
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.radius + 5, 0, Math.PI * 2);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        ctx.font = `${n.kind === 'tag' ? '10px' : '11px'} Inter, sans-serif`;
        ctx.fillStyle = isDark ? 'rgba(244,244,245,0.85)' : 'rgba(24,24,27,0.85)';
        ctx.textAlign = 'center';
        const short =
          n.label.length > 22 ? `${n.label.slice(0, 21)}…` : n.label;
        ctx.fillText(short, n.x, n.y + n.radius + 13);
      }

      ctx.restore();
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [selectedNode]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const x =
      (clientX - rect.left - rect.width / 2 - cameraRef.current.x) /
      cameraRef.current.zoom;
    const y =
      (clientY - rect.top - rect.height / 2 - cameraRef.current.y) /
      cameraRef.current.zoom;
    return { x, y };
  };

  const findNodeAt = (wx: number, wy: number) => {
    for (let i = nodesRef.current.length - 1; i >= 0; i--) {
      const n = nodesRef.current[i];
      const dx = wx - n.x;
      const dy = wy - n.y;
      if (dx * dx + dy * dy <= (n.radius + 7) * (n.radius + 7)) {
        return n;
      }
    }
    return null;
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-zinc-50 dark:bg-[#09090B] pb-16 md:pb-0">
      {/* Top Floating Controls */}
      <div className="absolute top-3 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 px-3 py-2 rounded-2xl border border-zinc-200 dark:border-white/10 bg-white/90 dark:bg-[#111114]/90 backdrop-blur-md shadow-sm text-xs">
          <span className="font-semibold mr-1">Knowledge Graph</span>
          {[
            { label: 'Notes', active: showNotes, set: setShowNotes, color: 'bg-indigo-400', icon: <FileText className="w-3 h-3" /> },
            { label: 'Resources', active: showResources, set: setShowResources, color: 'bg-cyan-400', icon: <Bookmark className="w-3 h-3" /> },
            { label: 'Tasks', active: showTasks, set: setShowTasks, color: 'bg-emerald-400', icon: <CheckSquare className="w-3 h-3" /> },
            { label: 'Tags', active: showTags, set: setShowTags, color: 'bg-zinc-400', icon: <Hash className="w-3 h-3" /> },
          ].map((f) => (
            <button
              key={f.label}
              type="button"
              onClick={() => f.set(!f.active)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors ${
                f.active
                  ? 'border-white/15 bg-zinc-900/5 dark:bg-white/10 font-medium'
                  : 'border-transparent opacity-45'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${f.color}`} />
              {f.label}
            </button>
          ))}
        </div>

        <div className="pointer-events-auto flex items-center gap-1 px-2 py-1.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white/90 dark:bg-[#111114]/90 backdrop-blur-md">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.15).toFixed(2))))}
            className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/5"
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-mono w-10 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
            className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/5"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              cameraRef.current = { x: 0, y: 0, zoom: 1 };
              setZoom(1);
            }}
            className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/5"
            title="Reset camera"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive Canvas */}
      <canvas
        ref={canvasRef}
        className="w-full h-full cursor-grab active:cursor-grabbing block"
        onMouseDown={(e) => {
          const { x, y } = screenToWorld(e.clientX, e.clientY);
          const hit = findNodeAt(x, y);
          if (hit) {
            draggingNodeRef.current = hit;
            setSelectedNode(hit);
          } else {
            panningRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              camX: cameraRef.current.x,
              camY: cameraRef.current.y,
            };
          }
        }}
        onMouseMove={(e) => {
          if (draggingNodeRef.current) {
            const { x, y } = screenToWorld(e.clientX, e.clientY);
            draggingNodeRef.current.x = x;
            draggingNodeRef.current.y = y;
            draggingNodeRef.current.vx = 0;
            draggingNodeRef.current.vy = 0;
            return;
          }
          if (panningRef.current) {
            cameraRef.current.x =
              panningRef.current.camX + (e.clientX - panningRef.current.startX);
            cameraRef.current.y =
              panningRef.current.camY + (e.clientY - panningRef.current.startY);
            return;
          }
          const { x, y } = screenToWorld(e.clientX, e.clientY);
          const hit = findNodeAt(x, y);
          hoveredIdRef.current = hit?.id ?? null;
        }}
        onMouseUp={() => {
          draggingNodeRef.current = null;
          panningRef.current = null;
        }}
        onWheel={(e) => {
          e.preventDefault();
          const delta = e.deltaY > 0 ? -0.1 : 0.1;
          setZoom((z) =>
            Math.min(2.2, Math.max(0.45, Number((z + delta).toFixed(2))))
          );
        }}
      />

      {/* Selected Node Inspector */}
      {selectedNode && (
        <div className="absolute bottom-20 md:bottom-5 left-4 z-10 w-72 rounded-2xl border border-zinc-200 dark:border-white/10 bg-white/95 dark:bg-[#141418]/95 backdrop-blur-md p-3.5 shadow-xl space-y-2">
          <div className="flex items-center justify-between text-[11px] text-zinc-500">
            <span className="uppercase font-semibold">{selectedNode.kind}</span>
            <button
              type="button"
              onClick={() => setSelectedNode(null)}
              className="hover:text-zinc-900 dark:hover:text-zinc-100"
            >
              Close
            </button>
          </div>
          <div className="text-sm font-semibold leading-snug">
            {selectedNode.label}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            {selectedNode.subtitle}
          </div>
          {selectedNode.kind !== 'tag' && (
            <button
              type="button"
              onClick={() => {
                const targetView: NavView =
                  selectedNode.kind === 'note'
                    ? 'notes'
                    : selectedNode.kind === 'resource'
                    ? 'resources'
                    : 'tasks';
                onNavigate(targetView, selectedNode.rawId);
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white"
            >
              Open Item
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
