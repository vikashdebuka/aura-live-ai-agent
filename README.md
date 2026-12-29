# Aura v3.1 — Self-Learning Boss AI Creature Team

Aura is a transparent, frameless, always-on-top **Electron** desktop AI companion. **Aura (wearing a golden crown)** floats directly on your screen with **no app background**, hires helper creatures to work in parallel, lets you **customize each character's look with your own reference image**, **continuously learns from real-world experience and the web without requiring app code updates**, offers **in-app update controls**, and protects every action with an **immutable Core Ethics Shield**.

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
