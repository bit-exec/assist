# V.Y.O.M. — Master Project Guide & New-Chat Handoff

> **Starting a new chat?** Paste this single line at the top of your message so the AI immediately has complete context:
>
> *"Read `PROJECT_GUIDE.md` in `c:\Users\Harshad\Documents\Projects\TST` to get full context on V.Y.O.M. before we work on fixes / Phase 3."*

---

## 1. Architecture Snapshot

**V.Y.O.M.** (*Virtual Yield & Omni-Mind*, customizable anytime in **Settings → AI Identity**) is an offline-first, non-browser native cross-platform Second Brain built on a single React + TypeScript + Tailwind codebase:

* **Local Storage:** IndexedDB via Dexie (`src/db/database.ts`), instant offline reads/writes, JSON & Markdown export/import.
* **Windows Desktop App:** Electron 35 (`electron/main.cjs`, `electron/preload.cjs`) with System Tray, global summon hotkey (`Ctrl+Shift+Space`), native Windows notifications, and CORS-free live webpage fetching via IPC.
* **Android Native Project:** Capacitor 8 (`capacitor.config.ts`, `android/`) with native `CapacitorHttp` enabled and `RECORD_AUDIO` / `POST_NOTIFICATIONS` permissions configured.
* **Hybrid Super-Intelligence:**
  * **Always-on Local Smart Engine** (`src/services/localIntelligence.ts`): works offline with zero API key.
  * **Google Gemini API (BYOK)** (`src/services/gemini.ts`): `gemini-2.5-flash` / `gemini-2.5-pro`, Stark-style **Voice HUD** (`VoiceHudModal.tsx`), **Multimodal Vision** (screenshot/whiteboard capture via `inlineData`), and **Live Webpage Reading**.
* **Real-Time Cloud Sync (Supabase):**
  * **Project Name:** `vyom-second-brain`
  * **Project Ref:** `jbotgiuloaukyrggiwct` (Region: `ap-south-1`)
  * **URL:** `https://jbotgiuloaukyrggiwct.supabase.co`
  * **Tables:** `vyom_notes`, `vyom_resources`, `vyom_tasks`, `vyom_memory` (`supabase/schema.sql`) with Row-Level Security (`authenticated` scoped to `(select auth.uid()) = user_id`) and `supabase_realtime` enabled.
  * Pre-wired directly into `DEFAULT_SETTINGS` in `src/db/database.ts` (publishable key + URL).

### Repository File Map

```text
c:\Users\Harshad\Documents\Projects\TST
├── electron/
│   ├── main.cjs                # Electron main window, tray, Ctrl+Shift+Space, IPC fetchUrl/notify
│   ├── preload.cjs             # Exposes window.nativeBridge safely to renderer
│   └── icon.png                # 256x256 desktop & tray icon
├── android/                    # Capacitor native Android Gradle project
├── supabase/
│   └── schema.sql              # Hardened RLS + Realtime schema applied to vyom-second-brain
├── .github/workflows/
│   └── build-native.yml        # Automated GitHub Actions builds for Windows .exe & Android .apk
├── src/
│   ├── types/
│   │   ├── brain.ts            # Core TypeScript data models
│   │   └── native.d.ts         # window.nativeBridge & SpeechRecognition declarations
│   ├── db/
│   │   ├── database.ts         # Dexie schema, CRUD, backup export/import, pre-wired Supabase defaults
│   │   └── seed.ts             # Starter Second Brain workspace data
│   ├── services/
│   │   ├── localIntelligence.ts # Offline Brain Dump, similarity/ambient engine, Day Planner, Ask V.Y.O.M.
│   │   ├── gemini.ts           # Gemini API + Vision + Live URL enrichment + local fallback
│   │   ├── nativeBridge.ts     # Unified Electron / Capacitor / Web wrapper
│   │   └── cloudSync.ts        # Supabase Auth, bidirectional merge sync, realtime listener
│   ├── components/
│   │   ├── layout/             # Sidebar.tsx, MobileNav.tsx, CommandPalette.tsx
│   │   ├── shared/             # BrainDumpBox.tsx, CopilotDrawer.tsx, VoiceHudModal.tsx, MarkdownView.tsx, Toast.tsx
│   │   └── views/              # TodayView, NotesView, ResourcesView, TasksView, GraphView, CopilotView, SettingsView
│   ├── App.tsx                 # Main app shell, hotkeys, reminders, cloud sync bootstrap
│   └── main.tsx                # Entry point
├── capacitor.config.ts         # Capacitor config (appId: com.vyom.secondbrain, webDir: dist)
├── vite.config.ts              # base: './' (required for Electron loadFile & Capacitor assets)
├── package.json                # Scripts & electron-builder config
└── PROJECT_GUIDE.md            # This guide
```

### Environment Notes (Windows PowerShell 5.1)
* Node.js (`v26.15.0`) is installed at `C:\Program Files\nodejs`. If a fresh shell doesn't see `node`/`npm`, prepend it:
  ```powershell
  $env:PATH = "C:\Program Files\nodejs;" + $env:PATH
  ```
* `vite.config.ts` uses `base: './'` so `dist/index.html` loads cleanly from `file://` in Electron and Android WebView.
* Electron uses `.cjs` files because `package.json` has `"type": "module"`.

---

## 2. How to Build the Android `.apk`

Choose whichever method suits your machine best:

### Method 1 — Zero Heavy Local Installs (Recommended): GitHub Actions Cloud Build (Free)

You don't need Android Studio or Java SDK on your PC — GitHub builds the `.apk` (and Windows `.exe`) in the cloud automatically using `.github/workflows/build-native.yml`.

1. **Install Git** (if not installed yet):
   ```powershell
   winget install --id Git.Git -e --accept-package-agreements --accept-source-agreements
   ```
2. **Create a new private repository on GitHub** (e.g., `vyom-second-brain`).
3. **Push this project folder to `main`**:
   ```powershell
   cd c:\Users\Harshad\Documents\Projects\TST
   git init
   git branch -M main
   git add .
   git commit -m "Initial V.Y.O.M. Phase 2 build"
   git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO>.git
   git push -u origin main
   ```
   *(`.gitignore` is already configured so `node_modules/`, `dist/`, and Gradle caches won't be uploaded.)*
4. **Download your `.apk`:**
   * Open your repo on GitHub → click the **Actions** tab → click the latest **Build Native Desktop & Android Apps** run.
   * Wait ~3–5 minutes for `build-android` to finish.
   * Scroll to **Artifacts** at the bottom → download **`vyom-android-apk`**.
   * Unzip it to get `app-debug.apk`, send it to your Android phone (USB, Google Drive, Telegram/WhatsApp), and tap it to install *(enable "Install unknown apps" when Android prompts)*.

---

### Method 2 — Local Build on Windows with Android Studio

If you want to iterate rapidly or run directly over USB on your phone:

1. **Install [Android Studio](https://developer.android.com/studio)** (includes the Android SDK & JDK).
2. **Sync the latest web bundle into `android/`:**
   ```powershell
   cd c:\Users\Harshad\Documents\Projects\TST
   $env:PATH = "C:\Program Files\nodejs;" + $env:PATH
   npm run cap:sync
   ```
3. **Open the Android project:**
   * Launch Android Studio → **Open** → select `c:\Users\Harshad\Documents\Projects\TST\android`.
   * Wait for the initial Gradle sync to complete.
4. **Build or Run:**
   * **To generate an `.apk` file:** Top menu → **Build → Build Bundle(s) / APK(s) → Build APK(s)**. Once finished, click **locate** in the bottom-right notification — the file is at:
     `android\app\build\outputs\apk\debug\app-debug.apk`
   * **To install straight onto your phone:** Enable **Developer Options → USB Debugging** on your phone, plug it in via USB, select your phone in the top toolbar, and click **Run ▶**.

---

### Method 3 — Local Command-Line Build (If JDK 21 & Android SDK are already set up)

```powershell
cd c:\Users\Harshad\Documents\Projects\TST
$env:PATH = "C:\Program Files\nodejs;" + $env:PATH
npm run cap:sync
cd android
.\gradlew.bat assembleDebug
```
Output APK: `android\app\build\outputs\apk\debug\app-debug.apk`.

---

## 3. Windows Desktop Quick Reference

Run from `c:\Users\Harshad\Documents\Projects\TST` (prepend `C:\Program Files\nodejs` to `$env:PATH` if needed):

| Goal | Command |
| :--- | :--- |
| Launch desktop app (instant) | `npm run electron:only` |
| Rebuild code & launch desktop app | `npm run electron:start` |
| Package Windows `.exe` installer | `npm run dist:win` (output in `release/`) |
| Global Summon Hotkey | `Ctrl + Shift + Space` (works from any Windows app) |
| Command Palette | `Ctrl + K` |

---

## 4. Android Functionality Testing Checklist

After installing `app-debug.apk` on your phone, test these 10 areas and note any UI/UX friction or bugs for Phase 3:

1. **App Launch & Mobile Layout:** Splash/load speed, bottom 5-tab bar (`Today`, `Notes`, `Links`, `Tasks`, `More`), floating `+` Brain Dump button, no horizontal scrolling.
2. **Settings → Identity & Gemini Key:** Rename AI if desired, paste your Google Gemini API key, tap **Test Connection** → verify green `Online` response.
3. **Settings → Cross-Device Cloud Sync:** Verify **`Pre-configured for vyom-second-brain`** badge is visible → enter email & password → tap **Create Sync Account** (or **Sign In & Sync** if you created the account on desktop first).
4. **Universal Brain Dump + URL Reading:** Paste a real article URL + a task with `"tomorrow !high"` → verify live title/summary extraction and 1-click **Undo** toast.
5. **Multimodal Vision Capture:** Tap **Attach Image** in Brain Dump or Chat → pick a screenshot/photo from your phone gallery → verify Gemini extracts notes/tasks.
6. **Voice HUD:** Tap the mic icon in the top bar → tap the pulsing orb → speak a command (e.g., *"What should I focus on today?"*) → test speech recognition + spoken reply + mute toggle.
7. **Smart Notes:** Edit/Read toggle, Back button navigation on mobile, `[[wikilink]]` tap navigation, AI toolbar (`Summarize`, `Extract Tasks`, `Auto-Tag`).
8. **Resources Hub:** Add link, run **AI Digest**, select 2+ resources → **Synthesize Selected** → **Save as Smart Note**.
9. **Intelligent Tasks:** Quick add natural dates, **Break Down** into subtasks, **Help Me Start** starter guide, **Goal → Roadmap**.
10. **Knowledge Graph & Real-Time Sync:** Pan/zoom/tap nodes in Knowledge Graph; create a note/task on your phone and check if it appears on your Windows desktop app (and vice versa).

---

## 5. Android Feedback & Phase 3 Roadmap Log

*(Add any bugs, layout tweaks, or new superpowers you want after testing on Android below — then start a new chat pointing to this file!)*

### Bugs / Polish Found on Android
* *(Log items here after testing)*

### Planned Phase 3 Upgrades
* Native Android **Share Sheet Intent** (share links/text directly from Chrome/YouTube into V.Y.O.M. from outside the app)
* Local scheduled **Android Push Reminders** for due tasks
* Background **Offline Sync Queue** indicator & conflict viewer
* Active Recall **Flashcards & Automated Weekly Briefing** notifications
