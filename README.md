# Aura — Autonomous AI Desktop Creature (`.exe`)

Aura is a transparent, frameless, always-on-top **Electron** AI agent embodied as a glowing **sky-spirit creature**. It floats directly on your desktop with **no app background**, greets you out loud, tracks your cursor with blinking eyes, and executes full **autonomous software engineering + desktop companion tasks**.

## Autonomous Coding Agent Tools

Select any project folder via **Settings → Coding Workspace → Choose Folder** (or the tray menu), add your Gemini API key, and Aura runs a multi-step agent loop (up to **10 chained rounds**) with a live **Activity Step Log**:

- `list_directory` — Inspect project structure
- `search_code` — Text/regex search across source files (`file:line: snippet`)
- `read_file` — Line-numbered file reads (workspace or home dir, up to 128 KB)
- `write_file` & `edit_file` — Create or patch files inside the workspace (Ask-First approval card by default, optional **Auto-apply file edits** toggle)
- `run_terminal_command` — Runs commands inside your workspace (**always requires explicit Approve / Cancel**)
- `web_fetch_url` — Fetches public docs/URLs and extracts clean text

## Desktop Creature Skills

- **Screen Vision** — Primary display capture → Gemini Vision analysis (or eye button)
- **App & Website Launcher** — Open calculator, notepad, vscode, terminal, files, browser, YouTube, GitHub, Gmail, Spotify, or any safe `http(s)` URL
- **Media & Volume Control** — Cross-platform volume up/down, mute/unmute, play/pause
- **Clipboard Helper** — Read/write clipboard for summarizing, rewriting, or translating
- **Long-Term Memory** — Persists your name, notes, preferences, reminders, and Pomodoro count (`userData/memory.json`)
- **Timers, Reminders & Pomodoro** — Floating countdown chip with celebration sparkles & streak counter
- **Web Search** — Instant DuckDuckGo summaries + Gemini answers
- **3 Switchable Personalities** — **Playful Buddy**, **Calm Jarvis**, and **Focus Coach**
- **Idle Life** — Cursor-tracking eyes, blinking, waving paws, fluttering wings, and cozy `zZz` nap mode

## Build Your Windows `.exe`

Two easy ways to produce **`Aura-Setup-1.0.0.exe`** and **`Aura-Portable-1.0.0.exe`** (with the generated multi-size creature icon at `assets/icon.ico`):

### Option 1 — One-Click on Windows
Double-click **`build-windows.bat`** inside `live-ai-agent/` (or run in PowerShell):

```powershell
cd live-ai-agent
npm install
npm run build:win
```

Both executables appear inside `live-ai-agent/dist/`.

### Option 2 — Automatic Cloud Build via GitHub Actions
Push this folder to GitHub — [build-exe.yml](.github/workflows/build-exe.yml) runs on `windows-latest`, executes tests, builds both `Aura-Setup-1.0.0.exe` and `Aura-Portable-1.0.0.exe`, and uploads them as downloadable **Artifacts** under the **Actions** tab.

## Quick Dev Run & Tests

```bash
npm install
npm start            # Launch floating creature overlay
npm run check        # Syntax-check all JS files
npm test             # Run coding agent, skills, vision & ICO test suite
npm run generate-icons  # Regenerate assets/icon.png & assets/icon.ico
```

Global shortcut: **`Ctrl+Shift+A`** (Windows/Linux) or **`Cmd+Shift+A`** (macOS).
