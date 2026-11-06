/// <reference path="../pb_data/types.d.ts" />

/**
 * PocketBase JS Hook for Database Export
 * Serves clean, standalone, fully checkpointed SQLite database (.db) downloads
 */

routerAdd("GET", "/api/export-db", (e) => {
  try {
    const dataDir = $app.dataDir();
    const dbPath = $filepath.join(dataDir, "data.db");

    try {
      $os.stat(dbPath);
    } catch (_) {
      return e.json(404, { success: false, error: "데이터베이스 파일을 찾을 수 없습니다." });
    }

    const tempDir = $os.tempDir();
    const tempFileName = "expenses_export_" + $security.randomString(6) + ".db";
    const tempPath = $filepath.join(tempDir, tempFileName);

    // Run VACUUM INTO to create a safe, fully checkpointed, single-file SQLite database
    // and clean up any stale temporary export files
    const pyScript = `
import sqlite3, os, sys, glob
src = sys.argv[1]
dst = sys.argv[2]
temp_dir = os.path.dirname(dst)

# Clean up older export files to prevent disk usage accumulation
for old_f in glob.glob(os.path.join(temp_dir, 'expenses_export_*.db')):
    try:
        os.remove(old_f)
    except Exception:
        pass

conn = sqlite3.connect(src)
conn.execute(f"VACUUM INTO '{dst}'")
conn.close()
print("OK")
`;

    const cmd = $os.cmd("python3", "-c", pyScript, dbPath, tempPath);
    const out = toString(cmd.output());

    if (!out || !out.includes("OK")) {
      return e.json(500, {
        success: false,
        error: "데이터베이스 백업 스냅샷 생성에 실패했습니다: " + out
      });
    }

    // Format filename with current date: expenses_YYYY-MM-DD.db
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    const downloadFilename = `expenses_${yyyy}-${mm}-${dd}.db`;

    e.response.header().set("Content-Type", "application/x-sqlite3");
    e.response.header().set("Content-Disposition", `attachment; filename="${downloadFilename}"`);

    return e.fileFS($os.dirFS(tempDir), tempFileName);
  } catch (err) {
    return e.json(500, { success: false, error: String(err) });
  }
});
