# Architecture

ExpenseTracker (`v3.7.0`) uses a **zero-build, modular monolith** architecture: a single PocketBase Go binary serves the SQLite database, custom Goja JS hooks, SSE realtime events, and static Vanilla Web Components.

```mermaid
flowchart LR
    Browser["Browser / PWA (MacBook, iPad, iPhone)"]
    SW["Service Worker (sw.js)"]
    Store["ExpenseStore (store.js)"]
    API["API Client (api.js + utils/*)"]
    PB["PocketBase Go Server (:8090 / :8193)"]
    Hooks["Goja JS Hooks (pb_hooks/*.pb.js)"]
    DB[("SQLite (pb_data/data.db)")]

    Browser --> SW
    Browser --> Store
    Store --> API
    API -->|REST & SSE| PB
    PB --> Hooks
    Hooks --> DB
    PB --> DB
```

---

## Directory Structure

```text
.
├── .devcontainer/           # VS Code / Cursor Dev Container (Dockerfile, devcontainer.json, setup.sh)
├── .forgejo/                # Forgejo Issue Templates (bug_report, feature_request, data_migration)
├── bin/
│   ├── migrate-legacy.js    # CLI legacy SQLite migration script (npm run migrate)
│   └── pocketbase_*.zip     # Bundled PocketBase binaries (amd64 / arm64) for offline builds
├── data/                    # Optional legacy db.sqlite location for zero-click startup migration
├── pb_data/                 # Persistent SQLite database directory (gitignored)
├── pb_hooks/                # PocketBase Goja JS server hooks & shared helpers
│   ├── pb_shared.js         # Shared date, price, installment, option & SQLite extraction helpers
│   ├── ai_shared.js         # Gemini AI settings, prompt & response parsing helpers
│   ├── ai.pb.js             # /api/ai/settings, /api/ai/test, /api/ai/analyze
│   ├── export.pb.js         # /api/export-db (checkpointed .db snapshot download)
│   ├── installments.pb.js   # /api/installments & /api/installments/delete
│   ├── items.pb.js          # onRecordCreate / onRecordUpdate hooks for items
│   ├── migrate.pb.js        # /api/migrate-legacy
│   └── reset.pb.js          # /api/reset-data
├── pb_migrations/           # Ordered PocketBase schema & index migrations
├── public/                  # Static frontend served from pb_public/
│   ├── index.html           # SPA entry point
│   ├── manifest.json        # PWA manifest
│   ├── sw.js                # Offline PWA Service Worker (cache: expense-tracker-v3.7.0)
│   ├── css/                 # Modular CSS (app, base, layout, forms, table, stats, modals)
│   └── js/
│       ├── api.js           # PocketBase REST/SSE client & utility re-exports
│       ├── store.js         # Reactive unidirectional pub/sub store
│       ├── utils/           # Pure domain utility modules
│       │   ├── csv.js
│       │   ├── date.js
│       │   ├── form-helpers.js
│       │   ├── format.js
│       │   ├── installment.js
│       │   ├── spotlight.js
│       │   └── stats.js
│       └── components/      # Autonomous Vanilla Web Components
│           ├── expense-app.js
│           ├── expense-add.js
│           ├── expense-search.js
│           ├── expense-list.js
│           ├── expense-stats.js
│           ├── expense-modal.js
│           ├── expense-options.js
│           ├── loading-progress-bar.js
│           └── mode-toast.js
└── test/
    ├── pocketbase.test.js   # Full E2E integration tests with PocketBase & mock Gemini server
    └── theme.test.js        # Theme preference & resolution tests
```

---

## Frontend Architecture

### Reactive Store (`public/js/store.js`)
`ExpenseStore` manages application state (`items`, `options`, `groupedOptions`, `filters`, `sort`, `pagination`, `themePreference`, `activeTheme`, `realtimeStatus`, modal/sheet visibility) using a lightweight pub/sub listener map.

### Web Components (`public/js/components/`)
- `<expense-app>` (`expense-app.js`) — Application shell, navigation dock, global keyboard shortcut router, drag-and-drop file overlay, and SSE realtime lifecycle.
- `<expense-add>` (`expense-add.js`) — Unified Add Expense modal with Manual Entry (including installment splitting) and AI Receipt/Text extraction tabs.
- `<expense-search>` (`expense-search.js`) — Month/period navigator, Spotlight-style filter bar, and mobile search sheet.
- `<expense-list>` (`expense-list.js`) — Sortable desktop table (`<thead>`) and responsive mobile touch cards with live summary bar.
- `<expense-stats>` (`expense-stats.js`) — Collapsible daily stacked category bar chart per currency with proportion-ordered multi-select category toggles.
- `<expense-modal>` (`expense-modal.js`) — Item edit dialog with installment awareness.
- `<expense-options>` (`expense-options.js`) — Settings modal for managing categories (`Currency`, `Kind`, `Method`, `Owner`), Gemini AI settings, theme selection, and Drag & Drop migration/backup.
- `<loading-progress-bar>` (`loading-progress-bar.js`) & `<mode-toast>` (`mode-toast.js`) — Progress feedback and mode notifications.

### Service Worker (`public/sw.js`)
- **Static Assets**: Stale-While-Revalidate (`CACHE_NAME = 'expense-tracker-v3.7.0'`), pre-caching all HTML, CSS, JS components, and `js/utils/*.js` modules.
- **API Calls (`/api/*`)**: Network-First with graceful offline JSON fallback (`503`).
- **SSE (`/api/realtime`) & Non-GET**: Bypassed directly to the network.
