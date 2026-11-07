import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { store } from '../public/js/store.js';

console.log('--- Starting Dark / Light Mode Feature Automated Tests ---');

// 1. Store Theme State & Toggle Tests
console.log('1. Testing store theme initialization and state...');
const initialState = store.getState();
assert.ok(initialState.themePreference !== undefined, 'themePreference is defined in store');
assert.ok(['light', 'dark'].includes(initialState.activeTheme), 'activeTheme is either light or dark');

// Test explicit dark mode
console.log('2. Testing store.setTheme("dark")...');
let observedTheme = null;
let observedPref = null;
const unsubTheme = store.subscribe('activeTheme', (t) => { observedTheme = t; });
const unsubPref = store.subscribe('themePreference', (p) => { observedPref = p; });

store.setTheme('dark');
assert.equal(store.getState().themePreference, 'dark', 'themePreference is dark');
assert.equal(store.getState().activeTheme, 'dark', 'activeTheme is dark');
assert.equal(observedTheme, 'dark', 'activeTheme subscriber received dark');
assert.equal(observedPref, 'dark', 'themePreference subscriber received dark');

// Test toggle from dark -> light
console.log('3. Testing store.toggleTheme() from dark -> light...');
const toggledToLight = store.toggleTheme();
assert.equal(toggledToLight, 'light', 'toggleTheme returned light');
assert.equal(store.getState().themePreference, 'light', 'themePreference is light');
assert.equal(store.getState().activeTheme, 'light', 'activeTheme is light');
assert.equal(observedTheme, 'light', 'subscriber observed light');

// Test toggle from light -> dark
console.log('4. Testing store.toggleTheme() from light -> dark...');
const toggledToDark = store.toggleTheme();
assert.equal(toggledToDark, 'dark', 'toggleTheme returned dark');
assert.equal(store.getState().themePreference, 'dark', 'themePreference is dark');
assert.equal(store.getState().activeTheme, 'dark', 'activeTheme is dark');

// Test system preference mode
console.log('5. Testing store.setTheme("system")...');
store.setTheme('system');
assert.equal(store.getState().themePreference, 'system', 'themePreference is system');
assert.ok(['light', 'dark'].includes(store.getState().activeTheme), 'system activeTheme resolved');

// Test invalid input fallback to system
console.log('6. Testing invalid theme preference input...');
store.setTheme('some-invalid-mode');
assert.equal(store.getState().themePreference, 'system', 'Invalid preference falls back to system');

unsubTheme();
unsubPref();
console.log('✓ Store theme methods verified successfully');

// 7. Verify Static Files & Components
console.log('7. Verifying HTML, CSS, Components & Service Worker...');
const publicDir = path.resolve('/workspace/public');

// 7.1 index.html
const indexHtml = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf-8');
assert.ok(indexHtml.includes('localStorage.getItem(\'expense_theme\')'), 'index.html has FOUC prevention script');
assert.ok(indexHtml.includes('data-theme'), 'index.html sets data-theme attribute');
assert.ok(indexHtml.includes('app.css?v=2.4.0'), 'index.html references app.css v=2.4.0');
console.log('✓ index.html FOUC prevention & asset cache busting verified');

// 7.2 expense-app.js
const expenseAppJs = fs.readFileSync(path.join(publicDir, 'js/components/expense-app.js'), 'utf-8');
assert.ok(expenseAppJs.includes('theme-toggle-switch-desktop'), 'expense-app has desktop top-right theme toggle switch');
assert.ok(expenseAppJs.includes('theme-toggle-switch-mobile'), 'expense-app has mobile top-right header theme toggle switch');
assert.ok(expenseAppJs.includes('theme-pill-switch'), 'expense-app uses theme-pill-switch class');
assert.ok(expenseAppJs.includes('app-desktop-header'), 'expense-app has app-desktop-header');
assert.ok(expenseAppJs.includes('handleThemeToggle'), 'expense-app has handleThemeToggle method');
assert.ok(expenseAppJs.includes("key === 'l' || e.key === 'L' || e.key === 'ㅣ'"), 'expense-app binds Alt+L keyboard shortcut');
console.log('✓ expense-app UI elements and event bindings verified');

// 7.3 expense-options.js
const expenseOptionsJs = fs.readFileSync(path.join(publicDir, 'js/components/expense-options.js'), 'utf-8');
assert.ok(expenseOptionsJs.includes('data-tab="appearance"'), 'expense-options has appearance tab button');
assert.ok(expenseOptionsJs.includes('id="pane-appearance"'), 'expense-options has appearance tab pane');
assert.ok(expenseOptionsJs.includes('data-preference="light"'), 'expense-options has light mode choice card');
assert.ok(expenseOptionsJs.includes('data-preference="dark"'), 'expense-options has dark mode choice card');
assert.ok(expenseOptionsJs.includes('data-preference="system"'), 'expense-options has system auto choice card');
assert.ok(expenseOptionsJs.includes('updateThemeUI'), 'expense-options has updateThemeUI method');
console.log('✓ expense-options Appearance & Theme tab verified');

// 7.4 CSS Dark Mode Tokens & Selectors
const cssFiles = ['base.css', 'layout.css', 'forms.css', 'table.css', 'stats.css', 'modals.css'];
for (const file of cssFiles) {
  const content = fs.readFileSync(path.join(publicDir, 'css', file), 'utf-8');
  assert.ok(content.includes('[data-theme="dark"]'), `${file} contains [data-theme="dark"] selector`);
}
console.log('✓ All 6 CSS files contain explicit [data-theme="dark"] overrides');

// 7.5 sw.js & package.json versions
const swJs = fs.readFileSync(path.join(publicDir, 'sw.js'), 'utf-8');
assert.ok(swJs.includes('expense-tracker-v2.4.0'), 'sw.js cache name updated to v2.4.0');
const pkgJson = JSON.parse(fs.readFileSync(path.resolve('/workspace/package.json'), 'utf-8'));
assert.equal(pkgJson.version, '2.4.0', 'package.json version is 2.4.0');
console.log('✓ Service Worker & package.json cache invalidation verified');

// 8. Dark Mode Contrast & Readability Enhancements
console.log('8. Verifying dark mode contrast & readability rules...');
const baseCss = fs.readFileSync(path.join(publicDir, 'css/base.css'), 'utf-8');
assert.ok(baseCss.includes('color-scheme: dark;'), 'base.css defines color-scheme: dark for dark mode');

const formsCss = fs.readFileSync(path.join(publicDir, 'css/forms.css'), 'utf-8');
assert.ok(formsCss.includes('#94a3b8 !important'), 'forms.css defines high-contrast input placeholders (#94a3b8)');
assert.ok(formsCss.includes('filter: invert(1)'), 'forms.css inverts calendar picker icon in dark mode');
assert.ok(formsCss.includes('select option') || formsCss.includes('select:focus'), 'forms.css has dark styling for native select/options');

const tableCss = fs.readFileSync(path.join(publicDir, 'css/table.css'), 'utf-8');
assert.ok(tableCss.includes('.badge-country') && tableCss.includes('.badge-owner'), 'table.css provides dark badge overrides');
assert.ok(tableCss.includes('background-color: #334155') || tableCss.includes('#334155'), 'table.css fixes th:hover background to dark slate');

const statsCss = fs.readFileSync(path.join(publicDir, 'css/stats.css'), 'utf-8');
assert.ok(statsCss.includes('.stats-total-badge'), 'stats.css defines dark styling for total badges');

const modalsCss = fs.readFileSync(path.join(publicDir, 'css/modals.css'), 'utf-8');
assert.ok(modalsCss.includes('.category-title'), 'modals.css defines high-contrast category title in dark mode');
console.log('✓ Dark mode contrast & readability rules verified');

console.log('--- All Theme Feature Automated Tests Passed Successfully! ---');
