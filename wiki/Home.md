# ExpenseTracker Wiki

Welcome to the **ExpenseTracker** (`v3.7.0`) documentation wiki for Forgejo.

ExpenseTracker is an ultra-fast, lightweight family expense tracking application combining a **PocketBase (Go + SQLite)** backend with a zero-dependency **Vanilla Web Components** frontend, packaged for turnkey deployment on home NAS servers via Docker Compose.

---

## Quick Navigation

- **[Features](Features)** — Multi-currency tracking, smart arithmetic pricing, installments, Gemini AI extraction, analytics chart, and realtime sync.
- **[Architecture](Architecture)** — Modular Web Components, reactive store, utility modules, PocketBase Goja hooks, and PWA service worker.
- **[Deployment](Deployment)** — Turnkey Docker Compose setup for NAS (Synology, QNAP, TrueNAS, Unraid), troubleshooting, and family device access.
- **[Development](Development)** — VS Code Dev Container, local CLI workflow, automated tests, and Forgejo release tagging.
- **[Database & Migrations](Database-and-Migrations)** — PocketBase collections (`items`, `options`, `ai_settings`), indexes, and schema history.
- **[API & Hooks](API-and-Hooks)** — Custom PocketBase endpoints (`/api/ai/*`, `/api/installments*`, `/api/export-db`, `/api/migrate-legacy`, `/api/reset-data`).
- **[Migration & Backup](Migration-and-Backup)** — Legacy SQLite migration paths, option harvesting, 1-click `.db`/`.csv` export, and NAS snapshots.
- **[Keyboard Shortcuts](Keyboard-Shortcuts)** — Desktop productivity shortcuts for macOS, Windows, and Linux.

---

## Tech Stack at a Glance

| Layer | Technology | Highlights |
| :--- | :--- | :--- |
| **Backend** | PocketBase `v0.40.6` (Go + SQLite) | Embedded SQLite, SSE realtime sync, Goja JS hooks, ~40MB Docker image, ~15MB RAM |
| **Frontend** | Vanilla Web Components (ES Modules) | Zero build pipeline, zero production npm dependencies, modular CSS & JS utilities |
| **State** | `ExpenseStore` (`public/js/store.js`) | Unidirectional pub/sub store with `localStorage` theme persistence |
| **AI (Optional)** | Google Gemini API | Receipt image & payment text extraction via `/api/ai/analyze` |
| **Offline / PWA** | Service Worker (`public/sw.js`) | Stale-While-Revalidate static shell caching, Network-First API calls |
| **Testing** | Node.js `node:test` / `assert` | Theme tests (`test/theme.test.js`) and full PocketBase E2E tests (`test/pocketbase.test.js`) |
