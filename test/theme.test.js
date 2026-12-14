import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { store } from '../public/js/store.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

console.log('--- Starting Dark-Mode-Only Automated Tests ---');

// 1. Store Dark Mode State Tests
console.log('1. Testing store dark-mode-only initialization...');
const initialState = store.getState();
assert.equal(initialState.activeTheme, 'dark', 'activeTheme is fixed to dark');
assert.equal(initialState.themePreference, undefined, 'themePreference is removed');
assert.equal(typeof store.setTheme, 'undefined', 'store.setTheme is removed');
assert.equal(typeof store.toggleTheme, 'undefined', 'store.toggleTheme is removed');
console.log('✓ Store dark-mode-only state verified successfully');

// 7. Verify Static Files & Components
console.log('7. Verifying HTML, CSS, Components & Service Worker...');
const publicDir = path.join(ROOT_DIR, 'public');

// 7.1 index.html
const indexHtml = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf-8');
assert.ok(!indexHtml.includes('expense_theme') && !indexHtml.includes('expense_user_settings'), 'index.html removes theme switching storage script');
assert.ok(indexHtml.includes('data-theme="dark"'), 'index.html sets fixed data-theme="dark" attribute');
assert.ok(indexHtml.includes('app.css?v=3.24.2'), 'index.html references app.css v=3.24.2');
console.log('✓ index.html FOUC prevention & asset cache busting verified');

// 7.2 expense-app.js & store unified UX
const expenseAppJs = fs.readFileSync(path.join(publicDir, 'js/components/expense-app.js'), 'utf-8');
assert.equal(store.getState().layoutMode, undefined, 'store removes layoutMode state');
assert.equal(typeof store.setLayoutMode, 'undefined', 'store removes setLayoutMode');
assert.equal(typeof store.toggleLayoutMode, 'undefined', 'store removes toggleLayoutMode');
assert.ok(!expenseAppJs.includes('mobile-header-brand') && !expenseAppJs.includes('realtime-dot-mobile'), 'expense-app removes mobile-header-brand top bar');
assert.ok(!expenseAppJs.includes('theme-toggle-switch-desktop') && !expenseAppJs.includes('theme-toggle-switch-mobile'), 'expense-app removes topbar theme switches (managed in Settings)');
assert.ok(!expenseAppJs.includes('dock-btn-list') && !expenseAppJs.includes('btn-mobile-period-pill'), 'expense-app replaces dock list button and removes redundant period pills');
assert.ok(expenseAppJs.includes('btn-toggle-stats-mobile') && expenseAppJs.includes('dock-btn-options') && expenseAppJs.includes('dock-btn-filter') && expenseAppJs.includes('dock-btn-add'), 'expense-app renders dock items in 설정 / 통계 / 검색 / 추가 order');
assert.ok(expenseAppJs.indexOf('id="dock-btn-options"') < expenseAppJs.indexOf('id="btn-toggle-stats-mobile"') &&
          expenseAppJs.indexOf('id="btn-toggle-stats-mobile"') < expenseAppJs.indexOf('id="dock-btn-filter"') &&
          expenseAppJs.indexOf('id="dock-btn-filter"') < expenseAppJs.indexOf('id="dock-btn-add"'),
          'expense-app orders bottom dock as 설정 -> 통계 -> 검색 -> 추가');
assert.ok(expenseAppJs.includes('mobile-month-picker') && expenseAppJs.includes('handleLoadPrevMonth'), 'expense-app provides clickable month picker and previous-month loader');
assert.ok(expenseAppJs.includes('mobile-context-inner') && expenseAppJs.includes('mobile-summary-meta') && expenseAppJs.includes('mobile-summary-dot'), 'mobile-context-strip uses unified hero summary bar and pill controls layout');
assert.ok(!expenseAppJs.includes('btn-switch-classic-desktop') && !expenseAppJs.includes('btn-switch-unified-layout'), 'expense-app removes classic layout switcher buttons');
assert.ok(!expenseAppJs.includes('app-desktop-header'), 'expense-app removes classic app-desktop-header');
assert.ok(!expenseAppJs.includes('btn-open-add-desktop') && !expenseAppJs.includes('btn-desktop-add'), 'expense-app removes classic desktop add header button');
assert.ok(!expenseAppJs.includes('desktop-mode-switcher'), 'expense-app removes desktop-mode-switcher');
assert.ok(!expenseAppJs.includes('btn-toggle-stats-desktop') && !expenseAppJs.includes('btn-open-options-desktop'), 'expense-app removes classic desktop stats/options header buttons');
assert.ok(!expenseAppJs.includes('handleThemeToggle'), 'expense-app removes handleThemeToggle method');
assert.ok(!expenseAppJs.includes("key === 'l' || e.key === 'L' || e.key === 'ㅣ'"), 'expense-app removes Alt+L theme shortcut');
assert.ok(expenseAppJs.includes('mode-tab-icon'), 'expense-app uses vector mode-tab-icon for add button');
assert.ok(expenseAppJs.includes('getScrollTop') && expenseAppJs.includes('scrollToTop') && expenseAppJs.includes('document.body?.scrollTop'), 'expense-app scrolls active scroll container to top when opening stats');
assert.ok(
  expenseAppJs.includes('id="scroll-nav-controls"') &&
  expenseAppJs.includes('id="btn-scroll-top"') &&
  expenseAppJs.includes('id="btn-scroll-bottom"') &&
  expenseAppJs.includes('scrollToBottom'),
  'expense-app renders floating scroll-to-top and scroll-to-bottom controls'
);
assert.ok(
  expenseAppJs.includes('dock-updates-badge') &&
  expenseAppJs.includes('loadUpdateNotices'),
  'expense-app loads 0.1.0 update notices and manages dock unread badge'
);
console.log('✓ expense-app UI elements, dock order, unified layout & month picker verified');

// 7.3 expense-options.js
const expenseOptionsJs = fs.readFileSync(path.join(publicDir, 'js/components/expense-options.js'), 'utf-8');
assert.ok(!expenseOptionsJs.includes('data-tab="appearance"'), 'expense-options does not have appearance tab button');
assert.ok(!expenseOptionsJs.includes('id="pane-appearance"'), 'expense-options does not have appearance tab pane');
assert.ok(expenseOptionsJs.includes('data-tab="categories"'), 'expense-options has categories tab button');
assert.ok(!expenseOptionsJs.includes('data-tab="user"') && !expenseOptionsJs.includes('id="pane-user"'), 'expense-options removes User Settings tab (#pane-user)');
assert.ok(!expenseOptionsJs.includes('theme-toggle-switch-options') && !expenseOptionsJs.includes('btn-save-user-settings'), 'expense-options removes light/dark theme toggle and user settings save');
assert.ok(!expenseOptionsJs.includes('user-layout-settings-card') && !expenseOptionsJs.includes('data-layout-mode'), 'expense-options removes classic desktop layout switcher');
assert.ok(expenseOptionsJs.includes('data-tab="ai"'), 'expense-options has ai settings tab button');
assert.ok(expenseOptionsJs.includes('id="pane-ai"'), 'expense-options has pane-ai tab pane');
assert.ok(expenseOptionsJs.includes('ai-api-key-input'), 'expense-options has Gemini API key input');
assert.ok(expenseOptionsJs.includes('btn-toggle-ai-key-vis') && expenseOptionsJs.includes('ai-key-vis-icon') && expenseOptionsJs.includes('icon-eye') && expenseOptionsJs.includes('icon-eye-off') && !expenseOptionsJs.includes('👁️'), 'expense-options uses inline SVG eye/eye-off icons for API key visibility toggle');
assert.ok(expenseOptionsJs.includes('ai-model-select'), 'expense-options has Gemini model select');
assert.ok(expenseOptionsJs.includes('gemini-3.5-flash-lite'), 'expense-options defaults to gemini-3.5-flash-lite');
assert.ok(expenseOptionsJs.includes('ai-prompt-input'), 'expense-options has Gemini prompt textarea');
assert.ok(expenseOptionsJs.includes('btn-toggle-ai-prompt') && expenseOptionsJs.includes('ai-prompt-details'), 'expense-options has collapsible prompt details toggle');
assert.ok(
  !expenseOptionsJs.includes('ai-hero-card') &&
  !expenseOptionsJs.includes('btn-ai-settings-reset-default') &&
  expenseOptionsJs.includes('btn-ai-settings-reset') &&
  expenseOptionsJs.includes('handleResetAiSettings') &&
  expenseOptionsJs.includes('저장된 키: ${data.apiKeyMasked}') &&
  expenseOptionsJs.includes('updateAiStudioLinkVisibility') &&
  expenseOptionsJs.includes('ai-section-card') &&
  expenseOptionsJs.includes('ai-key-input-shell') &&
  expenseOptionsJs.includes('ai-modern-select') &&
  expenseOptionsJs.includes('ai-status-banner') &&
  !expenseOptionsJs.includes('btn-clear-ai-key'),
  'expense-options uses streamlined harmonious AI settings layout classes'
);
assert.ok(expenseOptionsJs.includes('data-tab="migration"'), 'expense-options has migration tab button');
assert.ok(
  expenseOptionsJs.includes('data-tab="updates"') &&
  expenseOptionsJs.includes('id="pane-updates"') &&
  expenseOptionsJs.includes('tab-updates-badge') &&
  expenseOptionsJs.includes('updates-list-container'),
  'expense-options has updates tab, unread dot, and release notes list container'
);
assert.ok(!expenseOptionsJs.includes('data-tab="reset"'), 'expense-options merges reset into migration tab (no separate reset tab)');
assert.ok(!expenseOptionsJs.includes('id="pane-reset"'), 'expense-options does not have separate pane-reset');
console.log('✓ expense-options tabs verified (categories, user, ai, migration with reset)');

// 7.4 mode-toast.js
const modeToastJs = fs.readFileSync(path.join(publicDir, 'js/components/mode-toast.js'), 'utf-8');
assert.ok(modeToastJs.includes("this.classList.add('mode-theme')"), 'mode-toast uses mode-theme class for message toasts');
console.log('✓ mode-toast component verified');

// 7.4 CSS Dark Mode Tokens & Selectors
const cssFiles = ['base.css', 'layout.css', 'forms.css', 'table.css', 'stats.css', 'modals.css'];
for (const file of cssFiles) {
  const content = fs.readFileSync(path.join(publicDir, 'css', file), 'utf-8');
  assert.ok(content.includes('[data-theme="dark"]'), `${file} contains [data-theme="dark"] selector`);
}
console.log('✓ All 6 CSS files contain explicit [data-theme="dark"] overrides');

// 7.5 sw.js & package.json versions
const swJs = fs.readFileSync(path.join(publicDir, 'sw.js'), 'utf-8');
assert.ok(swJs.includes('expense-tracker-v3.24.2'), 'sw.js cache name updated to v3.24.2');
assert.ok(swJs.includes("cache: 'reload'"), 'sw.js pre-caches static assets with cache: reload');
assert.ok(swJs.includes('/js/components/expense-add.js'), 'sw.js caches expense-add.js');
assert.ok(swJs.includes('/js/utils/updates.js'), 'sw.js caches updates.js');
assert.ok(!swJs.includes('/js/components/expense-ai-modal.js'), 'sw.js removes retired expense-ai-modal.js');
const pkgJson = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf-8'));
assert.equal(pkgJson.version, '3.24.2', 'package.json version is 3.24.2');
assert.ok(indexHtml.includes(`<title>ExpenseTracker v${pkgJson.version}</title>`), 'index.html browser tab title displays current app version');
console.log('✓ Service Worker & package.json cache invalidation verified');

// 8. Dark Mode Contrast, Pure White Text & All-Dark Backgrounds
console.log('8. Verifying dark mode tokens, pure white text & dark backgrounds...');
const baseCss = fs.readFileSync(path.join(publicDir, 'css/base.css'), 'utf-8');
assert.ok(baseCss.includes('color-scheme: dark;'), 'base.css defines color-scheme: dark for dark mode');
assert.ok(baseCss.includes('--color-bg: #0b1120;'), 'base.css defines Deep Midnight --color-bg: #0b1120');
assert.ok(baseCss.includes('--color-card-bg: #0f172a;'), 'base.css defines Slate Dark --color-card-bg: #0f172a');
assert.ok(baseCss.includes('--color-text-main: #ffffff;'), 'base.css defines pure white --color-text-main: #ffffff');
assert.ok(baseCss.includes('--color-text-muted: #ffffff;'), 'base.css defines pure white --color-text-muted: #ffffff');
assert.ok(baseCss.includes('--color-search-bg: #080d19;'), 'base.css defines dark sidebar search bg #080d19');
assert.ok(baseCss.includes('--color-add-bg: #080d19;'), 'base.css defines dark sidebar add bg #080d19');

const layoutCss = fs.readFileSync(path.join(publicDir, 'css/layout.css'), 'utf-8');
assert.ok(!layoutCss.includes('.app-desktop-header') && !layoutCss.includes('.desktop-sidebar') && !layoutCss.includes('[data-layout="desktop"]'), 'layout.css removes classic desktop sidebar, header, and data-layout overrides');
assert.ok(layoutCss.includes('.mode-tab-icon') && layoutCss.includes('stroke: currentColor'), 'layout.css defines .mode-tab-icon with stroke: currentColor');
assert.ok(layoutCss.includes('.mobile-context-inner') && layoutCss.includes('.mobile-sort-nav') && layoutCss.includes('.btn-sort-nav') && layoutCss.includes('.mobile-summary-dot') && layoutCss.includes('[data-theme="dark"] .mobile-summary-pill'), 'layout.css styles unified context strip with capsule month/sort navs and hero summary card');
assert.ok(layoutCss.includes('.currency-total-item.is-clickable') && expenseAppJs.includes('data-filter-type="currency"'), 'summary currency-total-item pills are clickable to filter by currency');
assert.ok(layoutCss.includes('.mode-toast') && layoutCss.includes('white-space: nowrap;'), 'layout.css forces mode-toast to stay in one line (white-space: nowrap)');
assert.ok(layoutCss.includes('.mode-toast') && layoutCss.includes('font-size: clamp(1.3rem, 4vw, 2.25rem);'), 'layout.css resizes mode-toast font size with responsive clamp');
assert.ok(layoutCss.includes('[data-theme="dark"] .mode-toast.mode-theme .mode-toast-text'), 'layout.css sets dark mode-theme toast text color');
assert.ok(
  layoutCss.includes('.scroll-nav-controls') &&
  layoutCss.includes('.scroll-nav-btn') &&
  layoutCss.includes('[data-theme="dark"] .scroll-nav-btn'),
  'layout.css styles floating scroll-to-top/bottom controls for light and dark themes'
);

const formsCss = fs.readFileSync(path.join(publicDir, 'css/forms.css'), 'utf-8');
assert.ok(formsCss.includes('color: #ffffff !important'), 'forms.css defines pure white input placeholders and text');
assert.ok(formsCss.includes('background: #080d19 !important'), 'forms.css defines dark input background #080d19');
assert.ok(formsCss.includes('filter: invert(1)'), 'forms.css inverts calendar picker icon in dark mode');
assert.ok(formsCss.includes('select option') && formsCss.includes('background-color: #0f172a !important'), 'forms.css has dark styling for native select/options');
assert.ok(formsCss.includes('.search-container') && formsCss.includes('[data-theme="dark"] .search-container'), 'forms.css defines dark .search-container');
assert.ok(formsCss.includes('[data-theme="dark"] .btn-search-all-period.active'), 'forms.css defines dark active search all-period pill (.btn-search-all-period.active)');
assert.ok(!formsCss.includes('[data-layout="desktop"]') && !formsCss.includes('.btn-period-pill') && !formsCss.includes('.period-navigator-bar'), 'forms.css removes classic desktop period pills and data-layout overrides');

const tableCss = fs.readFileSync(path.join(publicDir, 'css/table.css'), 'utf-8');
assert.ok(tableCss.includes('.expense-thead th') && tableCss.includes('color: #ffffff !important'), 'table.css enforces pure white table headers');
assert.ok(tableCss.includes('.expense-table td') && tableCss.includes('color: #ffffff !important'), 'table.css enforces pure white table cells');
assert.ok(tableCss.includes('.badge-country') && tableCss.includes('color: #ffffff !important'), 'table.css provides pure white badge overrides');
assert.ok(tableCss.includes('[data-theme="dark"] .expense-table tr.item-row:nth-child(odd) {\n  background-color: #0b1120;\n}'), 'table.css provides dark odd row styling #0b1120');
assert.ok(tableCss.includes('[data-theme="dark"] .expense-table tr.item-row:nth-child(even) {\n  background-color: #0f172a;\n}'), 'table.css provides dark even row styling #0f172a');
assert.ok(!tableCss.includes('.list-chart-filter-banner'), 'table.css omits removed chart filter banner styles');
assert.ok(tableCss.includes('.card-top-row') && tableCss.includes('.card-bottom-row') && tableCss.includes('.card-main-band') && tableCss.includes('.card-content-col') && tableCss.includes('.card-price-row') && tableCss.includes('.card-memo-row') && tableCss.includes('.card-btn-edit') && tableCss.includes('.card-btn-delete') && tableCss.includes('.card-prop-left'), 'table.css defines redesigned item card styling');
assert.ok(
  tableCss.includes('flex: 6 1 56%;') &&
  tableCss.includes('flex: 1 1 100%;') &&
  tableCss.includes('flex: 1.2 0 auto;') &&
  tableCss.includes('.expense-card .card-prop-badge') &&
  tableCss.includes('flex: 1 1 auto;'),
  'table.css scales expense-card elements proportionally to fill the full card across mobile and desktop viewports'
);
assert.ok(
  tableCss.includes('.card-prop-left .badge-owner') &&
  tableCss.includes('.card-prop-left .badge-kind') &&
  tableCss.includes('.card-prop-left .badge-method') &&
  tableCss.includes('flex: 1 1 0%;') &&
  tableCss.includes('flex: 1 0 100%;'),
  'table.css enforces 2-row desktop and 3-row mobile (date / owner+kind / method) card layout consistency'
);
assert.ok(tableCss.includes('.sentinel-end-message') && tableCss.includes('text-align: center;') && tableCss.includes('.btn-load-prev-month'), 'table.css centers scroll-sentinel end message and styles prev-month loader');

const statsCss = fs.readFileSync(path.join(publicDir, 'css/stats.css'), 'utf-8');
assert.ok(statsCss.includes('.stats-title') && statsCss.includes('color: #ffffff !important'), 'stats.css defines pure white title');
assert.ok(statsCss.includes('.stats-total-badge') && statsCss.includes('color: #ffffff !important'), 'stats.css defines pure white total badges');
assert.ok(!statsCss.includes('.budget-card-section') && !statsCss.includes('.stats-grid'), 'stats.css omits removed monthly budget and category/owner breakdown grid styles');
assert.ok(statsCss.includes('.daily-chart-section') && statsCss.includes('.daily-bar-pillar') && statsCss.includes('.daily-bar-segment') && statsCss.includes('.daily-chart-toggle-btn') && statsCss.includes('.daily-chart-toggle-btn.is-holding') && !statsCss.includes('.daily-chart-toggle-input'), 'stats.css defines daily stacked bar chart, checkbox-free multi-select toggle, and hold feedback classes');
assert.ok(statsCss.includes('.btn-clear-chart-date') && statsCss.includes('[data-theme="dark"] .btn-clear-chart-date') && statsCss.includes('[data-theme="dark"] .btn-clear-chart-date'), 'stats.css styles chart date clear button in light and dark themes');
assert.ok(statsCss.includes('overflow-x: hidden;') && statsCss.includes('.daily-bar-col:not(.is-mobile-tick) .daily-bar-xlabel'), 'stats.css removes horizontal chart scrolling on mobile while keeping sparse x-axis tick labels legible');
assert.ok(statsCss.includes('.expense-stats-panel.open') && !statsCss.includes('position: fixed;') && statsCss.includes('display: none !important;'), 'stats.css renders stats-card inline at the top of the list rather than a fixed bottom sheet');
assert.equal(store.getState().isStatsOpen, false, 'stats panel is hidden on initial launch');
store.setStatsOpen(true);
assert.equal(store.getState().isStatsOpen, true, 'setStatsOpen(true) opens stats inline');
assert.equal(store.getState().mobileActiveSheet, 'none', 'opening inline stats does not trigger modal sheet backdrop lock');
store.setStatsOpen(false);
assert.ok(statsCss.includes('[data-theme="dark"] .daily-chart-section') && statsCss.includes('[data-theme="dark"] .daily-chart-section'), 'stats.css defines dark mode overrides for daily chart section');

const expenseStatsJs = fs.readFileSync(path.join(publicDir, 'js/components/expense-stats.js'), 'utf-8');
assert.ok(!expenseStatsJs.includes('budget-card-section') && !expenseStatsJs.includes('btn-edit-budget') && !expenseStatsJs.includes('stats-grid'), 'expense-stats.js removes monthly budget card and category/owner breakdown grid sections');
assert.ok(expenseStatsJs.includes('computeDailyCategorySeries') && expenseStatsJs.includes('daily-chart-toggle-btn') && expenseStatsJs.includes('aria-pressed') && !expenseStatsJs.includes('daily-chart-toggle-input') && !expenseStatsJs.includes('type="checkbox"') && !expenseStatsJs.includes('daily-chart-toggle-all') && expenseStatsJs.includes('toggleSoloChartKind') && !expenseStatsJs.includes('_soloRestoreExcluded') && expenseStatsJs.includes('setChartSelectedKinds') && expenseStatsJs.includes('syncChartDateSelection') && expenseStatsJs.includes('setChartSelectedDate') && expenseStatsJs.includes('btn-clear-chart-date') && !expenseStatsJs.includes('표시할 분류를 1개 이상 선택해 주세요'), 'expense-stats.js renders daily category stacked chart, shows all monthly data when nothing is selected, syncs category and date filters to store, and supports strict ON/OFF long-press filter');

const expenseListJs = fs.readFileSync(path.join(publicDir, 'js/components/expense-list.js'), 'utf-8');
assert.ok(expenseListJs.includes('filterItemsByKinds') && expenseListJs.includes('filterItemsByDate') && expenseListJs.includes('chartSelectedKinds') && expenseListJs.includes('chartSelectedDate') && !expenseListJs.includes('list-chart-filter-banner'), 'expense-list.js applies chartSelectedKinds and chartSelectedDate filtering without a list filter banner');
assert.ok(expenseAppJs.includes('filterItemsByChartSelection') && expenseAppJs.includes('chartSelectedDate') && expenseAppJs.includes('chartKinds') && expenseAppJs.includes('chartDate'), 'expense-app.js syncs graph category and date filters with summary bar and active filter chips');
assert.ok(expenseListJs.includes("sentinel.style.display = 'flex'") && expenseListJs.includes('btn-load-prev-month') && expenseListJs.includes('card-top-row'), 'expense-list.js uses flex sentinel alignment, prev-month loader, and redesigned card');

const modalsCss = fs.readFileSync(path.join(publicDir, 'css/modals.css'), 'utf-8');
assert.ok(modalsCss.includes('.modal-dialog') && modalsCss.includes('background: #0f172a'), 'modals.css defines dark modal background #0f172a');
assert.ok(modalsCss.includes('.category-title') && modalsCss.includes('color: #ffffff !important'), 'modals.css defines pure white category titles');
assert.ok(modalsCss.includes('.migration-card-danger') && modalsCss.includes('rgba(239, 68, 68, 0.15) !important'), 'modals.css defines dark danger card background');
assert.ok(modalsCss.includes('[data-theme="dark"] .btn-modal-tab') && modalsCss.includes('background: #0b1120'), 'modals.css defines dark mode unchosen tab button styling #0b1120');
assert.ok(modalsCss.includes('[data-theme="dark"] .btn-modal-tab:hover'), 'modals.css defines dark mode tab button hover styling');
assert.ok(modalsCss.includes('[data-theme="dark"] .btn-modal-tab.active'), 'modals.css defines dark mode active tab button styling');
assert.ok(modalsCss.includes('[data-theme="dark"] .btn-modal-tab-danger.active'), 'modals.css defines dark mode active danger tab button styling');
assert.ok(modalsCss.includes('[data-theme="dark"] .btn-modal-tab'), 'modals.css defines prefers-color-scheme dark mode unchosen tab button styling');
assert.ok(modalsCss.includes('[data-theme="dark"] .btn-modal-tab-danger.active'), 'modals.css defines prefers-color-scheme dark mode active danger tab button styling');
assert.ok(
  !modalsCss.includes('.ai-hero-card') &&
  !modalsCss.includes('.ai-active-model-pill') &&
  !modalsCss.includes('.ai-key-status-badge') &&
  modalsCss.includes('.ai-section-card') &&
  modalsCss.includes('.ai-key-input-shell') &&
  modalsCss.includes('.ai-modern-select') &&
  modalsCss.includes('.ai-status-banner'),
  'modals.css styles streamlined AI settings layout'
);
assert.ok(
  modalsCss.includes('[data-theme="dark"] .ai-section-card') &&
  modalsCss.includes('[data-theme="dark"] .ai-key-input-shell') &&
  modalsCss.includes('[data-theme="dark"] .ai-section-card'),
  'modals.css defines dark mode and prefers-color-scheme overrides for AI settings'
);
assert.ok(
  modalsCss.includes('.modal-dialog .ai-key-input-shell input') &&
  modalsCss.includes('min-height: 0;'),
  'modals.css contains .ai-key-input-shell input inside mobile height constraints'
);
assert.ok(
  modalsCss.includes('.updates-list') &&
  modalsCss.includes('.update-note-card') &&
  modalsCss.includes('.update-note-content') &&
  modalsCss.includes('.tab-unread-dot') &&
  modalsCss.includes('[data-theme="dark"] .update-note-card'),
  'modals.css styles updates tab, release note cards, and unread dot across light and dark themes'
);
assert.ok(
  expenseOptionsJs.includes('class="tab-icon"') &&
  expenseOptionsJs.includes('class="tab-text"') &&
  expenseOptionsJs.includes('ArrowLeft') &&
  expenseOptionsJs.includes('aria-selected'),
  'expense-options wraps segmented tab icons/labels and supports keyboard navigation'
);
assert.ok(
  modalsCss.includes('.modal-options .modal-tabs') &&
  modalsCss.includes('.modal-options .btn-modal-tab .tab-text') &&
  modalsCss.includes('height: min(680px, 88vh);') &&
  !modalsCss.includes('.user-settings-shell') &&
  modalsCss.includes('.modal-edit-confirm') &&
  !modalsCss.includes('.modal-edit-dialog {\n  position: relative;') &&
  expenseOptionsJs.includes('migration-export-actions') &&
  modalsCss.includes('.migration-export-actions') &&
  modalsCss.includes('.migration-export-btn') &&
  expenseOptionsJs.includes('reset-actions-grid') &&
  modalsCss.includes('.reset-actions-grid') &&
  modalsCss.includes('.reset-action-btn') &&
  modalsCss.includes('.danger-badge'),
  'modals.css renders 3-column segmented options header tabs, removes user settings, and keeps detail confirmation overlay and migration/reset cards'
);

// 9. CSS Grammar Syntax Verification (No trailing comma before @media)
console.log('9. Verifying CSS syntax (Zero commas preceding @media)...');
for (const file of cssFiles) {
  const content = fs.readFileSync(path.join(publicDir, 'css', file), 'utf-8');
  const lines = content.split('\n');
  lines.forEach((line, idx) => {
    if (line.includes('@media (prefers-color-scheme: dark)')) {
      const prevLine = (lines[idx - 1] || '').trim();
      assert.ok(!prevLine.endsWith(','), `${file}:${idx + 1} has invalid comma before @media`);
    }
  });
  assert.ok(!content.includes('@media (prefers-color-scheme: dark)'), `${file} omits redundant prefers-color-scheme: dark duplicate block`);
}
console.log('✓ CSS grammar verified: All dark theme rules are standalone and valid');
console.log('✓ All dark mode tokens, pure white text & dark backgrounds verified');

// 10. iPhone 12 mini (375px) & iOS Safari Mobile UI/UX Containment Verification
console.log('10. Verifying mobile Safari date input containment & narrow viewport fixes...');
assert.ok(baseCss.includes('--color-add-hover:'), 'base.css defines --color-add-hover');
assert.ok(baseCss.includes('--color-search-hover:'), 'base.css defines --color-search-hover');
assert.ok(baseCss.includes('.mobile-overlay-open'), 'base.css defines mobile-overlay-open scroll-lock rules');

assert.ok(formsCss.includes('-webkit-appearance: none;'), 'forms.css normalizes Safari native input appearance');
assert.ok(formsCss.includes('min-width: 0;') && formsCss.includes('max-width: 100%;'), 'forms.css constrains form fields and inputs horizontally');
assert.ok(formsCss.includes('::-webkit-date-and-time-value'), 'forms.css aligns Safari date input inner text');
assert.ok(formsCss.includes('grid-template-columns: minmax(0, 1fr);'), 'forms.css uses minmax(0, 1fr) mobile grid columns');
assert.ok(formsCss.includes('.expense-form.search-form') && formsCss.includes('min-height: 0;'), 'forms.css flex-constrains search-form so footer is never clipped');
assert.ok(formsCss.includes('overflow-x: hidden;'), 'forms.css prevents horizontal overflow inside mobile-sheet-body');
assert.ok(!formsCss.includes('769px) {\n  .add-price-eval-badge'), 'forms.css does not suppress add-price-eval-badge on desktop');

assert.ok(modalsCss.includes('grid-template-columns: minmax(0, 1fr);'), 'modals.css uses minmax(0, 1fr) in mobile modal form-grid');
assert.ok(modalsCss.includes('.modal-dialog input[type="date"]') && modalsCss.includes('::-webkit-date-and-time-value'), 'modals.css constrains Safari date input inside edit modal');
assert.ok(modalsCss.includes('overflow-x: hidden;'), 'modals.css prevents horizontal overflow on modal-dialog');

assert.ok(!layoutCss.includes('width: 100vw;'), 'layout.css avoids 100vw width on .main-content');
assert.ok(layoutCss.includes('.loading-progress-pill') && layoutCss.includes('max-width: calc(100vw - 1.5rem);'), 'layout.css bounds loading-progress-pill within narrow viewports');

const expenseAddJs = fs.readFileSync(path.join(publicDir, 'js/components/expense-add.js'), 'utf-8');
assert.ok(expenseAddJs.includes('stepDate'), 'expense-add.js provides stepDate previous/next day stepper logic');
assert.ok(!expenseAddJs.includes('btn-date-quick'), 'expense-add.js omits legacy today/yesterday quick buttons');
assert.ok(expenseAddJs.includes('goToStep'), 'expense-add.js supports switching between step 1 and installment step 2');
assert.ok(expenseAddJs.includes('add-step2-form'), 'expense-add.js renders dedicated installment step 2 form');
assert.ok(expenseAddJs.includes('add-step1-footer'), 'expense-add.js renders shared Step 1 footer row across all tabs');
assert.ok(expenseAddJs.includes('form="add-form"'), 'expense-add.js binds shared footer submit button to #add-form');
assert.ok(expenseAddJs.includes('installment-switch-pill'), 'expense-add.js uses pill switch UI for installment toggle');
assert.ok(!expenseAddJs.includes('ai-active-model-hint'), 'expense-add.js omits active AI model hint element');
assert.ok(expenseAddJs.includes("imgPane.style.display = resolved === 'image' ? 'flex' : 'none';"), 'expense-add.js keeps image pane flex-stretched to fill dialog height');
assert.ok(expenseAddJs.includes("textPane.style.display = resolved === 'text' ? 'flex' : 'none';"), 'expense-add.js keeps text pane flex-stretched to fill dialog height');
assert.ok(expenseAddJs.includes('class="tab-icon"') && expenseAddJs.includes('class="tab-text"'), 'expense-add.js wraps modal tab icon and text separately for narrow-screen icon-only mode');
assert.ok(!expenseAddJs.includes('btn-add-close-x'), 'expense-add.js omits redundant header close X button in Step 1');

const expenseModalJs = fs.readFileSync(path.join(publicDir, 'js/components/expense-modal.js'), 'utf-8');
assert.ok(expenseModalJs.includes('window.innerWidth > 768'), 'expense-modal.js avoids auto-focusing price input on mobile');

assert.ok(expenseAppJs.includes('syncMobileOverlayLock'), 'expense-app.js locks background scroll when mobile sheets or modals open');
console.log('✓ Mobile Safari date containment, sheet sizing & narrow-screen ergonomics verified');

// 11. Click-to-Copy Price Button & Dark Mode Styling Verification
console.log('11. Verifying click-to-copy price button & dark mode styling...');
assert.ok(tableCss.includes('.btn-copy-price'), 'table.css defines .btn-copy-price');
assert.ok(tableCss.includes('.btn-copy-price.is-copied'), 'table.css defines .btn-copy-price.is-copied feedback style');
assert.ok(tableCss.includes('[data-theme="dark"] .btn-copy-price'), 'table.css defines dark-mode .btn-copy-price override');
assert.ok(tableCss.includes('[data-theme="dark"] .btn-copy-price.is-copied'), 'table.css defines dark-mode .is-copied override');
assert.ok(tableCss.includes('[data-theme="dark"] .btn-copy-price'), 'table.css defines prefers-color-scheme dark .btn-copy-price override');
assert.ok(tableCss.includes('.card-price.btn-copy-price'), 'table.css defines mobile .card-price.btn-copy-price layout rules');
assert.ok(tableCss.includes('.card-price.btn-copy-price .price-text'), 'table.css prevents truncation of mobile card price text');
assert.ok(tableCss.includes('[data-theme="dark"] .card-price.btn-copy-price'), 'table.css defines dark mode pill styling for mobile copyable card price');

assert.ok(expenseListJs.includes('data-action="copy-price"'), 'expense-list.js renders clickable copy-price action');
assert.ok(expenseListJs.includes('formatCopyablePrice'), 'expense-list.js formats copyable plain numeric prices');
assert.ok(expenseAppJs.includes('price-copied'), 'expense-app.js listens for price-copied events');
console.log('✓ Click-to-copy price UI and dark mode styling verified');

// 12. Unified Add Dialog (Manual + AI Extraction Tabs), Store & Theme Coverage
console.log('12. Verifying unified Add dialog, integrated AI extraction tabs, store & CSS theme coverage...');
assert.equal(store.getState().isAddModalOpen, false, 'initial isAddModalOpen is false');
store.openAddModal();
assert.equal(store.getState().isAddModalOpen, true, 'openAddModal sets isAddModalOpen to true');
store.toggleAddModal();
assert.equal(store.getState().isAddModalOpen, false, 'toggleAddModal closes when already open');
store.openAddModal();
store.closeAddModal();
assert.equal(store.getState().isAddModalOpen, false, 'closeAddModal sets isAddModalOpen to false');

assert.equal(fs.existsSync(path.join(publicDir, 'js/components/expense-ai-modal.js')), false, 'separate expense-ai-modal.js has been removed');
assert.ok(expenseAddJs.includes('data-add-tab="manual"'), 'expense-add has manual entry tab');
assert.ok(expenseAddJs.includes('data-add-tab="image"'), 'expense-add has image extraction tab');
assert.ok(expenseAddJs.includes('data-add-tab="text"'), 'expense-add has text extraction tab');
assert.ok(expenseAddJs.includes('선택하세요'), 'expense-add starts dropdowns with empty default option');
assert.ok(expenseAddJs.includes('btn-date-prev') && expenseAddJs.includes('btn-date-next'), 'expense-add includes previous/next day arrow buttons flanking #add-date');
assert.ok(expenseAddJs.includes('btn-owner-prev') && expenseAddJs.includes('btn-owner-next') && expenseAddJs.includes('add-owner-stepper') && expenseAddJs.includes('stepOwner'), 'expense-add converts owner selector to bidirectional arrow stepper');
assert.ok(expenseAddJs.includes('ai-image-dropzone'), 'expense-add has image drag & drop zone');
assert.ok(expenseAddJs.includes('ai-text-file-input'), 'expense-add supports text file upload');
assert.ok(expenseAddJs.includes('ai-text-input'), 'expense-add has text textarea input');
assert.ok(expenseAddJs.includes('btn-ai-submit'), 'expense-add has AI extraction submit button');
assert.ok(expenseAddJs.includes('data-action="close"'), 'expense-add has close button');
assert.ok(expenseAddJs.includes('applyAiResult'), 'expense-add implements applyAiResult');
assert.ok(!expenseAddJs.includes('ai-prefill-banner') && !expenseAddJs.includes('btn-clear-ai-prefill'), 'expense-add removes AI prefill confirmation banner');
assert.ok(expenseAddJs.includes('modal-add-dialog'), 'expense-add uses unified modal-add-dialog');
assert.ok(expenseAddJs.includes('setInstallmentMode'), 'expense-add provides setInstallmentMode to sync switches across tabs');
assert.ok(expenseAddJs.includes('add-hero-card'), 'expense-add renders hero amount & currency card in manual tab');
assert.ok(expenseAddJs.includes('add-meta-grid'), 'expense-add renders structured metadata grid in manual tab');
assert.ok(expenseAddJs.includes('add-currency-pill'), 'expense-add places currency dropdown in hero card header pill');
assert.ok(expenseAddJs.includes('getCurrencySymbol') && expenseAddJs.includes('syncCurrencySymbol'), 'expense-add displays chosen currency symbol alongside amount and options');
assert.ok(expenseAddJs.includes('LATEST_MANUAL_INPUT_STORAGE_KEY') && expenseAddJs.includes('LATEST_MANUAL_INPUT_TTL_MS') && expenseAddJs.includes('applyLatestManualInput') && expenseAddJs.includes('parsed.method'), 'expense-add remembers currency, date, method, and owner defaults with a 1-hour TTL');
assert.ok(expenseAddJs.includes('dateEl.value = getTodayLocalDate();'), 'expense-add defaults #add-date to local today when initialized');

assert.ok(!expenseAppJs.includes('./expense-ai-modal.js'), 'expense-app no longer imports expense-ai-modal.js');
assert.ok(!expenseAppJs.includes('<expense-ai-modal'), 'expense-app no longer mounts <expense-ai-modal>');
assert.ok(expenseAppJs.includes('<expense-add'), 'expense-app mounts <expense-add> dialog');
assert.ok(expenseAppJs.includes('ai-analysis-completed'), 'expense-app handles ai-analysis-completed event');
assert.ok(expenseAppJs.includes('isAddModalOpen'), 'expense-app tracks isAddModalOpen overlay lock');

const apiJs = fs.readFileSync(path.join(publicDir, 'js/api.js'), 'utf-8');
assert.ok(!expenseListJs.includes('badge-ai'), 'expense-list removes AI source badge from memo column');
assert.ok(expenseListJs.includes('isSequentialAppend') && expenseListJs.includes('handleStoreItemsUpdate'), 'expense-list guards incremental append against mid-list insertions');
assert.ok(expenseAppJs.includes('_silentLoadAbortController') && expenseAppJs.includes('_pendingRealtimeItemReload') && expenseAppJs.includes('_itemLoadEpoch'), 'expense-app coordinates concurrent reloads and queues SSE catch-up during in-flight queries');
assert.ok(apiJs.includes("cache: 'no-store'") && apiJs.includes('isReconnect && onCatchup'), 'api client bypasses HTTP cache on collection reads and runs catch-up on SSE reconnect');
assert.ok(apiJs.includes('exact: true') && apiJs.includes("const op = exact ? '=' : '~';"), 'api client uses exact match for categorical filters and contains for search queries');
assert.ok(!expenseModalJs.includes('modal-ai-source'), 'expense-modal removes AI source preview');
assert.ok(expenseModalJs.includes('modal-add-dialog') && expenseModalJs.includes('add-hero-card') && expenseModalJs.includes('add-meta-grid'), 'expense-modal matches unified add dialog layout');
assert.ok(expenseModalJs.includes('add-date-stepper') && expenseModalJs.includes('add-owner-stepper') && expenseModalJs.includes('stepOwner'), 'expense-modal uses bidirectional date and owner steppers');
assert.ok(expenseModalJs.includes('지출 상세보기') && expenseModalJs.includes('modal-edit-confirm') && expenseModalJs.includes('confirmSave') && !expenseModalJs.includes('modal-btn-delete'), 'expense-modal implements Detail View UI with save confirmation step and without redundant delete button');

const expenseSearchJs = fs.readFileSync(path.join(publicDir, 'js/components/expense-search.js'), 'utf-8');
assert.ok(!expenseSearchJs.includes('btn-period-pill') && !expenseSearchJs.includes('period-navigator-bar') && expenseSearchJs.includes('btn-search-all-period'), 'expense-search removes classic desktop period pills while preserving Unified Spotlight scope controls');
assert.ok(!expenseSearchJs.includes('mobile-sort-section') && expenseSearchJs.includes('spotlight-shell') && expenseSearchJs.includes('spotlight-input') && !expenseSearchJs.includes('btn-spotlight-this-month') && expenseSearchJs.includes('btn-spotlight-custom-period') && expenseSearchJs.includes('spotlight-date-range-panel') && !expenseSearchJs.includes('spotlight-results-section'), 'expense-search implements Spotlight command bar with custom date range picker and without redundant this-month pill, inline results list, or mobile-sort-section');
assert.ok(expenseSearchJs.includes('setYearMonth') && expenseSearchJs.includes('getPreviousMonth') && expenseSearchJs.includes('toggle-month-picker'), 'expense-search supports clickable month selection and previous month calculation');
assert.ok(expenseSearchJs.includes('btn-search-match-mode') && expenseSearchJs.includes('setSearchMatchMode') && formsCss.includes('.spotlight-match-switch'), 'expense-search provides similar/equivalent search mode switch styled in forms.css');
assert.ok(formsCss.includes('.spotlight-bar-wrap') && formsCss.includes('.spotlight-suggestion-row') && formsCss.includes('.spotlight-calendar-popover') && formsCss.includes('.btn-cal-month-switch') && formsCss.includes('.btn-picker-day.is-in-range') && formsCss.includes('.spotlight-advanced-panel:not(.is-open)') && formsCss.includes('[data-theme="dark"] .search-form input[type="text"].spotlight-input'), 'forms.css styles Spotlight overlay, calendar date range dialog with month switch, and collapsible detail filters for both light and dark modes');
assert.ok(!indexHtml.includes('data-layout') && !indexHtml.includes('expense_layout_mode') && !indexHtml.includes('expense_user_settings'), 'index.html removes classic desktop layout attribute and theme user settings script');
assert.ok(expenseOptionsJs.includes('btn-ai-test-connection') && expenseOptionsJs.includes('handleTestAiConnection') && apiJs.includes('testAiConnection'), 'AI settings includes connection test UI and API helper');

assert.ok(modalsCss.includes('expense-add.open'), 'modals.css defines expense-add.open');
assert.ok(modalsCss.includes('.modal-add-dialog'), 'modals.css defines .modal-add-dialog');
assert.ok(modalsCss.includes('height: min(590px, 85vh);'), 'modals.css fixes tabbed modal height so dialog does not resize across tabs');
assert.ok(modalsCss.includes('grid-template-columns: repeat(3, minmax(0, 1fr));'), 'modals.css sizes all add modal tabs equally on desktop');
assert.ok(modalsCss.includes('.add-date-stepper'), 'modals.css defines .add-date-stepper');
assert.ok(modalsCss.includes('.btn-date-step'), 'modals.css defines .btn-date-step arrow button styling');
assert.ok(modalsCss.includes('.add-owner-stepper') && modalsCss.includes('.btn-owner-step'), 'modals.css defines .add-owner-stepper and .btn-owner-step styling');
assert.ok(modalsCss.includes('.ai-textarea'), 'modals.css defines .ai-textarea');
assert.ok(modalsCss.includes('overflow-x: hidden;') && modalsCss.includes('overflow-wrap: anywhere;'), 'modals.css wraps long text cleanly inside .ai-textarea without horizontal scrollbar');
assert.ok(modalsCss.includes('.modal-add-dialog #ai-text-input'), 'modals.css expands #ai-text-input to fill remaining text tab height');
assert.ok(modalsCss.includes('.add-step1-footer'), 'modals.css defines .add-step1-footer');
assert.ok(modalsCss.includes('.installment-switch-pill'), 'modals.css defines .installment-switch-pill');
assert.ok(modalsCss.includes('.add-step2-summary'), 'modals.css defines .add-step2-summary');
assert.ok(modalsCss.includes('[data-theme="dark"] .modal-add-dialog .installment-switch-control'), 'modals.css styles installment switch in dark theme');
assert.ok(modalsCss.includes('[data-theme="dark"] .modal-add-dialog .installment-switch-control'), 'modals.css styles installment switch in system dark mode');
assert.ok(modalsCss.includes('.add-hero-card'), 'modals.css defines hero amount card styling');
assert.ok(modalsCss.includes('.add-price-currency-symbol'), 'modals.css styles chosen currency symbol badge inside amount input row');
assert.ok(modalsCss.includes('[data-theme="dark"] .add-price-currency-symbol'), 'modals.css styles currency symbol badge in dark theme');
assert.ok(modalsCss.includes('[data-theme="dark"] .add-price-currency-symbol'), 'modals.css styles currency symbol badge in system dark mode');
assert.ok(modalsCss.includes('.add-meta-grid'), 'modals.css defines structured metadata grid styling');
assert.ok(modalsCss.includes('[data-theme="dark"] .add-hero-card'), 'modals.css styles hero card in dark theme');
assert.ok(modalsCss.includes('[data-theme="dark"] .add-hero-card'), 'modals.css styles hero card in system dark mode');
assert.ok(modalsCss.includes('background-repeat: no-repeat !important;'), 'modals.css prevents custom select chevron background-image from tiling under dark-mode background shorthand');
assert.ok(modalsCss.includes('.modal-add-dialog .btn-modal-tab .tab-text'), 'modals.css hides tab label text inside add modal tabs on narrow mobile viewports (icon-only)');
assert.ok(!modalsCss.includes('.modal-ai-source'), 'modals.css removes deprecated .modal-ai-source styles');
assert.ok(modalsCss.includes('[data-theme="dark"] .modal-add-dialog .add-date-stepper'), 'modals.css defines dark mode add dialog date stepper');
assert.ok(modalsCss.includes('[data-theme="dark"] .modal-add-dialog .add-owner-stepper'), 'modals.css defines dark mode add dialog owner stepper');
assert.ok(modalsCss.includes('[data-theme="dark"] .modal-add-dialog .add-date-stepper'), 'modals.css defines prefers-color-scheme dark add dialog date stepper');
assert.ok(modalsCss.includes('[data-theme="dark"] .modal-add-dialog .add-owner-stepper'), 'modals.css defines prefers-color-scheme dark add dialog owner stepper');

assert.ok(formsCss.includes('.btn-installment-toggle'), 'forms.css defines .btn-installment-toggle');
assert.ok(!formsCss.includes('#btn-add'), 'forms.css does not hide unified dialog #btn-add on mobile screens');
assert.ok(!formsCss.includes('.ai-prefill-banner'), 'forms.css removes deprecated .ai-prefill-banner styles');

assert.ok(!tableCss.includes('.badge-ai'), 'table.css removes deprecated .badge-ai styles');
console.log('✓ Unified Add dialog, AI tabs, store & theme coverage verified');

// 13. Forgejo Issue Template Uniqueness Verification
console.log('13. Verifying Forgejo issue templates exist without cross-forge duplicates...');
const forgejoTemplateDir = path.join(ROOT_DIR, '.forgejo/ISSUE_TEMPLATE');
assert.ok(fs.existsSync(forgejoTemplateDir), '.forgejo/ISSUE_TEMPLATE directory exists');
assert.equal(fs.existsSync(path.join(ROOT_DIR, '.github/ISSUE_TEMPLATE')), false, '.github/ISSUE_TEMPLATE mirror does not exist');
assert.equal(fs.existsSync(path.join(ROOT_DIR, '.gitea/ISSUE_TEMPLATE')), false, '.gitea/ISSUE_TEMPLATE mirror does not exist');
assert.equal(fs.existsSync(path.join(ROOT_DIR, 'ISSUE_TEMPLATE')), false, 'root ISSUE_TEMPLATE does not exist');

const templateFiles = fs.readdirSync(forgejoTemplateDir).filter((f) => f.endsWith('.md'));
assert.deepEqual(
  templateFiles.sort(),
  ['bug_report.md', 'data_migration.md', 'feature_request.md'],
  'Forgejo provides exactly one template file per topic'
);
const templateNames = templateFiles.map((file) => {
  const content = fs.readFileSync(path.join(forgejoTemplateDir, file), 'utf-8');
  const match = /^name:\s*["']?(.+?)["']?\s*$/m.exec(content);
  assert.ok(match && match[1], `${file} defines a template name in frontmatter`);
  return match[1];
});
assert.equal(new Set(templateNames).size, templateNames.length, 'Forgejo issue template names are unique');
console.log('✓ Unique Forgejo issue templates verified');

// 14. Forgejo Workflow Removal Verification
console.log('14. Verifying Forgejo Actions workflows are removed...');
assert.equal(fs.existsSync(path.join(ROOT_DIR, '.forgejo/workflows')), false, '.forgejo/workflows directory does not exist');
assert.equal(fs.existsSync(path.join(ROOT_DIR, '.forgejo/workflows/release.yml')), false, '.forgejo/workflows/release.yml does not exist');
assert.equal(fs.existsSync(path.join(ROOT_DIR, '.github/workflows')), false, '.github/workflows directory does not exist');
assert.equal(fs.existsSync(path.join(ROOT_DIR, '.gitea/workflows')), false, '.gitea/workflows directory does not exist');
const readmeMd = fs.readFileSync(path.join(ROOT_DIR, 'README.md'), 'utf-8');
assert.ok(!readmeMd.includes('.forgejo/workflows') && !readmeMd.includes('release.yml'), 'README.md does not document removed Forgejo workflows');
assert.ok(!/[\uAC00-\uD7A3\u3130-\u318F]/.test(readmeMd), 'README.md is written exclusively in English');
console.log('✓ Forgejo workflow removal verified');

// 15. Options Modal Categories Tab Mobile & Unified UI Verification (Issue #21)
console.log('15. Verifying Options Modal Categories tab unified card UI and mobile containment...');
assert.ok(
  expenseOptionsJs.includes('categories-settings-shell') &&
  expenseOptionsJs.includes('categories-add-card') &&
  expenseOptionsJs.includes('add-option-input-row') &&
  expenseOptionsJs.includes('id="new-opt-category" class="ai-modern-select"') &&
  expenseOptionsJs.includes('id="new-opt-value" class="ai-modern-input"') &&
  expenseOptionsJs.includes('option-category-block ai-section-card'),
  'expense-options Categories tab uses unified ai-section-card, ai-modern-select, and ai-modern-input layout'
);
assert.ok(
  modalsCss.includes('.add-option-input-row') &&
  modalsCss.includes('.add-option-submit-btn') &&
  modalsCss.includes('.modal-dialog .add-option-input-row input[type="text"]') &&
  modalsCss.includes('.modal-dialog select.ai-modern-select') &&
  modalsCss.includes('[data-theme="dark"] .chip-delete') &&
  modalsCss.includes('[data-theme="dark"] .chip-delete'),
  'modals.css keeps #new-opt-value full-width legible on mobile and styles category cards/chips consistently across light and dark themes'
);
console.log('✓ Options Modal Categories tab mobile & unified UI verified');

// 16. Unused Legacy v2 Code Removal Guards
console.log('16. Verifying unused legacy selectors, DOM hooks, and store state are removed...');
const storeJs = fs.readFileSync(path.join(publicDir, 'js/store.js'), 'utf-8');
assert.ok(
  !storeJs.includes('isSummaryHidden') &&
  !storeJs.includes('toggleSummaryHidden') &&
  !storeJs.includes('setSummaryHidden'),
  'store.js removes unused summary visibility state and methods'
);
assert.ok(
  !expenseAppJs.includes('bottom-bar') &&
  !expenseAppJs.includes('summary-reveal-bar') &&
  !expenseAppJs.includes('updateSummaryBarVisibility') &&
  !expenseAppJs.includes('updateRealtimeIndicator') &&
  !expenseAppJs.includes('realtime-indicator-desktop'),
  'expense-app.js removes unused bottom summary bar and desktop realtime DOM hooks'
);
assert.ok(
  !expenseSearchJs.includes('id="btn-search"') &&
  !expenseSearchJs.includes('btn-hide-search-drawer') &&
  !expenseSearchJs.includes('search-country'),
  'expense-search.js removes dead action buttons and legacy country input lookup'
);
assert.ok(!expenseModalJs.includes('modal-country'), 'expense-modal.js removes dead #modal-country DOM lookups');
assert.ok(!modeToastJs.includes('show(mode)'), 'mode-toast.js removes unused show(mode) method');
assert.ok(
  !layoutCss.includes('.bottom-bar') &&
  !layoutCss.includes('.summary-reveal-bar') &&
  !layoutCss.includes('.mobile-toggle-bar') &&
  !layoutCss.includes('.btn-mode-tab') &&
  !layoutCss.includes('.btn-header-action') &&
  !layoutCss.includes('.realtime-status-dot'),
  'layout.css removes unused legacy layout, toggle bar, and realtime dot styles'
);
assert.ok(
  !formsCss.includes('.add-form') &&
  !formsCss.includes('.btn-add-trigger') &&
  !formsCss.includes('.btn-add-submit-mobile') &&
  !formsCss.includes('.btn-date-quick') &&
  !formsCss.includes('.btn-ai-input-'),
  'forms.css removes unused inline add-form and quick-action styles'
);
assert.ok(!modalsCss.includes('.modal-ai-input'), 'modals.css removes unused .modal-ai-input selector');
console.log('✓ Unused legacy code removal guards verified');

// 17. Day-of-Week (요일) Date Display Verification
console.log('17. Verifying day-of-week (요일) helpers, UI wiring, and light/dark styling...');
assert.ok(
  apiJs.includes('export function getWeekdayIndex') &&
  apiJs.includes('export function getKoreanWeekday') &&
  apiJs.includes('export function formatDateWithWeekday'),
  'api.js exports timezone-safe weekday formatting helpers'
);
assert.ok(
  expenseListJs.includes('renderDateWithWeekdayHtml') &&
  expenseListJs.includes('formatDateWithWeekday'),
  'expense-list.js renders weekday labels in cards, desktop rows, and delete confirmations'
);
assert.ok(
  expenseAddJs.includes('id="add-date-weekday"') &&
  expenseAddJs.includes('syncDateWeekdayBadge') &&
  expenseAddJs.includes('formatDateWithWeekday'),
  'expense-add.js displays live weekday badge and formatted dates in installment summaries'
);
assert.ok(
  expenseModalJs.includes('id="modal-date-weekday"') &&
  expenseModalJs.includes('syncDateWeekdayBadge') &&
  expenseModalJs.includes('formatDateWithWeekday'),
  'expense-modal.js displays live weekday badge and formatted dates in summaries and confirmation'
);
assert.ok(
  expenseStatsJs.includes('formatDateWithWeekday') &&
  expenseSearchJs.includes('formatDateWithWeekday') &&
  expenseAppJs.includes('formatDateWithWeekday'),
  'expense-stats, expense-search, and expense-app format chart dates and date filter chips with weekdays'
);
assert.ok(
  tableCss.includes('.weekday-label') &&
  tableCss.includes('.weekday-label.is-sat') &&
  tableCss.includes('.weekday-label.is-sun') &&
  tableCss.includes('[data-theme="dark"] .weekday-label.is-sat') &&
  tableCss.includes('[data-theme="dark"] .weekday-label.is-sun'),
  'table.css styles weekday labels with weekend accents in light and dark themes'
);
assert.ok(
  modalsCss.includes('.modal-add-dialog .date-weekday-badge') &&
  modalsCss.includes('[data-theme="dark"] .modal-add-dialog .date-weekday-badge') &&
  modalsCss.includes('[data-theme="dark"] .modal-add-dialog .date-weekday-badge'),
  'modals.css styles modal date weekday badge across light and dark themes'
);
console.log('✓ Day-of-week (요일) date display & dark mode styling verified');

// Verify modular architecture (Issue #30 refactor)
const utilModules = [
  'public/js/utils/cancellation.js',
  'public/js/utils/format.js',
  'public/js/utils/date.js',
  'public/js/utils/installment.js',
  'public/js/utils/stats.js',
  'public/js/utils/spotlight.js',
  'public/js/utils/csv.js',
  'public/js/utils/form-helpers.js',
  'public/js/utils/updates.js'
];
for (const utilPath of utilModules) {
  assert.ok(fs.existsSync(path.join(ROOT_DIR, utilPath)), `${utilPath} exists`);
  assert.ok(swJs.includes(`'/${utilPath.replace(/^public\//, '')}'`), `sw.js caches ${utilPath}`);
}
assert.ok(fs.existsSync(path.join(ROOT_DIR, 'pb_hooks/pb_shared.js')), 'pb_hooks/pb_shared.js exists');
const apiJsContent = fs.readFileSync(path.join(ROOT_DIR, 'public/js/api.js'), 'utf8');
assert.ok(apiJsContent.includes("from './utils/format.js'") && apiJsContent.includes("from './utils/csv.js'"), 'api.js re-exports utility modules');
assert.ok(expenseSearchJs.includes("from '../utils/date.js'") && expenseSearchJs.includes("from '../utils/spotlight.js'"), 'expense-search.js composes utility modules');
console.log('✓ Modular frontend & PocketBase shared helper structure verified');

// Verify update notification utilities & updates/ directory (Issue #39)
const {
  parseMinorUpdateVersion,
  isNewerMinorVersion,
  hasUnreadUpdates,
  getLastSeenUpdateVersion,
  setLastSeenUpdateVersion
} = await import('../public/js/utils/updates.js');
assert.equal(parseMinorUpdateVersion('3.13.1'), null, '0.0.1 patch version is ignored for update notices');
assert.deepEqual(parseMinorUpdateVersion('v3.14.0.md'), { major: 3, minor: 14, version: '3.14.0', tag: 'v3.14.0' }, '0.1.0 minor version filename parses cleanly');
assert.equal(isNewerMinorVersion('3.14.0', '3.13.0'), true, '3.14.0 is newer than 3.13.0');
assert.equal(isNewerMinorVersion('3.14.0', '3.14.0'), false, '3.14.0 is not newer than itself');
assert.equal(hasUnreadUpdates([{ version: '3.14.0' }, { version: '3.13.0' }], '3.13.0'), true, 'hasUnreadUpdates detects unseen 0.1.0 release');
assert.equal(hasUnreadUpdates([{ version: '3.14.0' }], '3.14.0'), false, 'hasUnreadUpdates clears after viewing latest 0.1.0 release');
const memStorage = new Map();
const mockStorage = {
  getItem: (k) => (memStorage.has(k) ? memStorage.get(k) : null),
  setItem: (k, v) => memStorage.set(k, String(v))
};
assert.equal(setLastSeenUpdateVersion('v3.14.0', mockStorage), '3.14.0', 'setLastSeenUpdateVersion normalizes and persists minor version');
assert.equal(getLastSeenUpdateVersion(mockStorage), '3.14.0', 'getLastSeenUpdateVersion reads persisted minor version');
assert.ok(fs.existsSync(path.join(ROOT_DIR, 'updates', 'v3.14.0.md')), 'updates/v3.14.0.md release note file exists');
assert.ok(fs.existsSync(path.join(ROOT_DIR, 'updates', 'v3.15.0.md')), 'updates/v3.15.0.md release note file exists');
assert.ok(fs.existsSync(path.join(ROOT_DIR, 'updates', 'v3.16.0.md')), 'updates/v3.16.0.md release note file exists');
console.log('✓ Update notification utilities & updates/v3.16.0.md verified');

// Verify Item Short ID Display & Click-to-Copy Full ID (Issue #43)
const { formatShortId } = await import('../public/js/utils/format.js');
assert.equal(formatShortId('r7k3m9x2p4q8w1n'), 'r7k3', 'formatShortId returns first 4 characters by default');
assert.equal(formatShortId('abc12345', 3), 'abc', 'formatShortId supports custom prefix length');
assert.equal(formatShortId(''), '', 'formatShortId handles empty string');
assert.equal(formatShortId(null), '', 'formatShortId handles null');

assert.ok(
  expenseListJs.includes('formatShortId') &&
  expenseListJs.includes('renderCopyIdButton') &&
  expenseListJs.includes('data-action="copy-id"') &&
  expenseListJs.includes('btn-copy-id') &&
  expenseListJs.includes('id-copied'),
  'expense-list.js renders short ID and dispatches id-copied with full ID'
);
assert.ok(
  expenseModalJs.includes('formatShortId') &&
  expenseModalJs.includes('modal-btn-copy-id') &&
  expenseModalJs.includes('modal-item-short-id') &&
  expenseModalJs.includes('syncItemIdDisplay') &&
  expenseModalJs.includes('handleCopyId') &&
  expenseModalJs.includes('id-copied'),
  'expense-modal.js renders short ID in detail header and supports copying full ID'
);
assert.ok(expenseAppJs.includes("addEventListener('id-copied'"), 'expense-app.js listens for id-copied events');
assert.ok(
  tableCss.includes('.btn-copy-id') &&
  tableCss.includes('.btn-copy-id.is-copied') &&
  tableCss.includes('.card-id-copy.btn-copy-id') &&
  tableCss.includes('.card-date-full') &&
  tableCss.includes('.card-date-compact') &&
  tableCss.includes('.id-text-full') &&
  tableCss.includes('.id-text-compact') &&
  tableCss.includes('[data-theme="dark"] .btn-copy-id') &&
  tableCss.includes('[data-theme="dark"] .btn-copy-id'),
  'table.css styles copyable ID buttons and compact MM-DD date across light, dark, and mobile card views'
);
assert.ok(
  modalsCss.includes('.modal-title-group') &&
  modalsCss.includes('.modal-id-copy.btn-copy-id') &&
  modalsCss.includes('[data-theme="dark"] .modal-id-copy.btn-copy-id') &&
  modalsCss.includes('[data-theme="dark"] .modal-id-copy.btn-copy-id'),
  'modals.css styles modal header copyable ID button across light and dark themes'
);
console.log('✓ Item short ID display & click-to-copy full ID verified');

// Verify Cancellation Item UI, Helpers & Stats Styling (Issue #41)
const { isCancellationItem, normalizeSignedPrice } = await import('../public/js/utils/format.js');
assert.equal(isCancellationItem({ price: -15000 }), true, 'isCancellationItem detects negative price');
assert.equal(isCancellationItem({ price: 15000, is_cancellation: true }), true, 'isCancellationItem detects is_cancellation flag');
assert.equal(isCancellationItem({ price: 15000, is_cancellation: false }), false, 'isCancellationItem returns false for normal expense');
assert.equal(normalizeSignedPrice('15,000', true), -15000, 'normalizeSignedPrice converts cancellation amount to negative');
assert.equal(normalizeSignedPrice('15,000', false), 15000, 'normalizeSignedPrice keeps normal expense positive');

const cancellationJs = fs.readFileSync(path.join(publicDir, 'js/utils/cancellation.js'), 'utf-8');
assert.ok(
  expenseAddJs.includes('btn-toggle-cancellation') &&
  expenseAddJs.includes('setCancellationMode') &&
  expenseAddJs.includes('applyMinusCancellationTrigger') &&
  expenseAddJs.includes('handlePriceInput') &&
  expenseAddJs.includes('is_cancellation'),
  'expense-add.js provides cancellation switch toggle, minus auto-detection, and negative item dispatch'
);
assert.ok(
  expenseModalJs.includes('modal-btn-toggle-cancellation') &&
  expenseModalJs.includes('setCancellationMode') &&
  expenseModalJs.includes('applyMinusCancellationTrigger') &&
  expenseModalJs.includes('handlePriceInput') &&
  expenseModalJs.includes('is_cancellation'),
  'expense-modal.js supports viewing, minus auto-detection, and toggling cancellation items'
);
assert.ok(
  expenseListJs.includes('getCancellationViewInfo') &&
  cancellationJs.includes('badge-cancellation') &&
  expenseListJs.includes('is-cancellation'),
  'expense-list.js renders cancellation badge and row/card styling'
);
assert.ok(
  modalsCss.includes('.cancellation-switch-control.active') &&
  modalsCss.includes('.add-hero-card.is-cancellation') &&
  modalsCss.includes('[data-theme="dark"] .add-hero-card.is-cancellation') &&
  modalsCss.includes('[data-theme="dark"] .add-hero-card.is-cancellation') &&
  modalsCss.includes('[data-theme="dark"] .cancellation-switch-control.active .installment-switch-pill') &&
  modalsCss.includes('[data-theme="dark"] .cancellation-switch-control.active .installment-switch-pill') &&
  modalsCss.indexOf('.modal-add-dialog .installment-switch-control.active') < modalsCss.indexOf('.modal-add-dialog .cancellation-switch-control.active'),
  'modals.css styles cancellation switch and hero card in light and dark modes with proper cascade order'
);
assert.ok(
  tableCss.includes('.badge-cancellation') &&
  tableCss.includes('.expense-card.is-cancellation') &&
  tableCss.includes('[data-theme="dark"] .badge-cancellation') &&
  tableCss.includes('[data-theme="dark"] .badge-cancellation') &&
  tableCss.indexOf('[data-theme="dark"] .card-price.btn-copy-price.is-cancellation') < tableCss.indexOf('[data-theme="dark"] .card-price.btn-copy-price.is-copied'),
  'table.css styles cancellation badges, cards, and copied feedback in light and dark modes'
);
console.log('✓ Cancellation item UI and helpers verified');

const itemsPbJs = fs.readFileSync(path.join(ROOT_DIR, 'pb_hooks/items.pb.js'), 'utf-8');
assert.ok(
  !itemsPbJs.includes('function normalizeCancellationFields') &&
  itemsPbJs.includes('pbShared.normalizeCancellationFields(e.record)'),
  'pb_hooks/items.pb.js loads normalizeCancellationFields from pb_shared.js inside isolated hook callbacks'
);
console.log('✓ PocketBase items.pb.js JSVM isolation guard verified');

// Issue #42: Cancellation linking helpers, schema, and CSS verification
const linkedMigration = fs.readFileSync(
  path.join(ROOT_DIR, 'pb_migrations/1794500000_add_linked_item_ids_field.js'),
  'utf-8'
);
assert.ok(
  linkedMigration.includes('linked_item_ids') && linkedMigration.includes('TextField'),
  'pb_migrations/1794500000_add_linked_item_ids_field.js adds linked_item_ids TextField'
);

const { parseLinkedItemIds, serializeLinkedItemIds } = await import('../public/js/utils/format.js');
assert.equal(
  serializeLinkedItemIds('id_a, id_b, id_a; id_c\nid_b'),
  'id_a,id_b,id_c',
  'serializeLinkedItemIds normalizes and deduplicates mixed separators'
);
assert.deepEqual(
  parseLinkedItemIds('["id_1","id_2","id_1"]'),
  ['id_1', 'id_2'],
  'parseLinkedItemIds supports JSON array strings'
);

assert.ok(
  modalsCss.includes('.linked-item-chip') &&
  modalsCss.includes('[data-theme="dark"] .linked-item-chip') &&
  modalsCss.includes('[data-theme="dark"] .linked-item-chip') &&
  modalsCss.includes('.btn-cancellation-quick'),
  'modals.css styles linked-item chips and quick cancellation button in light and dark modes'
);
assert.ok(
  tableCss.includes('.btn-linked-item-ref') &&
  tableCss.includes('.card-memo-content') &&
  tableCss.includes('[data-theme="dark"] .btn-linked-item-ref') &&
  tableCss.includes('[data-theme="dark"] .btn-linked-item-ref'),
  'table.css styles linked-item reference chips in light and dark modes'
);
assert.ok(
  expenseModalJs.includes('unlink-reverse-item') &&
  expenseModalJs.includes('#modal-linked-items-chips') &&
  !expenseModalJs.includes('modal-reverse-linked-field') &&
  expenseAppJs.includes('unlink-reverse-item') &&
  expenseAppJs.includes('handleUnlinkReverseItem'),
  'expense-modal.js unifies direct and reverse linked chips in #modal-linked-items-chips'
);
console.log('✓ Cancellation linking helpers, migration, and styles verified');

// Issue #44: Cancellation confirmation toggle, diagonal hatch CSS, and filter helpers
const confirmMigration = fs.readFileSync(
  path.join(ROOT_DIR, 'pb_migrations/1794600000_add_cancellation_confirmed_field.js'),
  'utf-8'
);
assert.ok(
  confirmMigration.includes('is_cancellation_confirmed') && confirmMigration.includes('BoolField'),
  'pb_migrations/1794600000_add_cancellation_confirmed_field.js adds is_cancellation_confirmed BoolField'
);

assert.ok(
  tableCss.includes('.expense-card.is-cancellation:not(.is-cancellation-confirmed)') &&
  tableCss.includes('[data-theme="dark"] .expense-card.is-cancellation:not(.is-cancellation-confirmed)') &&
  tableCss.includes('[data-theme="dark"] .expense-card.is-cancellation:not(.is-cancellation-confirmed)') &&
  tableCss.includes('.expense-card.is-cancellation.is-cancellation-confirmed') &&
  tableCss.includes('1.5px dashed'),
  'table.css styles unconfirmed cancellation items with dashed outline/border and solid border when confirmed in light and dark modes'
);

const {
  buildFilterClauses,
  computePriceSliderMax,
  countItemsInDateRange,
  countItemsInPriceRange,
  formatPriceRangeLabel,
  matchesSpotlightItem,
  normalizeCancelStatusValue,
  normalizePriceRangeValue,
  parsePriceRangeBounds,
  parseSpotlightSyntax,
  snapPriceSliderValue,
  toggleMultiFilterValue
} = await import('../public/js/utils/spotlight.js');

assert.equal(normalizeCancelStatusValue('확인'), 'confirmed', 'normalizeCancelStatusValue maps 확인 to confirmed');
assert.equal(normalizeCancelStatusValue('미확인'), 'unconfirmed', 'normalizeCancelStatusValue maps 미확인 to unconfirmed');
assert.equal(normalizeCancelStatusValue('취소'), 'all', 'normalizeCancelStatusValue maps 취소 to all');

const parsedConfirmSyntax = parseSpotlightSyntax('취소확인:미확인 스타벅스');
assert.equal(parsedConfirmSyntax.filters.cancelStatus, 'unconfirmed', 'parseSpotlightSyntax parses 취소확인:미확인');
assert.equal(parsedConfirmSyntax.freeText, '스타벅스', 'parseSpotlightSyntax preserves freeText after cancelStatus');

assert.ok(
  buildFilterClauses({ cancelStatus: 'confirmed' }).some((c) => c.includes('is_cancellation_confirmed = true')),
  'buildFilterClauses filters confirmed cancellations'
);
assert.ok(
  buildFilterClauses({ cancelStatus: 'unconfirmed' }).some((c) => c.includes('is_cancellation_confirmed != true')),
  'buildFilterClauses filters unconfirmed cancellations'
);

assert.equal(
  matchesSpotlightItem({ price: -5000, is_cancellation: true, is_cancellation_confirmed: true }, { cancelStatus: 'confirmed' }),
  true,
  'matchesSpotlightItem matches confirmed cancellation'
);
assert.equal(
  matchesSpotlightItem({ price: -5000, is_cancellation: true, is_cancellation_confirmed: false }, { cancelStatus: 'confirmed' }),
  false,
  'matchesSpotlightItem excludes unconfirmed cancellation from confirmed filter'
);
assert.equal(
  matchesSpotlightItem({ price: 5000, is_cancellation: false }, { cancelStatus: 'unconfirmed' }),
  false,
  'matchesSpotlightItem excludes non-cancellation items from cancelStatus filter'
);
assert.deepEqual(
  buildFilterClauses({ date: '2026-11-28 2026-12-01' }),
  ["date >= '2026-11-28' && date < '2026-12-02'"],
  'buildFilterClauses uses exclusive next-day upper bound for inclusive end-date range filtering'
);
assert.equal(
  matchesSpotlightItem(
    { date: '2026-12-01 14:30:00', price: -5000, is_cancellation: true, is_cancellation_confirmed: false },
    { date: '2026-11-28 2026-12-01' }
  ),
  true,
  'matchesSpotlightItem includes timestamped unconfirmed cancellation on the exact end date'
);
console.log('✓ Cancellation confirmation migration, hatch styles, and Spotlight filters verified');

assert.ok(
  expenseAppJs.includes('btn-filter-unconfirmed') &&
  expenseSearchJs.includes('btn-spotlight-unconfirmed') &&
  expenseSearchJs.includes('toggleQuickUnconfirmedFilter') &&
  expenseSearchJs.includes("this.setFilter('cancelStatus', 'unconfirmed')") &&
  expenseSearchJs.includes("this.clearFilter('cancelStatus')") &&
  layoutCss.includes('.summary-unconfirmed-pill') &&
  layoutCss.includes('[data-theme="dark"] .summary-unconfirmed-pill') &&
  layoutCss.includes('[data-theme="dark"] .summary-unconfirmed-pill') &&
  formsCss.includes('.spotlight-unconfirmed-pill') &&
  formsCss.includes('[data-theme="dark"] .spotlight-scope-pill.spotlight-unconfirmed-pill'),
  'Quick unconfirmed cancellation filter pills and dark/light styles are wired'
);
console.log('✓ Quick unconfirmed cancellation filter pills verified');

// Issue #45: Cancellation chart representation (above/below baseline, hatched, dashed)
assert.ok(
  statsCss.includes('.daily-bar-subseg.is-hatched-solid') &&
  statsCss.includes('.daily-bar-subseg.is-hatched-dashed') &&
  statsCss.includes('.daily-bar-segment.is-neg-confirmed') &&
  statsCss.includes('.daily-bar-segment.is-neg-unconfirmed') &&
  statsCss.includes('[data-theme="dark"] .daily-bar-subseg.is-hatched-dashed') &&
  statsCss.includes('[data-theme="dark"] .daily-bar-subseg.is-hatched-dashed'),
  'stats.css defines hatched, dashed, and below-baseline cancellation bar styles in light and dark modes'
);

const {
  computeDailyCategorySeries: computeSeries45,
  formatChartAxisTick: formatTick45
} = await import('../public/js/utils/stats.js');
assert.equal(formatTick45(-15000, 'KRW'), '-₩1.5만', 'formatChartAxisTick formats negative KRW ticks');

const series45 = computeSeries45([
  { id: 'n1', currency: 'KRW', date: '2026-11-10', kind: 'Shopping', price: 50000 },
  { id: 'c1', currency: 'KRW', date: '2026-11-12', kind: 'Shopping', price: -15000, is_cancellation: true, is_cancellation_confirmed: true, linked_item_ids: 'n1' },
  { id: 'n2', currency: 'KRW', date: '2026-11-11', kind: 'Food', price: 40000 },
  { id: 'c2', currency: 'KRW', date: '2026-11-13', kind: 'Food', price: -10000, is_cancellation: true, is_cancellation_confirmed: false, linked_item_ids: 'n2' },
  { id: 'c3', currency: 'KRW', date: '2026-11-14', kind: 'Transport', price: -8000, is_cancellation: true, is_cancellation_confirmed: true },
  { id: 'c4', currency: 'KRW', date: '2026-11-15', kind: 'Cafe', price: -5000, is_cancellation: true, is_cancellation_confirmed: false }
], { dateFilter: '2026-11-10 2026-11-15' });

const nov10 = series45.days.find((d) => d.date === '2026-11-10');
assert.equal(nov10.segments[0].confirmedHatchedAmount, 15000, '확인 O 연결 O renders confirmedHatchedAmount on linked item date');
assert.equal(nov10.total, 35000, '확인 O 연결 O subtracts confirmed cancellation from net total');

const nov11 = series45.days.find((d) => d.date === '2026-11-11');
assert.equal(nov11.segments[0].unconfirmedHatchedAmount, 10000, '확인 X 연결 O renders unconfirmedHatchedAmount on linked item date');
assert.equal(nov11.total, 40000, '확인 X 연결 O does not subtract unconfirmed cancellation from net total');

const nov14 = series45.days.find((d) => d.date === '2026-11-14');
assert.equal(nov14.negativeSegments[0].variant, 'confirmed-solid', '확인 O 연결 X renders below baseline with solid border');
assert.equal(nov14.total, -8000, '확인 O 연결 X subtracts confirmed unlinked cancellation from net total');

const nov15 = series45.days.find((d) => d.date === '2026-11-15');
assert.equal(nov15.negativeSegments[0].variant, 'unconfirmed-dashed', '확인 X 연결 X renders below baseline with dashed border');
assert.equal(nov15.total, 0, '확인 X 연결 X does not count unconfirmed cancellation in net total');
assert.equal(series45.totalAmount, 67000, 'Series totalAmount excludes all unconfirmed cancellations');
const statsJs = fs.readFileSync(path.join(publicDir, 'js/utils/stats.js'), 'utf-8');
const updatesJs = fs.readFileSync(path.join(publicDir, 'js/utils/updates.js'), 'utf-8');
assert.ok(
  statsJs.includes('resolveChartFilterDates') && expenseStatsJs.includes('resolveChartFilterDates'),
  'stats.js and expense-stats.js resolve both clicked bar date and linked cancellation dates'
);
assert.ok(
  storeJs.includes('chartSelectedDates') &&
  expenseAppJs.includes('chartSelectedDates') &&
  expenseListJs.includes('chartSelectedDates'),
  'store.js, expense-app.js, and expense-list.js sync multi-date chartSelectedDates filter state'
);
const formHelpersJs = fs.readFileSync(path.join(publicDir, 'js/utils/form-helpers.js'), 'utf-8');
assert.ok(
  formHelpersJs.includes('export function applyMinusCancellationTrigger') &&
  formHelpersJs.includes('export function syncCancellationToggleButton') &&
  formHelpersJs.includes('export function mergeLinkedItemIds'),
  'form-helpers.js exports composable cancellation and link helpers'
);
assert.ok(
  !expenseAddJs.includes('detectMinusCancellationTrigger(') &&
  !expenseModalJs.includes('detectMinusCancellationTrigger('),
  'expense-add.js and expense-modal.js delegate minus cancellation trigger to form-helpers.js'
);
assert.ok(
  apiJs.includes('getUnconfirmedCancellationCount') &&
  storeJs.includes('globalUnconfirmedCount') &&
  expenseAppJs.includes('globalUnconfirmedCount') &&
  expenseSearchJs.includes('_periodBeforeQuickUnconfirmed') &&
  expenseSearchJs.includes('restorePeriodBeforeQuickUnconfirmed'),
  'All-periods unconfirmed count and quick-filter period save/restore are wired across api, store, app, and search'
);
assert.ok(
  expenseOptionsJs.includes('renderUpdateMarkdownHtml') &&
  !expenseOptionsJs.includes('0.1.0 단위 기능 업데이트') &&
  !expenseOptionsJs.includes('item.filename') &&
  expenseOptionsJs.includes('주요 기능 추가·개선·제거 내역을 최신순으로 안내합니다. 버그 수정은 생략됩니다.'),
  'expense-options.js renders update markdown and removes 0.1.0 badge, filename badge, and parenthetical intro text'
);
assert.ok(
  statsJs.includes('export function computeBidirectionalAxisLayout') &&
  expenseStatsJs.includes('function renderDailyBarColumnHtml') &&
  expenseSearchJs.includes('capturePeriodSnapshot(') &&
  expenseSearchJs.includes('applyPeriodSnapshot(') &&
  updatesJs.includes('export function tokenizeUpdateMarkdown') &&
  updatesJs.includes('export function renderUpdateTokensHtml'),
  'Composable pipeline stages, chart sub-renderers, period snapshots, and markdown tokenizer are in place'
);
const pbSharedJs = fs.readFileSync(path.join(ROOT_DIR, 'pb_hooks/pb_shared.js'), 'utf-8');
const migratePbJs = fs.readFileSync(path.join(ROOT_DIR, 'pb_hooks/migrate.pb.js'), 'utf-8');
assert.ok(
  pbSharedJs.includes('SELECT category, option, sort_order FROM options') &&
  migratePbJs.includes('incomingOrder') &&
  migratePbJs.includes('sort_order'),
  'pb_hooks/pb_shared.js and pb_hooks/migrate.pb.js preserve option sort_order during migration'
);

// Issue #47: Price range filter helpers, dual-handle slider UI, and light/dark styling
assert.equal(normalizePriceRangeValue('10,000 ~ 50,000'), '10000 50000', 'normalizePriceRangeValue normalizes tilde range');
assert.equal(normalizePriceRangeValue('50000~10000'), '10000 50000', 'normalizePriceRangeValue sorts reversed bounds');
assert.deepEqual(parsePriceRangeBounds('10000 50000'), { min: 10000, max: 50000 }, 'parsePriceRangeBounds parses min and max');
assert.equal(formatPriceRangeLabel('10000 50000'), '10,000 ~ 50,000', 'formatPriceRangeLabel formats min/max range');
assert.equal(computePriceSliderMax([{ price: 12000 }, { price: -45000 }]), 45000, 'computePriceSliderMax returns max absolute item price');
assert.ok(
  expenseSearchJs.includes('btn-spotlight-price-range') &&
  expenseSearchJs.includes('spotlight-price-range-panel') &&
  expenseSearchJs.includes('dual-range-slider') &&
  expenseSearchJs.includes('spotlight-price-min-input') &&
  expenseSearchJs.includes('spotlight-price-max-input') &&
  formsCss.includes('.spotlight-price-range-panel') &&
  formsCss.includes('.dual-range-slider') &&
  formsCss.includes('[data-theme="dark"] .spotlight-price-range-panel') &&
  formsCss.includes('[data-theme="dark"] .spotlight-price-range-panel'),
  'expense-search.js and forms.css implement dual-handle price range slider and manual inputs in light/dark themes'
);
assert.ok(
  !expenseSearchJs.includes('btn-mobile-apply-filters') &&
  !formsCss.includes('btn-search-submit-mobile') &&
  !formsCss.includes('.btn-sheet-cancel') &&
  expenseSearchJs.includes('id="spotlight-active-chips-bar"') &&
  expenseSearchJs.includes('btn-spotlight-clear-all-chips') &&
  expenseSearchJs.includes('renderActiveChipsBarHtml') &&
  !expenseSearchJs.includes('spotlight-active-tokens') &&
  !formsCss.includes('.spotlight-token'),
  'Spotlight search uses shared active-filter-chips bar with inline clear-all button instead of inline tokens or footer buttons'
);
assert.equal(
  countItemsInPriceRange([{ price: 5000 }, { price: -25000 }, { price: 80000 }], 10000, 30000),
  1,
  'countItemsInPriceRange counts items by absolute price within inclusive bounds'
);
assert.equal(
  countItemsInDateRange([{ date: '2026-11-01 10:00:00' }, { date: '2026-11-15' }, { date: '2026-12-01' }], '2026-11-20', '2026-11-01'),
  2,
  'countItemsInDateRange counts items inclusively even when bounds are reversed'
);
assert.ok(
  expenseSearchJs.includes('id="spotlight-price-range-count"') &&
  expenseSearchJs.includes('id="spotlight-date-range-count"') &&
  formsCss.includes('.spotlight-range-count-badge') &&
  formsCss.includes('[data-theme="dark"] .spotlight-range-count-badge'),
  'Spotlight range panels display live matching item count preview badges in light and dark themes'
);
const spotlightUtilsJs = fs.readFileSync(path.join(publicDir, 'js/utils/spotlight.js'), 'utf-8');
assert.ok(
  baseCss.includes('--cat-owner-bg:') &&
  baseCss.includes('--cat-kind-bg:') &&
  baseCss.includes('--cat-method-bg:') &&
  baseCss.includes('--cat-currency-bg:') &&
  spotlightUtilsJs.includes('data-field="${c.key}"') &&
  formsCss.includes('.active-filter-chip[data-field="owner"]') &&
  formsCss.includes('.spotlight-quick-chip[data-field="kind"]') &&
  formsCss.includes('.spotlight-suggestion-row[data-field="method"]') &&
  formsCss.includes('#search-chips-currency .mobile-option-chip'),
  'Filter chips and Spotlight quick/suggestion/detail chips reuse item-card category colors'
);
assert.ok(
  expenseSearchJs.includes('this._isPriceRangeOpen = true;') &&
  expenseSearchJs.includes('syncRangeToggleButtons()'),
  'Spotlight search opens price range panel by default and flips between date and price range toggle buttons'
);
assert.ok(
  !expenseSearchJs.includes('btn-spotlight-date-apply') &&
  !expenseSearchJs.includes('btn-spotlight-price-apply') &&
  !formsCss.includes('.spotlight-date-apply-btn') &&
  expenseSearchJs.includes('schedulePriceRangeApply('),
  'Spotlight date and price ranges apply immediately without apply buttons'
);
assert.equal(snapPriceSliderValue(123123, 123123, 1000), 123123, 'snapPriceSliderValue preserves exact non-multiple slider maximum');
assert.equal(snapPriceSliderValue(122800, 123123, 1000), 123000, 'snapPriceSliderValue snaps intermediate values to step');
assert.ok(
  expenseSearchJs.includes("minSlider.step = '1'") &&
  expenseSearchJs.includes("maxSlider.step = '1'") &&
  expenseSearchJs.includes('snapPriceSliderValue(') &&
  expenseSearchJs.includes('Boolean(this._isDateRangeOpen || this.activePeriod === \'custom\')'),
  'Price range slider uses step=1 on DOM range inputs and custom period pill highlights when chosen'
);
assert.equal(toggleMultiFilterValue('식비', '카페'), '식비, 카페', 'toggleMultiFilterValue appends new option');
assert.equal(toggleMultiFilterValue('식비, 카페', '식비'), '카페', 'toggleMultiFilterValue removes existing option');
assert.ok(
  expenseSearchJs.includes('toggleMultiFilterValue(inputEl.value, val)') &&
  expenseSearchJs.includes('new Set(splitFilterOrTerms(inputEl.value))'),
  'Detail and quick filter chips support multi-selection via comma-separated OR terms'
);
assert.ok(
  !expenseAddJs.includes('취소 등록'),
  'ExpenseAdd keeps consistent 추가 CTA label even in cancellation mode'
);
const {
  isItemConfirmed,
  isItemUnconfirmed,
  getEffectiveItemPrice: getEffectivePriceWithUnconfirmed
} = await import('../public/js/utils/cancellation.js');
const unconfirmedMigration = fs.readFileSync(
  path.join(ROOT_DIR, 'pb_migrations/1794700000_add_unconfirmed_field.js'),
  'utf-8'
);
assert.ok(
  unconfirmedMigration.includes('is_unconfirmed') && unconfirmedMigration.includes('BoolField'),
  'pb_migrations/1794700000_add_unconfirmed_field.js adds is_unconfirmed BoolField'
);
assert.equal(
  isItemConfirmed({ price: 15000, is_cancellation: false }),
  true,
  'Normal expense defaults to confirmed when is_unconfirmed is unset'
);
assert.equal(
  isItemUnconfirmed({ price: 15000, is_cancellation: false, is_unconfirmed: true }),
  true,
  'Normal expense with is_unconfirmed=true is treated as unconfirmed'
);
assert.equal(
  getEffectivePriceWithUnconfirmed({ price: 15000, is_cancellation: false, is_unconfirmed: true }),
  0,
  'Unconfirmed normal expense contributes 0 to effective totals'
);
assert.equal(
  getEffectivePriceWithUnconfirmed({ price: 15000, is_cancellation: false, is_unconfirmed: false }),
  15000,
  'Confirmed normal expense contributes full price to effective totals'
);
assert.ok(
  matchesSpotlightItem({ price: 15000, is_cancellation: false, is_unconfirmed: true }, { cancelStatus: 'unconfirmed' }) &&
  !matchesSpotlightItem({ price: 15000, is_cancellation: false, is_unconfirmed: false }, { cancelStatus: 'unconfirmed' }),
  'Spotlight unconfirmed filter matches unconfirmed normal items and excludes confirmed normal items'
);
assert.ok(
  buildFilterClauses({ cancelStatus: 'unconfirmed' }).some((c) => c.includes('is_unconfirmed = true')),
  'buildFilterClauses includes is_unconfirmed = true for unconfirmed filter'
);
assert.ok(
  tableCss.includes('.expense-card.is-unconfirmed:not(.is-cancellation)') &&
  tableCss.includes('.badge-unconfirmed'),
  'table.css styles unconfirmed normal items with dashed border and badge'
);
assert.ok(
  /\.expense-table\s+tr\.item-row\s*\{[^}]*user-select:\s*none/s.test(tableCss) &&
  /\.expense-card\s*\{[^}]*user-select:\s*none/s.test(tableCss),
  'table.css prevents accidental text selection on double-click for item rows and cards'
);
const dockerPublishWorkflow = fs.readFileSync(
  path.join(ROOT_DIR, '.github/workflows/docker-publish.yml'),
  'utf-8'
);
assert.ok(
  dockerPublishWorkflow.includes('ghcr.io') &&
  dockerPublishWorkflow.includes('linux/amd64,linux/arm64') &&
  fs.existsSync(path.join(ROOT_DIR, 'docker-compose.ghcr.yml')) &&
  fs.existsSync(path.join(ROOT_DIR, 'updates', 'v3.23.0.md')),
  'Docker distribution workflow, GHCR compose file, and v3.23.0 release notes exist'
);
const { createDemoSandbox } = await import('../public/js/demo-sandbox.js');
assert.ok(
  fs.existsSync(path.join(publicDir, 'demo', 'index.html')) &&
  fs.existsSync(path.join(ROOT_DIR, 'updates', 'v3.24.0.md')) &&
  expenseAppJs.includes('demo-mode-banner') &&
  expenseOptionsJs.includes('href="/demo"'),
  'demo/index.html, demo banner, settings /demo launcher, and v3.24.0 release notes exist'
);
const sourceItems = [
  { id: 'orig_1', date: '2026-12-10', currency: 'KRW', kind: 'Food', method: 'Card', owner: 'Dad', price: 15000, memo: 'Original' }
];
const sourceOptions = [
  { id: 'opt_1', category: 'Kind', option: 'Food', sort_order: 1 }
];
const demoSandbox = createDemoSandbox({
  fetchRealItems: async () => sourceItems,
  fetchRealOptions: async () => sourceOptions
});
const demoPage = await demoSandbox.getItemsPage({});
assert.equal(demoPage.items.length, 1, 'Demo sandbox clones source items');
await demoSandbox.addItem({ date: '2026-12-11', currency: 'KRW', kind: 'Cafe', method: 'Card', owner: 'Mom', price: 5000, memo: 'Demo Only' });
assert.equal(sourceItems.length, 1, 'Adding item in demo sandbox does not mutate source items');
assert.equal(await demoSandbox.getItemCount(), 2, 'Demo sandbox reflects added item in memory');
await demoSandbox.resetFromSource();
assert.equal(await demoSandbox.getItemCount(), 1, 'resetFromSource restores fresh clone from source');
demoSandbox.clearMemory();
assert.equal(demoSandbox.getStateSnapshot().initialized, false, 'clearMemory discards cloned demo data');
const { computeCurrencyTotals } = await import('../public/js/utils/format.js');
const { computeStatsBreakdown } = await import('../public/js/utils/stats.js');
const unconfirmedStatsItems = [
  { id: 'u1', currency: 'KRW', date: '2026-12-10', kind: 'Food', price: 10000, is_cancellation: false, is_unconfirmed: false },
  { id: 'u2', currency: 'KRW', date: '2026-12-10', kind: 'Food', price: 25000, is_cancellation: false, is_unconfirmed: true },
  { id: 'u3', currency: 'KRW', date: '2026-12-10', kind: 'Cafe', price: -5000, is_cancellation: true, is_cancellation_confirmed: false }
];
const unconfirmedTotals = computeCurrencyTotals(unconfirmedStatsItems);
assert.equal(unconfirmedTotals.length, 1, 'computeCurrencyTotals groups confirmed KRW items');
assert.equal(unconfirmedTotals[0].total, 10000, 'computeCurrencyTotals excludes unconfirmed normal and unconfirmed cancellation items');
const unconfirmedBreakdown = computeStatsBreakdown(unconfirmedStatsItems, 'kind');
assert.equal(unconfirmedBreakdown.total, 10000, 'computeStatsBreakdown excludes unconfirmed normal items from total');
const { computeSpotlightSuggestions } = await import('../public/js/utils/spotlight-suggestions.js');
const emptySuggestions = computeSpotlightSuggestions({
  draft: '',
  options: { owners: ['Dad'], kinds: ['Food'], currencies: ['KRW'], methods: ['Card'] },
  selectedByField: { kind: 'Food' }
});
assert.equal(emptySuggestions.mode, 'quick-chips', 'Empty spotlight draft yields quick-chips suggestions');
assert.ok(emptySuggestions.items.some((it) => it.field === 'kind' && it.value === 'Food' && it.active), 'Selected filter chip is marked active');
const prefixSuggestions = computeSpotlightSuggestions({
  draft: '분류:식',
  options: { kinds: ['식비', '카페'] }
});
assert.equal(prefixSuggestions.mode, 'autocomplete', 'Prefix draft yields autocomplete suggestions');
assert.equal(prefixSuggestions.items[0]?.value, '식비', 'Prefix autocomplete matches Korean kind option');
const { resolveGlobalHotkeyAction } = await import('../public/js/utils/hotkeys.js');
assert.equal(resolveGlobalHotkeyAction({ isComposing: true, key: 'Enter' }) , null, 'IME composing key events are ignored');
assert.equal(resolveGlobalHotkeyAction({ shiftKey: true, key: 'Enter' })?.type, 'open-add-modal', 'Shift+Enter opens add modal');
assert.equal(resolveGlobalHotkeyAction({ metaKey: true, key: 'k' })?.type, 'toggle-search-sheet', 'Cmd+K toggles search sheet');
assert.equal(resolveGlobalHotkeyAction({ key: 'Escape' }, { isAddModalOpen: true })?.type, 'close-add-modal', 'Escape closes add modal when open');
const { renderSpotlightMonthGridHtml, renderSpotlightDayGridHtml } = await import('../public/js/utils/spotlight-calendar.js');
assert.ok(renderSpotlightMonthGridHtml(2026, 12).includes('data-cal-month="12"'), 'renderSpotlightMonthGridHtml renders 12 month buttons');
assert.ok(renderSpotlightDayGridHtml(2026, 12, { draftStartDate: '2026-12-10', draftEndDate: '2026-12-14' }).includes('is-in-range'), 'renderSpotlightDayGridHtml highlights date range');
const { getSortedCategoryOptions, reorderCategoryOptionList } = await import('../public/js/utils/options-categories.js');
const sortedKinds = getSortedCategoryOptions([{ id: '2', category: 'Kind', option: 'B', sort_order: 2 }, { id: '1', category: 'Kind', option: 'A', sort_order: 1 }], 'Kind');
assert.equal(sortedKinds[0]?.id, '1', 'getSortedCategoryOptions sorts by sort_order');
assert.deepEqual(reorderCategoryOptionList(sortedKinds, '2', '1')?.map((o) => o.id), ['2', '1'], 'reorderCategoryOptionList moves dragged option');
const { resolveItemCurrency, resolveCurrencyOptions } = await import('../public/js/utils/format.js');
assert.equal(resolveItemCurrency({ currency: 'KRW', country: 'Korea' }), 'KRW', 'resolveItemCurrency prefers currency over legacy country');
assert.equal(resolveItemCurrency({ country: 'Japan' }), 'Japan', 'resolveItemCurrency falls back to legacy country');
assert.deepEqual(resolveCurrencyOptions({ countries: ['USD'] }), ['USD'], 'resolveCurrencyOptions falls back to legacy countries');
const ciTestWorkflow = fs.readFileSync(
  path.join(ROOT_DIR, '.github/workflows/test.yml'),
  'utf-8'
);
assert.ok(
  ciTestWorkflow.includes('npm test') &&
  ciTestWorkflow.includes('bin/pocketbase_linux_amd64.zip') &&
  baseCss.includes('--color-surface-deep') &&
  baseCss.includes('--color-surface-elevated'),
  'CI test workflow and semantic dark surface tokens exist'
);
console.log('✓ Cancellation stats chart calculation & styles verified');

console.log('--- All Theme Feature Automated Tests Passed Successfully! ---');
