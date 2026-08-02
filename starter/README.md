# PrivacyGuard AI — Service Launcher (`starter`)

Python-based multi-process launcher and orchestrator for starting and managing **Backend API**, **Scan Worker**, and **Frontend UI** processes.

---

## 🚀 Key Features

1. **One-Click Multi-Process Start**:
   - Launches Backend API (`npm run dev` on port 3001)
   - Launches Scan Worker process (`npm run worker`)
   - Launches Frontend UI (`npm run dev` on port 5173)

2. **Real-time Health Monitoring**:
   - Displays real-time Rich status table with Process PIDs, URLs, and Health Badges (`ONLINE 🟢`, `STARTING 🟡`, `STOPPED 🔴`).
   - Automatically probes `/health` HTTP endpoints.

3. **Graceful Process Tree Cleanup**:
   - Cleanly terminates subprocesses and child processes on exit so no orphaned Node.js/tsx instances are left behind.

---

## 💻 Installation & Usage

```bash
# Navigate to starter directory
cd starter

# Install dependencies (if not already installed)
pip install -r requirements.txt

# Run the Python launcher
python start.py
```

### Interactive Menu Choices

```text
===============================================================
   PRIVACYGUARD AI - SERVICE LAUNCHER & ORCHESTRATOR
===============================================================

Select an action:

  [1] 🚀 Start ALL Services (Backend, Worker, Frontend)
  [2] ⚙️  Start Backend API Only (http://localhost:3001)
  [3] 🔄 Start Scan Worker Process Only
  [4] 💻 Start Frontend UI Only (http://localhost:5173)
  [5] 🛑 Stop ALL Running Services
  [6] 🌐 Open Frontend in Web Browser
  [7] 🚪 Exit Launcher
```
