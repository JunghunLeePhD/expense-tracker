# ExpenseTracker 💰

An ultra-fast, lightweight family expense tracking application combining a **PocketBase Go + SQLite** backend with a native **Vanilla Web Components** frontend. Packaged for turnkey deployment on home **NAS servers** (Synology, QNAP, TrueNAS, Unraid, or any Docker host) via **Docker Compose**, with full **VS Code Dev Container** support for local development.

Designed for family access across **MacBook**, **iPad**, and **iPhone**.

---

## Why this Architecture?

- **Go Backend Speed & Low Footprint**: Powered by PocketBase—a compiled Go binary embedding SQLite. The container image is just **~40MB** and runs using only **~15MB of RAM** on your NAS (compared to 150MB+ for traditional runtimes).
- **Zero-Dependency Vanilla Web Components**: Standard browser Custom Elements (`<expense-app>`, `<expense-add>`, `<expense-search>`, `<expense-list>`, `<expense-stats>`, `<expense-modal>`, `<expense-options>`). Zero build pipelines, zero npm dependencies in production.
- **Reactive Unidirectional Store**: Lightweight pub/sub state manager (`store.js`) coordinating data across all autonomous components without framework overhead.
- **Realtime Multi-Device Sync**: Built-in Server-Sent Events (SSE). When Dad adds a receipt on his MacBook, Mom's iPhone immediately displays the new item without refreshing!
- **Month & Period Navigator**: One-click month cycling and quick presets (`This Month`, `Last Month`, `All`) with auto-scoped date filtering.
- **Daily Category Spending Chart**: Collapsible `<expense-stats>` analytics panel displaying a chronological stacked daily bar chart per currency aggregated across all owners, with proportion-ordered multi-select category toggles (plus long-press isolation) synced live to the expense list while open.
- **Synology NAS Hyper Backup & Snapshot Ready**: PocketBase stores all data and collections as SQLite files in a single folder (`pb_data/`), enabling seamless automatic backups with Synology Hyper Backup or Btrfs snapshots. Full NAS-level recovery is guaranteed without tedious in-app backup steps.
- **1-Click Excel/CSV Export**: Direct client-side UTF-8 BOM CSV generation formatted for instant opening in Microsoft Excel and Apple Numbers.
- **PWA Offline Service Worker**: Built-in service worker (`sw.js`) caching assets for instant loading even on spotty Wi-Fi or offline environments.
- **Adaptive Hybrid Interface & Dark Mode**:
  - **MacBook / PC**: Desktop table layout with sortable column headers (`<thead>`), live summary bar, unified Add Expense dialog with manual & AI extraction tabs, and keyboard shortcuts (`Shift+Enter`, `Cmd+Enter`, `Ctrl+Enter`, `Escape`, `Meta+Backspace`).
  - **iPad / iPhone**: Touch cards with category badges, consistent icon-based edit and delete buttons, safe-area support, and the same unified Add Expense dialog alongside bottom-sheet search and analytics drawers.
  - **Dark Mode**: Automatic system-wide dark palette support via `prefers-color-scheme: dark`.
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

### 3. Launch Container (Local Build or Pre-built GHCR Image)
```bash
# Option A: Build locally from source
docker compose up -d --build

# Option B: Use pre-built multi-arch GHCR image (Synology DSM one-button update ready)
GITHUB_REPO=<your-github-username>/expense_tracker docker compose -f docker-compose.ghcr.yml up -d
```
PocketBase will boot in milliseconds, auto-apply migrations (`items` and `options` collections), and seed default categories.

### 4. Automated Docker Distribution (Forgejo `production` → GitHub `main` → GHCR)
To enable one-button image updates in **Synology DSM Container Manager**:
1. Create a `production` branch in Forgejo and a **public** GitHub repository (e.g., `<your-github-username>/expense_tracker`).
2. In Forgejo **Repository Settings → Mirror Settings → Push Mirror**, configure a push mirror targeting your GitHub repository (using a GitHub PAT with `repo` scope) and sync `production` (and release tags `v*.*.*`) to GitHub's `main`.
3. Whenever `production` or a `v*.*.*` tag is mirrored to GitHub, `.github/workflows/docker-publish.yml` automatically builds `linux/amd64` and `linux/arm64` images and publishes them to `ghcr.io/<your-github-username>/expense_tracker:latest` (and versioned tags).
4. In Synology DSM **Container Manager**, pull/update the `:latest` image with one click.

#### 💡 Synology NAS Deployment Troubleshooting (release-assets.githubusercontent.com DNS error)
If `docker build` fails on your NAS with `Could not resolve host: release-assets.githubusercontent.com`:
- The updated `Dockerfile` automatically injects public DNS resolvers (`8.8.8.8`, `1.1.1.1`, `168.126.63.1`) and multi-CDN mirrors (`ghproxy.net`, `mirror.ghproxy.com`, etc.).
- Run:
  ```bash
  docker compose build --no-cache
  docker compose up -d
  ```
- **Host Network Build**: If Synology's internal Docker bridge network blocks external DNS completely, build with host network:
  ```bash
  docker build --network=host -t expense-tracker .
  docker compose up -d
  ```
- **Offline / Air-Gapped Fallback**: You can also download `pocketbase_0.40.6_linux_amd64.zip` (or `pocketbase`) on your PC, place it into the project's `bin/` directory, and run `docker compose up -d --build`. The build will automatically use the local file without downloading anything from GitHub.

---

## Upgrading & Migrating from Previous Versions

If you were using the previous SvelteKit + SQLite version of ExpenseTracker with `data/db.sqlite`, this version provides **3 seamless migration paths** with an **automatic category option harvesting guarantee**:

### 🎯 Automatic Option Harvesting Guarantee
> **Never lose your custom categories!**  
> In the previous version, you may have used custom expense categories (`Kind`), family members (`Owner`), payment methods (`Method`), or countries (`Country`) directly in expenses that were not registered in the legacy options table.  
> Our migration engine performs **deep option harvesting**: it analyzes both the legacy `options` table **and** every historical expense row in `items` (or uploaded CSV), automatically registering any previously used categories into PocketBase without duplicates.

---

### Method 0: Zero-Click Automatic Startup Migration (Easiest)
If you place your previous `db.sqlite` file in the project's `./data/` folder:
1. Ensure the file is at `./data/db.sqlite` (or mount `- ./data:/pb/data:ro` in Docker Compose).
2. Start the app and open `http://<NAS-IP>:8193` in your browser.
3. On first startup, the application detects `./data/db.sqlite`, automatically migrates all records and custom options in the background, and refreshes the view. Zero clicks required!

---

### Method 1: Web UI Drag & Drop Migration (Recommended)
You can migrate SQLite database files (`db.sqlite`, `.db`) directly in the browser by dragging and dropping:
1. **Full-Screen Drag & Drop**: Drag a `db.sqlite` or `.db` file anywhere onto the browser window to activate the full-screen drop overlay; releasing the file opens the migration modal and starts importing immediately.
2. **Settings Modal Dropzone**:
   - Click the **⚙️ (Settings)** button in the navigation dock.
   - Select the **📦 Migration & Backup** tab.
   - Drag and drop your file onto the **🗄️ SQLite DB Dropzone** or click **Browse File**.
   - Review the file details (name, size, type) and click **🚀 Run Migration**.
   - A progress bar displays the imported expense count, newly harvested categories, and skipped duplicates, and the main list updates immediately.
   - *(CSV files can also be dragged and dropped into the same dropzone for import.)*

---

### Method 2: Command Line Migration (CLI)
For NAS administrators who prefer running migrations via terminal:
```bash
# Migrate from default ./data/db.sqlite
npm run migrate

# Or specify a custom database path
npm run migrate /path/to/previous/db.sqlite
```

---

### Synology Hyper Backup & NAS Snapshot Backup Guide
PocketBase stores all expense records, settings, and categories in a single SQLite database file (`data.db`) inside the **`pb_data/`** directory at the project root.
- **Synology Hyper Backup**: Include the ExpenseTracker directory (or volume-mounted `pb_data/`) in your Synology DSM Hyper Backup task to securely back up daily/weekly incremental snapshots to cloud or external storage.
- **Btrfs Snapshot Replication**: On Btrfs volumes, snapshots allow instant point-in-time rollback in seconds.
- Leverage your NAS's built-in volume backup instead of manual in-app JSON export/import workflows.

---

### 🗄️ 1-Click SQLite DB & CSV Export (Export & Backup)
Download the full database or an Excel-compatible CSV file at any time in one click for local archiving or review:
- **SQLite DB Download (`.db`)**:
  - Click the download button in **⚙️ Settings ➔ 📦 Migration & Backup** or press **`Alt + D`** to download a standalone SQLite database (`expenses_YYYY-MM-DD.db`) containing all `items` and `options`.
  - Because it is a clean checkpointed SQLite snapshot with no WAL locks, you can open it directly in [DB Browser for SQLite](https://sqlitebrowser.org/) or drag & drop it into another instance to restore or migrate.
- **Excel CSV Export (`.csv`)**:
  - Click the CSV export button in **⚙️ Settings ➔ 📦 Migration & Backup** or press **`Alt + E`** to export a UTF-8 BOM CSV file compatible with Excel, Google Sheets, and Apple Numbers without character encoding issues.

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
3. Tap **Add to Home Screen**.
4. An app icon titled **Expenses** will appear on your home screen, launching in full-screen standalone mode without browser bars.

---

## Desktop Keyboard Shortcuts (MacBook / PC)

ExpenseTracker provides a full suite of desktop productivity shortcuts designed for both **Mac** and **Windows / Linux** computers:

| Mac Shortcut | Windows / Linux | Action | Description |
| :--- | :--- | :--- | :--- |
| `Shift + Enter` | `Shift + Enter` | **Toggle Add Dialog** | Open or close the unified Add Expense modal dialog |
| `Cmd + Enter` | `Ctrl + Enter` | **Submit / Search** | Submit expense item or AI extraction (in Add dialog) or execute search query |
| `Alt + S` | `Alt + S` | **Daily Chart** | Expand or collapse `<expense-stats>` daily stacked category bar chart |
| `Alt + E` | `Alt + E` | **Export CSV** | 1-Click instant UTF-8 BOM CSV download |
| `Alt + D` | `Alt + D` | **Export DB** | 1-Click instant standalone SQLite database (.db) download |
| `Alt + H` | `Alt + H` | **Toggle Total Bar** | Toggle hide / show for bottom total amount bar |
| `Escape` | `Escape` | **Dismiss / Reset** | Close open modal (Settings or Edit) / Reset search filters |
| `Cmd + Backspace` | `Ctrl + Backspace` | **Delete Latest** | Delete the latest expense record (safely ignored in text inputs) |

---

## Git Tagging & Forgejo Release Management

This repository follows [Semantic Versioning (SemVer)](https://semver.org/) and is optimized for turnkey tag and release tracking on **Forgejo** (self-hosted Git forge).

### Version Milestones in this Repository
- **`v1.0.0`**: Legacy SvelteKit + SQLite monolithic version.
- **`v2.0.0`**: Major architecture rewrite with PocketBase (Go + SQLite) and native Vanilla Web Components (0 npm runtime dependencies).
- **`v2.1.0`**: Minor feature release introducing reactive store (`store.js`), modular CSS, option harvesting migration, monthly budget gauge, and desktop keyboard suite.
- **`v2.1.1`**: Hotfix release introducing mobile display collapsible top input drawer (`.btn-mobile-toggle`) and card list maximization.

---

### Recommended Tagging & Release Workflow for Forgejo

#### 1. Create an Annotated Tag
Always use **annotated tags** (`-a`) so author, timestamp, and release summary are captured:
```bash
git tag -a v2.1.2 -m "Release v2.1.2: Brief summary of hotfix or feature"
```

#### 2. Push with Automatic Tag Tracking
To avoid typing `--tags` on every push, `push.followTags` is enabled in this repository:
```bash
# Push your branch along with its reachable annotated tags to Forgejo
git push origin main
```
*(Or push manually: `git push origin main --tags`)*

#### 3. Publish Release in Forgejo Web UI
1. Navigate to your repository in Forgejo: `https://<forgejo-host>/junghun/expense_tracker`.
2. Click the **Releases** tab (or **Tags**).
3. Next to your newly pushed tag, click **"New Release from Tag"**.
4. Click **"Generate Release Notes"** — Forgejo will automatically parse commit messages since the previous tag into a clean Markdown changelog!
5. Click **"Publish Release"**.

#### 4. Useful Git Tag Commands
```bash
# List all tags with release annotations
git tag -l -n

# Inspect a specific tag
git show v2.1.1

# Delete a tag locally
git tag -d v2.1.1

# Delete a tag remotely from Forgejo
git push origin --delete v2.1.1
```

---

## Architecture & Directory Structure

```
.
├── .forgejo/                # Forgejo Issue Templates
│   └── ISSUE_TEMPLATE/      # Structured issue forms (Bug, Feature, Migration)
│       ├── bug_report.md
│       ├── feature_request.md
│       └── data_migration.md
├── .devcontainer/           # VS Code / Cursor Dev Container configuration
│   ├── devcontainer.json    # Container definitions & extension recommendations
│   ├── Dockerfile           # Multi-arch development container
│   └── setup.sh             # Automatic PocketBase binary downloader & bootstrapper
├── docker-compose.yml       # Production Docker Compose for NAS (ports 8193:8090)
├── Dockerfile               # Alpine-based PocketBase container (~40MB)
├── .env.example             # Environment template (PORT=8193)
├── pb_migrations/           # Auto-migrations creating items & options collections
│   └── 1793903443_init_schema.js
├── pb_hooks/                # PocketBase Goja JS hooks
│   ├── items.pb.js          # Server-side arithmetic price parsing
│   └── migrate.pb.js        # SQLite migration & option harvesting engine
├── pb_data/                 # Persistent SQLite database directory (.gitignore)
├── public/                  # Frontend static files (Vanilla Web Components)
│   ├── index.html           # SPA entry point with PWA meta tags
│   ├── manifest.json        # Web app manifest
│   ├── sw.js                # Offline PWA service worker (Cache API)
│   ├── css/                 # Modular, decoupled styling architecture
│   │   ├── app.css          # Entry point importing modular stylesheets
│   │   ├── base.css         # Reset, CSS variables, typography & dark theme
│   │   ├── layout.css       # App shell, responsive sidebars & headers
│   │   ├── forms.css        # Single-DOM Add/Search forms & price math badges
│   │   ├── table.css        # Desktop table & mobile card layouts
│   │   ├── stats.css        # Daily stacked category bar chart & toggle pills
│   │   └── modals.css       # Edit modal, options manager & Drag & Drop migration UI
│   └── js/
│       ├── api.js           # PocketBase REST & SSE Realtime client
│       ├── store.js         # Reactive unidirectional state store (pub/sub)
│       └── components/
│           ├── expense-app.js     # <expense-app> layout shell & hotkey router
│           ├── expense-add.js     # <expense-add> unified tabbed add modal (manual + AI image/text)
│           ├── expense-search.js  # <expense-search> filter & month navigator
│           ├── expense-list.js    # <expense-list> table (MacBook) & cards (iPhone)
│           ├── expense-stats.js   # <expense-stats> daily stacked chart & category toggles
│           ├── expense-modal.js   # <expense-modal> item edit dialog
│           ├── expense-options.js # <expense-options> category manager & Drag & Drop migration
│           └── mode-toast.js      # <mode-toast> mode indicator alert
├── scripts/
│   └── migrate-legacy.js    # Node.js CLI migration utility (npm run migrate)
└── test/
    └── pocketbase.test.js   # End-to-end integration test suite
```

---

## License
MIT
