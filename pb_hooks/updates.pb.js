/// <reference path="../pb_data/types.d.ts" />

/**
 * PocketBase JS Hook for Release Update Notices
 * Serves 0.1.0 minor release note files from the repository's `updates/` directory.
 * Patch updates (0.0.1) and non-release files (e.g. README.md) are ignored.
 */

routerAdd("GET", "/api/updates", (e) => {
  try {
    const candidates = [
      $filepath.join(__hooks, "..", "updates"),
      "/pb/updates",
      "./updates"
    ];

    let updatesDir = "";
    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      try {
        const info = $os.stat(candidate);
        if (info && info.isDir()) {
          updatesDir = candidate;
          break;
        }
      } catch (_) {}
    }

    e.response.header().set("Cache-Control", "no-store");

    if (!updatesDir) {
      return e.json(200, {
        success: true,
        latestVersion: null,
        updates: []
      });
    }

    const entries = $os.readDir(updatesDir) || [];
    const parsedUpdates = [];
    const minorFileRegex = /^v?(\d+)\.(\d+)\.0\.md$/i;

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!entry || entry.isDir()) continue;

      const filename = String(entry.name() || "");
      const match = minorFileRegex.exec(filename);
      if (!match) continue;

      const major = Number(match[1]);
      const minor = Number(match[2]);
      const version = `${major}.${minor}.0`;
      const tag = `v${version}`;

      let content = "";
      try {
        const rawBytes = $os.readFile($filepath.join(updatesDir, filename));
        content = String(toString(rawBytes) || "")
          .replace(/\r\n/g, "\n")
          .trim();
      } catch (_) {
        continue;
      }

      const titleMatch = /^#\s+(.+)$/m.exec(content);
      const title = titleMatch ? titleMatch[1].trim() : `${tag} 업데이트`;

      parsedUpdates.push({
        version,
        tag,
        major,
        minor,
        filename,
        title,
        content
      });
    }

    parsedUpdates.sort((a, b) => {
      if (b.major !== a.major) return b.major - a.major;
      return b.minor - a.minor;
    });

    const updates = parsedUpdates.map((item) => ({
      version: item.version,
      tag: item.tag,
      filename: item.filename,
      title: item.title,
      content: item.content
    }));

    return e.json(200, {
      success: true,
      latestVersion: updates.length > 0 ? updates[0].version : null,
      updates
    });
  } catch (err) {
    return e.json(500, {
      success: false,
      error: String(err)
    });
  }
});
