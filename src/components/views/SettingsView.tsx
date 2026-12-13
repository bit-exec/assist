import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Bot,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  Moon,
  RefreshCw,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  clearAllData,
  exportAllDataJson,
  exportNotesAsMarkdown,
  importAllDataJson,
} from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seed';
import {
  getCloudSession,
  signInWithEmail,
  signOutCloud,
  signUpWithEmail,
  SUPABASE_SCHEMA_SQL,
  syncNow,
} from '../../services/cloudSync';
import { testGeminiConnection } from '../../services/gemini';
import {
  isNativeDesktop,
  sendNativeNotification,
} from '../../services/nativeBridge';
import type { AppSettings, GeminiModel } from '../../types/brain';

interface SettingsViewProps {
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onNotify: (msg: string) => void;
  installPromptEvent: BeforeInstallPromptEvent | null;
  onClearInstallPrompt: () => void;
}

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const NAME_PRESETS = ['V.Y.O.M.', 'S.A.R.A.T.H.I.', 'S.O.L.I.S.', 'H.A.R.V.I.S.'];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onSaveSettings,
  onNotify,
  installPromptEvent,
  onClearInstallPrompt,
}) => {
  // Identity & Voice
  const [assistantName, setAssistantName] = useState(
    settings.assistantName || 'V.Y.O.M.'
  );
  const [voiceAutoSpeak, setVoiceAutoSpeak] = useState(settings.voiceAutoSpeak);
  const [desktopReminders, setDesktopReminders] = useState(
    settings.desktopReminders
  );

  // Gemini AI
  const [apiKey, setApiKey] = useState(settings.geminiApiKey);
  const [showKey, setShowKey] = useState(false);
  const [model, setModel] = useState<GeminiModel>(settings.geminiModel);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  // Personal Memory
  const [name, setName] = useState(settings.memory.name);
  const [role, setRole] = useState(settings.memory.role);
  const [goalsText, setGoalsText] = useState(
    settings.memory.activeGoals.join('\n')
  );
  const [preferences, setPreferences] = useState(settings.memory.preferences);

  // Supabase Cloud Sync
  const [supabaseUrl, setSupabaseUrl] = useState(settings.supabaseUrl || '');
  const [supabaseAnonKey, setSupabaseAnonKey] = useState(
    settings.supabaseAnonKey || ''
  );
  const [syncEmail, setSyncEmail] = useState('');
  const [syncPassword, setSyncPassword] = useState('');
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (settings.supabaseUrl && settings.supabaseAnonKey) {
      getCloudSession(settings.supabaseUrl, settings.supabaseAnonKey).then(
        (session) => {
          setSessionEmail(session?.user?.email ?? null);
        }
      );
    }
  }, [settings.supabaseUrl, settings.supabaseAnonKey]);

  const handleSaveIdentity = async () => {
    await onSaveSettings({
      ...settings,
      assistantName: assistantName.trim() || 'V.Y.O.M.',
      voiceAutoSpeak,
      desktopReminders,
    });
    onNotify(`Updated assistant identity to ${assistantName.trim() || 'V.Y.O.M.'}`);
  };

  const handleSaveAi = async () => {
    await onSaveSettings({
      ...settings,
      geminiApiKey: apiKey.trim(),
      geminiModel: model,
    });
    onNotify('Saved Gemini AI settings');
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testGeminiConnection(apiKey, model);
      setTestResult(res);
    } finally {
      setTesting(false);
    }
  };

  const handleSaveMemory = async () => {
    await onSaveSettings({
      ...settings,
      memory: {
        name: name.trim() || 'Explorer',
        role: role.trim() || 'Lifelong Learner',
        activeGoals: goalsText
          .split('\n')
          .map((g) => g.trim())
          .filter(Boolean),
        preferences: preferences.trim(),
        updatedAt: Date.now(),
      },
    });
    onNotify('Updated personal memory context');
  };

  const handleSaveSupabaseCreds = async () => {
    await onSaveSettings({
      ...settings,
      supabaseUrl: supabaseUrl.trim(),
      supabaseAnonKey: supabaseAnonKey.trim(),
    });
    onNotify('Saved Supabase sync credentials');
  };

  const handleSyncAuth = async (mode: 'signin' | 'signup') => {
    setSyncBusy(true);
    setSyncMessage(null);
    try {
      await onSaveSettings({
        ...settings,
        supabaseUrl: supabaseUrl.trim(),
        supabaseAnonKey: supabaseAnonKey.trim(),
      });
      const res =
        mode === 'signin'
          ? await signInWithEmail(
              supabaseUrl,
              supabaseAnonKey,
              syncEmail,
              syncPassword
            )
          : await signUpWithEmail(
              supabaseUrl,
              supabaseAnonKey,
              syncEmail,
              syncPassword
            );
      setSyncMessage(res.message);
      if (res.session) {
        setSessionEmail(res.session.user.email ?? syncEmail);
        const synced = await syncNow({
          ...settings,
          supabaseUrl: supabaseUrl.trim(),
          supabaseAnonKey: supabaseAnonKey.trim(),
        });
        onNotify(
          `Synced! Pushed ${synced.pushed}, pulled ${synced.pulled} items.`
        );
      }
    } catch (err) {
      setSyncMessage(err instanceof Error ? err.message : 'Auth failed');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleManualSync = async () => {
    setSyncBusy(true);
    setSyncMessage(null);
    try {
      const res = await syncNow({
        ...settings,
        supabaseUrl: supabaseUrl.trim(),
        supabaseAnonKey: supabaseAnonKey.trim(),
      });
      setSyncMessage(
        `Synced cleanly: ${res.pushed} pushed, ${res.pulled} pulled.`
      );
      onNotify('Cloud sync complete');
    } catch (err) {
      setSyncMessage(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncBusy(false);
    }
  };

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-3xl mx-auto px-4 md:px-8 py-6 pb-24 md:pb-10 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Settings, Identity &amp; Sync
        </h1>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
          Customize your personal AI name &amp; voice, connect Google Gemini, enable real-time Phone ↔ Laptop cloud sync, and manage backups.
        </p>
      </div>

      {/* AI Identity & Native Superpowers */}
      <section className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#111114] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-cyan-400" />
          <h2 className="text-sm font-semibold">AI Identity, Voice &amp; OS Alerts</h2>
        </div>

        <div className="space-y-2">
          <label className="block text-xs text-zinc-500">
            Personal Assistant Name (updates window title, tray, Voice HUD &amp; persona)
          </label>
          <input
            value={assistantName}
            onChange={(e) => setAssistantName(e.target.value)}
            placeholder="V.Y.O.M."
            className="w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-sm font-semibold"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-zinc-500">Unique presets:</span>
            {NAME_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setAssistantName(preset)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                  assistantName === preset
                    ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-400'
                    : 'border-zinc-200 dark:border-white/10 text-zinc-500 hover:text-zinc-200'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="flex items-center justify-between p-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#09090B] cursor-pointer">
            <span>Voice HUD Auto-Speak Replies</span>
            <input
              type="checkbox"
              checked={voiceAutoSpeak}
              onChange={(e) => setVoiceAutoSpeak(e.target.checked)}
              className="accent-cyan-500"
            />
          </label>
          <label className="flex items-center justify-between p-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#09090B] cursor-pointer">
            <span>OS Task &amp; Briefing Notifications</span>
            <input
              type="checkbox"
              checked={desktopReminders}
              onChange={(e) => setDesktopReminders(e.target.checked)}
              className="accent-cyan-500"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleSaveIdentity}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white"
          >
            Save Identity &amp; Voice
          </button>
          <button
            type="button"
            onClick={async () => {
              const ok = await sendNativeNotification(
                assistantName.trim() || 'V.Y.O.M.',
                'All systems online. Your tasks and notes are synced locally.'
              );
              onNotify(
                ok
                  ? 'Sent native OS notification'
                  : 'Notification permission not granted'
              );
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5"
          >
            <Bell className="w-3.5 h-3.5" /> Test OS Notification
          </button>
        </div>
      </section>

      {/* Gemini API Config */}
      <section className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#111114] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-400" />
            <h2 className="text-sm font-semibold">Google Gemini API (BYOK)</h2>
          </div>
          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-indigo-500 hover:underline"
          >
            Get Gemini API Key <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Powers deep reasoning, live webpage digests, and Vision screenshot/whiteboard capture. Leave blank to run in offline Local Smart Mode.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="md:col-span-2 relative">
            <input
              type={showKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="AIza..."
              className="w-full pr-10 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200"
              aria-label="Toggle API key visibility"
            >
              {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <select
            value={model}
            onChange={(e) => setModel(e.target.value as GeminiModel)}
            className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-sm"
          >
            <option value="gemini-2.5-flash">gemini-2.5-flash (Fast)</option>
            <option value="gemini-2.5-pro">gemini-2.5-pro (Deep)</option>
          </select>
        </div>

        {testResult && (
          <div
            className={`flex items-center gap-2 text-xs px-3 py-2 rounded-xl border ${
              testResult.ok
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-400'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{testResult.message}</span>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={testing}
            onClick={handleTest}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5"
          >
            {testing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Test Connection
          </button>
          <button
            type="button"
            onClick={handleSaveAi}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white"
          >
            Save AI Settings
          </button>
        </div>
      </section>

      {/* Real-Time Phone <-> Laptop Cloud Sync (Supabase) */}
      <section className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#111114] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-semibold">
              Cross-Device Cloud Sync (Phone ↔ Laptop)
            </h2>
            {supabaseUrl.trim() && supabaseAnonKey.trim() && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/15 text-emerald-500 border border-emerald-500/25">
                Pre-configured for vyom-second-brain
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL);
              onNotify('Copied Supabase SQL schema to clipboard');
            }}
            className="inline-flex items-center gap-1 text-xs text-cyan-500 hover:underline"
          >
            <Copy className="w-3 h-3" /> Copy Setup SQL
          </button>
        </div>

        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Your Supabase backend (<code className="font-mono">vyom-second-brain</code>) is pre-wired with RLS security and real-time streaming. Enter an email and password below and click <strong>Create Sync Account</strong> (or sign in on your phone) to sync seamlessly across devices.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <input
            value={supabaseUrl}
            onChange={(e) => setSupabaseUrl(e.target.value)}
            placeholder="https://your-project.supabase.co"
            className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-xs"
          />
          <input
            type="password"
            value={supabaseAnonKey}
            onChange={(e) => setSupabaseAnonKey(e.target.value)}
            placeholder="Supabase Publishable / Anon Key"
            className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-xs"
          />
        </div>

        {sessionEmail ? (
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs">
            <span>
              Signed in as <strong>{sessionEmail}</strong>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={syncBusy}
                onClick={handleManualSync}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
              >
                {syncBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                Sync Now
              </button>
              <button
                type="button"
                onClick={async () => {
                  await signOutCloud(supabaseUrl, supabaseAnonKey);
                  setSessionEmail(null);
                  onNotify('Signed out of cloud sync');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-zinc-400 hover:text-rose-400"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign Out
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                type="email"
                value={syncEmail}
                onChange={(e) => setSyncEmail(e.target.value)}
                placeholder="Sync email"
                className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-xs"
              />
              <input
                type="password"
                value={syncPassword}
                onChange={(e) => setSyncPassword(e.target.value)}
                placeholder="Sync password"
                className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-xs"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleSaveSupabaseCreds}
                className="px-3 py-1.5 rounded-lg text-xs border border-zinc-200 dark:border-white/10"
              >
                Save Credentials
              </button>
              <button
                type="button"
                disabled={syncBusy || !syncEmail || !syncPassword}
                onClick={() => handleSyncAuth('signin')}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white"
              >
                Sign In &amp; Sync
              </button>
              <button
                type="button"
                disabled={syncBusy || !syncEmail || !syncPassword}
                onClick={() => handleSyncAuth('signup')}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-600/15 text-indigo-400 hover:bg-indigo-600/25 disabled:opacity-40"
              >
                Create Sync Account
              </button>
            </div>
          </div>
        )}

        {syncMessage && (
          <p className="text-xs text-zinc-400">{syncMessage}</p>
        )}
      </section>

      {/* Personal Memory */}
      <section className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#111114] p-5 space-y-3.5">
        <h2 className="text-sm font-semibold">Editable Personal Memory</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="space-y-1 text-xs">
            <span className="text-zinc-500">Your Name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-sm"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-500">Role / Focus</span>
            <input
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-sm"
            />
          </label>
        </div>

        <label className="block space-y-1 text-xs">
          <span className="text-zinc-500">Active Goals (one per line)</span>
          <textarea
            rows={3}
            value={goalsText}
            onChange={(e) => setGoalsText(e.target.value)}
            className="w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-sm"
          />
        </label>

        <label className="block space-y-1 text-xs">
          <span className="text-zinc-500">Assistant Style &amp; Preferences</span>
          <textarea
            rows={2}
            value={preferences}
            onChange={(e) => setPreferences(e.target.value)}
            className="w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-sm"
          />
        </label>

        <button
          type="button"
          onClick={handleSaveMemory}
          className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white"
        >
          Save Personal Memory
        </button>
      </section>

      {/* Appearance & Native Packaging */}
      <section className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#111114] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Appearance &amp; Native Apps</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {isNativeDesktop()
                ? 'Running in Standalone Windows Desktop App (Ctrl+Shift+Space global summon).'
                : 'Runs natively on Windows Desktop (Electron) & Android/iOS (Capacitor).'}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onSaveSettings({
                ...settings,
                theme: settings.theme === 'dark' ? 'light' : 'dark',
              })
            }
            className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5"
          >
            {settings.theme === 'dark' ? (
              <>
                <Sun className="w-4 h-4 text-amber-400" /> Switch to Light
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-indigo-500" /> Switch to Dark
              </>
            )}
          </button>
        </div>

        <div className="rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-200/80 dark:border-white/[0.06] p-3.5 text-xs space-y-1.5">
          <div className="flex items-center gap-2 font-medium">
            <Smartphone className="w-4 h-4 text-cyan-400" />
            <span>Installable Native Builds</span>
          </div>
          <p className="text-zinc-500 dark:text-zinc-400">
            Windows installer: run <code className="font-mono">npm run dist:win</code>. Android APK: open the <code className="font-mono">android/</code> folder in Android Studio or trigger the included GitHub Actions workflow.
          </p>
          {installPromptEvent && (
            <button
              type="button"
              onClick={async () => {
                await installPromptEvent.prompt();
                await installPromptEvent.userChoice;
                onClearInstallPrompt();
              }}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold mt-1"
            >
              Install App Now
            </button>
          )}
        </div>
      </section>

      {/* Data Ownership & Backup */}
      <section className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#111114] p-5 space-y-3.5">
        <h2 className="text-sm font-semibold">Data Ownership &amp; Backups</h2>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={async () => {
              const json = await exportAllDataJson();
              downloadFile(
                `vyom-backup-${new Date().toISOString().slice(0, 10)}.json`,
                json,
                'application/json'
              );
              onNotify('Downloaded JSON backup');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5"
          >
            <Download className="w-3.5 h-3.5" /> Export JSON Backup
          </button>

          <button
            type="button"
            onClick={async () => {
              const md = await exportNotesAsMarkdown();
              downloadFile(
                `vyom-notes-${new Date().toISOString().slice(0, 10)}.md`,
                md,
                'text/markdown'
              );
              onNotify('Exported all notes as Markdown');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5"
          >
            <Download className="w-3.5 h-3.5" /> Export Notes (.md)
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5"
          >
            <Upload className="w-3.5 h-3.5" /> Import JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                const text = await file.text();
                const counts = await importAllDataJson(text, 'merge');
                onNotify(
                  `Imported ${counts.notes} notes, ${counts.resources} resources, ${counts.tasks} tasks`
                );
              } catch (err) {
                onNotify(
                  err instanceof Error ? err.message : 'Failed to import backup'
                );
              } finally {
                e.target.value = '';
              }
            }}
          />
        </div>

        <div className="pt-2 border-t border-zinc-200/80 dark:border-white/[0.06] flex flex-wrap gap-2">
          <button
            type="button"
            onClick={async () => {
              await seedDatabaseIfEmpty(true);
              onNotify('Restored starter demo workspace');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Reset Demo Data
          </button>

          <button
            type="button"
            onClick={async () => {
              if (
                window.confirm(
                  'Clear all local notes, resources, tasks, and chat history?'
                )
              ) {
                await clearAllData();
                onNotify('Cleared all local data');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs text-rose-500 hover:bg-rose-500/10"
          >
            <Trash2 className="w-3.5 h-3.5" /> Clear All Data
          </button>
        </div>
      </section>
    </div>
  );
};
