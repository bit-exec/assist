import React from 'react';
import {
  Bookmark,
  Bot,
  CheckSquare,
  Cloud,
  Command,
  FileText,
  Mic,
  Monitor,
  Moon,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sparkles,
  Sun,
  Zap,
} from 'lucide-react';
import { isNativeDesktop } from '../../services/nativeBridge';
import type { AppSettings, NavView } from '../../types/brain';

interface SidebarProps {
  activeView: NavView;
  onNavigate: (view: NavView) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenPalette: () => void;
  onOpenCopilotDrawer: () => void;
  onOpenVoiceHud: () => void;
  onToggleTheme: () => void;
  settings: AppSettings;
  cloudSynced: boolean;
  counts: {
    todayTasks: number;
    notes: number;
    inboxResources: number;
  };
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  onNavigate,
  collapsed,
  onToggleCollapse,
  onOpenPalette,
  onOpenCopilotDrawer,
  onOpenVoiceHud,
  onToggleTheme,
  settings,
  cloudSynced,
  counts,
}) => {
  const aiName = settings.assistantName?.trim() || 'V.Y.O.M.';
  const desktop = isNativeDesktop();

  const navItems: Array<{
    id: NavView;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    {
      id: 'today',
      label: 'Today',
      icon: <Zap className="w-4 h-4" />,
      badge: counts.todayTasks || undefined,
    },
    {
      id: 'notes',
      label: 'Notes',
      icon: <FileText className="w-4 h-4" />,
      badge: counts.notes || undefined,
    },
    {
      id: 'resources',
      label: 'Resources',
      icon: <Bookmark className="w-4 h-4" />,
      badge: counts.inboxResources || undefined,
    },
    {
      id: 'tasks',
      label: 'Tasks',
      icon: <CheckSquare className="w-4 h-4" />,
    },
    {
      id: 'graph',
      label: 'Knowledge Graph',
      icon: <Network className="w-4 h-4" />,
    },
    {
      id: 'copilot',
      label: `Ask ${aiName}`,
      icon: <Bot className="w-4 h-4" />,
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: <Settings className="w-4 h-4" />,
    },
  ];

  const hasGemini = Boolean(settings.geminiApiKey.trim());

  return (
    <aside
      className={`hidden md:flex flex-col shrink-0 border-r border-zinc-200 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-[#0C0C0F] transition-all duration-200 ${
        collapsed ? 'w-[68px]' : 'w-60'
      }`}
    >
      {/* Brand Header */}
      <div className="flex items-center justify-between px-3.5 py-3.5 border-b border-zinc-200/80 dark:border-white/[0.06]">
        {!collapsed && (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-cyan-500 via-indigo-500 to-violet-600 flex items-center justify-center text-white shadow-md shadow-cyan-500/20 shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-semibold text-sm tracking-tight truncate">
                {aiName}
              </div>
              <div className="flex items-center gap-1.5 text-[10px] text-zinc-500 dark:text-zinc-400">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    hasGemini ? 'bg-emerald-400' : 'bg-cyan-400'
                  }`}
                />
                <span className="truncate">
                  {hasGemini ? 'Gemini Active' : 'Local Smart'}
                </span>
              </div>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-white/[0.06] transition-colors"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? (
            <PanelLeftOpen className="w-4 h-4" />
          ) : (
            <PanelLeftClose className="w-4 h-4" />
          )}
        </button>
      </div>

      {/* Quick Command Search */}
      <div className="px-2.5 pt-3 pb-1">
        <button
          type="button"
          onClick={onOpenPalette}
          className={`w-full flex items-center ${
            collapsed ? 'justify-center px-2' : 'justify-between px-3'
          } py-2 rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#141418] text-xs text-zinc-500 dark:text-zinc-400 hover:border-indigo-500/40 transition-colors`}
          title="Search & Commands (Ctrl+K)"
        >
          <span className="inline-flex items-center gap-2">
            <Command className="w-3.5 h-3.5" />
            {!collapsed && <span>Search or jump...</span>}
          </span>
          {!collapsed && (
            <kbd className="px-1.5 py-0.5 text-[10px] rounded bg-zinc-100 dark:bg-white/[0.07] font-mono">
              Ctrl K
            </kbd>
          )}
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-2.5 py-2 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center ${
                collapsed ? 'justify-center px-2' : 'justify-between px-3'
              } py-2 rounded-xl text-[13px] font-medium transition-colors ${
                active
                  ? 'bg-indigo-600/12 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300 border border-indigo-500/20'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-white/[0.05] hover:text-zinc-900 dark:hover:text-zinc-100 border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                {item.icon}
                {!collapsed && <span className="truncate">{item.label}</span>}
              </span>
              {!collapsed && item.badge !== undefined && (
                <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-zinc-200/80 dark:bg-white/[0.08] text-zinc-700 dark:text-zinc-300">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Controls */}
      <div className="p-2.5 border-t border-zinc-200/80 dark:border-white/[0.06] space-y-1.5">
        {!collapsed && (
          <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-zinc-100/80 dark:bg-white/[0.03] text-[10px] text-zinc-500 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1">
              <Monitor className="w-3 h-3 text-cyan-400" />
              {desktop ? 'Desktop App' : 'App Mode'}
            </span>
            <span className="inline-flex items-center gap-1">
              <Cloud
                className={`w-3 h-3 ${
                  cloudSynced ? 'text-emerald-400' : 'text-zinc-400'
                }`}
              />
              {cloudSynced ? 'Synced' : 'Local'}
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={onOpenVoiceHud}
          className={`w-full flex items-center ${
            collapsed ? 'justify-center px-2' : 'gap-2 px-3'
          } py-2 rounded-xl text-xs font-medium bg-cyan-500/12 border border-cyan-500/30 text-cyan-600 dark:text-cyan-300 hover:bg-cyan-500/20 transition-all`}
          title="Open Voice HUD"
        >
          <Mic className="w-3.5 h-3.5 shrink-0" />
          {!collapsed && <span>Voice HUD</span>}
        </button>

        <button
          type="button"
          onClick={onOpenCopilotDrawer}
          className={`w-full flex items-center ${
            collapsed ? 'justify-center px-2' : 'gap-2 px-3'
          } py-2 rounded-xl text-xs font-medium bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white shadow-sm transition-all`}
          title={`Quick Ask ${aiName}`}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          {!collapsed && <span>Quick Ask {aiName}</span>}
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className={`w-full flex items-center ${
            collapsed ? 'justify-center px-2' : 'gap-2.5 px-3'
          } py-2 rounded-xl text-xs text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-white/[0.05] transition-colors`}
          title="Toggle Dark / Light Theme"
        >
          {settings.theme === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5" />
              {!collapsed && <span>Light Mode</span>}
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5" />
              {!collapsed && <span>Dark Mode</span>}
            </>
          )}
        </button>
      </div>
    </aside>
  );
};
