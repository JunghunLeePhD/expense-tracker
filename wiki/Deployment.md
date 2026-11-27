# Deployment

ExpenseTracker is designed for turnkey deployment on home NAS servers (Synology, QNAP, TrueNAS, Unraid) or any Docker host.

---

## Docker Compose (Recommended)

1. **Clone the repository**:
   ```bash
   git clone ssh://git@ds920eda.crayfish-kitefin.ts.net:3922/nas/expense_tracker.git
   cd expense_tracker
   ```

2. **Configure environment (optional)**:
   ```bash
   cp .env.example .env
   ```
   The default host port is `8193` (mapped to container port `8090` in `docker-compose.yml`).

3. **Build and start**:
   ```bash
   docker compose up -d --build
   ```
   PocketBase boots immediately, applies `pb_migrations/`, and exposes:
   - **Web App**: `http://<NAS-IP>:8193`
   - **PocketBase Admin UI**: `http://<NAS-IP>:8193/_/`

### Volumes & Healthcheck
In `docker-compose.yml`:
- `./pb_data:/pb/pb_data` — Persistent SQLite database (`data.db`) and PocketBase state.
- `./data:/pb/data:ro` — Read-only mount for optional automatic legacy `db.sqlite` startup migration.
- **Healthcheck**: Polls `http://localhost:8090/api/health` every 30s.

---

## NAS Build Troubleshooting

### Offline / Air-Gapped Builds
The `Dockerfile` checks `/tmp/local_bin/` (copied from `bin/`) before attempting any network download. Because `bin/pocketbase_linux_amd64.zip` and `bin/pocketbase_linux_arm64.zip` are included in the repository, Docker builds work without GitHub access.

### DNS / GitHub Download Errors on Synology NAS
If building without local binaries and `release-assets.githubusercontent.com` fails to resolve:
- `Dockerfile` injects public DNS resolvers (`8.8.8.8`, `1.1.1.1`, `168.126.63.1`) and retries across multiple CDN mirrors.
- If Synology's bridge network blocks external DNS during build, use host networking:
  ```bash
  docker build --network=host -t expense-tracker .
  docker compose up -d
  ```

---

## Accessing from Family Devices

- **Family Web App**: Open `http://<NAS-LOCAL-IP>:8193` (open access, no family login required).
- **PocketBase Admin**: Open `http://<NAS-LOCAL-IP>:8193/_/` to create your superuser account, inspect collections, and manage backups.
- **iPhone / iPad App Installation (PWA)**:
  1. Open `http://<NAS-LOCAL-IP>:8193` in **Safari**.
  2. Tap **Share** ➔ **Add to Home Screen**.
  3. Launch **Expenses** in standalone full-screen mode.
