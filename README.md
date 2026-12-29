# Aura v4.0 — Research-Upgraded Boss AI Creature Team

Aura is a transparent, frameless, always-on-top **Electron** desktop AI companion. **Aura (wearing a golden crown)** floats directly on your screen with **no app background**, hires helper creatures to work in parallel, lets you **customize each character with your own reference image**, **continuously learns from real-world experience and the web**, and protects every action with an **immutable Core Ethics Shield**.

## What's New in v4.0 (Live Web Research Upgrades)
Based on current **December 2026** Google AI Studio, Electron Security, and Agent UX best practices:
- **Migrated off Retired Gemini 2.0/2.5 Models:** `gemini-2.0-flash` shut down June 1, 2026 and `gemini-2.5-*` is deprecated. Defaults upgraded to **`gemini-3.8-flash`** (Boss), **`gemini-4-carbon`** / **`gemini-4-neon`** (options), and **`gemini-3.5-flash-lite`** (fast/low-cost helper swarm) — with automatic legacy config migration!
- **OS-Encrypted API Key Storage (`electron.safeStorage`):** Keys are encrypted at rest (Windows DPAPI / macOS Keychain / Linux secret store) and **never sent back raw to the renderer** (masked preview only).
- **Screen-Share Privacy (`setContentProtection`):** Toggle **Hide from screen share** in Settings or the tray menu so Aura & helper creatures stay visible to you while hidden from Zoom/Teams/Meet/OBS!
- **Emergency Stop / Abort (`⏹ Stop` or `Esc`):** Instantly cancels active Gemini requests and halts all running helper creatures mid-task.
- **Click-Through Emergency Hotkey (`Ctrl+Shift+X`):** Debounced global toggle so you never lose mouse control over fullscreen apps.
- **Resilient `429`/`503` Retry Backoff:** Automatic exponential backoff with jitter & `Retry-After` support so parallel creature swarms never trip over brief rate limits.
- **Structured Audit Trail (`userData/audit.jsonl`):** Logs tool approvals, shell commands, file edits, undo events, team hires, and ethics blocks — viewable straight from **Settings → Open Log**.

## What's New in v3.1

### Character Look Studio (Per-Character Reference Images)
Open **Settings → Character Look (Reference Image)** and customize **Aura (Boss)**, **Byte (Coder)**, **Leaf (Researcher)**, **Bolt (Tester)**, **Iris (Designer)**, or **Quill (Scribe)** independently:
- **Upload Image…** (`PNG`, `JPG`, `WEBP`, `GIF`, max 8 MB) — safely copied into `userData/character-refs/` so it persists forever.
- **Mode: Avatar** — floats your chosen image directly on screen with zero background, glowing state ring, bobbing, talking pulse, sleepy `zZz`, and Boss crown!
- **Match Colors (AI Style Match)** — uses **Gemini Vision** to extract a harmonious color palette from your reference image and restyle the animated sky-spirit creature!
- **Reset** anytime to restore the character's default look.

## What's New in v3.0

### 1. Persistent Self-Learning Brain (`userData/brain.json`)
Aura improves continuously across restarts—without modifying its own executable binary:
- **Real-World Experience Learning** — automatically captures user corrections (*"actually..."*, *"from now on..."*, *"always..."*), saves multi-step winning **Playbooks**, and reinforces approaches when you click **`👍`** / **`👎`** inside the speech bubble.
- **Autonomous Web Knowledge Updates** — refreshes tracked topics from the live web (`learn_from_web` tool, **Learn Now** button, or optional background **Auto-learn from the web** toggle).
- **Shared Brain Context** — relevant learned lessons and web facts are injected dynamically into Aura **and every hired helper creature** on every turn.

### 2. Immutable Core Ethics Shield (`src/ethics-guard.js`)
Hard-locked in code (**cannot be disabled, edited, or overridden** by prompts, webpages, helper agents, or learned notes):
- Blocks illegal activities, malware, phishing, credential theft, fraud, self-harm, and ethics-override attempts.
- Blocks destructive shell commands (`rm -rf /`, disk formats, fork bombs, `curl | bash`, disabling OS security).
- Filters every lesson and web snippet before it enters `brain.json` to prevent prompt-injection poisoning.

### 3. In-App Update Options
- **Auto-check app updates** toggle (checks GitHub Releases on launch).
- **Check Updates** button right in Settings & system tray menu.
- Opens/downloads the latest permanent Windows `.exe` release directly when a new version ships.

## Everything Included from v1.0 & v2.0
- **Visual Creature Team** — Aura (Boss crown), **Byte** (Coder glasses), **Leaf** (Researcher sprout), **Bolt** (Tester shield), **Iris** (Designer star), **Quill** (Scribe quill) with follow-the-leader dragging & single Boss approval queue.
- **Autonomous Coding Tools** — `list_directory`, `search_code`, `read_file`, `write_file`, `edit_file`, `run_terminal_command`, `web_fetch_url`, **One-Click Undo Checkpoints**.
- **Smart Model Routing**, **Token/Call Meter**, **Wake Word (`"Hey Aura"`)**, **Screen Vision**, **Clipboard Helper**, **App Launcher**, **Media/Volume**, **Pomodoro & Timers**, **Long-Term Memory**, and **3 Personalities** (`Buddy`, `Jarvis`, `Coach`).

## Download Windows `.exe` (`v3.0.0`)
- `Aura-Setup-3.0.0.exe` (Windows NSIS installer)
- `Aura-Portable-3.0.0.exe` (Standalone portable `.exe`)
From: https://github.com/vikashdebuka/aura-live-ai-agent/releases/tag/v3.0.0

## Checks & Tests
```bash
npm run check   # Syntax-check all 17 JS files
npm test        # Run v3.0 Core Ethics, Living Brain, Team, Undo & EXE tests
```
