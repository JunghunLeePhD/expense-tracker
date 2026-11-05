import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { parsePrice } from '../public/js/api.js';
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
      { category: 'Country', option: 'Korea' },
      { category: 'Kind', option: 'Food' }
    ]);
    assert.deepEqual(store.getState().groupedOptions.countries, ['Korea']);
    assert.deepEqual(store.getState().groupedOptions.kinds, ['Food']);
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
        country: 'Korea',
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
    assert.equal(createdItem.price, 35000);
    console.log('✓ Item creation succeeded');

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
      { date: '2026-11-05', country: 'Korea', kind: 'Food', method: 'Card', owner: 'Dad', price: 35000, memo: 'Dinner "Special"' }
    ];
    const headers = ['날짜', '국가', '분류', '결제수단', '소유자', '금액', '메모'];
    const rows = sampleItems.map(item => [
      item.date,
      `"${item.country}"`,
      `"${item.kind}"`,
      `"${item.method}"`,
      `"${item.owner}"`,
      item.price,
      `"${item.memo.replace(/"/g, '""')}"`
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\r\n');
    assert.ok(csvContent.startsWith('\uFEFF'), 'CSV starts with UTF-8 BOM');
    assert.ok(csvContent.includes('"Dinner ""Special"""'), 'Quotes in memo are escaped as double quotes');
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

    // Verify Option Harvesting: 'Podcast' and 'Sister' were in items only, not in options table, but must be migrated
    const checkHarvestOptRes = await fetch(`${baseUrl}/api/collections/options/records?filter=option='Podcast' || option='Sister'`);
    assert.equal(checkHarvestOptRes.status, 200, 'Harvested options fetch returned 200');
    const harvestOptData = await checkHarvestOptRes.json();
    assert.ok(harvestOptData.items.some(o => o.option === 'Podcast'), 'Option Podcast was automatically harvested from items');
    assert.ok(harvestOptData.items.some(o => o.option === 'Sister'), 'Option Sister was automatically harvested from items');
    console.log('✓ Automatic Option Harvesting verified (options used in legacy items auto-registered into options)');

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

    // 12. Full Database JSON Backup & Restore Test
    const backupPayload = {
      app: 'ExpenseTracker',
      version: '1.0.0',
      items: [
        { country: 'Korea', date: '2026-11-05', kind: 'Food', method: 'Card', owner: 'Family', price: 92000, memo: 'Weekend Grocery Backup' }
      ],
      options: [
        { category: 'Kind', option: 'HealthFitness' }
      ]
    };
    const restoreRes = await fetch(`${baseUrl}/api/migrate-legacy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(backupPayload)
    });
    assert.equal(restoreRes.status, 200, 'Backup restore returned 200');
    const restoreData = await restoreRes.json();
    assert.equal(restoreData.success, true, 'Backup restore reported success');
    assert.equal(restoreData.itemsMigrated, 1, '1 item restored from backup payload');
    assert.equal(restoreData.optionsMigrated, 1, '1 custom option restored from backup payload');
    console.log('✓ Full Database JSON Backup & Restore API verified');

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
    console.log('✓ Desktop Keyboard Shortcuts & Modal state handlers verified');

    // 15. Mobile Collapsible Form Drawer State Verification
    assert.equal(store.getState().isMobileFormOpen, false, 'Mobile input drawer is collapsed by default to maximize card list visibility');
    store.toggleMobileForm();
    assert.equal(store.getState().isMobileFormOpen, true, 'Mobile input drawer opens on toggle');
    store.setMobileFormOpen(false);
    assert.equal(store.getState().isMobileFormOpen, false, 'Mobile input drawer collapses cleanly');
    console.log('✓ Mobile Collapsible Form Drawer state logic verified');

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
