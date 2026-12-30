# Aura v6.0 — Living Desktop Alexa/Google Home + Mischief Engine

Aura is a transparent, frameless, always-on-top **Electron** desktop AI companion that **genuinely listens, answers with or without an API key, roams playfully across your Windows screen**, and leads a customizable **creature team + Marketing & Video Studio**.

## What's New in v6.0
- **Real Working Electron Voice Pipeline (`src/voice-backend.js`, `renderer/voice.js`):** Replaces Chromium's broken `webkitSpeechRecognition` inside `.exe` builds with:
  - **Gemini Audio Direct** (when connected) — real `MediaRecorder` + live Voice Activity Detection (auto-stops after speaking) → accurate Hindi, Hinglish, and 20+ language transcription in one call.
  - **Free Offline Windows Speech (`System.Speech`)** — works on Windows 10/11 with **zero API key and zero internet**.
- **Echo / Google Home Desktop Polish:** Live 5-bar dancing voice waveform, soft *wake* and *done* chimes, glowing listening bubble, and calm quick-action chips (`⏰ Time`, `🌦 Weather`, `📰 News`, `🔑 Connect`).
- **15-Second Guided API Connection + Smart Clipboard Auto-Connect:** Click **`🔑 Connect`** (or opens cleanly once on first launch) → **Open Google AI Studio** → copy your key → **Aura auto-detects it from your clipboard, verifies it live against Google, encrypts it with Windows DPAPI, and connects automatically!**
- **Real Answers *Without* an API Key (`src/local-ai.js`):** Auto-detects **Ollama** if running locally (`127.0.0.1:11434`), falls back to **Wikipedia (EN/HI) + DuckDuckGo Instant Answers** + weather/news/math/lists/alarms — no nagging *"Add your API key"* dead-ends!
- **Desktop Mischief Engine (`src/mischief-engine.js`):** Physically glides across your real desktop to act out answers!
  - **Taskbar Clock Bonk** (*"What time is it?"*) → Dashes down to your bottom-right taskbar clock, bounces/bonks it, and points: *"Look right here — it's 4:12 AM!"* (with cheeky late-night comments!).
  - **App Escort** (*"Open YouTube / VS Code"*) → Zooms toward the taskbar as apps launch.
  - **Edge Peek** (*"Hide"* / *"Peek"* / *"Where are you?"*) → Peeks shyly from the edge of your monitor!
  - Controlled anytime via **Settings → Desktop Mischief** (`Playful`, `Full Chaos`, `Off`) + **`Test Clock Bonk`** button.

## What's New in v5.0
- **Auto-Adapting All Languages (`src/lang-detect.js`):** Start speaking or typing in **Hindi (हिन्दी or Hinglish), Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Spanish, French, German, Arabic, Russian, Japanese, Korean, Chinese, Portuguese, Italian, Turkish, Indonesian, or English** — Aura automatically detects your language, adapts her reply, **switches her TTS voice**, and updates her listening locale on the fly!
- **Smarter Real-World Assistant Mode:** Native Hindi/Hinglish commands (*"namaste"*, *"mausam kaisa hai"*, *"khabrein"*, *"gaana bajao"*, *"ruko"*), instant math percentages (`15% of 2000`), coin flip, dice roll, and live factual Q&A (`who is…` / `what is…`) even in Demo Mode.
- **Nova — 6th Creature Role (Growth & Marketing Lead):** Hire **Nova** alongside Aura (`hire a marketer` / `hire nova`) to generate launch plans, viral hooks, 16s Reel scripts, X threads, LinkedIn posts, Instagram captions, landing hero copy, and SEO tags — saved right to your local **Brand Kit**.
- **Hybrid Promo Video Studio (`src/marketing-studio.js`):** Zero-cost local HTML5 **9:16 Reel/Short** & **16:9 Launch Video** renderer with kinetic captions, Brand Kit colors, and one-click `.webm` video download (plus optional Veo/Gemini AI B-roll clip hook).
- **Offline Ed25519 Pro License System (`src/license-guard.js`):** Ready for Phase 1 **one-time Pro sales with ₹0 server bills** (all features unlocked in preview build while testing!).

## What's New in v4.2
- **Continuous Hands-Free Chat (ON by default):** No need to press the mic button between turns! Aura starts listening automatically after greeting, keeps listening quietly through pauses (no `no-speech` error flashes), and resumes listening after every reply. Say **"stop listening"**, **"go to sleep"**, or **"bye aura"** (or hit `⏹ Stop` / `Esc` / Mic) anytime to pause.
- **4 New Animated Character Looks (5 Total + Reference Images):** Switch independently for **Aura (Boss)** or any helper creature right in **Settings → Character Look** or by voice (*"switch to human look"*, *"look like an animal"*, *"be a robot"*, *"dragon look"*, *"back to spirit"*):
  - `✨ Spirit` — Original floating sky-spirit creature
  - `🧑 Human` — Expressive chibi/anime floating companion with hair, glowing headphones, blinking eyes & animated mouth
  - `🦊 Animal` — Adorable fluffy fox/cat buddy with twitching ears, whiskers & wagging tail
  - `🤖 Robot` — Sleek glossy pocket bot with glowing OLED visor, LED eyes, audio waveform & hover thrusters
  - `🐉 Dragon` — Elemental pocket dragon with curved horns, flapping wings & flickering flame tail

## What's New in v4.1 (Everyday AI Assistant Edition)
- **Live Weather & Forecast (`get_weather`)** — free Open-Meteo integration (auto-detects location or uses your optional **Default Weather City** in Settings).
- **Live News Headlines (`get_news`)** — top, India, world, tech, business, sports, science & custom topic headlines via RSS.
- **Shopping & To-Do Lists (`manage_list`)** — persistent voice lists (*"Add milk to my shopping list"*, *"What's on my to-do list?"*, *"Remove milk from shopping list"*, *"Clear shopping list"*).
- **Daily Alarms (`manage_alarm`)** — persistent alarms with chime + spoken alert (*"Set an alarm for 7:30 AM"*, *"Show alarms"*, *"Cancel all alarms"*).
- **Smart Routines (`run_routine`)** — **"Good morning"** (greeting + time + date + live weather + to-dos + alarms + top headline), **"Good night"** (mutes audio + summarizes tomorrow), **"Focus routine"** (25-min Pomodoro in Coach mode), and **"System status"** (RAM/CPU/uptime).
- **Unit & Currency Converter (`convert_units_or_currency`)** — instant offline measurements (`km/mi`, `kg/lb`, `°C/°F`, `GB/MB`, `L/gal`) + live FX conversion (`USD/INR/EUR/GBP/JPY...`).
- **Play Media Search (`play_media_query`)** — *"Play lo-fi beats on YouTube"* or *"Play jazz on Spotify"*, plus expanded everyday apps (`WhatsApp`, `Calendar`, `Maps`, `Discord`, `Slack`, `Zoom`, `Netflix`, `Clock`, `Settings`).
- **Alexa-Style Voice UX** — **Follow-Up Mode** toggle (briefly listens after replies), **Speech Recognition Language** selector (default `en-IN`, plus `en-US`, `en-GB`, `hi-IN`, `es-ES`, `fr-FR`, `de-DE`, `ja-JP`), and **one-tap quick chips** (`☀ Briefing`, `🌦 Weather`, `📰 News`, `✓ To-Do`).
- **Bug fixes:** Fixed missing `evaluateCommand` import & `livingBrain` wiring in `src/skills.js` for `run_terminal_command`, and restored `learn_from_web`, `record_lesson`, and `inspect_brain` tool declarations.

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
