# Development

## Local Setup

### Option 1: VS Code / Cursor Dev Container (Recommended)
1. Open the `expense_tracker` folder in VS Code or Cursor.
2. Run **Dev Containers: Reopen in Container** (`.devcontainer/devcontainer.json`).
3. Port `8193` is forwarded automatically and `.devcontainer/setup.sh` bootstraps PocketBase.
4. Start the dev server:
   ```bash
   npm run dev
   ```

### Option 2: Local CLI
Requires Node.js (ES Modules) and the `./bin/pocketbase` binary.

```bash
# Run development server (--dev mode on 0.0.0.0:8193)
npm run dev

# Run production-like server
npm start

# Run automated tests
npm test

# Run CLI legacy SQLite migration
npm run migrate
```

---

## Testing

`npm test` runs two test suites sequentially:
1. `node test/theme.test.js` — Verifies theme preference persistence and `system`/`light`/`dark` resolution.
2. `node test/pocketbase.test.js` — Spawns an isolated PocketBase instance on port `8099` (`/tmp/pb_e2e_data`) plus a mock Gemini HTTP server on port `18998` to test:
   - CRUD operations, price arithmetic parsing, and SSE/filter behavior
   - Installment creation and scoped deletion
   - Legacy SQLite migration & option harvesting
   - Database export (`.db`), CSV generation, and reset modes
   - AI settings, connectivity test, and receipt/text extraction
   - Frontend utility modules (`public/js/utils/*`) and `ExpenseStore`

---

## Git Tagging & Forgejo Release Workflow

This repository follows Semantic Versioning (`v3.7.0` is the current release).

1. **Create an annotated tag**:
   ```bash
   git tag -a v3.7.1 -m "Release v3.7.1: Summary of changes"
   ```
2. **Push commits and tags**:
   ```bash
   git push origin main --tags
   ```
   *(If `push.followTags` is enabled, `git push origin main` pushes reachable annotated tags automatically.)*
3. **Publish on Forgejo**:
   - Open the repository **Releases** (or **Tags**) tab on Forgejo.
   - Click **New Release from Tag**, use **Generate Release Notes**, and click **Publish Release**.
