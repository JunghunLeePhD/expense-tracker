# ExpenseTracker 💰

An ultra-fast, lightweight family expense tracking application combining a **PocketBase Go + SQLite** backend with a native **Vanilla Web Components** frontend. Packaged for turnkey deployment on home **NAS servers** (Synology, QNAP, TrueNAS, Unraid, or any Docker host) via **Docker Compose**, with full **VS Code Dev Container** support for local development.

Designed for family access across **MacBook**, **iPad**, and **iPhone**.

---

## Why this Architecture?

- **Go Backend Speed & Low Footprint**: Powered by PocketBase—a compiled Go binary embedding SQLite. The container image is just **~40MB** and runs using only **~15MB of RAM** on your NAS (compared to 150MB+ for traditional runtimes).
- **Zero-Dependency Vanilla Web Components**: Standard browser Custom Elements (`<expense-app>`, `<expense-add>`, `<expense-search>`, `<expense-list>`, `<expense-modal>`, `<expense-options>`). Zero build pipelines, zero npm dependencies in production.
- **Realtime Multi-Device Sync**: Built-in Server-Sent Events (SSE). When Dad adds a receipt on his MacBook, Mom's iPhone immediately displays the new item without refreshing!
- **Adaptive Hybrid Interface**:
  - **MacBook / PC**: Desktop table layout with quick action buttons, live summary bar, and keyboard shortcuts (`Shift+Enter`, `Cmd+Enter`, `Ctrl+Enter`, `Alt+Enter`, `Escape`, `Meta+Backspace`).
  - **iPad / iPhone**: Touch cards with category badges, numeric keypad inputs, and safe-area support.
- **Smart Arithmetic Price Entry**: Enter space-separated calculations (e.g. `12000 4500 3000`) and the app automatically sums them (`19500`) with live feedback.
- **Dual Experience**:
  - **Family members**: Connect to `http://<NAS-IP>:8193/` to view and track expenses with open access (no logins required).
  - **You (Admin)**: Open `http://<NAS-IP>:8193/_/` to access the built-in PocketBase Admin Dashboard for backups, CSV exports, and raw table inspection.

---

## Local Development (Test Before NAS Distribution)

You can test and modify everything on your local MacBook / PC before deploying to your NAS.

### Method 1: VS Code Dev Container (Recommended)
1. Open this project folder in **VS Code** (or **Cursor**).
2. When prompted, click **Reopen in Container** (or press `F1` / `Cmd+Shift+P` -> *Dev Containers: Reopen in Container*).
3. The environment will automatically set up PocketBase and forward port **8193**.
4. Run:
   ```bash
   npm run dev
   ```
5. Open your browser:
   - **Web App**: `http://localhost:8193`
   - **Admin UI**: `http://localhost:8193/_/`

### Method 2: Local Command Line
```bash
# Run automated integration tests
npm test

# Run local development server
npm run dev
```

---

## Turnkey NAS Deployment (Docker Compose)

### 1. Clone or Copy the Repository to your NAS
```bash
cd /path/to/your/nas/docker/
git clone <your-repo-url> expense-tracker
cd expense-tracker
```

### 2. Configure Environment (Optional)
```bash
cp .env.example .env
```
Default port: `8193` (mapped from container port `8090`).

### 3. Launch Container
```bash
docker compose up -d
```
PocketBase will boot in milliseconds, auto-apply migrations (`items` and `options` collections), and seed default categories.

---

## Accessing from Family Devices

Connect your MacBook, iPad, or iPhone to your home Wi-Fi (or Tailscale / WireGuard VPN):

### 1. Family Web App
```
http://<NAS-LOCAL-IP>:8193
```
*(Example: `http://192.168.1.100:8193`)*

### 2. PocketBase Admin Web Dashboard
```
http://<NAS-LOCAL-IP>:8193/_/
```
On first launch, you can create your admin superuser account to manage collections, inspect logs, or download backups.

### 3. Installing as a Mobile App on iPhone & iPad
1. Open `http://<NAS-LOCAL-IP>:8193` in **Safari**.
2. Tap the **Share** button (box with upward arrow).
3. Tap **Add to Home Screen** (홈 화면에 추가).
4. An app icon titled **Expenses** will appear on your home screen, launching in full-screen standalone mode without browser bars.

---

## Desktop Keyboard Shortcuts (MacBook / PC)

| Shortcut | Action |
| :--- | :--- |
| `Shift + Enter` | Toggle between **Search** mode and **Add** mode |
| `Cmd / Meta + Enter` | Submit and add expense item (in Add mode) |
| `Ctrl + Enter` | Execute search (in Search mode) |
| `Alt / Option + Enter` | Toggle 1,000 items display limit |
| `Escape` | Clear search filters and reload all items |
| `Meta + Backspace` | Delete the latest expense record |

---

## Architecture & Directory Structure

```
.
├── .devcontainer/           # VS Code / Cursor Dev Container configuration
│   ├── devcontainer.json    # Container definitions & extension recommendations
│   ├── Dockerfile           # Multi-arch development container
│   └── setup.sh             # Automatic PocketBase binary downloader & bootstrapper
├── docker-compose.yml       # Production Docker Compose for NAS (ports 8193:8090)
├── Dockerfile               # Alpine-based PocketBase container (~40MB)
├── .env.example             # Environment template (PORT=8193)
├── pb_migrations/           # Auto-migrations creating items & options collections
│   └── 1793903443_init_schema.js
├── pb_hooks/                # PocketBase JS hooks
│   └── items.pb.js          # Server-side arithmetic price parsing
├── pb_data/                 # Persistent SQLite database directory (.gitignore)
├── public/                  # Frontend static files (Vanilla Web Components)
│   ├── index.html           # SPA entry point with PWA meta tags
│   ├── manifest.json        # Web app manifest
│   ├── css/
│   │   └── app.css          # Responsive design (MacBook table + iPhone card list)
│   └── js/
│       ├── api.js           # PocketBase REST & SSE Realtime client
│       └── components/
│           ├── expense-app.js     # <expense-app> master controller & SSE listener
│           ├── expense-add.js     # <expense-add> item creator with live price math
│           ├── expense-search.js  # <expense-search> multi-field filter control
│           ├── expense-list.js    # <expense-list> table (MacBook) & cards (iPhone)
│           ├── expense-modal.js   # <expense-modal> item edit dialog
│           ├── expense-options.js # <expense-options> category manager
│           └── mode-toast.js      # <mode-toast> mode indicator alert
└── test/
    └── pocketbase.test.js   # End-to-end integration test suite
```

---

## License
MIT
