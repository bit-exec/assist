import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { X } from 'lucide-react';
import {
  createId,
  createNote,
  createResource,
  db,
  DEFAULT_SETTINGS,
  getSettings,
  saveSettings,
  todayIsoDate,
} from './db/database';
import { seedDatabaseIfEmpty } from './db/seed';
import {
  getCloudSession,
  subscribeToRealtime,
  syncNow,
} from './services/cloudSync';
import {
  sendNativeNotification,
  syncWindowIdentity,
} from './services/nativeBridge';
import type { AppSettings, NavView, ToastItem } from './types/brain';
import { Sidebar } from './components/layout/Sidebar';
import { MobileNav } from './components/layout/MobileNav';
import { CommandPalette } from './components/layout/CommandPalette';
import { ToastContainer } from './components/shared/Toast';
import { CopilotDrawer } from './components/shared/CopilotDrawer';
import { BrainDumpBox } from './components/shared/BrainDumpBox';
import { VoiceHudModal } from './components/shared/VoiceHudModal';
import { TodayView } from './components/views/TodayView';
import { NotesView } from './components/views/NotesView';
import { ResourcesView } from './components/views/ResourcesView';
import { TasksView } from './components/views/TasksView';
import { GraphView } from './components/views/GraphView';
import { CopilotView } from './components/views/CopilotView';
import {
  type BeforeInstallPromptEvent,
  SettingsView,
} from './components/views/SettingsView';

export default function App() {
  const [ready, setReady] = useState(false);
  const [activeView, setActiveView] = useState<NavView>('today');
  const [selectedItemId, setSelectedItemId] = useState<string | undefined>(
    undefined
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [copilotDrawerOpen, setCopilotDrawerOpen] = useState(false);
  const [voiceHudOpen, setVoiceHudOpen] = useState(false);
  const [mobileDumpOpen, setMobileDumpOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [installPromptEvent, setInstallPromptEvent] =
    useState<BeforeInstallPromptEvent | null>(null);

  const notes = useLiveQuery(() => db.notes.toArray(), [], []);
  const resources = useLiveQuery(() => db.resources.toArray(), [], []);
  const tasks = useLiveQuery(() => db.tasks.toArray(), [], []);
  const chatMessages = useLiveQuery(
    () => db.chatMessages.orderBy('createdAt').toArray(),
    [],
    []
  );

  const notify = useCallback(
    (
      message: string,
      options?: {
        tone?: ToastItem['tone'];
        undoLabel?: string;
        onUndo?: () => Promise<void>;
      }
    ) => {
      const id = createId();
      setToasts((prev) => [
        ...prev,
        {
          id,
          message,
          tone: options?.tone ?? 'success',
          undoLabel: options?.undoLabel,
          onUndo: options?.onUndo,
        },
      ]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5500);
    },
    []
  );

  const applyTheme = useCallback((theme: 'dark' | 'light') => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', '#09090B');
    } else {
      root.classList.remove('dark');
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', '#FAFAFA');
    }
    try {
      localStorage.setItem('cortex_theme', theme);
    } catch {
      // ignore
    }
  }, []);

  // Bootstrap DB & native window identity
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await seedDatabaseIfEmpty(false);
      const loaded = await getSettings();
      if (!cancelled) {
        setSettings(loaded);
        applyTheme(loaded.theme);
        syncWindowIdentity(loaded.assistantName);
      }

      const params = new URLSearchParams(window.location.search);
      const sharedUrl = params.get('url');
      const sharedText = params.get('text');
      const sharedTitle = params.get('title');
      if (params.get('share') === '1' && (sharedUrl || sharedText || sharedTitle)) {
        await createResource({
          title: sharedTitle || sharedUrl || 'Shared Link',
          url: sharedUrl || undefined,
          snippet: sharedText || undefined,
          status: 'inbox',
          tags: ['shared'],
        });
        window.history.replaceState({}, '', '/');
        if (!cancelled) notify('Saved shared item to Resources Inbox');
      }

      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [applyTheme, notify]);

  // Listen to Electron global summon hotkey (Ctrl+Shift+Space) & tray actions
  useEffect(() => {
    if (!window.nativeBridge?.onGlobalSummon) return;
    return window.nativeBridge.onGlobalSummon(({ mode }) => {
      if (mode === 'voice') {
        setVoiceHudOpen(true);
      } else if (mode === 'dump') {
        setMobileDumpOpen(true);
      }
    });
  }, []);

  // Periodic OS reminder check for due/overdue tasks
  useEffect(() => {
    if (!ready || !settings.desktopReminders) return;
    const checkReminders = () => {
      const today = todayIsoDate();
      const dueCount = tasks.filter(
        (t) => t.status !== 'done' && t.dueDate && t.dueDate <= today
      ).length;
      if (dueCount === 0) return;
      const key = `vyom_notified_${today}`;
      try {
        if (localStorage.getItem(key)) return;
        localStorage.setItem(key, '1');
      } catch {
        return;
      }
      sendNativeNotification(
        settings.assistantName || 'V.Y.O.M.',
        `You have ${dueCount} task(s) due today. Press Ctrl+Shift+Space anytime to capture or review.`
      );
    };
    const timer = window.setTimeout(checkReminders, 4000);
    const interval = window.setInterval(checkReminders, 30 * 60 * 1000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [ready, settings.desktopReminders, settings.assistantName, tasks]);

  // Real-time Supabase cloud sync if configured & signed in
  useEffect(() => {
    if (!ready || !settings.supabaseUrl || !settings.supabaseAnonKey) {
      setCloudSynced(false);
      return;
    }
    let unsub = () => {};
    let cancelled = false;

    (async () => {
      const session = await getCloudSession(
        settings.supabaseUrl,
        settings.supabaseAnonKey
      );
      if (!session || cancelled) {
        setCloudSynced(false);
        return;
      }
      try {
        await syncNow(settings);
        if (!cancelled) setCloudSynced(true);
      } catch {
        if (!cancelled) setCloudSynced(false);
      }
      if (!cancelled) {
        unsub = subscribeToRealtime(settings, () => {
          syncNow(settings).catch(() => undefined);
        });
      }
    })();

    return () => {
      cancelled = true;
      unsub();
    };
  }, [ready, settings.supabaseUrl, settings.supabaseAnonKey]);

  // Listen for PWA install prompt
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPromptEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Global keyboard shortcuts (Ctrl+K / Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
        setCopilotDrawerOpen(false);
        setMobileDumpOpen(false);
        setVoiceHudOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSaveSettings = useCallback(
    async (next: AppSettings) => {
      setSettings(next);
      applyTheme(next.theme);
      syncWindowIdentity(next.assistantName);
      await saveSettings(next);
    },
    [applyTheme]
  );

  const handleToggleTheme = useCallback(() => {
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    handleSaveSettings({ ...settings, theme: nextTheme });
  }, [settings, handleSaveSettings]);

  const navigateTo = useCallback((view: NavView, itemId?: string) => {
    setActiveView(view);
    setSelectedItemId(itemId);
  }, []);

  const handleNewNote = useCallback(async () => {
    const created = await createNote({
      title: 'Untitled Note',
      content: '# Untitled Note\n\n',
      folder: 'Inbox',
      tags: [],
    });
    navigateTo('notes', created.id);
  }, [navigateTo]);

  const counts = useMemo(() => {
    const today = todayIsoDate();
    return {
      todayTasks: tasks.filter(
        (t) => t.status !== 'done' && t.dueDate && t.dueDate <= today
      ).length,
      notes: notes.length,
      inboxResources: resources.filter((r) => r.status === 'inbox').length,
    };
  }, [tasks, notes, resources]);

  if (!ready) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#09090B] text-zinc-300 text-sm">
        Initializing V.Y.O.M. Systems...
      </div>
    );
  }

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col md:flex-row bg-[#FAFAFA] text-zinc-900 dark:bg-[#09090B] dark:text-zinc-100">
      <Sidebar
        activeView={activeView}
        onNavigate={(view) => navigateTo(view)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        onOpenPalette={() => setPaletteOpen(true)}
        onOpenCopilotDrawer={() => setCopilotDrawerOpen(true)}
        onOpenVoiceHud={() => setVoiceHudOpen(true)}
        onToggleTheme={handleToggleTheme}
        settings={settings}
        cloudSynced={cloudSynced}
        counts={counts}
      />

      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
        <MobileNav
          assistantName={settings.assistantName}
          activeView={activeView}
          onNavigate={(view) => navigateTo(view)}
          onOpenBrainDump={() => setMobileDumpOpen(true)}
          onOpenPalette={() => setPaletteOpen(true)}
          onOpenVoiceHud={() => setVoiceHudOpen(true)}
        />

        <main className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
          {activeView === 'today' && (
            <TodayView
              notes={notes}
              resources={resources}
              tasks={tasks}
              settings={settings}
              onNavigate={navigateTo}
              onOpenVoiceHud={() => setVoiceHudOpen(true)}
              onNotify={notify}
            />
          )}

          {activeView === 'notes' && (
            <NotesView
              notes={notes}
              resources={resources}
              tasks={tasks}
              settings={settings}
              selectedId={selectedItemId}
              onSelectId={setSelectedItemId}
              onNavigate={navigateTo}
              onNotify={(msg) => notify(msg)}
            />
          )}

          {activeView === 'resources' && (
            <ResourcesView
              resources={resources}
              settings={settings}
              selectedId={selectedItemId}
              onNavigate={navigateTo}
              onNotify={(msg) => notify(msg)}
            />
          )}

          {activeView === 'tasks' && (
            <TasksView
              tasks={tasks}
              notes={notes}
              resources={resources}
              settings={settings}
              selectedId={selectedItemId}
              onNavigate={navigateTo}
              onNotify={(msg) => notify(msg)}
            />
          )}

          {activeView === 'graph' && (
            <GraphView
              notes={notes}
              resources={resources}
              tasks={tasks}
              onNavigate={navigateTo}
            />
          )}

          {activeView === 'copilot' && (
            <CopilotView
              messages={chatMessages}
              notes={notes}
              resources={resources}
              tasks={tasks}
              settings={settings}
              onNavigate={navigateTo}
              onOpenVoiceHud={() => setVoiceHudOpen(true)}
              onNotify={(msg) => notify(msg)}
            />
          )}

          {activeView === 'settings' && (
            <SettingsView
              settings={settings}
              onSaveSettings={handleSaveSettings}
              onNotify={(msg) => notify(msg)}
              installPromptEvent={installPromptEvent}
              onClearInstallPrompt={() => setInstallPromptEvent(null)}
            />
          )}
        </main>
      </div>

      {/* Global Overlays */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        assistantName={settings.assistantName}
        notes={notes}
        resources={resources}
        tasks={tasks}
        theme={settings.theme}
        onNavigate={navigateTo}
        onNewNote={handleNewNote}
        onOpenBrainDump={() => setMobileDumpOpen(true)}
        onOpenVoiceHud={() => setVoiceHudOpen(true)}
        onToggleTheme={handleToggleTheme}
      />

      <CopilotDrawer
        open={copilotDrawerOpen}
        onClose={() => setCopilotDrawerOpen(false)}
        onOpenVoiceHud={() => setVoiceHudOpen(true)}
        messages={chatMessages}
        notes={notes}
        resources={resources}
        tasks={tasks}
        settings={settings}
        onNavigate={navigateTo}
        onNotify={(msg) => notify(msg)}
      />

      <VoiceHudModal
        open={voiceHudOpen}
        onClose={() => setVoiceHudOpen(false)}
        messages={chatMessages}
        notes={notes}
        resources={resources}
        tasks={tasks}
        settings={settings}
        onNavigate={navigateTo}
        onNotify={(msg) => notify(msg)}
      />

      {mobileDumpOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setMobileDumpOpen(false)}
        >
          <div
            className="w-full max-w-2xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setMobileDumpOpen(false)}
              className="absolute -top-3 -right-2 z-10 p-1.5 rounded-full bg-zinc-900 text-zinc-200 border border-white/15 shadow-lg"
              aria-label="Close Brain Dump"
            >
              <X className="w-4 h-4" />
            </button>
            <BrainDumpBox
              notes={notes}
              resources={resources}
              tasks={tasks}
              settings={settings}
              compact
              onSaved={(summary, undo) => {
                setMobileDumpOpen(false);
                notify(summary, { undoLabel: 'Undo', onUndo: undo });
              }}
            />
          </div>
        </div>
      )}

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) =>
          setToasts((prev) => prev.filter((t) => t.id !== id))
        }
      />
    </div>
  );
}
