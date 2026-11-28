export const LAST_SEEN_UPDATE_STORAGE_KEY = 'expense_last_seen_update_version';

const MINOR_VERSION_REGEX = /^v?(\d+)\.(\d+)\.0(?:\.md)?$/i;

/**
 * Parse a 0.1.0 minor release version string (e.g. "3.14.0", "v3.14.0", "v3.14.0.md").
 * Patch versions (e.g. "3.13.1") return null.
 */
export function parseMinorUpdateVersion(value) {
  const raw = String(value || '').trim();
  const match = MINOR_VERSION_REGEX.exec(raw);
  if (!match) return null;

  const major = Number(match[1]);
  const minor = Number(match[2]);
  if (!Number.isFinite(major) || !Number.isFinite(minor)) return null;

  const version = `${major}.${minor}.0`;
  return {
    major,
    minor,
    version,
    tag: `v${version}`
  };
}

/**
 * Compare two minor versions descending (newest first). Invalid versions sort last.
 */
export function compareMinorVersionsDesc(a, b) {
  const parsedA = parseMinorUpdateVersion(typeof a === 'object' && a !== null ? (a.version || a.tag || a.filename) : a);
  const parsedB = parseMinorUpdateVersion(typeof b === 'object' && b !== null ? (b.version || b.tag || b.filename) : b);

  if (!parsedA && !parsedB) return 0;
  if (!parsedA) return 1;
  if (!parsedB) return -1;

  if (parsedB.major !== parsedA.major) return parsedB.major - parsedA.major;
  return parsedB.minor - parsedA.minor;
}

/**
 * Return true when latestVersion is a valid 0.1.0 release newer than lastSeenVersion.
 */
export function isNewerMinorVersion(latestVersion, lastSeenVersion) {
  const latest = parseMinorUpdateVersion(latestVersion);
  if (!latest) return false;

  const lastSeen = parseMinorUpdateVersion(lastSeenVersion);
  if (!lastSeen) return true;

  if (latest.major !== lastSeen.major) return latest.major > lastSeen.major;
  return latest.minor > lastSeen.minor;
}

/**
 * Safely read the last seen minor update version from storage.
 */
export function getLastSeenUpdateVersion(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage || typeof storage.getItem !== 'function') return '';
  try {
    return String(storage.getItem(LAST_SEEN_UPDATE_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

/**
 * Safely persist the last seen minor update version to storage.
 */
export function setLastSeenUpdateVersion(version, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  const parsed = parseMinorUpdateVersion(version);
  if (!parsed) return '';
  if (storage && typeof storage.setItem === 'function') {
    try {
      storage.setItem(LAST_SEEN_UPDATE_STORAGE_KEY, parsed.version);
    } catch {}
  }
  return parsed.version;
}

/**
 * Return true if the updates list contains a 0.1.0 release newer than lastSeenVersion.
 */
export function hasUnreadUpdates(updates = [], lastSeenVersion = '') {
  if (!Array.isArray(updates) || updates.length === 0) return false;
  const valid = updates
    .map((u) => parseMinorUpdateVersion(typeof u === 'object' && u !== null ? (u.version || u.tag || u.filename) : u))
    .filter(Boolean)
    .sort(compareMinorVersionsDesc);

  if (valid.length === 0) return false;
  return isNewerMinorVersion(valid[0].version, lastSeenVersion);
}
