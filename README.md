# ExpenseTracker 💰

An ultra-fast, lightweight family expense tracking application combining a **PocketBase Go + SQLite** backend with a native **Vanilla Web Components** frontend. Packaged for turnkey deployment on home **NAS servers** (Synology, QNAP, TrueNAS, Unraid, or any Docker host) via **Docker Compose**, with full **VS Code Dev Container** support for local development.

Designed for family access across **MacBook**, **iPad**, and **iPhone**.

---

## Why this Architecture?

- **Go Backend Speed & Low Footprint**: Powered by PocketBase—a compiled Go binary embedding SQLite. The container image is just **~40MB** and runs using only **~15MB of RAM** on your NAS (compared to 150MB+ for traditional runtimes).
- **Zero-Dependency Vanilla Web Components**: Standard browser Custom Elements (`<expense-app>`, `<expense-add>`, `<expense-search>`, `<expense-list>`, `<expense-stats>`, `<expense-modal>`, `<expense-options>`). Zero build pipelines, zero npm dependencies in production.
- **Reactive Unidirectional Store**: Lightweight pub/sub state manager (`store.js`) coordinating data across all autonomous components without framework overhead.
- **Realtime Multi-Device Sync**: Built-in Server-Sent Events (SSE). When Dad adds a receipt on his MacBook, Mom's iPhone immediately displays the new item without refreshing!
- **Month & Period Navigator**: One-click cycling (`◀ 2026년 11월 ▶`) and quick presets (`이번 달`, `지난 달`, `전체`) with auto-scoped date filtering.
- **Monthly Budget & Spending Target Gauge**: Set custom monthly budgets in `<expense-stats>` with live visual progress bars, percentage alerts, and daily recommended spending calculations.
- **Visual Spending Breakdown**: Collapsible `<expense-stats>` analytics panel detailing spending by Category (`Kind`) and Family Member (`Owner`) with interactive proportion bars.
- **1-Click Backup & JSON Snapshot Restore**: Full database backup and restore (`expenses_backup_*.json`) with one click from settings for total peace of mind.
- **1-Click Excel/CSV Export**: Direct client-side UTF-8 BOM CSV generation formatted for instant opening in Microsoft Excel and Apple Numbers.
- **PWA Offline Service Worker**: Built-in service worker (`sw.js`) caching assets for instant loading even on spotty Wi-Fi or offline environments.
- **Adaptive Hybrid Interface & Dark Mode**:
  - **MacBook / PC**: Desktop table layout with sortable column headers (`<thead>`), live summary bar, and keyboard shortcuts (`Shift+Enter`, `Cmd+Enter`, `Ctrl+Enter`, `Alt+Enter`, `Escape`, `Meta+Backspace`).
  - **iPad / iPhone**: Touch cards with category badges, numeric keypad inputs, and safe-area support. Features a **collapsible top input drawer** that maximizes screen height for the item list, expanding on demand via header tabs (`➕ 추가`, `🔍 검색`) or toggle button, and auto-collapsing upon receipt submission.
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

### 3. Launch Container
```bash
docker compose up -d
```
PocketBase will boot in milliseconds, auto-apply migrations (`items` and `options` collections), and seed default categories.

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

### Method 1: In-App UI Migration (Settings Modal)
You can trigger migration or upload files at any time directly in the web app:
1. Open the Web App (`http://<NAS-IP>:8193`).
2. Click **⚙️ (Options)** in the desktop sidebar or mobile header.
3. Select the **📦 데이터 마이그레이션 (Data Migration)** tab.
4. Choose your preferred source:
   - **Click "가져오기 실행"**: Directly reads and imports `./data/db.sqlite` with real-time status and row count alerts.
   - **Upload Legacy CSV**: Drag & drop or select any previously exported CSV file (`items.csv`). The app automatically parses columns, dates, prices, and harvests categories.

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

### Backup & Restore (JSON Snapshot)
In the **⚙️ Options ➔ 📦 데이터 마이그레이션** tab, you can also:
- **전체 JSON 백업 다운로드**: Save a complete timestamped snapshot (`expenses_backup_YYYY-MM-DD.json`) of all expenses and options.
- **백업 파일 복원**: Restore any previous JSON snapshot with duplicate detection.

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

ExpenseTracker provides a full suite of desktop productivity shortcuts designed for both **Mac** and **Windows / Linux** computers:

| Mac Shortcut | Windows / Linux | Action | Description |
| :--- | :--- | :--- | :--- |
| `Shift + Enter` | `Shift + Enter` | **모드 전환 (Mode Toggle)** | Toggle between **Add** mode and **Search** mode |
| `Cmd + Enter` | `Ctrl + Enter` | **저장 / 검색 (Submit / Search)** | Submit expense item (in Add mode) or execute search query |
| `Alt / Option + Enter` | `Alt + Enter` | **조회 제한 (Toggle Limit)** | Toggle 1,000 items display limit on/off |
| `Alt + ◀` (ArrowLeft) | `Alt + ◀` (ArrowLeft) | **이전 달 (Previous Month)** | Cycle to previous month (`◀`) |
| `Alt + ▶` (ArrowRight) | `Alt + ▶` (ArrowRight) | **다음 달 (Next Month)** | Cycle to next month (`▶`) |
| `Alt + T` | `Alt + T` | **이번 달 (Current Month)** | Jump directly to today's current month preset |
| `Cmd + ,` or `Alt + O` | `Ctrl + ,` or `Alt + O` | **설정 모달 (Settings & Migration)** | Open / close category options & migration modal (⚙️) |
| `Alt + S` | `Alt + S` | **예산/통계 패널 (Stats & Budget)** | Expand or collapse `<expense-stats>` spending breakdown |
| `Alt + E` | `Alt + E` | **엑셀 CSV 내보내기 (Export CSV)** | 1-Click instant UTF-8 BOM CSV download |
| `Escape` | `Escape` | **닫기 / 초기화 (Dismiss / Reset)** | Close open modal (Settings or Edit) / Reset search filters |
| `Cmd + Backspace` | `Ctrl + Backspace` | **최근 내역 삭제 (Delete Latest)** | Delete the latest expense record (safely ignored in text inputs) |

---

## Git Tagging & Forgejo Release Management (태그 및 릴리즈 관리)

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
2. Click the **Releases (릴리즈)** tab (or **Tags**).
3. Next to your newly pushed tag, click **"릴리즈 작성 (New Release from Tag)"**.
4. Click **"릴리즈 노트 자동 생성 (Generate Release Notes)"** — Forgejo will automatically parse commit messages since the previous tag into a clean Markdown changelog!
5. Click **"릴리즈 배포 (Publish Release)"**.

#### 4. Automated CI/CD (Forgejo Actions)
A pre-configured Forgejo Actions workflow is included at [`.forgejo/workflows/release.yml`](.forgejo/workflows/release.yml):
- On any push or pull request to `main`: runs the PocketBase integration test suite (`npm test`).
- On any `v*` tag push: verifies tests and builds the production Docker container.

#### 5. Useful Git Tag Commands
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
├── .forgejo/                # Forgejo Actions & Issue Templates
│   ├── ISSUE_TEMPLATE/      # Structured issue forms (Bug, Feature, Migration)
│   │   ├── bug_report.md
│   │   ├── feature_request.md
│   │   └── data_migration.md
│   └── workflows/
│       └── release.yml      # Automated integration testing & Docker verification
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
│   │   ├── stats.css        # Monthly budget gauge, category & owner breakdown
│   │   └── modals.css       # Edit modal, options manager, migration & backup UI
│   └── js/
│       ├── api.js           # PocketBase REST & SSE Realtime client
│       ├── store.js         # Reactive unidirectional state store (pub/sub)
│       └── components/
│           ├── expense-app.js     # <expense-app> layout shell & hotkey router
│           ├── expense-add.js     # <expense-add> single-DOM responsive creator
│           ├── expense-search.js  # <expense-search> filter & month navigator
│           ├── expense-list.js    # <expense-list> table (MacBook) & cards (iPhone)
│           ├── expense-stats.js   # <expense-stats> budget gauge & spending analytics
│           ├── expense-modal.js   # <expense-modal> item edit dialog
│           ├── expense-options.js # <expense-options> category manager, migration & backup
│           └── mode-toast.js      # <mode-toast> mode indicator alert
├── scripts/
│   └── migrate-legacy.js    # Node.js CLI migration utility (npm run migrate)
└── test/
    └── pocketbase.test.js   # End-to-end integration test suite
```

---

## License
MIT
