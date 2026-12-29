# Aura v2.0 — Autonomous Boss AI Creature Team

Aura is a transparent, frameless, always-on-top **Electron** desktop AI companion. **Aura (the Boss, wearing a golden crown)** floats directly on your screen with **no app background** — and whenever a task gets big, **Aura hires specialized helper creatures** right onto your desktop to work in parallel as a living team!

## What's New in v2.0

### 1. Visual Creature Team ("Aura Is Always the Boss")
- **Aura (Boss)** — Pearl/cyan sky-spirit with a **golden crown**: plans tasks, hires helpers via `hire_agent`, collects reports, handles *all* your **Approve / Cancel** cards in one queue, and speaks the final answer.
- **Byte (Coder)** — Sapphire sprite with **glasses**: writes & patches workspace files (with file-lock protection).
- **Leaf (Researcher)** — Emerald sprite with a **leaf sprout**: strictly read-only codebase/web/docs scouting.
- **Bolt (Tester)** — Amber sprite with a **shield**: runs tests & diagnoses errors.
- **Iris (Designer / Vision)** — Coral sprite with a **star**: screen vision & UI layout review.
- **Quill (Scribe)** — Ice-silver sprite with a **quill**: docs, READMEs, & clipboard polishing.
- **Follow-the-leader dragging:** Drag Aura across your desktop and active helper creatures follow smoothly! Pin favorites or dismiss them back into Aura anytime.

### 2. Smart Productivity & Safety
- **One-Click Undo / File Checkpoints** (`↩` button or say *"undo last edit"*) — snapshots every file before editing so you can restore previous contents (or remove newly created files) instantly.
- **Smart Model Routing** — Run **Aura (Boss)** on `gemini-2.5-pro` / `gemini-2.5-flash` while helper creatures run fast & cheap (`gemini-2.0-flash`).
- **Live Token & Call Meter** inside Settings tracking total Gemini usage across Boss + all helpers.

### 3. Hands-Free & Auto-Updates
- **Offline Wake Word (`"Hey Aura"`)** toggle in Settings with a gentle chime.
- **GitHub Releases Auto-Updater** — checks `releases/latest` automatically and via **Settings → Check Updates**.

## Download Windows `.exe`
Grab permanent builds from **GitHub Releases** (`v2.0.0`):
- `Aura-Setup-2.0.0.exe` (Windows NSIS installer with Desktop & Start Menu shortcuts)
- `Aura-Portable-2.0.0.exe` (Standalone portable `.exe`)

Or build locally on Windows by double-clicking **`build-windows.bat`**, or run:
```bash
npm install
npm start          # Launch Aura + Creature Team overlay
npm run check      # Syntax-check all 15 JS files
npm test           # Run full v2.0 unit test suite
npm run build:win  # Build Windows installer + portable EXE
```

Global shortcut: **`Ctrl+Shift+A`** (Windows/Linux) or **`Cmd+Shift+A`** (macOS).
