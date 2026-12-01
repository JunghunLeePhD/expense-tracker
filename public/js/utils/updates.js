import { escapeHtml } from './format.js';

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

function formatInlineUpdateMarkdown(text = '') {
  const codeTokens = [];
  const cleanText = String(text || '').replace(/\u0000/g, '');
  const withPlaceholders = cleanText.replace(/`([^`]+)`/g, (_, code) => {
    const token = `\u0000CODE_${codeTokens.length}\u0000`;
    codeTokens.push(`<code>${escapeHtml(code)}</code>`);
    return token;
  });

  return escapeHtml(withPlaceholders)
    .replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\u0000CODE_(\d+)\u0000/g, (_, idx) => codeTokens[Number(idx)] || '');
}

/**
 * Tokenize release update markdown into structural block tokens.
 */
export function tokenizeUpdateMarkdown(markdown = '', { stripLeadingH1 = true } = {}) {
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
  const tokens = [];
  let sawFirstNonEmpty = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      tokens.push({ type: 'blank' });
      continue;
    }

    if (!sawFirstNonEmpty) {
      sawFirstNonEmpty = true;
      if (stripLeadingH1 && /^#\s+(.+)$/.test(trimmed)) {
        continue;
      }
    }

    const h3Match = /^###\s+(.+)$/.exec(trimmed);
    if (h3Match) {
      tokens.push({ type: 'h3', text: h3Match[1] });
      continue;
    }

    const h2Match = /^##\s+(.+)$/.exec(trimmed);
    if (h2Match) {
      tokens.push({ type: 'h2', text: h2Match[1] });
      continue;
    }

    const h1Match = /^#\s+(.+)$/.exec(trimmed);
    if (h1Match) {
      tokens.push({ type: 'h1', text: h1Match[1] });
      continue;
    }

    const listMatch = /^(\s*)[-*]\s+(.+)$/.exec(rawLine);
    if (listMatch) {
      tokens.push({
        type: 'li',
        level: Math.floor(listMatch[1].length / 2) + 1,
        text: listMatch[2]
      });
      continue;
    }

    tokens.push({ type: 'p', text: trimmed });
  }

  return tokens;
}

/**
 * Emit sanitized HTML from tokenized update markdown blocks.
 */
export function renderUpdateTokensHtml(tokens = []) {
  const html = [];
  const listStack = [];

  const closeListsTo = (targetDepth) => {
    while (listStack.length > targetDepth) {
      const open = listStack.pop();
      if (open.hasOpenLi) html.push('</li>');
      html.push('</ul>');
    }
  };

  for (const token of tokens) {
    if (!token || token.type === 'blank') {
      closeListsTo(0);
      continue;
    }

    if (token.type === 'h3') {
      closeListsTo(0);
      html.push(`<h5 class="update-md-h3">${formatInlineUpdateMarkdown(token.text)}</h5>`);
    } else if (token.type === 'h2') {
      closeListsTo(0);
      html.push(`<h4 class="update-md-h2">${formatInlineUpdateMarkdown(token.text)}</h4>`);
    } else if (token.type === 'h1') {
      closeListsTo(0);
      html.push(`<h4 class="update-md-h1">${formatInlineUpdateMarkdown(token.text)}</h4>`);
    } else if (token.type === 'li') {
      const level = Math.max(1, Number(token.level) || 1);
      if (level > listStack.length) {
        while (listStack.length < level) {
          const cls = listStack.length === 0 ? ' class="update-md-list"' : '';
          html.push(`<ul${cls}>`);
          listStack.push({ hasOpenLi: false });
        }
      } else {
        closeListsTo(level);
        const top = listStack[listStack.length - 1];
        if (top && top.hasOpenLi) {
          html.push('</li>');
          top.hasOpenLi = false;
        }
      }
      const top = listStack[listStack.length - 1];
      html.push(`<li>${formatInlineUpdateMarkdown(token.text)}`);
      top.hasOpenLi = true;
    } else if (token.type === 'p') {
      closeListsTo(0);
      html.push(`<p class="update-md-p">${formatInlineUpdateMarkdown(token.text)}</p>`);
    }
  }

  closeListsTo(0);
  return html.join('');
}

/**
 * Render release update markdown (`#`/`##`/`###`, nested `-`/`*` lists, `**bold**`, `` `code` ``)
 * into sanitized HTML.
 */
export function renderUpdateMarkdownHtml(markdown = '', options = {}) {
  return renderUpdateTokensHtml(tokenizeUpdateMarkdown(markdown, options));
}
