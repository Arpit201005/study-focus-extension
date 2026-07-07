# ⚡ Study Focus — AI-Powered Chrome Extension

A smart productivity Chrome extension built for students, featuring an AI study planner, Pomodoro timer, site blocker, and focus chat assistant.

![Study Focus](https://img.shields.io/badge/Chrome-Extension-green)
![AI Powered](https://img.shields.io/badge/AI-Groq%20LLaMA-purple)
![Manifest](https://img.shields.io/badge/Manifest-V3-blue)

---

## 🚀 Features

### ⏱️ Smart Pomodoro Timer
- Fully customizable session duration (25, 50, 90 min or custom)
- Runs in the **background** even when popup is closed
- Desktop notification when timer ends
- Extend time or mark task complete from the notification

### 🤖 AI Study Planner
- Type any goal ("Prepare for DSA in 3 months")
- AI breaks it into **phase-wise Pomodoro tasks** with correct durations
- Preview and confirm the plan before adding to your list
- Edit individual task durations

### 💬 AI Focus Chat
- Ask CS questions without opening a new tab
- Powered by **Groq LLaMA 3.3** — answers in under 2 seconds
- Quick chips for common topics (recursion, binary search, deadlock)

### 🚫 Smart Site Blocker
- Tell AI what you're studying — it suggests sites to block
- One-click confirm to block all suggested sites
- Custom "Stay Focused" blocked page with motivational quotes
- Rules persist across browser restarts

### 📊 Daily Stats & Streaks
- Sessions and minutes reset daily automatically
- Day streak tracking
- Early finish detection with congrats message

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| Extension | Chrome Manifest V3 |
| Background | Service Worker |
| Site Blocking | chrome.declarativeNetRequest API |
| Storage | chrome.storage.local |
| AI | Groq API (LLaMA 3.3 70B) |
| Notifications | chrome.notifications API |

---

## 📦 Installation

### 1. Clone the repo
```bash
git clone https://github.com/YOUR_USERNAME/study-focus-extension.git
cd study-focus-extension
```

### 2. Set up API key
```bash
cp config.example.js config.js
```
Open `config.js` and add your Groq API key.
Get a free key at [console.groq.com](https://console.groq.com)

### 3. Load in Chrome
1. Open `chrome://extensions`
2. Enable **Developer Mode** (top right)
3. Click **Load unpacked**
4. Select the `study-focus-extension` folder

---

## 📁 Project Structure

study-focus-extension/
├── manifest.json          # Extension config (Manifest V3)
├── popup.html             # Main UI
├── popup.js               # UI logic + AI API calls
├── background.js          # Timer engine + site blocker
├── content.js             # Injected into web pages
├── blocked.html           # "Site Blocked" page
├── blocked.js             # Blocked page logic
├── config.js              # API keys (not committed)
├── config.example.js      # Template for config.js
├── icons/
│   ├── icon48.png
│   └── icon128.png
└── README.md

---

## 🎯 How It Works

### Background Timer Architecture
The timer runs inside a **Chrome Service Worker** (`background.js`), not the popup. This means:
- Timer continues when popup is closed
- State is persisted to `chrome.storage.local`
- Popup syncs state on open via `chrome.runtime.sendMessage`

### AI Integration
All AI features use the **Groq API** with `llama-3.3-70b-versatile`:
- Task breakdown returns structured JSON parsed into todo items
- Focus chat returns concise 3-sentence answers
- Smart blocklist returns domain arrays for one-click blocking
- Session coach generates personalized tips based on your stats

### Site Blocking
Uses Chrome's `declarativeNetRequest` API (Manifest V3):
- Dynamic rules updated via `updateDynamicRules()`
- Blocked sites redirect to a custom `blocked.html` page
- Rules restored automatically on browser restart

---

## 🔒 Security

- API key stored in `config.js` which is gitignored
- No user data sent to external servers except AI prompts
- All study data stored locally in `chrome.storage.local`