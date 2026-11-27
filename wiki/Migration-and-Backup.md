# Migration & Backup

## Migrating from Legacy SQLite (`db.sqlite`)

ExpenseTracker supports migrating from the legacy SvelteKit + SQLite `db.sqlite` format with **automatic option harvesting**—meaning any `Currency`/`Country`, `Kind`, `Method`, or `Owner` value found in historical `items` rows is automatically registered in `options` without duplicates.

### Method 1: Zero-Click Startup Migration
1. Place your legacy database at `./data/db.sqlite` (mounted read-only as `/pb/data:ro` in `docker-compose.yml`).
2. Start ExpenseTracker and open the web UI; it detects `./data/db.sqlite` on startup and imports records automatically.

### Method 2: Web UI Drag & Drop (`.db` or `.csv`)
- **Full-Screen Drop**: Drag a `db.sqlite`, `.db`, or `.csv` file anywhere onto the browser window to open the migration dialog and import immediately.
- **Settings Modal**: Open **Settings ➔ Migration & Backup**, drop or browse for your file, and click **Run Migration**.

### Method 3: Command Line (`npm run migrate`)
```bash
# Migrate from default ./data/db.sqlite
npm run migrate

# Or specify a custom file path
npm run migrate /path/to/db.sqlite
```

---

## Export & Backup

### 1-Click SQLite Database Export (`.db`)
- Press **`Alt + D`** or use **Settings ➔ Migration & Backup**.
- Calls `GET /api/export-db` to download a clean, checkpointed SQLite snapshot (`expenses_YYYY-MM-DD.db`) with no WAL locks—ready to open in DB Browser for SQLite or re-import later.

### 1-Click Excel CSV Export (`.csv`)
- Press **`Alt + E`** or use **Settings ➔ Migration & Backup**.
- Generates a UTF-8 BOM CSV client-side (fetching all paginated items if needed via `fetchAllItemsForExport`) for clean character rendering in Microsoft Excel, Apple Numbers, and Google Sheets.

### NAS-Level Backups
All runtime data lives in `pb_data/data.db`:
- **Synology Hyper Backup**: Back up the `pb_data/` directory on a daily/weekly schedule.
- **Btrfs Snapshots**: Enable Btrfs snapshot replication on the volume containing `pb_data/` for instant point-in-time rollback.
