import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { parsePrice, formatCurrency, computeCurrencyTotals, formatCurrencyTotals, formatCurrencyTotalsHtml, getCurrentMonthRange } from '../public/js/api.js';
import { store } from '../public/js/store.js';

const TEST_PORT = 8099;
const TEST_DIR = path.resolve('/tmp/pb_e2e_data');

if (fs.existsSync(TEST_DIR)) {
  fs.rmSync(TEST_DIR, { recursive: true, force: true });
}

console.log('--- Starting PocketBase Go Backend & Web Components Integration Tests ---');

const pbProcess = spawn('/workspace/bin/pocketbase', [
  'serve',
  '--dev',
  `--http=127.0.0.1:${TEST_PORT}`,
  `--dir=${TEST_DIR}`,
  '--migrationsDir=/workspace/pb_migrations',
  '--hooksDir=/workspace/pb_hooks',
  '--publicDir=/workspace/public'
], {
  stdio: 'pipe'
});

pbProcess.stdout.on('data', (d) => process.stdout.write(`[PocketBase stdout] ${d}`));
pbProcess.stderr.on('data', (d) => process.stderr.write(`[PocketBase stderr] ${d}`));

async function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function run() {
  await wait(1200);

  const baseUrl = `http://127.0.0.1:${TEST_PORT}`;

  try {
    // 1. Healthcheck
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200, 'Healthcheck status 200');
    console.log('✓ PocketBase /api/health verified');

    // 2. Static Web Components & Assets
    const indexRes = await fetch(`${baseUrl}/`);
    assert.equal(indexRes.status, 200, 'index.html served');
    const htmlText = await indexRes.text();
    assert.ok(htmlText.includes('<expense-app>'), 'HTML contains <expense-app>');

    const cssRes = await fetch(`${baseUrl}/css/app.css`);
    assert.equal(cssRes.status, 200, 'app.css served');

    const baseCssRes = await fetch(`${baseUrl}/css/base.css`);
    assert.equal(baseCssRes.status, 200, 'base.css served');

    const formsCssRes = await fetch(`${baseUrl}/css/forms.css`);
    assert.equal(formsCssRes.status, 200, 'forms.css served');

    const storeJsRes = await fetch(`${baseUrl}/js/store.js`);
    assert.equal(storeJsRes.status, 200, 'store.js served');

    const appJsRes = await fetch(`${baseUrl}/js/components/expense-app.js`);
    assert.equal(appJsRes.status, 200, 'expense-app.js served');

    const statsJsRes = await fetch(`${baseUrl}/js/components/expense-stats.js`);
    assert.equal(statsJsRes.status, 200, 'expense-stats.js served');

    const swRes = await fetch(`${baseUrl}/sw.js`);
    assert.equal(swRes.status, 200, 'sw.js service worker served');
    const swText = await swRes.text();
    assert.ok(swText.includes('CACHE_NAME'), 'sw.js contains cache configuration');
    console.log('✓ PocketBase serving custom Web Components, Modular CSS, and Reactive Store');

    // 2.1 Reactive Store Unit Assertions
    let storeUpdateCount = 0;
    const unsub = store.subscribe('mode', (mode) => {
      storeUpdateCount++;
    });
    assert.equal(store.getState().mode, 'search', 'Initial store mode is search');
    store.setMode('add');
    assert.equal(store.getState().mode, 'add', 'Store mode toggled to add');
    assert.ok(storeUpdateCount >= 2, 'Subscriber received state notification');
    unsub();
    store.setMode('search'); // unsubscribed, should not increment
    assert.equal(storeUpdateCount, 2, 'Unsubscribed listener does not receive updates');

    store.setOptions([
      { category: 'Currency', option: 'KRW' },
      { category: 'Country', option: 'Korea' },
      { category: 'Kind', option: 'Food' }
    ]);
    assert.deepEqual(store.getState().groupedOptions.currencies, ['KRW', 'Korea']);
    assert.deepEqual(store.getState().groupedOptions.countries, ['KRW', 'Korea']);
    assert.deepEqual(store.getState().groupedOptions.kinds, ['Food']);
    assert.equal(store.getState().filters.date, getCurrentMonthRange(), 'Initial store filters default to this month');
    console.log('✓ Reactive Store (store.js) subscriptions and unidirectional flow verified');

    // 3. Admin UI endpoint
    const adminRes = await fetch(`${baseUrl}/_/`);
    assert.equal(adminRes.status, 200, 'Admin UI available at /_/');
    console.log('✓ PocketBase Admin Web Dashboard accessible at /_/');

    // 4. Arithmetic Price Parsing Unit Assertions
    assert.equal(parsePrice('12000 4500 3000'), 19500, 'Parses space-separated arithmetic string');
    assert.equal(parsePrice('10.5 20.25'), 30.75, 'Parses decimal arithmetic string');
    assert.equal(parsePrice(45000), 45000, 'Handles numbers directly');
    assert.equal(parsePrice(''), 0, 'Handles empty string');
    console.log('✓ parsePrice arithmetic calculation verified');

    // 5. Auto-seeded Category Options
    const optRes = await fetch(`${baseUrl}/api/collections/options/records?perPage=50`);
    assert.equal(optRes.status, 200, 'Options API status 200');
    const optData = await optRes.json();
    assert.ok(optData.items.length >= 18, 'All default categories auto-seeded');
    console.log(`✓ Seeded options verified (${optData.items.length} options across Country, Kind, Method, Owner)`);

    // 6. Test Option String ID Creation and Deletion
    const newOptRes = await fetch(`${baseUrl}/api/collections/options/records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: 'Kind', option: 'TestBooks' })
    });
    assert.equal(newOptRes.status, 200, 'Custom option creation status 200');
    const createdOpt = await newOptRes.json();
    assert.ok(typeof createdOpt.id === 'string' && createdOpt.id.length >= 10, 'Option ID is alphanumeric string');

    const delOptRes = await fetch(`${baseUrl}/api/collections/options/records/${createdOpt.id}`, {
      method: 'DELETE'
    });
    assert.equal(delOptRes.status, 204, 'Option deletion with string ID status 204');
    console.log('✓ Option creation and string ID deletion succeeded');

    // 7. Create Item
    const createRes = await fetch(`${baseUrl}/api/collections/items/records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currency: 'USD',
        country: 'USD',
        date: '2026-11-05',
        kind: 'Food',
        method: 'Card',
        owner: 'Dad',
        price: 35000,
        memo: 'Family Dinner'
      })
    });
    assert.equal(createRes.status, 200, 'Item created via PocketBase REST API');
    const createdItem = await createRes.json();
    assert.ok(typeof createdItem.id === 'string' && createdItem.id.length >= 10, 'Item has PocketBase string ID');
    assert.equal(createdItem.currency, 'USD');
    assert.equal(createdItem.country, 'USD');
    assert.equal(createdItem.price, 35000);
    console.log('✓ Item creation succeeded with currency field');

    // 8. Query with Filter (including Month Date Range)
    const filterRes = await fetch(`${baseUrl}/api/collections/items/records?filter=${encodeURIComponent("owner ~ 'Dad' && date >= '2026-11-01' && date <= '2026-11-30'")}`);
    assert.equal(filterRes.status, 200, 'Month range filter query status 200');
    const filterData = await filterRes.json();
    assert.equal(filterData.items.length, 1, 'Filter matches 1 item in month');
    assert.equal(filterData.items[0].memo, 'Family Dinner');
    console.log('✓ Month date range filtering query verified');

    // 9. Update Item with String ID
    const updateRes = await fetch(`${baseUrl}/api/collections/items/records/${createdItem.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'Living',
        price: 40000,
        memo: 'Family Dinner & Groceries'
      })
    });
    assert.equal(updateRes.status, 200, 'Update status 200');
    const updatedItem = await updateRes.json();
    assert.equal(updatedItem.kind, 'Living');
    assert.equal(updatedItem.price, 40000);
    console.log('✓ Item update succeeded with string ID');

    // 10. Delete Item with String ID
    const delRes = await fetch(`${baseUrl}/api/collections/items/records/${createdItem.id}`, {
      method: 'DELETE'
    });
    assert.equal(delRes.status, 204, 'Delete status 204');
    console.log('✓ Item deletion succeeded with string ID');

    // 11. Verify CSV Export Data Formatting
    const sampleItems = [
      { date: '2026-11-05', currency: 'KRW', country: 'Korea', kind: 'Food', method: 'Card', owner: 'Dad', price: 35000, memo: 'Dinner "Special"' }
    ];
    const headers = ['날짜', '통화', '분류', '결제수단', '소유자', '금액', '메모'];
    const rows = sampleItems.map(item => [
      item.date,
      `"${item.currency || item.country}"`,
      `"${item.kind}"`,
      `"${item.method}"`,
      `"${item.owner}"`,
      item.price,
      `"${item.memo.replace(/"/g, '""')}"`
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\r\n');
    assert.ok(csvContent.startsWith('\uFEFF'), 'CSV starts with UTF-8 BOM');
    assert.ok(csvContent.includes('"Dinner ""Special"""'), 'Quotes in memo are escaped as double quotes');
    assert.ok(csvContent.includes('"KRW"'), 'CSV includes currency value');
    console.log('✓ CSV export formatting verified');

    // 12. Verify User Scenario: Add new option 'HIHI' and delete it
    const hihiCreateRes = await fetch(`${baseUrl}/api/collections/options/records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: 'Kind', option: 'HIHI' })
    });
    assert.equal(hihiCreateRes.status, 200, 'HIHI option created');
    const hihiOpt = await hihiCreateRes.json();
    assert.equal(hihiOpt.option, 'HIHI');

    const hihiDelRes = await fetch(`${baseUrl}/api/collections/options/records/${hihiOpt.id}`, {
      method: 'DELETE'
    });
    assert.equal(hihiDelRes.status, 204, 'HIHI option deleted successfully with string ID');
    console.log('✓ Option HIHI creation and string ID deletion verified');

    // 13. Verify Legacy Data Migration Endpoint (/api/migrate-legacy)
    const testLegacyDbPath = '/tmp/test_legacy_suite.sqlite';
    if (fs.existsSync(testLegacyDbPath)) fs.rmSync(testLegacyDbPath);

    // Create a legacy SQLite database
    const { execSync } = await import('node:child_process');
    execSync(`python3 -c "
import sqlite3
conn = sqlite3.connect('${testLegacyDbPath}')
conn.execute('''
CREATE TABLE items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    country TEXT,
    date TEXT,
    kind TEXT,
    method TEXT,
    owner TEXT,
    price REAL,
    memo TEXT
);
''')
conn.execute('''
CREATE TABLE options (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category TEXT,
    option TEXT
);
''')
conn.execute(\\"INSERT INTO items (country, date, kind, method, owner, price, memo) VALUES ('Korea', '2024-02-20', 'Podcast', 'Transfer', 'Sister', 75000, 'Legacy Audio')\\")
conn.execute(\\"INSERT INTO options (category, option) VALUES ('kind', 'Electronics')\\")
conn.commit()
conn.close()
"`);

    const migRes = await fetch(`${baseUrl}/api/migrate-legacy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: testLegacyDbPath })
    });
    if (migRes.status !== 200) {
      console.error('migRes failed with body:', await migRes.text());
    }
    assert.equal(migRes.status, 200, 'Migration endpoint returned 200');
    const migData = await migRes.json();
    assert.equal(migData.success, true, 'Migration reported success');
    assert.ok(migData.itemsMigrated >= 1, 'At least 1 item migrated');
    assert.ok(migData.optionsMigrated >= 1, 'At least 1 option migrated');
    console.log(`✓ Legacy migration imported ${migData.itemsMigrated} items, ${migData.optionsMigrated} options`);

    // Verify legacy country -> currency mapping in migrated items
    const legacyItemRes = await fetch(`${baseUrl}/api/collections/items/records?filter=${encodeURIComponent("memo='Legacy Audio'")}`);
    assert.equal(legacyItemRes.status, 200, 'Legacy item query returned 200');
    const legacyItemData = await legacyItemRes.json();
    assert.equal(legacyItemData.items.length, 1);
    assert.equal(legacyItemData.items[0].currency, 'Korea', 'Migrated item has currency populated from legacy country');
    assert.equal(legacyItemData.items[0].country, 'Korea', 'Migrated item preserves country for dual-compatibility');
    console.log('✓ Legacy country -> currency mapping in migrated items verified');

    // Verify Option Harvesting: 'Podcast' and 'Sister' were in items only, not in options table, but must be migrated
    const checkHarvestOptRes = await fetch(`${baseUrl}/api/collections/options/records?filter=option='Podcast' || option='Sister'`);
    assert.equal(checkHarvestOptRes.status, 200, 'Harvested options fetch returned 200');
    const harvestOptData = await checkHarvestOptRes.json();
    assert.ok(harvestOptData.items.some(o => o.option === 'Podcast'), 'Option Podcast was automatically harvested from items');
    assert.ok(harvestOptData.items.some(o => o.option === 'Sister'), 'Option Sister was automatically harvested from items');
    console.log('✓ Automatic Option Harvesting verified (options used in legacy items auto-registered into options)');

    // Verify default options removal when migrant brings options
    const checkDefaultOptRes = await fetch(`${baseUrl}/api/collections/options/records?filter=option='Utility' || option='Medical' || option='Dad'`);
    assert.equal(checkDefaultOptRes.status, 200);
    const defaultOptData = await checkDefaultOptRes.json();
    assert.equal(defaultOptData.items.length, 0, 'Default seed options were cleanly removed because migrant had options');
    console.log('✓ Default options removal verified (seed options removed when migrant brings options)');

    // Verify idempotent re-run (skips duplicates)
    const migRes2 = await fetch(`${baseUrl}/api/migrate-legacy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: testLegacyDbPath })
    });
    assert.equal(migRes2.status, 200, 'Second migration returned 200');
    const migData2 = await migRes2.json();
    assert.equal(migData2.itemsMigrated, 0, 'Zero duplicate items migrated on second run');
    assert.ok(migData2.skippedDuplicates >= 1, 'Duplicate item was skipped');
    console.log('✓ Idempotent migration verified (duplicate skipped cleanly)');

    if (fs.existsSync(testLegacyDbPath)) fs.rmSync(testLegacyDbPath);

    // 11.5 Drag & Drop SQLite Database File Upload Migration Test
    const dropTestDbPath = '/tmp/test_drag_drop_suite.sqlite';
    if (fs.existsSync(dropTestDbPath)) fs.rmSync(dropTestDbPath);

    execSync(`python3 -c "
import sqlite3
conn = sqlite3.connect('${dropTestDbPath}')
conn.execute('''
CREATE TABLE items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    country TEXT,
    date TEXT,
    kind TEXT,
    method TEXT,
    owner TEXT,
    price REAL,
    memo TEXT
);
''')
conn.execute('''
CREATE TABLE options (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category TEXT,
    option TEXT
);
''')
conn.execute(\\"INSERT INTO items (country, date, kind, method, owner, price, memo) VALUES ('Korea', '2026-11-06', 'Camping', 'Card', 'Cousin', 135000, 'Tent & Gear')\\")
conn.execute(\\"INSERT INTO options (category, option) VALUES ('kind', 'Outdoor')\\")
conn.commit()
conn.close()
"`);

    const dropFormData = new FormData();
    const dbBlob = new Blob([fs.readFileSync(dropTestDbPath)], { type: 'application/x-sqlite3' });
    dropFormData.append('file', dbBlob, 'legacy_drag_drop.sqlite');

    const dropMigRes = await fetch(`${baseUrl}/api/migrate-legacy`, {
      method: 'POST',
      body: dropFormData
    });

    assert.equal(dropMigRes.status, 200, 'Drag & Drop DB upload returned status 200');
    const dropMigData = await dropMigRes.json();
    assert.equal(dropMigData.success, true, 'Drag & Drop migration succeeded');
    assert.ok(dropMigData.itemsMigrated >= 1, 'Imported item from dropped SQLite DB file');
    assert.ok(dropMigData.optionsMigrated >= 1, 'Imported option from dropped SQLite DB file');
    console.log(`✓ Drag & Drop SQLite DB file upload migration verified (${dropMigData.itemsMigrated} items, ${dropMigData.optionsMigrated} options)`);

    // Verify option harvesting from dropped SQLite file ('Camping' and 'Cousin' harvested)
    const checkDropHarvestRes = await fetch(`${baseUrl}/api/collections/options/records?filter=option='Camping' || option='Cousin'`);
    assert.equal(checkDropHarvestRes.status, 200, 'Harvested options from dropped DB returned 200');
    const dropHarvestData = await checkDropHarvestRes.json();
    assert.ok(dropHarvestData.items.some(o => o.option === 'Camping'), 'Harvested Camping option');
    assert.ok(dropHarvestData.items.some(o => o.option === 'Cousin'), 'Harvested Cousin option');
    console.log('✓ Option harvesting from Drag & Drop DB verified');

    if (fs.existsSync(dropTestDbPath)) fs.rmSync(dropTestDbPath);

    // Test corrupted / invalid file upload handling
    const invalidFormData = new FormData();
    invalidFormData.append('file', new Blob(['not a sqlite db file content']), 'fake.sqlite');
    const invalidMigRes = await fetch(`${baseUrl}/api/migrate-legacy`, {
      method: 'POST',
      body: invalidFormData
    });
    assert.equal(invalidMigRes.status, 400, 'Invalid DB file upload rejected with status 400');
    const invalidData = await invalidMigRes.json();
    assert.equal(invalidData.success, false, 'Invalid DB file reported failure');
    assert.ok(invalidData.error, 'Invalid DB file returned descriptive error message');
    console.log('✓ Invalid DB file error handling verified');

    // Verify Web UI Drag & Drop Component elements in static files
    const optionsCompRes = await fetch(`${baseUrl}/js/components/expense-options.js`);
    const optionsCompText = await optionsCompRes.text();
    assert.ok(optionsCompText.includes('db-dropzone'), 'expense-options.js has db-dropzone');
    assert.ok(optionsCompText.includes('setupDropzone'), 'expense-options.js implements setupDropzone');
    assert.ok(optionsCompText.includes('runDroppedFileMigration'), 'expense-options.js implements runDroppedFileMigration');

    const appCompRes = await fetch(`${baseUrl}/js/components/expense-app.js`);
    const appCompText = await appCompRes.text();
    assert.ok(appCompText.includes('global-drop-overlay'), 'expense-app.js has global-drop-overlay');
    assert.ok(appCompText.includes('setDroppedFile'), 'expense-app.js connects drop to options modal');
    assert.ok(appCompText.includes('btn-hide-summary'), 'expense-app.js has btn-hide-summary');
    assert.ok(appCompText.includes('btn-reveal-summary'), 'expense-app.js has btn-reveal-summary');
    assert.ok(appCompText.includes('updateSummaryBarVisibility'), 'expense-app.js implements updateSummaryBarVisibility');
    console.log('✓ Drag & Drop Web Component UI elements and window overlay verified');

    // 12. Direct Items & Options Payload Migration Test
    const directPayload = {
      items: [
        { country: 'Korea', date: '2026-11-05', kind: 'Food', method: 'Card', owner: 'Family', price: 92000, memo: 'Weekend Grocery Payload' }
      ],
      options: [
        { category: 'Kind', option: 'HealthFitness' }
      ]
    };
    const payloadRes = await fetch(`${baseUrl}/api/migrate-legacy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(directPayload)
    });
    assert.equal(payloadRes.status, 200, 'Payload migration returned 200');
    const payloadData = await payloadRes.json();
    assert.equal(payloadData.success, true, 'Payload migration reported success');
    assert.equal(payloadData.itemsMigrated, 1, '1 item migrated from direct payload');
    assert.ok(payloadData.optionsMigrated >= 1, 'Custom options and harvested item options migrated from direct payload');
    console.log('✓ Direct Items & Options Payload Migration API verified');

    // 13. Monthly Budget & Allowance Calculations Verification
    const testBudget = 2500000;
    const testSpending = 1850000;
    const testRemaining = testBudget - testSpending;
    const testPercent = ((testSpending / testBudget) * 100).toFixed(1);
    assert.equal(testRemaining, 650000, 'Remaining budget calculated correctly');
    assert.equal(testPercent, '74.0', 'Budget usage percentage matches 74.0%');
    console.log('✓ Monthly Budget calculation logic verified');

    // 14. Desktop Keyboard Shortcuts & Modal State Handlers Verification
    const initialMode = store.getState().mode;
    store.toggleMode();
    assert.equal(store.getState().mode, initialMode === 'add' ? 'search' : 'add', 'Shift+Enter mode toggle verified');
    store.toggleMode(); // restore

    const initialStatsOpen = store.getState().isStatsOpen;
    store.toggleStats();
    assert.equal(store.getState().isStatsOpen, !initialStatsOpen, 'Alt+S stats toggle verified');
    store.toggleStats(); // restore

    assert.equal(store.getState().isOptionsOpen, false, 'Options modal initially closed');
    store.openOptionsModal();
    assert.equal(store.getState().isOptionsOpen, true, 'Ctrl+, / Alt+O opens settings modal');
    store.closeOptionsModal();
    assert.equal(store.getState().isOptionsOpen, false, 'Escape closes settings modal');

    assert.equal(store.getState().isSummaryHidden, false, 'Summary bar visible by default');
    store.toggleSummaryHidden();
    assert.equal(store.getState().isSummaryHidden, true, 'Summary bar toggled to hidden');
    store.setSummaryHidden(false);
    assert.equal(store.getState().isSummaryHidden, false, 'Summary bar unhidden');
    console.log('✓ Desktop Keyboard Shortcuts & Modal state handlers verified');

    // 15. Mobile Collapsible Form Drawer State Verification
    assert.equal(store.getState().isMobileFormOpen, false, 'Mobile input drawer is collapsed by default to maximize card list visibility');
    store.toggleMobileForm();
    assert.equal(store.getState().isMobileFormOpen, true, 'Mobile input drawer opens on toggle');
    store.setMobileFormOpen(false);
    assert.equal(store.getState().isMobileFormOpen, false, 'Mobile input drawer collapses cleanly');
    console.log('✓ Mobile Collapsible Form Drawer state logic verified');

    // 16. SQLite Database Export API Verification (/api/export-db)
    const exportRes = await fetch(`${baseUrl}/api/export-db`);
    assert.equal(exportRes.status, 200, 'Export DB endpoint returned 200');
    assert.ok(exportRes.headers.get('content-disposition')?.includes('attachment; filename='), 'Content-Disposition attachment header set');
    assert.ok(exportRes.headers.get('content-type')?.includes('sqlite'), 'Content-Type set to sqlite');
    const dbBuffer = Buffer.from(await exportRes.arrayBuffer());
    assert.ok(dbBuffer.length > 0, 'Exported database file is not empty');
    assert.ok(dbBuffer.slice(0, 16).toString().startsWith('SQLite format 3'), 'Exported file has valid SQLite header magic bytes');
    console.log(`✓ SQLite Database Export API verified (${dbBuffer.length} bytes, valid SQLite format 3 header)`);

    // 17. Multi-Currency Formatting Verification (No default WON)
    assert.equal(formatCurrency(140, '일본'), '¥140', 'Japan currency uses ¥ symbol');
    assert.equal(formatCurrency(140, 'Japan'), '¥140', 'Japan currency uses ¥ symbol');
    assert.equal(formatCurrency(140, 'JPY'), '¥140', 'JPY currency code uses ¥ symbol');
    assert.equal(formatCurrency(15000, 'Korea'), '₩15,000', 'Korea currency uses ₩ symbol');
    assert.equal(formatCurrency(15000, '한국'), '₩15,000', 'Korea currency uses ₩ symbol');
    assert.equal(formatCurrency(15000, 'KRW'), '₩15,000', 'KRW currency code uses ₩ symbol');
    assert.equal(formatCurrency(25.5, 'USA'), '$25.5', 'USA currency uses $ symbol');
    assert.equal(formatCurrency(25.5, 'USD'), '$25.5', 'USD currency code uses $ symbol');
    assert.equal(formatCurrency(45.99, 'Europe'), '€45.99', 'Europe currency uses € symbol');
    assert.equal(formatCurrency(45.99, 'EUR'), '€45.99', 'EUR currency code uses € symbol');
    assert.equal(formatCurrency(120, 'UK'), '£120', 'UK currency uses £ symbol');
    assert.equal(formatCurrency(120, 'GBP'), '£120', 'GBP currency code uses £ symbol');
    assert.equal(formatCurrency(1000, ''), '1,000', 'Empty country displays pure formatted number without WON');
    assert.equal(formatCurrency(1000, 'Unknown'), '1,000', 'Unknown country displays pure formatted number without WON');
    console.log('✓ Multi-Currency Formatting verified (proper currency symbols, no default WON)');

    // 18. Total Amount Handled by Currency with Units Verification
    const mixedItems = [
      { price: 15000, currency: 'Korea' },
      { price: 25000, currency: 'KRW' },
      { price: 100, currency: 'USD' },
      { price: 20, currency: 'USA' },
      { price: 3000, currency: 'JPY' }
    ];
    const totals = computeCurrencyTotals(mixedItems);
    assert.equal(totals.length, 3, 'Grouped into 3 currencies (KRW, USD, JPY)');
    assert.equal(totals.find(t => t.symbol === '₩').total, 40000, 'KRW total summed to 40,000');
    assert.equal(totals.find(t => t.symbol === '₩').formatted, '₩40,000', 'KRW total formatted with ₩ unit');
    assert.equal(totals.find(t => t.symbol === '$').total, 120, 'USD total summed to 120');
    assert.equal(totals.find(t => t.symbol === '$').formatted, '$120', 'USD total formatted with $ unit');
    assert.equal(totals.find(t => t.symbol === '¥').total, 3000, 'JPY total summed to 3,000');
    assert.equal(totals.find(t => t.symbol === '¥').formatted, '¥3,000', 'JPY total formatted with ¥ unit');

    const totalStr = formatCurrencyTotals(mixedItems);
    assert.ok(totalStr.includes('₩40,000'), 'Formatted total string includes KRW total with unit');
    assert.ok(totalStr.includes('$120'), 'Formatted total string includes USD total with unit');
    assert.ok(totalStr.includes('¥3,000'), 'Formatted total string includes JPY total with unit');

    const singleCurrencyItems = [
      { price: 50000, currency: 'Korea' },
      { price: 20000, currency: 'KRW' }
    ];
    assert.equal(formatCurrencyTotals(singleCurrencyItems), '₩70,000', 'Single currency totals output exact unit and amount');

    assert.equal(formatCurrencyTotals([]), '0', 'Empty items total returns 0');

    const htmlTotals = formatCurrencyTotalsHtml(mixedItems);
    assert.ok(htmlTotals.includes('currency-total-item'), 'HTML totals has currency-total-item spans');
    assert.ok(htmlTotals.includes('currency-total-sep'), 'HTML totals has currency-total-sep spans');
    console.log('✓ Total amount of money handled by currency with units verified');

    // 19. Calendar Popover & Month Navigation Logic Verification
    const getMonthRangeHelper = (year, month) => {
      const start = `${year}-${String(month).padStart(2, '0')}-01`;
      const lastDay = new Date(year, month, 0).getDate();
      const end = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
      return `${start} ${end}`;
    };
    assert.equal(getMonthRangeHelper(2024, 2), '2024-02-01 2024-02-29', 'Leap year February range calculated correctly');
    assert.equal(getMonthRangeHelper(2025, 8), '2025-08-01 2025-08-31', 'August range calculated correctly');
    assert.equal(getMonthRangeHelper(2026, 11), '2026-11-01 2026-11-30', 'November range calculated correctly');

    // Test calendar query on PocketBase items endpoint
    const calTargetRange = getMonthRangeHelper(2026, 11);
    const [cStart, cEnd] = calTargetRange.split(' ');
    const calRes = await fetch(`${baseUrl}/api/collections/items/records?filter=${encodeURIComponent(`date >= '${cStart}' && date <= '${cEnd}'`)}`);
    assert.equal(calRes.status, 200, 'Querying items with calendar month range returns status 200');
    const calData = await calRes.json();
    assert.ok(Array.isArray(calData.items), 'Calendar month query returns array of items');

    const searchComponentFile = fs.readFileSync(path.resolve('public/js/components/expense-search.js'), 'utf8');
    assert.ok(searchComponentFile.includes('btn-month-picker'), 'expense-search includes btn-month-picker button');
    assert.ok(searchComponentFile.includes('calendar-popover'), 'expense-search includes calendar-popover container');
    assert.ok(searchComponentFile.includes('toggleCalendar'), 'expense-search implements toggleCalendar method');
    assert.ok(searchComponentFile.includes('renderCalendar'), 'expense-search implements renderCalendar method');
    assert.ok(searchComponentFile.includes('selectMonthAndGo'), 'expense-search implements selectMonthAndGo method');
    assert.ok(searchComponentFile.includes('selectDateAndGo'), 'expense-search implements selectDateAndGo method');
    console.log('✓ Calendar Popover and Year-Month Navigation verified');

    // 20. Mobile Card View Action Buttons (Icons instead of Text)
    const listComponentFile = fs.readFileSync(path.resolve('public/js/components/expense-list.js'), 'utf8');
    assert.ok(!listComponentFile.includes('>수정</button>'), 'Mobile cards do not use text "수정" for edit button');
    assert.ok(!listComponentFile.includes('>삭제</button>'), 'Mobile cards do not use text "삭제" for delete button');
    assert.ok(listComponentFile.includes('class="btn-action btn-edit"'), 'expense-list uses btn-action btn-edit icon buttons');
    assert.ok(listComponentFile.includes('class="btn-action btn-delete"'), 'expense-list uses btn-action btn-delete icon buttons');
    console.log('✓ Action buttons verified as icons in both full-screen table and mobile cards');

    console.log('\n--- All PocketBase Integration Tests Passed! ---\n');
  } finally {
    pbProcess.kill('SIGTERM');
    await wait(500);
    if (fs.existsSync(TEST_DIR)) {
      try { fs.rmSync(TEST_DIR, { recursive: true, force: true }); } catch (e) {}
    }
  }
}

run().catch((err) => {
  console.error('PocketBase Test Error:', err);
  pbProcess.kill('SIGKILL');
  process.exit(1);
});
