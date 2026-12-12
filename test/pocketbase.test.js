import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { api, sanitizeOptionValue, buildFilterClauses, normalizeDateRangeValue, normalizePriceRangeValue, parsePriceRangeBounds, formatPriceRangeLabel, computePriceSliderMax, parseSpotlightSyntax, matchesSpotlightItem, parsePrice, formatCurrency, formatCopyablePrice, formatShortId, isCancellationItem, isConfirmedCancellation, isUnconfirmedCancellation, getEffectiveItemPrice, buildConnectedItemLookup, getReverseLinkedItemIds, getConnectedItemIds, getCancellationViewInfo, normalizeSignedPrice, detectMinusCancellationTrigger, copyTextToClipboard, formatNumberWithCommas, formatInputElementWithCommas, computeCurrencyTotals, formatCurrencyTotals, formatCurrencyTotalsHtml, getCurrentMonthRange, getTodayLocalDate, getWeekdayIndex, getKoreanWeekday, formatDateWithWeekday, groupItemsByCurrency, computeStatsBreakdown, analyzeStatsPeriod, computeNiceChartMax, formatChartAxisTick, computeBidirectionalAxisLayout, computeDailyCategorySeries, normalizeItemDateKey, resolveChartFilterDates, filterItemsByKinds, filterItemsByDate, filterItemsByChartSelection, buildCsvContent, fetchAllItemsForExport, addMonthsClamped, computeDefaultInstallmentSplit, computeInstallmentSchedule, tokenizeUpdateMarkdown, renderUpdateMarkdownHtml } from '../public/js/api.js';
import { store } from '../public/js/store.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEST_PORT = 8099;
const MOCK_GEMINI_PORT = 18998;
const TEST_DIR = path.resolve('/tmp/pb_e2e_data');

if (fs.existsSync(TEST_DIR)) {
  fs.rmSync(TEST_DIR, { recursive: true, force: true });
}

console.log('--- Starting PocketBase Go Backend & Web Components Integration Tests ---');

let lastGeminiRequest = null;
const mockGeminiServer = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const rawBody = Buffer.concat(chunks).toString('utf8');
    let parsed = null;
    try {
      parsed = JSON.parse(rawBody);
    } catch (_) {}
    lastGeminiRequest = {
      method: req.method,
      url: req.url,
      headers: req.headers,
      body: parsed
    };
    const parts = parsed?.contents?.[0]?.parts || [];
    const hasInlineData = parts.some((p) => Boolean(p?.inline_data?.data));
    const responseJson = {
      candidates: [
        {
          content: {
            parts: [
              { thought: true, text: 'Internal thinking process should be ignored.' },
              {
                text: JSON.stringify(
                  hasInlineData
                    ? {
                        date: '2026.11.18',
                        currency: 'KRW',
                        kind: '식비',
                        method: '신용카드',
                        owner: 'Dad',
                        price: '24,500원',
                        memo: '스타벅스 영수증',
                        installment_months: 1
                      }
                    : {
                        date: '2026-11-19',
                        currency: 'KRW',
                        kind: '쇼핑',
                        method: '카드',
                        owner: 'Mom',
                        price: 120000,
                        memo: '가전 할부 결제',
                        installment_months: 3
                      }
                )
              }
            ]
          }
        }
      ]
    };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(responseJson));
  });
});

await new Promise((resolve) => mockGeminiServer.listen(MOCK_GEMINI_PORT, '127.0.0.1', resolve));

const pbProcess = spawn(path.join(ROOT_DIR, 'bin/pocketbase'), [
  'serve',
  '--dev',
  `--http=127.0.0.1:${TEST_PORT}`,
  `--dir=${TEST_DIR}`,
  `--migrationsDir=${path.join(ROOT_DIR, 'pb_migrations')}`,
  `--hooksDir=${path.join(ROOT_DIR, 'pb_hooks')}`,
  `--publicDir=${path.join(ROOT_DIR, 'public')}`
], {
  stdio: 'pipe',
  env: {
    ...process.env,
    GEMINI_API_BASE_URL: `http://127.0.0.1:${MOCK_GEMINI_PORT}`
  }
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

    const loadingBarJsRes = await fetch(`${baseUrl}/js/components/loading-progress-bar.js`);
    assert.equal(loadingBarJsRes.status, 200, 'loading-progress-bar.js served');

    const swRes = await fetch(`${baseUrl}/sw.js`);
    assert.equal(swRes.status, 200, 'sw.js service worker served');
    const swText = await swRes.text();
    assert.ok(swText.includes('CACHE_NAME'), 'sw.js contains cache configuration');
    console.log('✓ PocketBase serving custom Web Components, Modular CSS, and Reactive Store');

    // 2.1 Reactive Store Unit Assertions
    let storeUpdateCount = 0;
    const unsub = store.subscribe('isAddModalOpen', () => {
      storeUpdateCount++;
    });
    assert.equal(store.getState().isAddModalOpen, false, 'Initial store isAddModalOpen is false');
    store.openAddModal();
    assert.equal(store.getState().isAddModalOpen, true, 'Store isAddModalOpen opened');
    assert.ok(storeUpdateCount >= 2, 'Subscriber received state notification');
    unsub();
    store.closeAddModal(); // unsubscribed, should not increment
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

    // 2.2 Reactive Store Loading Progress State Unit Assertions
    assert.equal(store.getState().isLoading, false, 'Initial isLoading is false');
    assert.equal(store.getState().loadingProgress.percent, 0, 'Initial loading percent is 0');

    let loadingStateObserved = false;
    const unsubLoading = store.subscribe('isLoading', (loading) => {
      if (loading) loadingStateObserved = true;
    });

    store.setLoading(true, { loaded: 0, total: 200, percent: 0, message: 'Loading...' });
    assert.equal(store.getState().isLoading, true, 'Store isLoading updated to true');
    assert.equal(loadingStateObserved, true, 'Subscriber notified of loading state');

    store.setLoadingProgress({ loaded: 100, total: 200, percent: 50, message: '50% loaded' });
    assert.equal(store.getState().loadingProgress.loaded, 100);
    assert.equal(store.getState().loadingProgress.total, 200);
    assert.equal(store.getState().loadingProgress.percent, 50);

    store.setLoading(false);
    assert.equal(store.getState().isLoading, false);
    assert.equal(store.getState().loadingProgress.percent, 100);
    unsubLoading();
    console.log('✓ Reactive Store (store.js) loading progress state and notifications verified');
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

    // 10.1 Verify Frontend API Client Paginated Fetching & Progress Reporting
    api.baseUrl = baseUrl;
    const initialCount = await api.getItemCount();
    assert.ok(typeof initialCount === 'number', 'getItemCount returns a numeric total');

    const progressReports = [];
    const fetchedItems = await api.getItems({}, (prog) => {
      progressReports.push({ ...prog });
    });
    assert.ok(Array.isArray(fetchedItems), 'getItems returns an array of items');
    assert.ok(progressReports.length >= 1, 'getItems triggers progress callback');
    assert.equal(progressReports[progressReports.length - 1].status, 'completed', 'Final progress report marked completed');
    assert.equal(progressReports[progressReports.length - 1].percent, 100, 'Final progress report percent is 100');
    console.log(`✓ api.getItemCount() and api.getItems() with onProgress verified (${progressReports.length} progress events recorded)`);

    // 10.2 Verify Progressive 1,000-Item getItemsPage and Full-Database Search
    const page1Res = await api.getItemsPage({}, 1, 1000, '-date,-id');
    assert.ok(Array.isArray(page1Res.items), 'page1 returns items array');
    assert.equal(page1Res.page, 1, 'page1 response page is 1');
    assert.equal(page1Res.perPage, 1000, 'page1 response perPage is 1000');
    assert.ok(page1Res.totalItems !== undefined, 'page1 response has totalItems count');

    // Test store appendItems and pagination state
    store.setItems([{ id: 'test1', date: '2026-11-01', price: 1000 }]);
    store.setPagination({ page: 1, perPage: 1000, totalItems: 2, totalPages: 2, hasMore: true });
    assert.equal(store.getState().items.length, 1);
    assert.equal(store.getState().pagination.hasMore, true);

    store.appendItems([{ id: 'test2', date: '2026-11-02', price: 2000 }], {
      page: 2,
      hasMore: false,
      isLoadingMore: false
    });
    assert.equal(store.getState().items.length, 2);
    assert.equal(store.getState().pagination.page, 2);
    assert.equal(store.getState().pagination.hasMore, false);
    console.log('✓ api.getItemsPage() and store.appendItems() pagination verified');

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
    assert.ok(!appCompText.includes('btn-hide-summary'), 'expense-app.js removed legacy btn-hide-summary');
    assert.ok(!appCompText.includes('btn-reveal-summary'), 'expense-app.js removed legacy btn-reveal-summary');
    assert.ok(!appCompText.includes('updateSummaryBarVisibility'), 'expense-app.js removed legacy updateSummaryBarVisibility');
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

    const sortOrderMigPayload = {
      items: [],
      options: [
        { category: 'Kind', option: 'ZebraOrderTest', sort_order: 21 },
        { category: 'Kind', option: 'AlphaOrderTest', sort_order: 22 }
      ]
    };
    const sortOrderMigRes = await fetch(`${baseUrl}/api/migrate-legacy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sortOrderMigPayload)
    });
    assert.equal(sortOrderMigRes.status, 200, 'Option sort_order migration returned 200');
    const migratedOpts = await api.getOptions();
    const zebraOpt = migratedOpts.find((o) => o.option === 'ZebraOrderTest');
    const alphaOpt = migratedOpts.find((o) => o.option === 'AlphaOrderTest');
    assert.equal(zebraOpt?.sort_order, 21, 'Migrated option preserves explicit sort_order=21');
    assert.equal(alphaOpt?.sort_order, 22, 'Migrated option preserves explicit sort_order=22');
    if (zebraOpt?.id) await api.deleteOption(zebraOpt.id);
    if (alphaOpt?.id) await api.deleteOption(alphaOpt.id);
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
    const initialAddOpen = store.getState().isAddModalOpen;
    store.toggleAddModal();
    assert.equal(store.getState().isAddModalOpen, !initialAddOpen, 'Shift+Enter unified Add dialog toggle verified');
    store.closeAddModal();
    assert.equal(store.getState().isAddModalOpen, false, 'Unified Add dialog closes cleanly');

    const initialStatsOpen = store.getState().isStatsOpen;
    store.toggleStats();
    assert.equal(store.getState().isStatsOpen, !initialStatsOpen, 'Alt+S stats toggle verified');
    store.toggleStats(); // restore

    assert.equal(store.getState().isOptionsOpen, false, 'Options modal initially closed');
    store.openOptionsModal();
    assert.equal(store.getState().isOptionsOpen, true, 'Ctrl+, / Alt+O opens settings modal');
    store.closeOptionsModal();
    assert.equal(store.getState().isOptionsOpen, false, 'Escape closes settings modal');

    assert.equal(store.getState().isSummaryHidden, undefined, 'Legacy isSummaryHidden state removed');
    assert.equal(typeof store.toggleSummaryHidden, 'undefined', 'Legacy toggleSummaryHidden removed');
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
    assert.ok(htmlTotals.includes('class="currency-total-item is-clickable"') && htmlTotals.includes('data-filter-type="currency"') && htmlTotals.includes('data-filter-val="JPY"'), 'HTML totals exposes clickable currency filter attributes (e.g. JPY)');
    console.log('✓ Total amount of money handled by currency with units verified');

    // 19. Mobile Card View Action Buttons (Icons instead of Text)
    const listComponentFile = fs.readFileSync(path.resolve('public/js/components/expense-list.js'), 'utf8');
    assert.ok(!listComponentFile.includes('>수정</button>'), 'Mobile cards do not use text "수정" for edit button');
    assert.ok(!listComponentFile.includes('>삭제</button>'), 'Mobile cards do not use text "삭제" for delete button');
    assert.ok(listComponentFile.includes('class="btn-action btn-edit"'), 'expense-list uses btn-action btn-edit icon buttons');
    assert.ok(listComponentFile.includes('class="btn-action btn-delete"'), 'expense-list uses btn-action btn-delete icon buttons');
    console.log('✓ Action buttons verified as icons in both full-screen table and mobile cards');

    // 20. Dockerfile & Docker Compose NAS Deployment Resilience Verification
    const dockerfileContent = fs.readFileSync(path.resolve('Dockerfile'), 'utf8');
    assert.ok(dockerfileContent.includes('pocketbase_${ARCH}.zip'), 'Dockerfile checks bundled binary zip');
    assert.ok(dockerfileContent.includes('ghproxy.net'), 'Dockerfile includes ghproxy mirror fallback');
    assert.ok(dockerfileContent.includes('nameserver 8.8.8.8'), 'Dockerfile includes DNS resolver fallback');

    assert.ok(fs.existsSync(path.resolve('bin/pocketbase_linux_amd64.zip')), 'Bundled pocketbase_linux_amd64.zip exists in bin/');
    assert.ok(fs.existsSync(path.resolve('bin/pocketbase_linux_arm64.zip')), 'Bundled pocketbase_linux_arm64.zip exists in bin/');

    const dockerComposeContent = fs.readFileSync(path.resolve('docker-compose.yml'), 'utf8');
    assert.ok(!/^version\s*:/m.test(dockerComposeContent), 'docker-compose.yml omits obsolete version attribute');
    assert.ok(dockerComposeContent.includes('8.8.8.8'), 'docker-compose.yml specifies public DNS 8.8.8.8');
    assert.ok(dockerComposeContent.includes('1.1.1.1'), 'docker-compose.yml specifies public DNS 1.1.1.1');

    const dockerignoreContent = fs.readFileSync(path.resolve('.dockerignore'), 'utf8');
    assert.ok(!dockerignoreContent.split('\n').includes('bin'), '.dockerignore does not block bin/ directory for offline builds');
    console.log('✓ Docker NAS deployment resilience and pre-bundled multi-arch binaries verified');

    // 21. Data Reset & Initialization API Verification (/api/reset-data)
    // 21.1 Test clear_items mode
    await fetch(`${baseUrl}/api/collections/items/records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date: '2026-11-07',
        price: 55000,
        currency: 'KRW',
        memo: 'Temp Expense Before Clear'
      })
    });
    const countBeforeClear = await api.getItemCount();
    assert.ok(countBeforeClear >= 1, 'At least 1 item exists before clear');

    const clearRes = await api.resetData('clear_items');
    assert.equal(clearRes.success, true);
    assert.equal(clearRes.mode, 'clear_items');
    const countAfterClear = await api.getItemCount();
    assert.equal(countAfterClear, 0, 'All items cleared');

    // Verify options still exist after clear_items
    const optsAfterClear = await fetch(`${baseUrl}/api/collections/options/records?perPage=500`);
    const optsData = await optsAfterClear.json();
    assert.ok(optsData.items.length >= 10, 'Options preserved when only items cleared');
    console.log(`✓ Data clear (/api/reset-data with mode=clear_items) verified (${clearRes.deletedCount} items cleared)`);

    // 21.2 Test reset_all mode (Factory Reset)
    // Add custom option first
    await fetch(`${baseUrl}/api/collections/options/records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: 'Owner', option: 'TemporaryCustomOwner' })
    });
    const resetAllRes = await api.resetData('reset_all');
    assert.equal(resetAllRes.success, true);
    assert.equal(resetAllRes.mode, 'reset_all');
    assert.equal(resetAllRes.optionsReset, true);

    const optsAfterReset = await fetch(`${baseUrl}/api/collections/options/records?perPage=500`);
    const resetOptsData = await optsAfterReset.json();
    assert.ok(!resetOptsData.items.some(o => o.option === 'TemporaryCustomOwner'), 'Custom option removed after factory reset');
    assert.ok(resetOptsData.items.some(o => o.option === 'Dad'), 'Default option Dad restored after factory reset');
    assert.ok(resetOptsData.items.some(o => o.option === 'Food'), 'Default option Food restored after factory reset');
    console.log('✓ Factory data reset (/api/reset-data with mode=reset_all) verified (options restored to default seeds)');

    // 22. Multi-Device Real-Time SSE Synchronization Verification
    console.log('\n--- Testing Multi-Device Real-Time SSE Synchronization ---');
    api.baseUrl = baseUrl;

    // Simulate Device A connecting via SSE
    const receivedEvents = [];
    let sseConnectedResolve;
    const sseConnectedPromise = new Promise(resolve => { sseConnectedResolve = resolve; });

    const sseReq = http.request({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path: '/api/realtime',
      method: 'GET',
      headers: { 'Accept': 'text/event-stream' }
    }, (sseRes) => {
      let currentEvent = 'message';
      let buffer = '';

      sseRes.on('data', async (chunk) => {
        buffer += chunk.toString();
        const lines = buffer.split('\n');
        buffer = lines.pop(); // Keep unfinished chunk

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) {
            currentEvent = 'message';
            continue;
          }
          if (trimmed.startsWith('event:')) {
            currentEvent = trimmed.slice(6).trim();
          } else if (trimmed.startsWith('data:')) {
            const rawData = trimmed.slice(5).trim();
            try {
              const parsed = JSON.parse(rawData);
              if (currentEvent === 'PB_CONNECT') {
                const clientId = parsed.clientId;
                assert.ok(clientId, 'PocketBase issued SSE clientId');

                // Subscribe Client A to items/* and options/*
                const subRes = await fetch(`${baseUrl}/api/realtime`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    clientId,
                    subscriptions: ['items/*', 'options/*']
                  })
                });
                assert.equal(subRes.status, 204, 'Subscription accepted (204 No Content)');
                sseConnectedResolve(clientId);
              } else {
                receivedEvents.push({ eventType: currentEvent, data: parsed });
              }
            } catch (err) {
              console.error('SSE JSON parse error in test:', err);
            }
          }
        }
      });
    });

    sseReq.end();

    const clientId = await sseConnectedPromise;
    assert.ok(clientId, 'Device A successfully connected and subscribed to realtime SSE stream');

    // Store state test for realtimeStatus
    store.setRealtimeStatus('connected');
    assert.equal(store.getState().realtimeStatus, 'connected', 'Store reflects realtimeStatus=connected');

    // Simulate Device B performing actions:
    // 22.1 Create Item on Device B -> Device A receives real-time event
    const syncItem = await api.addItem({
      date: '2026-11-07',
      currency: 'KRW',
      price: 15000,
      kind: 'Food',
      memo: 'Sync E2E Test Expense'
    });
    assert.ok(syncItem.id, 'Item created on Device B');

    await wait(400);

    const createEvt = receivedEvents.find(e => e.eventType === 'items/*' && e.data?.action === 'create' && e.data?.record?.id === syncItem.id);
    assert.ok(createEvt, 'Device A received real-time items/* create event');
    assert.equal(createEvt.data.record.price, 15000, 'Realtime event contains correct price');
    assert.equal(createEvt.data.record.memo, 'Sync E2E Test Expense', 'Realtime event contains correct memo');

    // 22.2 Update Item on Device B -> Device A receives real-time event
    await api.updateItem(syncItem.id, {
      price: 25000,
      memo: 'Sync E2E Test Expense (Updated)'
    });

    await wait(400);

    const updateEvt = receivedEvents.find(e => e.eventType === 'items/*' && e.data?.action === 'update' && e.data?.record?.id === syncItem.id);
    assert.ok(updateEvt, 'Device A received real-time items/* update event');
    assert.equal(updateEvt.data.record.price, 25000, 'Realtime event contains updated price');
    assert.equal(updateEvt.data.record.memo, 'Sync E2E Test Expense (Updated)', 'Realtime event contains updated memo');

    // 22.3 Delete Item on Device B -> Device A receives real-time event
    await api.deleteItem(syncItem.id);

    await wait(400);

    const deleteEvt = receivedEvents.find(e => e.eventType === 'items/*' && e.data?.action === 'delete' && e.data?.record?.id === syncItem.id);
    assert.ok(deleteEvt, 'Device A received real-time items/* delete event');

    // 22.4 Add Option on Device B -> Device A receives real-time options event
    const newOpt = await api.addOption('Kind', 'SyncTestKind');
    assert.ok(newOpt.id, 'Option created on Device B');

    await wait(400);

    const optEvt = receivedEvents.find(e => e.eventType === 'options/*' && e.data?.action === 'create' && e.data?.record?.option === 'SyncTestKind');
    assert.ok(optEvt, 'Device A received real-time options/* create event');

    // 22.5 Disallow spaces when adding new options (strip all whitespace)
    assert.equal(sanitizeOptionValue('빵 - 떡'), '빵-떡', 'sanitizeOptionValue removes spaces from spaced option input');
    assert.equal(sanitizeOptionValue('  카드  체크 \t '), '카드체크', 'sanitizeOptionValue removes all whitespace characters');
    assert.equal(sanitizeOptionValue('   '), '', 'sanitizeOptionValue returns empty string for whitespace-only input');

    const spacedOpt = await api.addOption('Kind', '빵 - 떡');
    assert.equal(spacedOpt.option, '빵-떡', 'api.addOption strips spaces before saving new option');
    await api.deleteOption(spacedOpt.id);
    await assert.rejects(
      () => api.addOption('Kind', '   '),
      /유효한 옵션/,
      'api.addOption rejects whitespace-only option values'
    );

    // 23. Installment (할부) Feature Unit & E2E Tests
    console.log('\n--- Testing Installment (할부) Feature ---');

    // 23.1 Pure schedule & date clamping unit assertions
    assert.equal(addMonthsClamped('2026-01-31', 0), '2026-01-31', 'Month offset 0 preserves date');
    assert.equal(addMonthsClamped('2026-01-31', 1), '2026-02-28', 'Clamps Jan 31 -> Feb 28 in non-leap year');
    assert.equal(addMonthsClamped('2026-01-31', 2), '2026-03-31', 'Clamps Jan 31 + 2 months -> Mar 31');
    assert.equal(addMonthsClamped('2024-01-31', 1), '2024-02-29', 'Clamps Jan 31 -> Feb 29 in leap year');

    const schedKRW = computeInstallmentSchedule({
      totalPrice: '100000',
      monthlyPrice: '33300',
      months: 3,
      startDate: '2026-11-12',
      memo: '노트북'
    });
    assert.equal(schedKRW.valid, true, 'Valid 3-month KRW schedule');
    assert.equal(schedKRW.firstMonthPrice, 33400, 'First month absorbs remainder (33,400)');
    assert.equal(schedKRW.schedule.length, 3);
    assert.deepEqual(schedKRW.schedule.map(s => s.date), ['2026-11-12', '2026-12-12', '2027-01-12']);
    assert.deepEqual(schedKRW.schedule.map(s => s.price), [33400, 33300, 33300]);
    assert.deepEqual(schedKRW.schedule.map(s => s.memo), ['노트북 (1/3)', '노트북 (2/3)', '노트북 (3/3)']);

    const schedUSD = computeInstallmentSchedule({
      totalPrice: 100,
      monthlyPrice: 33.33,
      months: 3,
      startDate: '2026-05-15',
      memo: ''
    });
    assert.equal(schedUSD.valid, true, 'Valid decimal currency schedule');
    assert.equal(schedUSD.firstMonthPrice, 33.34, 'Cent-safe first month calculation (33.34)');
    assert.equal(schedUSD.schedule[0].memo, '할부 (1/3)', 'Default memo applied when blank');

    assert.equal(computeInstallmentSchedule({ totalPrice: 100000, monthlyPrice: 60000, months: 3, startDate: '2026-11-12' }).valid, false, 'Rejects monthly * (n-1) > total');
    assert.equal(computeInstallmentSchedule({ totalPrice: 100000, monthlyPrice: 50000, months: 1, startDate: '2026-11-12' }).valid, false, 'Rejects months < 2');
    assert.equal(computeInstallmentSchedule({ totalPrice: 100000, monthlyPrice: '', months: 3, startDate: '2026-11-12' }).valid, false, 'Rejects empty monthly price');

    // Auto integer-floor split & explicit firstMonthPrice exact-sum validation
    const splitKRW = computeDefaultInstallmentSplit('100,000', 3);
    assert.equal(splitKRW.valid, true);
    assert.equal(splitKRW.monthlyPrice, 33333, 'Remaining months use integer floor (33,333)');
    assert.equal(splitKRW.firstMonthPrice, 33334, 'First month absorbs remainder (33,334)');

    const splitSmall = computeDefaultInstallmentSplit(100, 3);
    assert.equal(splitSmall.valid, true);
    assert.equal(splitSmall.monthlyPrice, 33, 'Auto-calculation always computes integer floor (33)');
    assert.equal(splitSmall.firstMonthPrice, 34, 'First month absorbs remainder (34)');

    const manualDecimalSched = computeInstallmentSchedule({
      totalPrice: '100,000',
      firstMonthPrice: '33,333.34',
      monthlyPrice: '33,333.33',
      months: 3,
      startDate: '2026-11-12',
      memo: '소수점 수정'
    });
    assert.equal(manualDecimalSched.valid, true, 'Accepts manual decimal split when sum equals total');
    assert.equal(manualDecimalSched.firstMonthPrice, 33333.34);
    assert.equal(manualDecimalSched.monthlyPrice, 33333.33);

    const mismatchSched = computeInstallmentSchedule({
      totalPrice: 100000,
      firstMonthPrice: 30000,
      monthlyPrice: 23333,
      months: 4,
      startDate: '2026-11-12'
    });
    assert.equal(mismatchSched.valid, false, 'Rejects schedule when first + monthly*(n-1) !== total');
    console.log('✓ Installment schedule calculation & end-of-month clamping verified');

    // 23.2 Backend validation & transactional creation via POST /api/installments
    const badInstRes = await fetch(`${baseUrl}/api/installments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        totalPrice: 100000,
        monthlyPrice: 60000,
        months: 3,
        date: '2026-01-31'
      })
    });
    assert.equal(badInstRes.status, 400, 'Backend rejects installment where monthly * (months - 1) > totalPrice');

    const mismatchBackendRes = await fetch(`${baseUrl}/api/installments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        totalPrice: 100000,
        firstMonthPrice: 30000,
        monthlyPrice: 23333,
        months: 4,
        date: '2026-01-31'
      })
    });
    assert.equal(mismatchBackendRes.status, 400, 'Backend rejects installment when first + monthly*(n-1) !== totalPrice');

    const instCreated = await api.addInstallment({
      currency: 'KRW',
      date: '2026-01-31',
      kind: 'Shopping',
      method: 'Card',
      owner: 'Dad',
      totalPrice: 100000,
      monthlyPrice: 24000,
      months: 4,
      memo: '무이자 가전'
    });
    assert.equal(instCreated.success, true);
    assert.ok(instCreated.groupId && instCreated.groupId.startsWith('inst_'), 'Returned installment groupId');
    assert.equal(instCreated.firstMonthPrice, 28000, 'First month = 100000 - 24000 * 3 = 28000');
    assert.equal(instCreated.items.length, 4, 'Created 4 installment items');
    assert.deepEqual(
      instCreated.items.map(i => i.date),
      ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30'],
      'Server-generated dates clamp end-of-month properly'
    );
    assert.deepEqual(instCreated.items.map(i => i.price), [28000, 24000, 24000, 24000]);
    assert.deepEqual(instCreated.items.map(i => i.installment_index), [1, 2, 3, 4]);
    assert.ok(instCreated.items.every(i => i.installment_total === 4 && i.installment_total_price === 100000));

    // Verify realtime SSE received create events for installment items
    await wait(400);
    const instCreateEvts = receivedEvents.filter(
      e => e.eventType === 'items/*' && e.data?.action === 'create' && e.data?.record?.installment_group === instCreated.groupId
    );
    assert.equal(instCreateEvts.length, 4, 'SSE broadcast all 4 created installment items');

    // Verify single-month filter sees only that month's installment
    const febPage = await api.getItemsPage({ date: '2026-02-01 2026-02-28' }, 1, 100);
    assert.equal(febPage.items.length, 1, 'February view contains exactly 1 installment record');
    assert.equal(febPage.items[0].price, 24000);
    assert.equal(febPage.items[0].memo, '무이자 가전 (2/4)');

    // Verify updating an installment item preserves installment metadata
    const editedFeb = await api.updateItem(febPage.items[0].id, {
      ...febPage.items[0],
      memo: '무이자 가전 수정 (2/4)'
    });
    assert.equal(editedFeb.installment_group, instCreated.groupId, 'Update preserves installment_group');
    assert.equal(editedFeb.installment_index, 2, 'Update preserves installment_index');

    // 23.3 Scoped Installment Deletion (single, remaining, all)
    const delSingleRes = await api.deleteInstallment({
      id: instCreated.items[0].id,
      groupId: instCreated.groupId,
      scope: 'single',
      fromIndex: 1
    });
    assert.equal(delSingleRes.deletedCount, 1, 'Single scope deleted only index 1');

    const delRemRes = await api.deleteInstallment({
      groupId: instCreated.groupId,
      scope: 'remaining',
      fromIndex: 3
    });
    assert.equal(delRemRes.deletedCount, 2, 'Remaining scope from index 3 deleted indices 3 and 4');

    const leftCheck = await api.getItemsPage({ memo: '무이자' }, 1, 100);
    assert.equal(leftCheck.items.length, 1, 'Only index 2 remains after single(1) + remaining(3..4)');
    assert.equal(leftCheck.items[0].installment_index, 2);

    const delAllRes = await api.deleteInstallment({
      groupId: instCreated.groupId,
      scope: 'all'
    });
    assert.equal(delAllRes.deletedCount, 1, 'All scope cleaned up remaining item(s)');

    // Verify explicit decimal firstMonthPrice round-trip & cleanup
    const decimalInstCreated = await api.addInstallment({
      currency: 'USD',
      date: '2026-05-01',
      kind: 'Shopping',
      method: 'Card',
      owner: 'Mom',
      totalPrice: 100,
      firstMonthPrice: 33.34,
      monthlyPrice: 33.33,
      months: 3,
      memo: 'Decimal Split'
    });
    assert.equal(decimalInstCreated.firstMonthPrice, 33.34);
    assert.deepEqual(decimalInstCreated.items.map(i => i.price), [33.34, 33.33, 33.33]);
    await api.deleteInstallment({ groupId: decimalInstCreated.groupId, scope: 'all' });

    // 23.3b Convert an existing regular item into installments (edit modal) via replaceItemId
    const itemStatus = async (id) => (await fetch(`${baseUrl}/api/collections/items/records/${id}`)).status;
    const regularItem = await api.addItem({
      currency: 'KRW', date: '2026-08-15', kind: 'Shopping', method: 'Card', owner: 'Dad',
      price: '100,000', memo: '전환 테스트'
    });
    assert.ok(regularItem.id, 'Regular item created for conversion');

    // Mismatched sum must be rejected and leave the original untouched
    const convertMismatchRes = await fetch(`${baseUrl}/api/installments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        replaceItemId: regularItem.id, totalPrice: 100000, firstMonthPrice: 30000,
        monthlyPrice: 23333, months: 4, date: '2026-08-15'
      })
    });
    assert.equal(convertMismatchRes.status, 400, 'Conversion rejects mismatched installment sum');
    assert.equal(await itemStatus(regularItem.id), 200, 'Original item still exists after rejected conversion');

    // Nonexistent replaceItemId -> 404
    const convertMissingRes = await fetch(`${baseUrl}/api/installments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        replaceItemId: 'zzzzzzzzzzzzzzz', totalPrice: 100000, monthlyPrice: 33333, months: 3, date: '2026-08-15'
      })
    });
    assert.equal(convertMissingRes.status, 404, 'Conversion rejects nonexistent replaceItemId');

    const converted = await api.addInstallment({
      replaceItemId: regularItem.id,
      currency: 'KRW', date: '2026-08-15', kind: 'Shopping', method: 'Card', owner: 'Dad',
      totalPrice: 100000, firstMonthPrice: 33334, monthlyPrice: 33333, months: 3, memo: '전환 테스트'
    });
    assert.equal(converted.success, true, 'Conversion succeeded');
    assert.equal(converted.replacedItemId, regularItem.id, 'Response reports replaced item id');
    assert.deepEqual(converted.items.map(i => i.price), [33334, 33333, 33333], 'Converted split prices');
    assert.deepEqual(converted.items.map(i => i.date), ['2026-08-15', '2026-09-15', '2026-10-15'], 'Converted dates start at edited date');
    assert.ok(converted.items.every(i => i.installment_group === converted.groupId), 'All converted records share one group');
    assert.equal(converted.items[0].memo, '전환 테스트 (1/3)', 'Converted memo uses base memo');
    assert.equal(await itemStatus(regularItem.id), 404, 'Original regular item removed after conversion');

    // Converting an existing installment record is rejected
    const convertInstRes = await fetch(`${baseUrl}/api/installments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        replaceItemId: converted.items[1].id, totalPrice: 50000, monthlyPrice: 25000, months: 2, date: '2026-08-15'
      })
    });
    assert.equal(convertInstRes.status, 400, 'Conversion rejects an item that is already an installment');
    await api.deleteInstallment({ groupId: converted.groupId, scope: 'all' });
    console.log('✓ Edit-modal conversion of regular item to installments verified (atomic replace)');

    // 23.4 Verify UI components include installment controls & badges
    const addCompText = fs.readFileSync(path.resolve('public/js/components/expense-add.js'), 'utf8');
    assert.ok(addCompText.includes('btn-toggle-installment'), 'expense-add.js has installment toggle button');
    assert.ok(addCompText.includes('add-installment-months'), 'expense-add.js has months input');
    assert.ok(addCompText.includes('add-installment-first'), 'expense-add.js has editable first month input');
    assert.ok(addCompText.includes('add-installment-monthly'), 'expense-add.js has monthly amount input');
    assert.ok(addCompText.includes('computeDefaultInstallmentSplit'), 'expense-add.js uses computeDefaultInstallmentSplit');
    assert.ok(addCompText.includes('installment-preview'), 'expense-add.js has live installment preview');

    const listCompText = fs.readFileSync(path.resolve('public/js/components/expense-list.js'), 'utf8');
    assert.ok(listCompText.includes('badge-installment'), 'expense-list.js renders installment badge');
    assert.ok(listCompText.includes('installment-delete-modal'), 'expense-list.js has scoped delete modal');

    const modalCompText = fs.readFileSync(path.resolve('public/js/components/expense-modal.js'), 'utf8');
    assert.ok(modalCompText.includes('modal-installment-banner'), 'expense-modal.js shows installment context banner');
    assert.ok(modalCompText.includes('modal-installment-first'), 'expense-modal.js has editable first month input');
    assert.ok(modalCompText.includes('modal-installment-monthly'), 'expense-modal.js has editable monthly input');
    assert.ok(modalCompText.includes('convert-to-installment'), 'expense-modal.js dispatches convert-to-installment');
    const appCompSource = fs.readFileSync(path.resolve('public/js/components/expense-app.js'), 'utf8');
    assert.ok(appCompSource.includes('handleConvertToInstallment'), 'expense-app.js handles convert-to-installment');

    console.log('✓ Installment backend API, realtime SSE, scoped deletion, and UI components verified');

    // 24. Price Input Thousands Separator Formatting Verification
    assert.equal(formatNumberWithCommas('1000'), '1,000', 'Formats 4-digit string with comma');
    assert.equal(formatNumberWithCommas(1234567), '1,234,567', 'Formats large numeric value with commas');
    assert.equal(formatNumberWithCommas('12345.67'), '12,345.67', 'Preserves decimal digits while formatting integer part');
    assert.equal(formatNumberWithCommas('1000.'), '1,000.', 'Preserves trailing decimal dot while typing');
    assert.equal(formatNumberWithCommas('1000 50000'), '1,000 50,000', 'Formats space-separated price range or split entries');
    assert.equal(formatNumberWithCommas('1,0000'), '10,000', 'Re-formats string when digits are inserted after existing comma');
    assert.equal(formatNumberWithCommas(''), '', 'Empty string stays empty');
    assert.equal(formatNumberWithCommas(null), '', 'Null returns empty string');

    // Cursor position preservation in formatInputElementWithCommas
    let cursorPos = 4;
    const mockInput = {
      value: '1234',
      get selectionStart() { return cursorPos; },
      setSelectionRange(start) { cursorPos = start; }
    };
    formatInputElementWithCommas(mockInput);
    assert.equal(mockInput.value, '1,234', 'Input element value formatted with comma');
    assert.equal(cursorPos, 5, 'Cursor advances past inserted comma');

    assert.equal(parsePrice('1,500 2,500'), 4000, 'parsePrice handles comma-formatted space-separated amounts');

    const searchCompText = fs.readFileSync(path.resolve('public/js/components/expense-search.js'), 'utf8');
    assert.ok(addCompText.includes('formatInputElementWithCommas'), 'expense-add.js wires formatInputElementWithCommas');
    assert.ok(modalCompText.includes('formatInputElementWithCommas'), 'expense-modal.js wires formatInputElementWithCommas');
    assert.ok(searchCompText.includes('formatInputElementWithCommas'), 'expense-search.js wires formatInputElementWithCommas');
    console.log('✓ Price input real-time comma formatting & cursor preservation verified');

    // 25. Local Timezone Date Helper Verification (Issue 1 - UTC Date Drift)
    assert.equal(getTodayLocalDate(new Date(2026, 10, 13, 0, 15, 0)), '2026-11-13', 'Midnight local date stays on 2026-11-13 regardless of UTC offset');
    assert.equal(getTodayLocalDate(new Date(2026, 0, 5, 8, 59, 59)), '2026-01-05', 'Morning local date pads month and day with leading zeros');
    const filesToCheckUtc = [
      'public/js/api.js',
      'public/js/utils/date.js',
      'public/js/utils/csv.js',
      'public/js/utils/form-helpers.js',
      'public/js/components/expense-add.js',
      'public/js/components/expense-app.js',
      'public/js/components/expense-options.js',
      'pb_hooks/pb_shared.js',
      'pb_hooks/migrate.pb.js',
      'pb_hooks/installments.pb.js'
    ];
    for (const relPath of filesToCheckUtc) {
      const content = fs.readFileSync(path.resolve(relPath), 'utf8');
      assert.ok(!content.includes("toISOString().split('T')[0]") && !content.includes('toISOString().split("T")[0]'), `${relPath} does not use UTC toISOString().split`);
    }
    console.log('✓ Local timezone date helper & zero UTC date drift verified');

    // 26. Multi-Currency & Period-Aware Stats Helpers Verification
    const statsMixedItems = [
      { currency: 'Korea', kind: 'Food', owner: 'Dad', price: 30000 },
      { currency: 'KRW', kind: 'Transport', owner: 'Mom', price: 20000 },
      { currency: 'Korea', kind: 'Food', owner: 'Dad', price: 50000 },
      { currency: 'USA', kind: 'Shopping', owner: 'Dad', price: 100 }
    ];
    const currencyGroups = groupItemsByCurrency(statsMixedItems);
    assert.equal(currencyGroups.length, 2, 'Grouped into 2 normalized currencies (KRW and USD)');
    assert.equal(currencyGroups[0].symbol, '₩', 'Dominant currency (3 items) is selected first');
    assert.equal(currencyGroups[0].total, 100000, 'KRW group sums only KRW items (100,000)');
    assert.equal(currencyGroups[1].symbol, '$', 'Secondary currency is USD');
    assert.equal(currencyGroups[1].total, 100, 'USD group sums only USD items (100)');

    const krwKindBreakdown = computeStatsBreakdown(currencyGroups[0].items, 'kind');
    assert.equal(krwKindBreakdown.total, 100000, 'KRW breakdown total excludes USD');
    assert.equal(krwKindBreakdown.groups[0].name, 'Food', 'Food is top KRW category');
    assert.equal(krwKindBreakdown.groups[0].percent, '80.0', 'Food is 80.0% of KRW spending (80,000 / 100,000)');
    assert.equal(krwKindBreakdown.groups[1].percent, '20.0', 'Transport is 20.0% of KRW spending');

    const refNow = new Date(2026, 10, 13, 12, 0, 0); // 2026-11-13
    const curPeriod = analyzeStatsPeriod('2026-11-01 2026-11-30', refNow);
    assert.equal(curPeriod.kind, 'current-month');
    assert.equal(curPeriod.daysRemaining, 18, 'Nov 13 to Nov 30 inclusive = 18 remaining days');
    const pastPeriod = analyzeStatsPeriod('2026-10-01 2026-10-31', refNow);
    assert.equal(pastPeriod.kind, 'past-month');
    assert.equal(pastPeriod.daysRemaining, 0, 'Past month has 0 remaining days');
    assert.equal(pastPeriod.daysInMonth, 31, 'October has 31 days');
    const futurePeriod = analyzeStatsPeriod('2026-12-01 2026-12-31', refNow);
    assert.equal(futurePeriod.kind, 'future-month');
    const allPeriod = analyzeStatsPeriod('', refNow);
    assert.equal(allPeriod.kind, 'all');

    // 26.1 Daily Category Stacked Chart Helpers (Owner-agnostic, Category Filter, Per-Currency Scale)
    assert.equal(computeNiceChartMax(0), 1, 'computeNiceChartMax handles zero cleanly');
    assert.equal(computeNiceChartMax(1.49), 1.6, 'computeNiceChartMax rounds small decimals cleanly');
    assert.equal(computeNiceChartMax(72000), 80000, 'computeNiceChartMax rounds 72k up to 80k');
    assert.equal(computeNiceChartMax(135000), 160000, 'computeNiceChartMax rounds 135k up to 160k');
    assert.equal(formatChartAxisTick(80000, 'KRW'), '₩8만', 'Formats KRW chart ticks compactly');
    assert.equal(formatChartAxisTick(1200, 'USD'), '$1.2k', 'Formats USD chart ticks compactly');

    const chartKrwItems = [
      { currency: 'KRW', date: '2026-11-05', kind: 'Food', owner: 'Dad', price: 20000 },
      { currency: 'KRW', date: '2026-11-05', kind: 'Food', owner: 'Mom', price: 10000 },
      { currency: 'KRW', date: '2026-11-05', kind: 'Transport', owner: 'Dad', price: 10000 },
      { currency: 'KRW', date: '2026-11-12', kind: 'Shopping', owner: 'Mom', price: 60000 }
    ];
    const monthlySeries = computeDailyCategorySeries(chartKrwItems, {
      dateFilter: '2026-11-01 2026-11-30',
      categoryOrder: ['Shopping', 'Food', 'Transport']
    });
    assert.equal(monthlySeries.days.length, 30, 'Monthly chart generates all 30 days in chronological order');
    assert.equal(monthlySeries.days[0].date, '2026-11-01');
    assert.equal(monthlySeries.days[29].date, '2026-11-30');
    const nov5 = monthlySeries.days.find((d) => d.date === '2026-11-05');
    assert.equal(nov5.total, 40000, 'Aggregates all owners into a single daily bar total');
    assert.deepEqual(
      nov5.segments.map((s) => ({ kind: s.kind, amount: s.amount, percentOfDay: s.percentOfDay })),
      [
        { kind: 'Food', amount: 30000, percentOfDay: 75 },
        { kind: 'Transport', amount: 10000, percentOfDay: 25 }
      ],
      'Splits each day bar by category shares regardless of owner'
    );
    assert.equal(monthlySeries.yMax, 60000, 'Y-axis max scales to peak daily total');
    assert.deepEqual(monthlySeries.ticks, [0, 15000, 30000, 45000, 60000], 'Produces 4 equal Y-axis intervals');

    const foodOnlySeries = computeDailyCategorySeries(chartKrwItems, {
      dateFilter: '2026-11-01 2026-11-30',
      kindFilter: 'Food',
      categoryOrder: ['Shopping', 'Food', 'Transport']
    });
    assert.equal(foodOnlySeries.days.length, 30, 'Category filter keeps full date timeline');
    assert.equal(foodOnlySeries.days.find((d) => d.date === '2026-11-05').total, 30000, 'Filtered series keeps only selected category amounts');
    assert.equal(foodOnlySeries.days.find((d) => d.date === '2026-11-12').total, 0, 'Other categories become 0 when filtered');
    assert.equal(foodOnlySeries.yMax, 32000, 'Y-axis rescales to filtered category peak');
    assert.equal(foodOnlySeries.activeDaysCount, 1);

    const multiKindSeries = computeDailyCategorySeries(chartKrwItems, {
      dateFilter: '2026-11-01 2026-11-30',
      kindFilters: ['Food', 'Shopping'],
      categoryOrder: ['Shopping', 'Food', 'Transport']
    });
    assert.equal(multiKindSeries.days.find((d) => d.date === '2026-11-05').total, 30000, 'Multi-choice filter includes Food on Nov 5 while excluding Transport');
    assert.equal(multiKindSeries.days.find((d) => d.date === '2026-11-12').total, 60000, 'Multi-choice filter includes Shopping on Nov 12');
    assert.equal(multiKindSeries.activeDaysCount, 2);

    const emptyKindSeries = computeDailyCategorySeries(chartKrwItems, {
      dateFilter: '2026-11-01 2026-11-30',
      kindFilters: [],
      categoryOrder: ['Shopping', 'Food', 'Transport']
    });
    assert.equal(emptyKindSeries.totalAmount, 0, 'Empty multi-select filter renders zero spending');
    assert.equal(emptyKindSeries.yMax, 0, 'Empty multi-select filter resets Y-axis scale');

    const allRangeUsdSeries = computeDailyCategorySeries([
      { currency: 'USD', date: '2026-10-15', kind: 'Food', owner: 'Dad', price: 25 },
      { currency: 'USD', date: '2026-12-03', kind: 'Shopping', owner: 'Mom', price: 75 }
    ], { dateFilter: '' });
    assert.deepEqual(allRangeUsdSeries.days.map((d) => d.date), ['2026-10-15', '2026-12-03'], 'All-period series sorts active expense dates ascending');
    assert.deepEqual(allRangeUsdSeries.days.map((d) => d.shortLabel), ['10/15', '12/3'], 'Multi-month chart labels include month/day');
    assert.equal(allRangeUsdSeries.yMax, 80, 'USD series scales independently for USD amounts');
    console.log('✓ Multi-currency stats isolation & period-aware analytics verified');

    // 27. Backup & Migration Round-Trip Fidelity (Comma Prices, Installments in .db & .csv)
    const commaMigRes = await fetch(`${baseUrl}/api/migrate-legacy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [
          { currency: 'Korea', date: '2026-11-02', kind: 'Food', method: 'Card', owner: 'Dad', price: '12,000', memo: 'CommaPriceOnlyTest' },
          { currency: 'Korea', date: '2026-11-03', kind: 'Food', method: 'Card', owner: 'Mom', price: '1,000 2,500', memo: 'CommaSpaceSumTest' }
        ],
        options: []
      })
    });
    assert.equal(commaMigRes.status, 200, 'Comma price migration returned 200');
    const commaMigData = await commaMigRes.json();
    assert.equal(commaMigData.itemsMigrated, 2, 'Migrated 2 comma-formatted price items');

    const commaCheck1 = await api.getItems({ memo: 'CommaPriceOnlyTest' });
    assert.equal(commaCheck1[0]?.price, 12000, 'Comma string "12,000" parsed as 12000 (not 12)');
    const commaCheck2 = await api.getItems({ memo: 'CommaSpaceSumTest' });
    assert.equal(commaCheck2[0]?.price, 3500, 'Comma space string "1,000 2,500" parsed as 3500');

    // Installment .db export -> delete -> .db re-import round-trip
    const rtInst = await api.addInstallment({
      currency: 'Korea', date: '2026-11-04', kind: 'Shopping', method: 'Card', owner: 'Dad',
      totalPrice: 90000, firstMonthPrice: 30000, monthlyPrice: 30000, months: 3, memo: '백업왕복테스트DB'
    });
    assert.equal(rtInst.items.length, 3, 'Created 3-month installment for DB backup round-trip');

    const rtDbRes = await fetch(`${baseUrl}/api/export-db`);
    assert.equal(rtDbRes.status, 200, 'Exported DB snapshot for round-trip test');
    const rtDbBuf = Buffer.from(await rtDbRes.arrayBuffer());

    await api.deleteInstallment({ groupId: rtInst.groupId, scope: 'all' });
    const afterDelCheck = await api.getItems({ memo: '백업왕복테스트DB' });
    assert.equal(afterDelCheck.length, 0, 'Installment items deleted prior to DB restore');

    const rtForm = new FormData();
    rtForm.append('file', new Blob([rtDbBuf]), 'backup_roundtrip.db');
    const rtImportRes = await fetch(`${baseUrl}/api/migrate-legacy`, { method: 'POST', body: rtForm });
    assert.equal(rtImportRes.status, 200, 'DB backup re-import returned 200');
    const rtImportData = await rtImportRes.json();
    assert.ok(rtImportData.itemsMigrated >= 3, 'Restored all 3 installment items from .db backup');

    const restoredInst = await api.getItems({ memo: '백업왕복테스트DB' });
    assert.equal(restoredInst.length, 3, 'All 3 installment items exist after .db restore');
    assert.ok(restoredInst.every(i => i.installment_group === rtInst.groupId), 'installment_group preserved after .db restore');
    assert.deepEqual(restoredInst.map(i => i.installment_index).sort((a, b) => a - b), [1, 2, 3], 'installment_index preserved');
    assert.ok(restoredInst.every(i => i.installment_total === 3 && i.installment_total_price === 90000), 'installment_total and installment_total_price preserved');

    // CSV buildCsvContent preserves installment columns
    const csvOut = buildCsvContent([
      ...restoredInst,
      { date: '2026-11-05', currency: 'Korea', kind: 'Food', method: 'Card', owner: 'Dad', price: 15000, memo: '일반 지출' }
    ]);
    assert.ok(csvOut.includes('할부그룹,할부회차,할부개월,할부총액'), 'CSV header includes installment metadata columns');
    assert.ok(csvOut.includes(`"${rtInst.groupId}",3,3,90000`) || csvOut.includes(`"${rtInst.groupId}",1,3,90000`), 'CSV row includes installment metadata values');
    const optCompText = fs.readFileSync(path.resolve('public/js/components/expense-options.js'), 'utf8');
    assert.ok(optCompText.includes('installment_group') && optCompText.includes('installment_total_price'), 'expense-options.js parseCsv restores installment metadata');
    console.log('✓ Backup & migration round-trip fidelity (comma prices, DB & CSV installments) verified');

    // 28. Full-Dataset CSV Export Pagination Helper Verification
    const partialItems = [restoredInst[0]];
    const noMoreResult = await fetchAllItemsForExport({ memo: '백업왕복테스트DB' }, partialItems, { hasMore: false });
    assert.equal(noMoreResult.length, 1, 'When hasMore is false, returns loaded items directly');
    const hasMoreResult = await fetchAllItemsForExport({ memo: '백업왕복테스트DB' }, partialItems, { hasMore: true });
    assert.equal(hasMoreResult.length, 3, 'When hasMore is true, fetches all matching items across pages');
    console.log('✓ Full-dataset CSV export pagination helper verified');

    // 29. Settings Modal Tab Consolidation (Import/Export + Initialization Reset in Migration Tab)
    assert.ok(!optCompText.includes('data-tab="reset"'), 'expense-options.js does not have separate reset tab button');
    assert.ok(!optCompText.includes('id="pane-reset"'), 'expense-options.js does not have separate pane-reset panel');
    assert.ok(!optCompText.includes('data-tab="user"') && !optCompText.includes('id="pane-user"'), 'expense-options.js removes user tab and pane-user');
    const migStart = optCompText.indexOf('id="pane-migration"');
    assert.ok(migStart !== -1, 'pane-migration exists in expense-options.js');
    const migPaneHtml = optCompText.slice(migStart);
    assert.ok(migPaneHtml.includes('id="db-dropzone"'), 'pane-migration keeps drag & drop import controls');
    assert.ok(!migPaneHtml.includes('class="migration-desc"'), 'pane-migration removes migration-desc paragraph');
    assert.ok(!migPaneHtml.includes('class="migration-advanced-details"') && !migPaneHtml.includes('id="legacy-db-path"'), 'pane-migration removes server-path migration collapsible');
    assert.ok(migPaneHtml.includes('id="btn-export-db-modal"') && migPaneHtml.includes('id="btn-export-csv-modal"'), 'pane-migration keeps export controls');
    assert.ok(migPaneHtml.includes('id="btn-clear-expenses"') && migPaneHtml.includes('id="btn-reset-all-data"'), 'pane-migration includes initialization controls');
    assert.ok(migPaneHtml.includes('id="reset-status-feedback"'), 'pane-migration includes reset feedback container');
    assert.ok(migPaneHtml.indexOf('id="btn-export-csv-modal"') < migPaneHtml.indexOf('id="btn-clear-expenses"'), 'backup/export appears before initialization controls');
    console.log('✓ Settings modal data management & reset tab consolidation verified');

    // Cleanup round-trip test items
    await api.deleteInstallment({ groupId: rtInst.groupId, scope: 'all' });
    for (const it of [...commaCheck1, ...commaCheck2]) {
      await api.deleteItem(it.id);
    }

    // 30. Issue 2 Verification: SQLite Indexes, Transactional Migration, Viewport-Selective DOM & SSE Deduplication
    // 30.1 Verify SQLite indexes exist in live DB
    const exportForIdxRes = await fetch(`${baseUrl}/api/export-db`);
    assert.equal(exportForIdxRes.status, 200, 'Exported DB snapshot for index inspection');
    const exportForIdxBuf = Buffer.from(await exportForIdxRes.arrayBuffer());
    const indexCheckDbPath = '/tmp/pb_index_check.db';
    fs.writeFileSync(indexCheckDbPath, exportForIdxBuf);
    try {
      const idxJson = execSync(`python3 -c "
import sqlite3, json
conn = sqlite3.connect('${indexCheckDbPath}')
items_idx = [r[1] for r in conn.execute('PRAGMA index_list(items)').fetchall()]
options_idx = [r[1] for r in conn.execute('PRAGMA index_list(options)').fetchall()]
conn.close()
print(json.dumps({'items': items_idx, 'options': options_idx}))
"`).toString();
      const idxLists = JSON.parse(idxJson);
      for (const expectedIdx of ['idx_items_date', 'idx_items_installment_group', 'idx_items_kind', 'idx_items_owner']) {
        assert.ok(idxLists.items.includes(expectedIdx), `SQLite items table has index ${expectedIdx}`);
      }
      assert.ok(idxLists.options.includes('idx_options_cat_opt'), 'SQLite options table has composite index idx_options_cat_opt');
      console.log('✓ SQLite indexes verified on live PocketBase database (items & options)');
    } finally {
      if (fs.existsSync(indexCheckDbPath)) fs.rmSync(indexCheckDbPath);
    }

    // 30.2 Verify transactional batch migration in pb_hooks/migrate.pb.js
    const migrateHookText = fs.readFileSync(path.resolve('pb_hooks/migrate.pb.js'), 'utf8');
    assert.ok(migrateHookText.includes('$app.runInTransaction((txApp)'), 'migrate.pb.js runs batch migration inside $app.runInTransaction');
    assert.ok(migrateHookText.includes('txApp.save(rec)'), 'migrate.pb.js uses txApp.save inside transaction');
    assert.ok(migrateHookText.includes('seenOptionKeys'), 'migrate.pb.js deduplicates harvested options in memory');

    const batchItems = Array.from({ length: 20 }, (_, i) => ({
      date: `2026-11-${String((i % 28) + 1).padStart(2, '0')}`,
      currency: 'Korea',
      kind: 'BatchTxKind',
      method: 'Card',
      owner: 'Dad',
      price: 1000 + i,
      memo: `BatchTxItem_${i}`
    }));
    const batchRes = await fetch(`${baseUrl}/api/migrate-legacy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: batchItems })
    });
    assert.equal(batchRes.status, 200, 'Batch transactional migration returned 200');
    const batchData = await batchRes.json();
    assert.equal(batchData.itemsMigrated, 20, 'All 20 batch items migrated atomically');

    const batchVerify = await api.getItems({ memo: 'BatchTxItem_' });
    assert.equal(batchVerify.length, 20, 'All 20 batch items retrievable after transaction');
    for (const it of batchVerify) {
      await api.deleteItem(it.id);
    }
    const batchOptRes = await fetch(`${baseUrl}/api/collections/options/records?filter=${encodeURIComponent("option='BatchTxKind'")}`);
    const batchOptData = await batchOptRes.json();
    assert.equal(batchOptData.items.length, 1, 'Repeated harvested option inserted exactly once');
    await api.deleteOption(batchOptData.items[0].id);
    console.log('✓ Atomic transactional batch migration & option deduplication verified');

    // 30.3 Verify viewport-selective DOM rendering in ExpenseList & SSE deduplication in ExpenseApp
    if (typeof globalThis.HTMLElement === 'undefined') {
      globalThis.HTMLElement = class {
        constructor() {}
        querySelector() { return null; }
        querySelectorAll() { return []; }
        addEventListener() {}
        dispatchEvent() {}
      };
    }
    if (typeof globalThis.customElements === 'undefined') {
      globalThis.customElements = { define() {} };
    }

    const { ExpenseList } = await import('../public/js/components/expense-list.js');
    const { ExpenseApp } = await import('../public/js/components/expense-app.js');

    const listInst = new ExpenseList();
    const mockDesktopTbody = { innerHTML: '', insertAdjacentHTML(_pos, html) { this.innerHTML += html; } };
    const mockMobileCards = { innerHTML: '', insertAdjacentHTML(_pos, html) { this.innerHTML += html; } };
    const mockEmptyState = { style: { display: '' }, innerHTML: '' };
    const mockSentinel = { style: { display: '' }, innerHTML: '' };
    listInst.querySelector = (sel) => {
      if (sel === '#desktop-tbody') return mockDesktopTbody;
      if (sel === '#mobile-cards') return mockMobileCards;
      if (sel === '#empty-state') return mockEmptyState;
      if (sel === '#scroll-sentinel') return mockSentinel;
      return null;
    };

    const sampleRenderItems = [
      { id: 'r1', currency: 'Korea', date: '2026-11-10', kind: 'Food', method: 'Card', owner: 'Dad', price: 12000, memo: 'Lunch' },
      { id: 'r2', currency: 'Korea', date: '2026-11-11', kind: 'Living', method: 'Cash', owner: 'Mom', price: 5000, memo: 'Coffee' }
    ];
    const extraRenderItems = [
      { id: 'r3', currency: 'Korea', date: '2026-11-12', kind: 'Transport', method: 'Card', owner: 'Dad', price: 3000, memo: 'Bus' }
    ];

    // Desktop viewport: only desktop rows rendered
    listInst._mobileMql = { matches: false };
    listInst.setItems(sampleRenderItems);
    assert.ok(mockDesktopTbody.innerHTML.includes('data-id="r1"'), 'Desktop mode renders table rows');
    assert.equal(mockMobileCards.innerHTML, '', 'Desktop mode skips rendering mobile cards');
    listInst.appendRows(extraRenderItems);
    assert.ok(mockDesktopTbody.innerHTML.includes('data-id="r3"'), 'Desktop appendRows appends table row');
    assert.equal(mockMobileCards.innerHTML, '', 'Desktop appendRows does not populate mobile cards');

    // Mobile viewport: only mobile cards rendered
    listInst._mobileMql = { matches: true };
    listInst.setItems(sampleRenderItems);
    assert.ok(mockMobileCards.innerHTML.includes('data-id="r1"'), 'Mobile mode renders expense cards');
    assert.equal(mockDesktopTbody.innerHTML, '', 'Mobile mode skips rendering desktop table rows');
    listInst.appendRows(extraRenderItems);
    assert.ok(mockMobileCards.innerHTML.includes('data-id="r3"'), 'Mobile appendRows appends expense card');
    assert.equal(mockDesktopTbody.innerHTML, '', 'Mobile appendRows does not populate desktop table');
    console.log('✓ Viewport-selective DOM rendering in ExpenseList verified');

    // SSE deduplication in ExpenseApp
    const appInst = new ExpenseApp();
    appInst._loadAbortController = null;
    appInst._lastLocalItemReloadAt = 1000;
    assert.equal(appInst.shouldSkipRealtimeItemReload(1150, 300), true, 'Skips SSE echo within 300ms of local item reload');
    assert.equal(appInst.shouldSkipRealtimeItemReload(1350, 300), false, 'Allows SSE reload after 300ms window');
    appInst._loadAbortController = new AbortController();
    assert.equal(appInst.shouldSkipRealtimeItemReload(2000, 300), true, 'Skips SSE echo while local reload is in-flight');
    appInst._loadAbortController = null;

    appInst._lastLocalOptionReloadAt = 1000;
    assert.equal(appInst.shouldSkipRealtimeOptionReload(1120, 300), true, 'Skips SSE option echo within 300ms of local reload');
    assert.equal(appInst.shouldSkipRealtimeOptionReload(1350, 300), false, 'Allows SSE option reload after 300ms window');
    console.log('✓ SSE duplicate reload suppression in ExpenseApp verified');

    // 30.4 Synchronization Integrity (Mid-list insertion render + Stale silent reload & pending SSE catch-up)
    listInst._mobileMql = { matches: false };
    listInst.setItems(sampleRenderItems);
    const midInsertedItem = {
      id: 'r_mid',
      currency: 'Korea',
      date: '2026-11-10',
      kind: 'Food',
      method: 'Card',
      owner: 'Dad',
      price: 7000,
      memo: 'Uploaded Receipt'
    };
    listInst.handleStoreItemsUpdate([sampleRenderItems[0], midInsertedItem, sampleRenderItems[1]]);
    assert.ok(mockDesktopTbody.innerHTML.includes('data-id="r_mid"'), 'Mid-list uploaded item renders immediately without page refresh');
    assert.equal(mockDesktopTbody.innerHTML.split('data-id="r2"').length - 1, 1, 'Existing bottom item is not duplicated after mid-list insertion');
    assert.ok(
      mockDesktopTbody.innerHTML.indexOf('data-id="r_mid"') < mockDesktopTbody.innerHTML.indexOf('data-id="r2"'),
      'Newly uploaded item renders in exact sorted position'
    );

    // Existing row updated before tail insertion triggers full re-render
    listInst.handleStoreItemsUpdate([
      { ...sampleRenderItems[0], price: 9999 },
      midInsertedItem,
      sampleRenderItems[1],
      extraRenderItems[0]
    ]);
    assert.ok(mockDesktopTbody.innerHTML.includes('9,999'), 'In-place update re-renders accurately instead of appending tail only');
    assert.equal(mockDesktopTbody.innerHTML.split('data-id="r3"').length - 1, 1, 'Tail item rendered once after in-place update');

    // Strict suffix append uses incremental appendRows optimization
    listInst.setItems(sampleRenderItems);
    let incrementalAppendCount = 0;
    const origAppendRows = listInst.appendRows.bind(listInst);
    listInst.appendRows = (chunk) => {
      incrementalAppendCount += 1;
      return origAppendRows(chunk);
    };
    listInst.handleStoreItemsUpdate([...sampleRenderItems, ...extraRenderItems]);
    listInst.appendRows = origAppendRows;
    assert.equal(incrementalAppendCount, 1, 'Strict suffix append keeps incremental appendRows path');
    assert.equal(listInst.items.length, 3, 'ExpenseList tracks appended item count');
    assert.ok(mockDesktopTbody.innerHTML.includes('data-id="r3"'), 'Appended pagination item appears in DOM');

    // Concurrency & SSE catch-up verification in ExpenseApp
    const origGetItemsPage = api.getItemsPage;
    try {
      let resolveStaleSilent;
      let getCallIndex = 0;
      api.getItemsPage = () => {
        getCallIndex += 1;
        if (getCallIndex === 1) {
          return new Promise((resolve) => { resolveStaleSilent = resolve; });
        }
        return Promise.resolve({
          items: [{ id: 'fresh_upload', date: '2026-11-21', price: 200 }],
          page: 1,
          perPage: 1000,
          totalItems: 1,
          totalPages: 1
        });
      };

      const silentPromise = appInst.silentReloadItems();
      await appInst.reloadItems({});
      resolveStaleSilent({
        items: [{ id: 'stale_snapshot', date: '2026-11-01', price: 100 }],
        page: 1,
        perPage: 1000,
        totalItems: 1,
        totalPages: 1
      });
      await silentPromise;
      assert.deepEqual(
        store.getState().items.map((i) => i.id),
        ['fresh_upload'],
        'Stale silentReloadItems response never overwrites newer reloadItems data'
      );

      // Pending SSE triggered during in-flight reloadItems runs catch-up right after reload settles
      let resolveInflightLoad;
      let catchupCallIndex = 0;
      api.getItemsPage = () => {
        catchupCallIndex += 1;
        if (catchupCallIndex === 1) {
          return new Promise((resolve) => { resolveInflightLoad = resolve; });
        }
        return Promise.resolve({
          items: [
            { id: 'before_sse', date: '2026-11-21', price: 100 },
            { id: 'from_sse', date: '2026-11-20', price: 500 }
          ],
          page: 1,
          perPage: 1000,
          totalItems: 2,
          totalPages: 1
        });
      };

      const inflightReloadPromise = appInst.reloadItems({});
      await appInst.silentReloadItems();
      assert.equal(appInst._pendingRealtimeItemReload, true, 'SSE event during in-flight reload queues pending catch-up');
      resolveInflightLoad({
        items: [{ id: 'before_sse', date: '2026-11-21', price: 100 }],
        page: 1,
        perPage: 1000,
        totalItems: 1,
        totalPages: 1
      });
      await inflightReloadPromise;
      await wait(10);
      assert.deepEqual(
        store.getState().items.map((i) => i.id),
        ['before_sse', 'from_sse'],
        'Queued realtime catch-up runs after in-flight reloadItems completes'
      );
    } finally {
      api.getItemsPage = origGetItemsPage;
    }
    console.log('✓ Synchronization integrity across ExpenseList rendering and ExpenseApp concurrency verified');

    // 30.5 ExpenseStats Daily Stacked Bar Chart Rendering, Category Filtering, & Currency Isolation
    const { ExpenseStats } = await import('../public/js/components/expense-stats.js');
    const statsInst = new ExpenseStats();
    statsInst.isOpen = true;
    statsInst.filters = { date: '2026-11-01 2026-11-30' };
    statsInst.items = [
      { id: 'st2', currency: 'KRW', date: '2026-11-05', kind: 'Transport', owner: 'Mom', price: 10000 },
      { id: 'st2b', currency: 'KRW', date: '2026-11-05', kind: 'Shopping', owner: 'Dad', price: 15000 },
      { id: 'st1', currency: 'KRW', date: '2026-11-05', kind: 'Food', owner: 'Dad', price: 20000 },
      { id: 'st3', currency: 'USD', date: '2026-11-06', kind: 'Travel', owner: 'Dad', price: 50 }
    ];
    statsInst.render();
    assert.ok(!statsInst.innerHTML.includes('budget-card-section') && !statsInst.innerHTML.includes('btn-edit-budget'), 'ExpenseStats does not render removed monthly budget section');
    assert.ok(!statsInst.innerHTML.includes('stats-grid') && !statsInst.innerHTML.includes('분류별 지출') && !statsInst.innerHTML.includes('소유자별 지출'), 'ExpenseStats omits removed category/owner breakdown grid');
    assert.ok(statsInst.innerHTML.includes('id="daily-chart-section"'), 'ExpenseStats renders daily stacked bar chart section');
    assert.ok(statsInst.innerHTML.includes('daily-chart-toggle-btn') && !statsInst.innerHTML.includes('type="checkbox"') && !statsInst.innerHTML.includes('daily-chart-toggle-input'), 'Chart renders checkbox-free multi-select category toggle buttons');
    assert.ok(!statsInst.innerHTML.includes('daily-chart-toggle-all'), 'Chart omits toggle-all button');
    assert.ok(
      /daily-chart-toggle-btn[^"]*is-checked"[^>]*data-kind="Food"[^>]*aria-pressed="true"/.test(statsInst.innerHTML) &&
      /daily-chart-toggle-btn[^"]*is-checked"[^>]*data-kind="Transport"[^>]*aria-pressed="true"/.test(statsInst.innerHTML) &&
      /daily-chart-toggle-btn[^"]*is-checked"[^>]*data-kind="Shopping"[^>]*aria-pressed="true"/.test(statsInst.innerHTML),
      'All category toggle buttons default to active (aria-pressed="true")'
    );
    const filtersHtml = statsInst.innerHTML.slice(
      statsInst.innerHTML.indexOf('class="daily-chart-filters"'),
      statsInst.innerHTML.indexOf('daily-chart-plot')
    );
    assert.ok(
      filtersHtml.indexOf('data-kind="Food"') < filtersHtml.indexOf('data-kind="Shopping"') &&
      filtersHtml.indexOf('data-kind="Shopping"') < filtersHtml.indexOf('data-kind="Transport"'),
      'Category toggle buttons are ordered by descending spending proportion'
    );
    assert.ok(statsInst.innerHTML.includes('data-chart-date="2026-11-05"'), 'Chart includes date bar on X-axis');
    assert.ok(statsInst.innerHTML.includes('data-kind="Food"') && statsInst.innerHTML.includes('data-kind="Transport"'), 'Stacked bar renders distinct category segments');
    assert.ok(!statsInst.innerHTML.includes('data-kind="Travel"'), 'Primary KRW chart excludes USD Travel items');

    // Multiple-choice subset: turn OFF Transport while keeping Food + Shopping ON
    statsInst.excludedChartKinds.add('Transport');
    statsInst.selectedChartDate = '2026-11-05';
    statsInst.render();
    assert.ok(statsInst.innerHTML.includes('daily-chart-filter-tag">Food, Shopping<'), 'Header tag lists selected multiple-choice categories');
    assert.ok(
      /daily-chart-toggle-btn is-checked"[^>]*data-kind="Food"[^>]*aria-pressed="true"/.test(statsInst.innerHTML) &&
      /daily-chart-toggle-btn is-checked"[^>]*data-kind="Shopping"[^>]*aria-pressed="true"/.test(statsInst.innerHTML),
      'Selected category toggle buttons remain active'
    );
    assert.ok(/daily-chart-toggle-btn is-unchecked"[^>]*data-kind="Transport"[^>]*aria-pressed="false"/.test(statsInst.innerHTML), 'Turned-off category toggle button is marked inactive');
    assert.ok(statsInst.innerHTML.includes('data-kind="Food"') && statsInst.innerHTML.includes('data-kind="Shopping"') && !statsInst.innerHTML.includes('data-kind="Transport"'), 'Filtered stacked bar renders only active categories');
    assert.ok(statsInst.innerHTML.includes('daily-chart-detail-date">2026-11-05<'), 'Selected day bar renders detailed breakdown');

    // Long-press strict ON/OFF rule:
    // - Holding an ON option isolates only that option (even if already soloed)
    // - Holding an OFF option restores all options in the list
    statsInst.excludedChartKinds = new Set(['Transport']);
    statsInst.render();
    assert.equal(statsInst.toggleSoloChartKind('Food'), true, 'Long-pressing an ON option selects only that category');
    assert.ok(
      /daily-chart-toggle-btn is-checked"[^>]*data-kind="Food"[^>]*aria-pressed="true"/.test(statsInst.innerHTML) &&
      /daily-chart-toggle-btn is-unchecked"[^>]*data-kind="Shopping"[^>]*aria-pressed="false"/.test(statsInst.innerHTML) &&
      /daily-chart-toggle-btn is-unchecked"[^>]*data-kind="Transport"[^>]*aria-pressed="false"/.test(statsInst.innerHTML),
      'Solo mode activates only the held ON category'
    );
    assert.ok(
      statsInst.innerHTML.includes('data-kind="Food"') &&
      !statsInst.innerHTML.includes('data-kind="Shopping"') &&
      !statsInst.innerHTML.includes('data-kind="Transport"'),
      'Solo mode draws only the held ON category in the chart'
    );
    assert.equal(statsInst.toggleSoloChartKind('Food'), true, 'Long-pressing an already-soloed ON option keeps only that option selected');
    assert.ok(
      /daily-chart-toggle-btn is-checked"[^>]*data-kind="Food"[^>]*aria-pressed="true"/.test(statsInst.innerHTML) &&
      /daily-chart-toggle-btn is-unchecked"[^>]*data-kind="Shopping"[^>]*aria-pressed="false"/.test(statsInst.innerHTML) &&
      /daily-chart-toggle-btn is-unchecked"[^>]*data-kind="Transport"[^>]*aria-pressed="false"/.test(statsInst.innerHTML),
      'Repeating long-press on an ON button still keeps only that category ON'
    );
    assert.equal(statsInst.toggleSoloChartKind('Transport'), true, 'Long-pressing an OFF option activates all categories in the list');
    assert.equal(statsInst.excludedChartKinds.size, 0, 'Holding an OFF option clears excludedChartKinds');
    assert.ok(
      /daily-chart-toggle-btn is-checked"[^>]*data-kind="Food"[^>]*aria-pressed="true"/.test(statsInst.innerHTML) &&
      /daily-chart-toggle-btn is-checked"[^>]*data-kind="Shopping"[^>]*aria-pressed="true"/.test(statsInst.innerHTML) &&
      /daily-chart-toggle-btn is-checked"[^>]*data-kind="Transport"[^>]*aria-pressed="true"/.test(statsInst.innerHTML),
      'Holding an OFF option turns all category toggle buttons ON'
    );
    assert.ok(
      statsInst.innerHTML.includes('data-kind="Food"') &&
      statsInst.innerHTML.includes('data-kind="Shopping"') &&
      statsInst.innerHTML.includes('data-kind="Transport"'),
      'Holding an OFF option draws all categories in the chart'
    );

    // Turning off all categories shows all data in that month while keeping toggle buttons OFF
    statsInst.excludedChartKinds.add('Food');
    statsInst.excludedChartKinds.add('Shopping');
    statsInst.excludedChartKinds.add('Transport');
    statsInst.render();
    assert.ok(!statsInst.innerHTML.includes('표시할 분류를 1개 이상 선택해 주세요'), 'Unchecking all categories does not block chart with empty selection prompt');
    assert.ok(
      /daily-chart-toggle-btn is-unchecked"[^>]*data-kind="Food"[^>]*aria-pressed="false"/.test(statsInst.innerHTML) &&
      /daily-chart-toggle-btn is-unchecked"[^>]*data-kind="Shopping"[^>]*aria-pressed="false"/.test(statsInst.innerHTML) &&
      /daily-chart-toggle-btn is-unchecked"[^>]*data-kind="Transport"[^>]*aria-pressed="false"/.test(statsInst.innerHTML),
      'All category toggle buttons remain OFF when nothing is selected'
    );
    assert.ok(
      statsInst.innerHTML.includes('data-kind="Food"') &&
      statsInst.innerHTML.includes('data-kind="Shopping"') &&
      statsInst.innerHTML.includes('data-kind="Transport"'),
      'Chart displays all categories for the month when nothing is selected'
    );
    assert.equal(store.getState().chartSelectedKinds, null, 'Selecting nothing keeps chartSelectedKinds null so table shows all data');

    statsInst.selectedCurrencyKey = 'sym:$';
    statsInst.render();
    assert.equal(statsInst.excludedChartKinds.size, 0, 'Switching currency clears stale excluded categories cleanly');
    assert.equal(store.getState().chartSelectedKinds, null, 'Switching currency resets active chart-to-table filter');
    assert.ok(statsInst.innerHTML.includes('data-kind="Travel"') && !statsInst.innerHTML.includes('data-kind="Food"'), 'Switching currency tab updates daily chart to selected currency');

    // Pure filterItemsByKinds / filterItemsByDate / filterItemsByChartSelection unit assertions + Stats-to-Table reactive filtering verification
    assert.equal(filterItemsByKinds(statsInst.items, null).length, 4, 'filterItemsByKinds returns all items when selection is null');
    assert.deepEqual(
      filterItemsByKinds(statsInst.items, ['Food', 'Shopping']).map((i) => i.id),
      ['st2b', 'st1'],
      'filterItemsByKinds filters items by selected category list'
    );
    assert.deepEqual(filterItemsByKinds(statsInst.items, []), [], 'filterItemsByKinds returns empty list when selection array is empty');
    assert.deepEqual(
      filterItemsByKinds([{ id: 'u1', kind: ' ' }, { id: 'u2', kind: 'Food' }], ['미지정']).map((i) => i.id),
      ['u1'],
      'filterItemsByKinds normalizes blank kind to 미지정'
    );
    assert.equal(filterItemsByDate(statsInst.items, null).length, 4, 'filterItemsByDate returns all items when date is null');
    assert.deepEqual(
      filterItemsByDate(statsInst.items, '2026-11-05').map((i) => i.id),
      ['st2', 'st2b', 'st1'],
      'filterItemsByDate filters items by exact date bar selection'
    );
    assert.deepEqual(
      filterItemsByDate([{ id: 'ts1', date: '2026-11-05 14:22:00' }, { id: 'ts2', date: '2026-11-06' }], '2026-11-05').map((i) => i.id),
      ['ts1'],
      'filterItemsByDate normalizes timestamped item dates cleanly'
    );
    assert.deepEqual(
      filterItemsByChartSelection(statsInst.items, ['Food', 'Shopping'], '2026-11-05').map((i) => i.id),
      ['st2b', 'st1'],
      'filterItemsByChartSelection combines category and date selections'
    );

    const listSyncInst = new ExpenseList();
    listSyncInst._mobileMql = { matches: false };
    const syncDesktopTbody = { innerHTML: '' };
    const syncMobileCards = { innerHTML: '' };
    const syncEmptyState = { style: { display: '' }, innerHTML: '' };
    const syncSentinel = { style: { display: '' }, innerHTML: '' };
    listSyncInst.querySelector = (sel) => {
      if (sel === '#desktop-tbody') return syncDesktopTbody;
      if (sel === '#mobile-cards') return syncMobileCards;
      if (sel === '#empty-state') return syncEmptyState;
      if (sel === '#scroll-sentinel') return syncSentinel;
      return null;
    };
    listSyncInst.items = [...statsInst.items];
    const unsubChartSync = store.subscribe('chartSelectedKinds', (kinds) => {
      listSyncInst.chartSelectedKinds = Array.isArray(kinds) ? [...kinds] : null;
      listSyncInst.render();
    });
    const unsubChartDateSync = store.subscribe('chartSelectedDate', (date) => {
      listSyncInst.chartSelectedDate = date || null;
      listSyncInst.render();
    });

    store.setStatsOpen(true);
    statsInst.selectedCurrencyKey = null;
    statsInst.selectedChartDate = null;
    statsInst.excludedChartKinds.clear();
    statsInst.render();
    assert.equal(store.getState().chartSelectedKinds, null, 'All graph categories ON keeps store chartSelectedKinds null');
    assert.equal(store.getState().chartSelectedDate, null, 'No date selected keeps store chartSelectedDate null');
    assert.ok(
      syncDesktopTbody.innerHTML.includes('data-id="st1"') &&
      syncDesktopTbody.innerHTML.includes('data-id="st2"') &&
      syncDesktopTbody.innerHTML.includes('data-id="st2b"') &&
      syncDesktopTbody.innerHTML.includes('data-id="st3"'),
      'Data table shows all rows when all chart categories and dates are unfiltered'
    );

    statsInst.excludedChartKinds.add('Transport');
    statsInst.render();
    assert.deepEqual(store.getState().chartSelectedKinds, ['Food', 'Shopping'], 'Toggling off Transport syncs active kinds to store');
    assert.ok(
      syncDesktopTbody.innerHTML.includes('data-id="st1"') &&
      syncDesktopTbody.innerHTML.includes('data-id="st2b"') &&
      !syncDesktopTbody.innerHTML.includes('data-id="st2"') &&
      !syncDesktopTbody.innerHTML.includes('data-id="st3"'),
      'Data table filters rows to match multi-selected chart categories'
    );

    // Date bar selection in chart filters item list in lockstep with category selection
    statsInst.excludedChartKinds.clear();
    statsInst.selectedChartDate = '2026-11-05';
    statsInst.render();
    assert.equal(store.getState().chartSelectedDate, '2026-11-05', 'Selecting a chart date bar syncs chartSelectedDate to store');
    assert.ok(statsInst.innerHTML.includes('id="btn-clear-chart-date"'), 'Selected date detail card provides a quick date filter clear button');
    assert.ok(
      syncDesktopTbody.innerHTML.includes('data-id="st1"') &&
      syncDesktopTbody.innerHTML.includes('data-id="st2"') &&
      syncDesktopTbody.innerHTML.includes('data-id="st2b"') &&
      !syncDesktopTbody.innerHTML.includes('data-id="st3"'),
      'Data table filters rows to match selected chart date'
    );

    // Combined chart category + date filter
    statsInst.excludedChartKinds.add('Transport');
    statsInst.render();
    assert.ok(
      syncDesktopTbody.innerHTML.includes('data-id="st1"') &&
      syncDesktopTbody.innerHTML.includes('data-id="st2b"') &&
      !syncDesktopTbody.innerHTML.includes('data-id="st2"') &&
      !syncDesktopTbody.innerHTML.includes('data-id="st3"'),
      'Data table applies both chart category and date selections together'
    );

    // Selecting a date with no active spending automatically clears chartSelectedDate
    statsInst.selectedChartDate = '2026-11-29';
    statsInst.render();
    assert.equal(statsInst.selectedChartDate, null, 'Empty chart date selection clears automatically');
    assert.equal(store.getState().chartSelectedDate, null, 'Cleared chart date syncs null back to store');

    assert.equal(statsInst.toggleSoloChartKind('Food'), true, 'Holding Food isolates Food in chart and table');
    assert.deepEqual(store.getState().chartSelectedKinds, ['Food'], 'Soloing ON option updates store chartSelectedKinds');
    assert.ok(
      syncDesktopTbody.innerHTML.includes('data-id="st1"') &&
      !syncDesktopTbody.innerHTML.includes('data-id="st2"') &&
      !syncDesktopTbody.innerHTML.includes('data-id="st2b"'),
      'Data table renders only soloed category rows'
    );

    assert.equal(statsInst.toggleSoloChartKind('Transport'), true, 'Holding OFF option clears chart filter across chart and table');
    assert.equal(store.getState().chartSelectedKinds, null, 'Holding OFF option clears store chartSelectedKinds');
    assert.ok(
      syncDesktopTbody.innerHTML.includes('data-id="st1"') &&
      syncDesktopTbody.innerHTML.includes('data-id="st2"') &&
      syncDesktopTbody.innerHTML.includes('data-id="st2b"') &&
      syncDesktopTbody.innerHTML.includes('data-id="st3"'),
      'Data table restores all rows when chart filter clears'
    );

    statsInst.excludedChartKinds = new Set(['Food', 'Shopping', 'Transport']);
    statsInst.render();
    assert.equal(store.getState().chartSelectedKinds, null, 'Unchecking all chart categories shows all data instead of filtering to empty');
    assert.ok(
      syncDesktopTbody.innerHTML.includes('data-id="st1"') &&
      syncDesktopTbody.innerHTML.includes('data-id="st2"') &&
      syncDesktopTbody.innerHTML.includes('data-id="st2b"') &&
      syncDesktopTbody.innerHTML.includes('data-id="st3"'),
      'Data table shows all rows when zero chart categories are selected'
    );

    assert.equal(statsInst.toggleSoloChartKind('Food'), true, 'Holding OFF option when none selected turns all ON; isolate Food via excluded set first');
    statsInst.excludedChartKinds = new Set(['Shopping', 'Transport']);
    statsInst.selectedChartDate = '2026-11-05';
    statsInst.render();
    assert.deepEqual(store.getState().chartSelectedKinds, ['Food'], 'Subset filter active before closing stats window');
    assert.equal(store.getState().chartSelectedDate, '2026-11-05', 'Date filter active before closing stats window');
    store.setStatsOpen(false);
    assert.equal(store.getState().chartSelectedKinds, null, 'Closing stats/graph window automatically turns off chart category filtering');
    assert.equal(store.getState().chartSelectedDate, null, 'Closing stats/graph window automatically turns off chart date filtering');
    assert.ok(
      syncDesktopTbody.innerHTML.includes('data-id="st1"') &&
      syncDesktopTbody.innerHTML.includes('data-id="st2"') &&
      syncDesktopTbody.innerHTML.includes('data-id="st2b"') &&
      syncDesktopTbody.innerHTML.includes('data-id="st3"'),
      'Data table automatically restores all rows when graph window is closed'
    );

    unsubChartSync();
    unsubChartDateSync();
    store.setChartSelectedKinds(null);
    store.setChartSelectedDate(null);
    console.log('✓ ExpenseStats daily category & date stacked bar chart rendering, table sync, & filtering verified');

    // 31. Filtering Accuracy Verification (Space & Hyphen Categories, Comma OR, Escaping, Safari IME Guard)
    // 31.1 Pure unit assertions for buildFilterClauses
    assert.deepEqual(
      buildFilterClauses({ kind: '집 - 주거' }),
      ["kind = '집 - 주거'"],
      'buildFilterClauses keeps space-and-hyphen kind intact with exact matching'
    );
    assert.deepEqual(
      buildFilterClauses({ kind: '집 - 주거, 빵 - 케이크' }),
      ["(kind = '집 - 주거' || kind = '빵 - 케이크')"],
      'buildFilterClauses splits categorical filters on commas for explicit exact OR'
    );
    assert.deepEqual(
      buildFilterClauses({ kind: ' , , ' }),
      [],
      'buildFilterClauses ignores empty comma-only input'
    );
    assert.deepEqual(
      buildFilterClauses({ currency: 'Hong Kong' }),
      ["(currency = 'Hong Kong' || country = 'Hong Kong')"],
      'buildFilterClauses uses exact match for currency/country filter'
    );
    assert.deepEqual(
      buildFilterClauses({ method: '카드 - 현대' }),
      ["method = '카드 - 현대'"],
      'buildFilterClauses uses exact match for method filter'
    );
    assert.deepEqual(
      buildFilterClauses({ owner: 'Dad' }),
      ["owner = 'Dad'"],
      'buildFilterClauses uses exact match for owner filter'
    );
    assert.deepEqual(
      buildFilterClauses({ memo: '점심, 저녁 - 김밥' }),
      ["memo ~ '점심, 저녁 - 김밥'"],
      'buildFilterClauses preserves substring contains matching for memo filter'
    );
    assert.deepEqual(
      buildFilterClauses({ kind: "A\\B 'C'" }),
      ["kind = 'A\\\\B \\'C\\''"],
      'buildFilterClauses escapes backslashes and single quotes safely'
    );
    assert.deepEqual(
      buildFilterClauses({ query: '스타벅스 9.1' }),
      [
        "(memo ~ '스타벅스' || kind ~ '스타벅스' || method ~ '스타벅스' || owner ~ '스타벅스' || currency ~ '스타벅스' || country ~ '스타벅스' || date ~ '스타벅스')",
        "(memo ~ '9.1' || kind ~ '9.1' || method ~ '9.1' || owner ~ '9.1' || currency ~ '9.1' || country ~ '9.1' || date ~ '9.1' || price = 9.1)"
      ],
      'buildFilterClauses expands Spotlight free-text query across text fields and exact numeric price'
    );
    assert.deepEqual(
      buildFilterClauses({ query: '빵', searchMode: 'equivalent' }),
      [
        "(memo = '빵' || kind = '빵' || method = '빵' || owner = '빵' || currency = '빵' || country = '빵' || date = '빵')"
      ],
      'buildFilterClauses uses exact equality across search fields when searchMode is equivalent'
    );
    assert.deepEqual(
      buildFilterClauses({ kind: '빵', searchMode: 'similar' }),
      ["kind = '빵'"],
      'buildFilterClauses keeps categorical filtering as exact match even when searchMode is similar'
    );
    assert.deepEqual(
      buildFilterClauses({ query: '빵 - 빵', searchMode: 'equivalent' }),
      [
        "(memo = '빵 - 빵' || kind = '빵 - 빵' || method = '빵 - 빵' || owner = '빵 - 빵' || currency = '빵 - 빵' || country = '빵 - 빵' || date = '빵 - 빵')"
      ],
      'buildFilterClauses preserves spaces as a single exact phrase in equivalent mode'
    );
    assert.deepEqual(
      buildFilterClauses({ query: '빵 -', searchMode: 'equivalent' }),
      [
        "(memo = '빵 -' || kind = '빵 -' || method = '빵 -' || owner = '빵 -' || currency = '빵 -' || country = '빵 -' || date = '빵 -')"
      ],
      'buildFilterClauses treats trailing-hyphen spaced query as a single exact phrase in equivalent mode'
    );
    assert.deepEqual(
      buildFilterClauses({ query: '빵 - 빵, 집 - 주거', searchMode: 'equivalent' }),
      [
        "((memo = '빵 - 빵' || kind = '빵 - 빵' || method = '빵 - 빵' || owner = '빵 - 빵' || currency = '빵 - 빵' || country = '빵 - 빵' || date = '빵 - 빵') || (memo = '집 - 주거' || kind = '집 - 주거' || method = '집 - 주거' || owner = '집 - 주거' || currency = '집 - 주거' || country = '집 - 주거' || date = '집 - 주거'))"
      ],
      'buildFilterClauses still splits comma OR groups while preserving spaces per phrase in equivalent mode'
    );
    assert.deepEqual(
      buildFilterClauses({ query: '20261121, 20261122' }),
      [
        "((memo ~ '20261121' || kind ~ '20261121' || method ~ '20261121' || owner ~ '20261121' || currency ~ '20261121' || country ~ '20261121' || date ~ '20261121' || date ~ '2026-11-21' || price = 20261121) || (memo ~ '20261122' || kind ~ '20261122' || method ~ '20261122' || owner ~ '20261122' || currency ~ '20261122' || country ~ '20261122' || date ~ '20261122' || date ~ '2026-11-22' || price = 20261122))"
      ],
      'buildFilterClauses supports comma-separated single/multiple compact dates in Spotlight query'
    );
    assert.equal(
      normalizeDateRangeValue('20271101~20271131'),
      '2027-11-01 2027-11-31',
      'normalizeDateRangeValue still normalizes custom #search-date ranges to ISO bounds'
    );
    assert.deepEqual(
      buildFilterClauses({ date: '2026-11-28 2026-12-01' }),
      ["date >= '2026-11-28' && date < '2026-12-02'"],
      'buildFilterClauses uses exclusive next-day upper bound so end-date items with timestamps are included'
    );
    assert.equal(
      matchesSpotlightItem(
        { date: '2026-12-01', price: -5000, is_cancellation: true, is_cancellation_confirmed: false },
        { date: '2026-11-28 2026-12-01' }
      ),
      true,
      'matchesSpotlightItem includes unconfirmed cancellation on exact end date'
    );
    assert.equal(
      matchesSpotlightItem(
        { date: '2026-12-01 14:30:00', price: -5000, is_cancellation: true, is_cancellation_confirmed: false },
        { date: '2026-11-28 2026-12-01' }
      ),
      true,
      'matchesSpotlightItem includes timestamped unconfirmed cancellation on exact end date'
    );
    assert.deepEqual(
      buildFilterClauses({ price: '10,000~50,000' }),
      ['price >= 10000 && price <= 50000'],
      'buildFilterClauses builds bounded price range clause from tilde syntax'
    );
    assert.deepEqual(
      buildFilterClauses({ price: '0 0' }),
      ['price >= 0 && price <= 0'],
      'buildFilterClauses preserves zero upper bound instead of falling back to 999999999'
    );
    assert.equal(
      matchesSpotlightItem({ price: 25000 }, { price: '10,000~50,000' }),
      true,
      'matchesSpotlightItem matches item within price range'
    );
    assert.equal(
      matchesSpotlightItem({ price: 60000 }, { price: '10,000~50,000' }),
      false,
      'matchesSpotlightItem excludes item outside price range'
    );
    assert.deepEqual(
      parseSpotlightSyntax('분류:빵 소유자:"차차" >=5000 라멘'),
      { filters: { kind: '빵', owner: '차차', price: '5000' }, freeText: '라멘' },
      'parseSpotlightSyntax extracts prefix filters and price bounds while preserving freeText'
    );
    assert.deepEqual(
      parseSpotlightSyntax('20261121, 20261122'),
      { filters: {}, freeText: '20261121, 20261122' },
      'parseSpotlightSyntax keeps single or comma-separated dates in freeText for multi-date Spotlight matching'
    );
    assert.deepEqual(
      parseSpotlightSyntax('20271101~20271131'),
      { filters: {}, freeText: '20271101~20271131' },
      'parseSpotlightSyntax does not treat tilde (~) expressions in Spotlight as date ranges'
    );
    assert.equal(
      matchesSpotlightItem(
        { date: '2026-11-22', kind: '커피', method: '자동 결제', owner: '차차', currency: '유로', price: 4.5, memo: '라떼' },
        { query: '20261121, 20261122' }
      ),
      true,
      'matchesSpotlightItem matches comma-separated multiple compact dates'
    );
    assert.equal(
      matchesSpotlightItem(
        { date: '2026-11-23', kind: '커피', method: '자동 결제', owner: '차차', currency: '유로', price: 4.5, memo: '라떼' },
        { query: '20261121, 20261122' }
      ),
      false,
      'matchesSpotlightItem rejects items not matching single or comma-separated dates'
    );
    assert.equal(
      matchesSpotlightItem(
        { date: '2026-11-23', kind: '빵 - 케이크', method: '카드', owner: '차차', currency: 'KRW', price: 12000, memo: '생일' },
        { query: '빵', searchMode: 'similar' }
      ),
      true,
      'matchesSpotlightItem keyword search in similar mode matches substring in category'
    );
    assert.equal(
      matchesSpotlightItem(
        { date: '2026-11-23', kind: '빵 - 케이크', method: '카드', owner: '차차', currency: 'KRW', price: 12000, memo: '생일' },
        { query: '빵', searchMode: 'equivalent' }
      ),
      false,
      'matchesSpotlightItem keyword search in equivalent mode excludes non-exact category'
    );
    assert.equal(
      matchesSpotlightItem(
        { date: '2026-11-23', kind: '빵', method: '카드', owner: '차차', currency: 'KRW', price: 4500, memo: '소금빵' },
        { query: '빵', searchMode: 'equivalent' }
      ),
      true,
      'matchesSpotlightItem keyword search in equivalent mode matches exact category'
    );
    assert.equal(
      matchesSpotlightItem(
        { date: '2026-11-23', kind: '빵', method: '카드', owner: '차차', currency: 'KRW', price: 4500, memo: '소금빵' },
        { kind: '빵' }
      ),
      true,
      'matchesSpotlightItem exact category filter matches identical category'
    );
    assert.equal(
      matchesSpotlightItem(
        { date: '2026-11-23', kind: '빵 - 케이크', method: '카드', owner: '차차', currency: 'KRW', price: 12000, memo: '생일' },
        { kind: '빵' }
      ),
      false,
      'matchesSpotlightItem exact category filter excludes hyphenated subcategory'
    );
    assert.equal(
      matchesSpotlightItem(
        { date: '2026-11-23', kind: '빵 - 빵', method: '현금', owner: 'User', currency: 'KRW', price: 6000, memo: '단팥빵' },
        { query: '빵 - 빵', searchMode: 'equivalent' }
      ),
      true,
      'matchesSpotlightItem keyword search in equivalent mode matches spaced phrase literally'
    );
    assert.equal(
      matchesSpotlightItem(
        { date: '2026-11-23', kind: '빵 - 케이크', method: '카드', owner: '차차', currency: 'KRW', price: 12000, memo: '생일' },
        { query: '빵 - 빵', searchMode: 'equivalent' }
      ),
      false,
      'matchesSpotlightItem keyword search in equivalent mode excludes non-matching spaced phrase'
    );
    assert.equal(
      matchesSpotlightItem(
        { date: '2026-11-23', kind: '빵 - 빵', method: '현금', owner: 'User', currency: 'KRW', price: 6000, memo: '단팥빵' },
        { query: '빵 -', searchMode: 'similar' }
      ),
      true,
      'matchesSpotlightItem keyword search in similar mode matches spaced tokens across phrase'
    );
    assert.equal(
      matchesSpotlightItem(
        { date: '2026-11-23', kind: '빵 - 빵', method: '현금', owner: 'User', currency: 'KRW', price: 6000, memo: '단팥빵' },
        { query: '빵 -', searchMode: 'equivalent' }
      ),
      false,
      'matchesSpotlightItem keyword search in equivalent mode does not match when literal string differs'
    );
    console.log('✓ buildFilterClauses & Spotlight query helpers verified');

    // 31.2 Live PocketBase end-to-end filtering assertions
    const filterSeedItems = [
      { currency: 'KRW', date: '2026-11-13', kind: '집 - 주거', method: '카드 - 현대', owner: 'Family', price: 500000, memo: '월세 - 11월' },
      { currency: 'KRW', date: '2026-11-13', kind: '빵', method: '카드 - 신한', owner: 'Mom', price: 4500, memo: '소금빵' },
      { currency: 'KRW', date: '2026-11-13', kind: '빵 - 케이크', method: '카드 - 신한', owner: 'Mom', price: 32000, memo: '생일 - 케이크' },
      { currency: 'KRW', date: '2026-11-13', kind: '빵 - 빵', method: '현금', owner: 'User', price: 6000, memo: '단팥빵' },
      { currency: 'KRW', date: '2026-11-13', kind: '집 - 관리비', method: '카드 - 현대', owner: 'Dad', price: 120000, memo: '관리비 - 11월' },
      { currency: 'KRW', date: '2026-11-13', kind: '주거 - 대출', method: '계좌 - 우리', owner: 'Family', price: 800000, memo: '이자 - 납부' }
    ];
    const createdFilterItems = [];
    for (const item of filterSeedItems) {
      createdFilterItems.push(await api.addItem(item));
    }

    try {
      const kindExactPhraseRes = await api.getItemsPage({ kind: '집 - 주거' }, 1, 100);
      assert.deepEqual(
        kindExactPhraseRes.items.map(i => i.kind),
        ['집 - 주거'],
        "Filtering kind='집 - 주거' returns only '집 - 주거' and excludes '빵 - 케이크', '집 - 관리비', and '주거 - 대출'"
      );

      const kindExactBreadRes = await api.getItemsPage({ kind: '빵' }, 1, 100);
      assert.deepEqual(
        kindExactBreadRes.items.map(i => i.kind),
        ['빵'],
        "Exact category filter kind='빵' returns only '빵' and excludes '빵 - 케이크' and '빵 - 빵'"
      );

      const queryContainsBreadRes = await api.getItemsPage({ query: '빵', searchMode: 'similar' }, 1, 100);
      assert.deepEqual(
        queryContainsBreadRes.items.map(i => i.kind).sort(),
        ['빵', '빵 - 빵', '빵 - 케이크'].sort(),
        "Keyword search query='빵' in similar mode returns '빵', '빵 - 빵', and '빵 - 케이크'"
      );

      const queryExactBreadRes = await api.getItemsPage({ query: '빵', searchMode: 'equivalent' }, 1, 100);
      assert.deepEqual(
        queryExactBreadRes.items.map(i => i.kind),
        ['빵'],
        "Keyword search query='빵' in equivalent mode returns only exact '빵'"
      );

      const querySimilarSpacedBreadRes = await api.getItemsPage({ query: '빵 - 빵', searchMode: 'similar' }, 1, 100);
      assert.deepEqual(
        querySimilarSpacedBreadRes.items.map(i => i.kind),
        ['빵 - 빵'],
        "Keyword search query='빵 - 빵' in similar mode returns '빵 - 빵'"
      );

      const queryExactSpacedBreadRes = await api.getItemsPage({ query: '빵 - 빵', searchMode: 'equivalent' }, 1, 100);
      assert.deepEqual(
        queryExactSpacedBreadRes.items.map(i => i.kind),
        ['빵 - 빵'],
        "Keyword search query='빵 - 빵' in equivalent mode returns exact '빵 - 빵'"
      );

      const querySimilarPartialHyphenRes = await api.getItemsPage({ query: '빵 -', searchMode: 'similar' }, 1, 100);
      assert.deepEqual(
        querySimilarPartialHyphenRes.items.map(i => i.kind).sort(),
        ['빵 - 빵', '빵 - 케이크'].sort(),
        "Keyword search query='빵 -' in similar mode returns '빵 - 빵' and '빵 - 케이크'"
      );

      const queryExactPartialHyphenRes = await api.getItemsPage({ query: '빵 -', searchMode: 'equivalent' }, 1, 100);
      assert.deepEqual(
        queryExactPartialHyphenRes.items.map(i => i.kind),
        [],
        "Keyword search query='빵 -' in equivalent mode returns nothing when no item literally equals '빵 -'"
      );

      const kindPartialRes = await api.getItemsPage({ kind: '집' }, 1, 100);
      assert.deepEqual(
        kindPartialRes.items.map(i => i.kind),
        [],
        "Exact category filter kind='집' does not return '집 - 주거' or '집 - 관리비'"
      );

      const queryPartialRes = await api.getItemsPage({ query: '집' }, 1, 100);
      assert.deepEqual(
        queryPartialRes.items.map(i => i.kind).sort(),
        ['집 - 관리비', '집 - 주거'].sort(),
        "Keyword search query='집' matches all '집 - ...' categories"
      );

      const kindCommaOrRes = await api.getItemsPage({ kind: '집 - 주거, 빵 - 케이크' }, 1, 100);
      assert.deepEqual(
        kindCommaOrRes.items.map(i => i.kind).sort(),
        ['빵 - 케이크', '집 - 주거'].sort(),
        "Comma-separated OR kind='집 - 주거, 빵 - 케이크' returns both without '집 - 관리비' or '주거 - 대출'"
      );

      const methodPhraseRes = await api.getItemsPage({ method: '카드 - 신한' }, 1, 100);
      assert.deepEqual(
        methodPhraseRes.items.map(i => i.kind),
        ['빵 - 케이크'],
        "Filtering method='카드 - 신한' excludes '카드 - 현대' and '계좌 - 우리'"
      );

      const memoPhraseRes = await api.getItemsPage({ memo: '월세 - 11월' }, 1, 100);
      assert.deepEqual(
        memoPhraseRes.items.map(i => i.kind),
        ['집 - 주거'],
        "Filtering memo='월세 - 11월' excludes '관리비 - 11월' and other hyphenated memos"
      );

      // 31.3 Verify Safari IME composition guard on keydown Enter handlers
      assert.ok(
        searchCompText.includes('e.isComposing || e.keyCode === 229'),
        'expense-search.js guards Enter keydown during active IME composition'
      );
      assert.ok(
        appCompSource.includes('e.isComposing || e.keyCode === 229'),
        'expense-app.js guards global keydown shortcuts during active IME composition'
      );
      console.log('✓ End-to-end category/method/memo filtering accuracy & Safari IME guard verified');
    } finally {
      for (const created of createdFilterItems) {
        await api.deleteItem(created.id);
      }
    }

    // 32. Click-to-Copy Price Utilities & UI Wiring Verification
    assert.equal(formatCopyablePrice(15000), '15000', 'Strips thousands separator from integer');
    assert.equal(formatCopyablePrice(1234567), '1234567', 'Strips thousands separators from large integer');
    assert.equal(formatCopyablePrice(12.5), '12.5', 'Preserves decimal digits');
    assert.equal(formatCopyablePrice(1234.56), '1234.56', 'Strips commas while preserving decimals');
    assert.equal(formatCopyablePrice(30.300000000000004), '30.3', 'Normalizes floating-point noise');
    assert.equal(formatCopyablePrice(0), '0', 'Formats zero cleanly');
    assert.equal(formatCopyablePrice(-0), '0', 'Normalizes negative zero to 0');
    assert.equal(formatCopyablePrice(-4500), '-4500', 'Preserves negative sign without commas');
    assert.equal(formatCopyablePrice('₩15,000'), '15000', 'Strips currency symbol and commas from string');
    assert.equal(formatCopyablePrice('$1,234.56'), '1234.56', 'Strips dollar sign and commas from string');
    assert.equal(formatCopyablePrice('15,000'), '15000', 'Strips commas from numeric string');
    assert.equal(formatCopyablePrice(null), '0', 'Null falls back to 0');
    assert.equal(formatCopyablePrice(undefined), '0', 'Undefined falls back to 0');

    // Non-DOM Node runtime safely returns false without throwing
    assert.equal(await copyTextToClipboard('15000'), false, 'copyTextToClipboard returns false when DOM/Clipboard API are absent');

    // Verify execCommand fallback path via scoped document mock (never mutating globalThis.navigator)
    const prevDocument = globalThis.document;
    let appendedEl = null;
    let removedEl = null;
    let execCommandCalledWith = null;
    let copiedTextareaValue = null;
    try {
      globalThis.document = {
        createElement(tag) {
          assert.equal(tag, 'textarea');
          return {
            value: '',
            style: {},
            setAttribute() {},
            focus() {},
            select() {},
            setSelectionRange() {},
            blur() {}
          };
        },
        body: {
          appendChild(el) {
            appendedEl = el;
          },
          removeChild(el) {
            removedEl = el;
          }
        },
        execCommand(cmd) {
          execCommandCalledWith = cmd;
          copiedTextareaValue = appendedEl?.value;
          return true;
        }
      };

      const fallbackOk = await copyTextToClipboard('15000');
      assert.equal(fallbackOk, true, 'copyTextToClipboard succeeds via execCommand fallback');
      assert.equal(execCommandCalledWith, 'copy', 'Invoked document.execCommand("copy")');
      assert.equal(copiedTextareaValue, '15000', 'Textarea received exact plain numeric text');
      assert.ok(appendedEl && appendedEl === removedEl, 'Temporary textarea was cleaned up after copy');
    } finally {
      if (prevDocument === undefined) {
        delete globalThis.document;
      } else {
        globalThis.document = prevDocument;
      }
    }

    assert.ok(listCompText.includes('data-action="copy-price"'), 'expense-list.js adds copy-price action');
    assert.ok(listCompText.includes('btn-copy-price'), 'expense-list.js uses btn-copy-price button');
    assert.ok(listCompText.includes('data-copy-value'), 'expense-list.js sets data-copy-value attribute');
    assert.ok(listCompText.includes('formatCopyablePrice'), 'expense-list.js uses formatCopyablePrice');
    assert.ok(listCompText.includes('copyTextToClipboard'), 'expense-list.js uses copyTextToClipboard');
    assert.ok(listCompText.includes('price-copied'), 'expense-list.js dispatches price-copied event');
    assert.ok(listCompText.includes("renderCopyPriceButton(item, curr, 'card-price')"), 'expense-list.js renders copy button for mobile card price');
    assert.ok(appCompSource.includes("addEventListener('price-copied'"), 'expense-app.js listens for price-copied');
    assert.ok(appCompSource.includes('`✓ ${e.detail.value}`'), 'expense-app.js shows checkmark copied toast feedback');
    assert.ok(!appCompSource.includes('복사됨'), 'expense-app.js omits 복사됨 text from copied toast');
    console.log('✓ Click-to-copy price formatting, clipboard fallback, and UI wiring verified');

    // 33. Issue 12: Gemini AI Settings, Receipt Image & Text Analysis, and DB Persistence
    const rawSettingsRes = await fetch(`${baseUrl}/api/collections/ai_settings/records`);
    assert.equal(rawSettingsRes.status, 403, 'Raw ai_settings collection endpoint is blocked for non-superusers');

    const initAiSettings = await api.getAiSettings();
    assert.equal(initAiSettings.hasApiKey, false, 'Initial Gemini API key is empty');
    assert.equal(initAiSettings.model, 'gemini-3.5-flash-lite', 'Default Gemini model is gemini-3.5-flash-lite');
    assert.equal(initAiSettings.defaultModel, 'gemini-3.5-flash-lite', 'defaultModel is gemini-3.5-flash-lite');
    assert.ok(initAiSettings.availableModels.some(m => m.id === 'gemini-3.5-flash-lite'), 'Model list includes gemini-3.5-flash-lite');
    assert.ok(initAiSettings.availableModels.some(m => m.id === 'gemini-3.8-flash'), 'Model list includes gemini-3.8-flash');
    assert.ok(!initAiSettings.availableModels.some(m => m.id.startsWith('gemini-4')), 'Model list excludes Gemini 4 models');
    assert.ok(initAiSettings.prompt && initAiSettings.defaultPrompt, 'Default prompt is populated');
    assert.ok(
      !initAiSettings.prompt.includes('아래 등록된 소유자 옵션 중 문맥상 적절한 값') &&
      !initAiSettings.prompt.includes('가맹점명 및 핵심 구매 품목 요약 (간결하게)') &&
      !initAiSettings.prompt.includes('아래 등록된 결제수단 옵션 중 가장 적절한 값'),
      'Default AI prompt excludes method, owner, and memo lines'
    );

    // Analyze without API key returns 400 API_KEY_MISSING
    const missingKeyForm = new FormData();
    missingKeyForm.append('inputType', 'text');
    missingKeyForm.append('text', '스타벅스 5500원');
    const missingKeyRes = await fetch(`${baseUrl}/api/ai/analyze`, { method: 'POST', body: missingKeyForm });
    assert.equal(missingKeyRes.status, 400, 'Analyze fails with 400 when API key is missing');
    const missingKeyJson = await missingKeyRes.json();
    assert.equal(missingKeyJson.code, 'API_KEY_MISSING', 'Missing key returns API_KEY_MISSING code');

    const testMissingKeyRes = await fetch(`${baseUrl}/api/ai/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'gemini-3.5-flash-lite' })
    });
    assert.equal(testMissingKeyRes.status, 400, 'AI connection test fails with 400 when API key is missing');
    const testMissingKeyJson = await testMissingKeyRes.json();
    assert.equal(testMissingKeyJson.code, 'API_KEY_MISSING', 'Connection test returns API_KEY_MISSING when key absent');

    // Save API key + model + prompt, verify masking and partial-update preservation
    const savedAiSettings = await api.saveAiSettings({
      apiKey: 'AIzaTestSecretKey9876',
      model: 'gemini-3.5-flash-lite',
      prompt: 'custom prompt'
    });
    assert.equal(savedAiSettings.hasApiKey, true, 'API key saved');
    assert.ok(savedAiSettings.apiKeyMasked.startsWith('AIza') && savedAiSettings.apiKeyMasked.endsWith('9876'), 'API key is masked');
    assert.ok(!JSON.stringify(savedAiSettings).includes('AIzaTestSecretKey9876'), 'Raw API key is never returned');

    const preservedKeySettings = await api.saveAiSettings({ model: 'gemini-3.8-flash' });
    assert.equal(preservedKeySettings.hasApiKey, true, 'Partial settings update preserves existing API key');
    assert.equal(preservedKeySettings.model, 'gemini-3.8-flash', 'Model updated to gemini-3.8-flash');

    // Manual/custom unlisted model entry (e.g. gemini-4-hydrogen) is still accepted
    const customModelSettings = await api.saveAiSettings({ model: 'gemini-4-hydrogen' });
    assert.equal(customModelSettings.model, 'gemini-4-hydrogen', 'Manually entered unlisted model is accepted');
    const restoredListedSettings = await api.saveAiSettings({ model: 'gemini-3.8-flash' });
    assert.equal(restoredListedSettings.model, 'gemini-3.8-flash');

    // AI server connection test succeeds with saved API key and selected model
    const testConnRes = await api.testAiConnection({ model: 'gemini-3.8-flash' });
    assert.equal(testConnRes.success, true, 'AI connection test returns success: true');
    assert.equal(testConnRes.model, 'gemini-3.8-flash', 'AI connection test targets requested model');
    assert.ok(Number.isFinite(testConnRes.latencyMs), 'AI connection test reports latencyMs');

    // Analyze uploaded receipt PNG image (server reads bytes & encodes base64 without storing files)
    const pngBytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64'
    );
    const imgForm = new FormData();
    imgForm.append('inputType', 'image');
    imgForm.append('file', new Blob([pngBytes], { type: 'image/png' }), 'receipt.png');
    const imgAnalyzeRes = await fetch(`${baseUrl}/api/ai/analyze`, { method: 'POST', body: imgForm });
    assert.equal(imgAnalyzeRes.status, 200, 'Image analysis returned 200');
    const imgResult = await imgAnalyzeRes.json();

    assert.equal(lastGeminiRequest.headers['x-goog-api-key'], 'AIzaTestSecretKey9876', 'Sent stored API key to Gemini');
    assert.ok(lastGeminiRequest.url.includes('/v1beta/models/gemini-3.8-flash:generateContent'), 'Targeted configured Gemini model');
    assert.ok(lastGeminiRequest.body.contents[0].parts.some(p => p.inline_data?.mime_type === 'image/png'), 'Sent inline_data image part');
    assert.equal(imgResult.extracted.date, '2026-11-18');
    assert.equal(imgResult.extracted.currency, 'Korea');
    assert.equal(imgResult.extracted.kind, 'Food');
    assert.equal(imgResult.extracted.method, 'Card');
    assert.equal(imgResult.extracted.owner, 'Dad');
    assert.equal(imgResult.extracted.price, 24500);
    assert.equal(imgResult.extracted.memo, '스타벅스 영수증');
    assert.equal(imgResult.extracted.installment_months, 1);
    assert.equal(imgResult.aiInputId, undefined, 'Image analysis does not persist aiInputId');
    assert.equal(imgResult.fileUrl, undefined, 'Image analysis does not return stored fileUrl');

    const droppedAiInputsRes = await fetch(`${baseUrl}/api/collections/ai_inputs/records`);
    assert.equal(droppedAiInputsRes.status, 404, 'ai_inputs collection is dropped');

    // Analyze uploaded .txt file without persisting text content
    const txtForm = new FormData();
    txtForm.append('inputType', 'text');
    txtForm.append('file', new Blob(['[카드결제] 120,000원 3개월 할부'], { type: 'text/plain' }), 'statement.txt');
    const txtAnalyzeRes = await fetch(`${baseUrl}/api/ai/analyze`, { method: 'POST', body: txtForm });
    assert.equal(txtAnalyzeRes.status, 200, 'Text file analysis returned 200');
    const txtResult = await txtAnalyzeRes.json();
    assert.equal(txtResult.extracted.installment_months, 3);
    assert.equal(txtResult.extracted.price, 120000);
    assert.equal(txtResult.aiInputId, undefined, 'Text analysis does not persist aiInputId');
    assert.equal(txtResult.sourceText, undefined, 'Text analysis does not return persisted sourceText');

    // Final user approval -> create item & installment without storing ai_inputs references
    const approvedItem = await api.addItem({
      currency: imgResult.extracted.currency,
      date: imgResult.extracted.date,
      kind: imgResult.extracted.kind,
      method: imgResult.extracted.method,
      owner: imgResult.extracted.owner,
      price: imgResult.extracted.price,
      memo: imgResult.extracted.memo
    });
    assert.equal(approvedItem.ai_input, undefined, 'Created item has no ai_input field');

    const approvedInst = await api.addInstallment({
      currency: txtResult.extracted.currency,
      date: txtResult.extracted.date,
      kind: txtResult.extracted.kind,
      method: txtResult.extracted.method,
      owner: txtResult.extracted.owner,
      totalPrice: 120000,
      monthlyPrice: 40000,
      months: 3,
      memo: txtResult.extracted.memo
    });
    assert.equal(approvedInst.items.length, 3, 'Installment creation creates 3 items without ai_input storage');
    assert.ok(approvedInst.items.every(i => i.ai_input === undefined), 'Installment items have no ai_input field');

    await api.deleteItem(approvedItem.id);
    await api.deleteInstallment({ groupId: approvedInst.groupId, scope: 'all' });
    const clearedKeySettings = await api.saveAiSettings({ clearApiKey: true });
    assert.equal(clearedKeySettings.hasApiKey, false, 'clearApiKey clears stored Gemini API key');
    console.log('✓ Gemini AI settings, image/text analysis, and DB persistence verified');

    // 34. Issue 13: Unified Add Dialog Empty Defaults, Tab Switching & AI Result Prefill
    const { ExpenseAdd } = await import('../public/js/components/expense-add.js');
    const makeClassList = () => {
      const set = new Set();
      return {
        add: (...cls) => cls.forEach((c) => set.add(c)),
        remove: (...cls) => cls.forEach((c) => set.delete(c)),
        toggle: (c, force) => {
          if (force === undefined) {
            if (set.has(c)) { set.delete(c); return false; }
            set.add(c); return true;
          }
          if (force) { set.add(c); return true; }
          set.delete(c); return false;
        },
        contains: (c) => set.has(c)
      };
    };
    const makeSelectMock = () => {
      let html = '';
      const el = {
        id: '',
        value: '',
        options: [],
        style: {},
        classList: makeClassList(),
        focus() {},
        set innerHTML(v) {
          html = String(v || '');
          this.options = Array.from(html.matchAll(/value="([^"]*)"/g)).map((m) => ({ value: m[1] }));
        },
        get innerHTML() { return html; }
      };
      return el;
    };
    const makeElMock = () => ({
      value: '',
      textContent: '',
      innerHTML: '',
      placeholder: '',
      disabled: false,
      required: false,
      style: {},
      classList: makeClassList(),
      attrs: {},
      setAttribute(k, v) { this.attrs[k] = String(v); },
      removeAttribute(k) { delete this.attrs[k]; },
      focus() {},
      scrollIntoView() {}
    });

    const addInst = new ExpenseAdd();
    addInst.classList = makeClassList();
    const mockEls = {
      '#add-currency': Object.assign(makeSelectMock(), { id: 'add-currency' }),
      '#add-date': makeElMock(),
      '#add-kind': Object.assign(makeSelectMock(), { id: 'add-kind' }),
      '#add-method': Object.assign(makeSelectMock(), { id: 'add-method' }),
      '#add-owner': Object.assign(makeElMock(), { id: 'add-owner' }),
      '#add-price': makeElMock(),
      '#add-memo': makeElMock(),
      '#add-price-label': makeElMock(),
      '#add-price-currency-symbol': makeElMock(),
      '#add-price-eval-badge': makeElMock(),
      '#add-installment-months': makeElMock(),
      '#add-installment-first': makeElMock(),
      '#add-installment-monthly': makeElMock(),
      '#installment-panel': makeElMock(),
      '#installment-preview': makeElMock(),
      '#btn-toggle-installment': makeElMock(),
      '#btn-add': makeElMock(),
      '#add-pane-manual': makeElMock(),
      '#add-ai-section': makeElMock(),
      '#add-pane-image': makeElMock(),
      '#add-pane-text': makeElMock(),
      '#btn-ai-submit': makeElMock(),
      '#ai-image-input': makeElMock(),
      '#ai-image-prompt': makeElMock(),
      '#ai-image-preview': makeElMock(),
      '#ai-image-preview-thumb': makeElMock(),
      '#ai-text-file-input': makeElMock(),
      '#ai-text-prompt': makeElMock(),
      '#ai-text-file-pill': makeElMock(),
      '#ai-text-input': makeElMock(),
      '#ai-key-warning': makeElMock(),
      '#ai-analyze-progress': makeElMock(),
      '#ai-modal-status': makeElMock(),
      '#add-header-step1': makeElMock(),
      '#add-header-step2': makeElMock(),
      '#add-step2-form': makeElMock(),
      '#add-step2-summary': makeElMock(),
      '#btn-add-step2-back': makeElMock(),
      '#btn-add-step2-submit': makeElMock(),
      '#add-step1-footer': makeElMock(),
      '#add-form': makeElMock()
    };
    const mockTabs = ['manual', 'image', 'text'].map((t) => Object.assign(makeElMock(), { dataset: { addTab: t } }));
    const mockDateStepBtns = ['-1', '1'].map((step) => Object.assign(makeElMock(), { dataset: { dateStep: step } }));
    const mockOwnerStepBtns = ['-1', '1'].map((step) => Object.assign(makeElMock(), { dataset: { ownerStep: step } }));
    addInst.querySelector = (sel) => mockEls[sel] || null;
    addInst.querySelectorAll = (sel) => {
      if (sel === '[data-add-tab]') return mockTabs;
      if (sel === '.btn-date-step') return mockDateStepBtns;
      if (sel === '.btn-owner-step') return mockOwnerStepBtns;
      return [];
    };

    // Test previous/next day stepper helper
    mockEls['#add-date'].value = '';
    addInst.stepDate(-1);
    const nowLocal = new Date();
    const expectedYesterday = getTodayLocalDate(new Date(nowLocal.getFullYear(), nowLocal.getMonth(), nowLocal.getDate() - 1));
    assert.equal(mockEls['#add-date'].value, expectedYesterday, 'stepDate(-1) from empty sets yesterday');
    addInst.stepDate(1);
    assert.equal(mockEls['#add-date'].value, getTodayLocalDate(nowLocal), 'stepDate(1) advances from yesterday to today');
    mockEls['#add-date'].value = '2026-11-30';
    addInst.stepDate(1);
    assert.equal(mockEls['#add-date'].value, '2026-12-01', 'stepDate(1) rolls across month boundary cleanly');
    addInst.stepDate(-1);
    assert.equal(mockEls['#add-date'].value, '2026-11-30', 'stepDate(-1) steps back across month boundary cleanly');

    addInst.setOptions({
      currencies: ['Korea', 'USD'],
      kinds: ['Food', 'Shopping'],
      methods: ['Card', 'Cash'],
      owners: ['Dad', 'Mom']
    });
    assert.equal(mockEls['#add-currency'].options[0].value, '', 'Currency dropdown prepends empty option');
    assert.equal(mockEls['#add-currency'].value, '', 'Currency starts unselected');
    assert.ok(mockEls['#add-currency'].innerHTML.includes('₩ Korea') && mockEls['#add-currency'].innerHTML.includes('$ USD'), 'Currency options include symbol alongside name');
    mockEls['#add-currency'].value = 'USD';
    addInst.syncCurrencySymbol();
    assert.equal(mockEls['#add-price-currency-symbol'].textContent, '$', 'syncCurrencySymbol renders chosen currency symbol');
    assert.equal(mockEls['#add-price-currency-symbol'].style.display, 'inline-flex');

    // Test previous/next owner stepper helper cycling through owners
    mockEls['#add-owner'].value = '';
    addInst.stepOwner(1);
    assert.equal(mockEls['#add-owner'].value, 'Dad', 'stepOwner(1) from empty picks first owner');
    addInst.stepOwner(1);
    assert.equal(mockEls['#add-owner'].value, 'Mom', 'stepOwner(1) advances to next owner');
    addInst.stepOwner(1);
    assert.equal(mockEls['#add-owner'].value, 'Dad', 'stepOwner(1) wraps around forward');
    addInst.stepOwner(-1);
    assert.equal(mockEls['#add-owner'].value, 'Mom', 'stepOwner(-1) wraps around backward');
    mockEls['#add-owner'].value = '';

    // Simulate dirty values before opening
    mockEls['#add-currency'].value = 'USD';
    mockEls['#add-date'].value = '2026-10-01';
    mockEls['#add-price'].value = '50,000';
    mockEls['#add-memo'].value = 'stale';
    addInst.open(false);

    assert.equal(addInst.classList.contains('open'), true, 'ExpenseAdd.open adds open class');
    assert.equal(addInst.activeTab, 'manual', 'ExpenseAdd.open defaults to manual tab');
    assert.equal(mockEls['#add-currency'].value, 'Korea', 'open() defaults currency to first option');
    assert.equal(mockEls['#add-date'].value, getTodayLocalDate(), 'open() defaults date to today');
    assert.equal(mockEls['#add-kind'].value, 'Food', 'open() defaults kind to first option');
    assert.equal(mockEls['#add-method'].value, 'Card', 'open() defaults method to first option');
    assert.equal(mockEls['#add-owner'].value, 'Dad', 'open() defaults owner to first option');
    assert.equal(mockEls['#add-price'].value, '', 'open() resets price to empty');
    assert.equal(mockEls['#add-memo'].value, '', 'open() resets memo to empty');

    addInst.switchTab('image');
    assert.equal(addInst.activeTab, 'image', 'switchTab switches to image extraction tab');
    assert.equal(mockEls['#add-pane-manual'].style.display, 'none', 'manual pane hidden on image tab');
    assert.equal(mockEls['#add-ai-section'].style.display, 'flex', 'AI section shown on image tab');
    assert.equal(mockEls['#add-pane-image'].style.display, 'flex', 'image pane visible on image tab');
    assert.equal(mockEls['#add-step1-footer'].style.display, 'flex', 'shared Step 1 footer remains visible on image tab');
    assert.equal(mockEls['#btn-add'].style.display, 'none', 'manual submit button hidden on image tab');
    assert.equal(mockEls['#btn-ai-submit'].style.display, '', 'AI extract button shown on image tab');

    // Test tab-independent footer installment switch across AI and manual tabs
    addInst.switchTab('text');
    assert.equal(mockEls['#add-pane-text'].style.display, 'flex', 'text pane visible as flex column on text tab');
    assert.equal(mockEls['#add-step1-footer'].style.display, 'flex', 'shared Step 1 footer remains visible on text tab');
    addInst.setInstallmentMode(true);
    assert.equal(addInst.isInstallment, true, 'setInstallmentMode(true) turns installment ON');
    assert.equal(mockEls['#btn-toggle-installment'].classList.contains('active'), true, 'Shared footer installment switch turned ON');
    assert.equal(mockEls['#btn-add'].classList.contains('is-next-step'), true, 'Primary CTA gets next-step styling when installment is ON');
    assert.equal(mockEls['#btn-add'].textContent, '다음', 'Step 1 submit button updates to Next when installment is ON');

    // Manual ON state is preserved when AI detects only 1-month lump sum
    addInst.applyAiResult({
      inputType: 'text',
      filename: 'lunch.txt',
      extracted: {
        currency: 'Korea',
        date: '2026-11-21',
        kind: 'Food',
        method: 'Card',
        owner: 'Dad',
        price: 15000,
        memo: '점심',
        installment_months: 1
      }
    });
    assert.equal(addInst.activeTab, 'manual', 'applyAiResult switches back to manual tab');
    assert.equal(addInst.step, 1, 'applyAiResult stays on Step 1 after switching to manual tab');
    assert.equal(addInst.isInstallment, true, 'Shared footer installment ON state preserved when AI detects months < 2');
    assert.equal(mockEls['#btn-add'].style.display, '', 'manual submit button restored on manual tab');
    assert.equal(mockEls['#btn-ai-submit'].style.display, 'none', 'AI extract button hidden on manual tab');

    // Turn installment OFF, then let AI detection with months >= 2 auto-enable it
    addInst.setInstallmentMode(false);
    assert.equal(mockEls['#btn-add'].textContent, '추가', 'Step 1 submit button returns to Add when installment is OFF');
    assert.equal(mockEls['#btn-add'].classList.contains('is-next-step'), false, 'Primary CTA removes next-step styling when installment is OFF');
    assert.equal(mockEls['#btn-toggle-installment'].classList.contains('active'), false, 'Shared footer installment switch turned OFF');

    addInst.switchTab('image');
    addInst.applyAiResult({
      inputType: 'image',
      filename: 'receipt.jpg',
      extracted: {
        currency: 'Korea',
        date: '2026-11-21',
        kind: 'Shopping',
        method: 'Card',
        owner: 'Mom',
        price: 120000,
        memo: '가전 할부',
        installment_months: 3
      }
    });
    assert.equal(addInst.activeTab, 'manual', 'applyAiResult switches back to manual tab');
    assert.equal(addInst.step, 1, 'applyAiResult lands on Step 1 for review');
    assert.equal(mockEls['#add-currency'].value, 'Korea', 'AI prefill sets currency');
    assert.equal(mockEls['#add-date'].value, '2026-11-21', 'AI prefill sets date');
    assert.equal(mockEls['#add-kind'].value, 'Shopping', 'AI prefill sets kind');
    assert.equal(mockEls['#add-method'].value, 'Card', 'AI prefill sets method');
    assert.equal(mockEls['#add-owner'].value, 'Mom', 'AI prefill sets owner');
    assert.equal(mockEls['#add-price'].value, '120,000', 'AI prefill formats price');
    assert.equal(mockEls['#add-price-currency-symbol'].textContent, '₩', 'AI prefill updates visible currency symbol');
    assert.equal(mockEls['#add-price-currency-symbol'].style.display, 'inline-flex', 'Currency symbol badge shown when currency is set');
    assert.equal(mockEls['#add-memo'].value, '가전 할부', 'AI prefill sets memo');
    assert.equal(addInst.isInstallment, true, 'AI prefill enables installment mode when months >= 2');
    assert.equal(mockEls['#add-installment-months'].value, '3');
    assert.equal(mockEls['#ai-prefill-banner'], undefined, 'AI prefill banner is no longer present');
    assert.equal(addInst.isAiPrefilled, true, 'isAiPrefilled tracks AI-filled draft so manual defaults are not overwritten');

    // Submitting Step 1 with installment ON transitions to Step 2 and computes schedule
    addInst.submitItem();
    assert.equal(addInst.step, 2, 'submitItem advances to Step 2 when installment is ON');
    assert.equal(mockEls['#add-header-step1'].style.display, 'none', 'Step 1 header hidden in Step 2');
    assert.equal(mockEls['#add-step1-footer'].style.display, 'none', 'Step 1 shared footer hidden in Step 2');
    assert.equal(mockEls['#add-header-step2'].style.display, 'flex', 'Step 2 header shown in Step 2');
    assert.equal(mockEls['#add-step2-form'].style.display, 'flex', 'Step 2 installment form shown');
    assert.equal(mockEls['#add-installment-first'].value, '40,000');
    assert.equal(mockEls['#add-installment-monthly'].value, '40,000');

    // Back button / goToStep(1) returns cleanly to Step 1
    addInst.goToStep(1);
    assert.equal(addInst.step, 1, 'goToStep(1) returns cleanly to Step 1');
    assert.equal(mockEls['#add-step1-footer'].style.display, 'flex', 'Step 1 shared footer restored when returning to Step 1');
    assert.equal(mockEls['#add-step2-form'].style.display, 'none', 'Step 2 form hidden when back on Step 1');

    // Submitting Step 1 with installment OFF dispatches add-item directly
    const dispatched = [];
    addInst.dispatchEvent = (evt) => dispatched.push(evt);
    addInst.setInstallmentMode(false);
    addInst.submitItem();
    assert.equal(dispatched.some((e) => e.type === 'add-item'), true, 'submitItem dispatches add-item directly when installment is OFF');

    addInst.close(false);
    assert.equal(addInst.classList.contains('open'), false, 'ExpenseAdd.close removes open class');

    // Verify latest manual input data memory preserves manual defaults on reopen (and AI input does not overwrite)
    addInst.open(false);
    assert.equal(mockEls['#add-currency'].value, 'Korea', 'AI-linked submission did not overwrite latest manual memory (falls back to first currency)');

    mockEls['#add-currency'].value = 'USD';
    mockEls['#add-date'].value = '2026-11-19';
    mockEls['#add-kind'].value = 'Shopping';
    mockEls['#add-method'].value = 'Cash';
    mockEls['#add-owner'].value = 'Mom';
    mockEls['#add-price'].value = '19.50';
    mockEls['#add-memo'].value = 'Morning Coffee';
    addInst.setInstallmentMode(false);
    addInst.submitItem();

    addInst.close(false);
    addInst.open(false);
    assert.equal(mockEls['#add-currency'].value, 'USD', 'Reopen restores latest manual currency default');
    assert.equal(mockEls['#add-date'].value, '2026-11-19', 'Reopen restores latest manual date default within 1 hour');
    assert.equal(mockEls['#add-kind'].value, 'Shopping', 'Reopen restores latest manual kind within 1 hour');
    assert.equal(mockEls['#add-method'].value, 'Cash', 'Reopen restores latest manual method default within 1 hour');
    assert.equal(mockEls['#add-owner'].value, 'Mom', 'Reopen restores latest manual owner default');
    assert.equal(mockEls['#add-price'].value, '', 'Reopen leaves price empty');
    assert.equal(mockEls['#add-memo'].value, '', 'Reopen leaves memo empty');
    assert.equal(mockEls['#add-price-currency-symbol'].textContent, '$', 'Reopen restores currency symbol badge from default currency');
    assert.equal(mockEls['#add-price-eval-badge'].style.display, 'none', 'Price eval badge stays hidden when price starts empty');

    // Verify 1-hour expiration resets defaults after 60 minutes (date falls back to today, options fall back to first)
    const baseSavedAt = addInst._latestManualInput?.savedAt;
    assert.ok(Number.isFinite(baseSavedAt) && baseSavedAt > 0, 'Saved manual memory includes valid savedAt timestamp');
    assert.equal(addInst.applyLatestManualInput(baseSavedAt + 59 * 60 * 1000), true, 'Memory remains active at 59 minutes');
    assert.equal(addInst.loadLatestManualInput(baseSavedAt + 60 * 60 * 1000), null, 'Memory expires cleanly at 1 hour');
    addInst.open(false);
    assert.equal(mockEls['#add-currency'].value, 'Korea', 'Currency resets to first option after 1-hour expiry');
    assert.equal(mockEls['#add-date'].value, getTodayLocalDate(), 'Date resets to today after 1-hour expiry');
    assert.equal(mockEls['#add-kind'].value, 'Food', 'Kind defaults to first option after 1-hour expiry');
    assert.equal(mockEls['#add-method'].value, 'Card', 'Method resets to first option after 1-hour expiry');
    assert.equal(mockEls['#add-owner'].value, 'Dad', 'Owner resets to first option after 1-hour expiry');

    // Verify store.setOptions sorts by sort_order and updates ExpenseAdd defaults
    const { store: testStore } = await import('../public/js/store.js');
    testStore.setOptions([
      { id: 'k2', category: 'Kind', option: 'Shopping', sort_order: 1 },
      { id: 'k1', category: 'Kind', option: 'Food', sort_order: 2 },
      { id: 'm2', category: 'Method', option: 'Cash', sort_order: 1 },
      { id: 'm1', category: 'Method', option: 'Card', sort_order: 2 },
      { id: 'o2', category: 'Owner', option: 'Mom', sort_order: 1 },
      { id: 'o1', category: 'Owner', option: 'Dad', sort_order: 2 },
      { id: 'c1', category: 'Currency', option: 'Korea', sort_order: 1 }
    ]);
    const reorderedGrouped = testStore.getState().groupedOptions;
    assert.deepEqual(reorderedGrouped.kinds, ['Shopping', 'Food'], 'store.setOptions sorts kinds by sort_order');
    assert.deepEqual(reorderedGrouped.methods, ['Cash', 'Card'], 'store.setOptions sorts methods by sort_order');
    assert.deepEqual(reorderedGrouped.owners, ['Mom', 'Dad'], 'store.setOptions sorts owners by sort_order');
    addInst.setOptions(reorderedGrouped);
    addInst.open(false);
    assert.equal(mockEls['#add-kind'].value, 'Shopping', 'Reordered first kind becomes default');
    assert.equal(mockEls['#add-method'].value, 'Cash', 'Reordered first method becomes default');
    assert.equal(mockEls['#add-owner'].value, 'Mom', 'Reordered first owner becomes default');

    addInst.close(false);

    // 35. Issue 14 & Issue 17: Detail View ExpenseModal, Edit Confirmation & Unified Cards/Sentinel
    const { ExpenseModal } = await import('../public/js/components/expense-modal.js');
    const modalInst = new ExpenseModal();
    modalInst.classList = makeClassList();
    const modalMockEls = {
      '#modal-currency': Object.assign(makeSelectMock(), { id: 'modal-currency' }),
      '#modal-date': makeElMock(),
      '#modal-kind': Object.assign(makeSelectMock(), { id: 'modal-kind' }),
      '#modal-method': Object.assign(makeSelectMock(), { id: 'modal-method' }),
      '#modal-owner': Object.assign(makeElMock(), { id: 'modal-owner' }),
      '#modal-price': makeElMock(),
      '#modal-memo': makeElMock(),
      '#modal-price-label': makeElMock(),
      '#modal-price-currency-symbol': makeElMock(),
      '#modal-price-eval-badge': makeElMock(),
      '#modal-installment-banner': makeElMock(),
      '#modal-installment-convert': makeElMock(),
      '#modal-btn-toggle-installment': makeElMock(),
      '#modal-btn-save': makeElMock(),
      '#modal-edit-confirm': makeElMock(),
      '#modal-confirm-title': makeElMock(),
      '#modal-confirm-desc': makeElMock(),
      '#modal-confirm-summary': makeElMock(),
      '#modal-btn-confirm-submit': makeElMock(),
      '#modal-installment-months': makeElMock(),
      '#modal-installment-first': makeElMock(),
      '#modal-installment-monthly': makeElMock(),
      '#modal-installment-preview': makeElMock(),
      '#modal-header-step1': makeElMock(),
      '#modal-header-step2': makeElMock(),
      '#modal-pane-manual': makeElMock(),
      '#modal-step1-footer': makeElMock(),
      '#modal-step2-form': makeElMock(),
      '#modal-step2-summary': makeElMock(),
      '#modal-btn-step2-back': makeElMock(),
      '#modal-btn-step2-submit': makeElMock(),
      '#edit-item-form': makeElMock()
    };
    modalInst.querySelector = (sel) => modalMockEls[sel] || null;
    modalInst.querySelectorAll = (sel) => {
      if (sel === '.btn-date-step') return mockDateStepBtns;
      if (sel === '.btn-owner-step') return mockOwnerStepBtns;
      return [];
    };

    const modalSharedOpts = {
      currencies: ['Korea', 'USD'],
      kinds: ['Food', 'Shopping'],
      methods: ['Card', 'Cash'],
      owners: ['Dad', 'Mom']
    };
    modalInst.open({
      id: 'item_edit_1',
      currency: 'USD',
      date: '2026-11-20',
      kind: 'Food',
      method: 'Card',
      owner: 'Dad',
      price: 25.5,
      memo: 'Lunch'
    }, modalSharedOpts);

    assert.equal(modalInst.classList.contains('open'), true, 'ExpenseModal.open adds open class');
    assert.equal(modalMockEls['#modal-currency'].value, 'USD', 'Detail modal sets currency');
    assert.equal(modalMockEls['#modal-price-currency-symbol'].textContent, '$', 'Detail modal updates currency symbol badge');
    assert.equal(modalMockEls['#modal-owner'].value, 'Dad', 'Detail modal sets owner value');
    assert.equal(modalMockEls['#modal-price'].value, '25.5', 'Detail modal sets formatted price');
    assert.equal(modalMockEls['#modal-btn-save'].textContent, '수정', 'Detail modal shows 수정 CTA by default');
    assert.equal(modalMockEls['#modal-installment-convert'].style.display, 'block', 'Installment convert switch shown for non-installment item');
    assert.equal(modalMockEls['#modal-installment-banner'].style.display, 'none', 'Installment banner hidden for non-installment item');

    modalInst.stepOwner(1);
    assert.equal(modalMockEls['#modal-owner'].value, 'Mom', 'ExpenseModal.stepOwner(1) advances to next owner');
    modalInst.stepOwner(-1);
    assert.equal(modalMockEls['#modal-owner'].value, 'Dad', 'ExpenseModal.stepOwner(-1) returns to previous owner');

    modalInst.stepDate(1);
    assert.equal(modalMockEls['#modal-date'].value, '2026-11-21', 'ExpenseModal.stepDate(1) advances date');
    modalInst.stepDate(-1);
    assert.equal(modalMockEls['#modal-date'].value, '2026-11-20', 'ExpenseModal.stepDate(-1) steps date back');

    modalInst.setConvertMode(true);
    assert.equal(modalInst.isConvertingToInstallment, true, 'setConvertMode(true) enables installment conversion');
    assert.equal(modalMockEls['#modal-btn-save'].textContent, '다음', 'Convert mode updates primary CTA to Next');
    assert.equal(modalMockEls['#modal-price-label'].textContent, '총 금액 (Total)', 'Convert mode updates price label');

    modalInst.handleSave();
    assert.equal(modalInst.step, 2, 'handleSave advances to Step 2 when convert mode is ON');
    assert.equal(modalMockEls['#modal-header-step2'].style.display, 'flex', 'Step 2 header shown in detail modal');
    assert.equal(modalMockEls['#modal-step2-form'].style.display, 'flex', 'Step 2 installment form shown in detail modal');

    modalInst.goToStep(1);
    assert.equal(modalInst.step, 1, 'ExpenseModal.goToStep(1) returns cleanly to Step 1');

    const modalEvents = [];
    modalInst.dispatchEvent = (evt) => modalEvents.push(evt);
    modalInst.setConvertMode(false);
    modalMockEls['#modal-memo'].value = 'Updated Lunch';
    modalInst.handleSave();
    assert.equal(modalInst.isConfirmingSave, true, 'handleSave opens save confirmation step first');
    assert.equal(modalMockEls['#modal-edit-confirm'].style.display, 'flex', 'Confirmation overlay shown before saving');
    assert.equal(modalEvents.some((e) => e.type === 'save-item'), false, 'save-item not dispatched until confirmed');

    modalInst.confirmSave();
    const saveEvt = modalEvents.find((e) => e.type === 'save-item');
    assert.ok(saveEvt, 'confirmSave dispatches save-item after confirmation');
    assert.equal(saveEvt.detail.id, 'item_edit_1');
    assert.equal(saveEvt.detail.memo, 'Updated Lunch');
    assert.equal(saveEvt.detail.ai_input, undefined, 'save-item payload has no ai_input field');

    modalInst.open({
      id: 'item_edit_1',
      currency: 'Korea',
      date: '2026-11-20',
      kind: 'Shopping',
      method: 'Card',
      owner: 'Dad',
      price: 100000,
      memo: 'Monitor'
    }, modalSharedOpts);
    modalInst.setConvertMode(true);
    modalInst.handleSave();
    modalMockEls['#modal-installment-months'].value = '2';
    modalInst.autofillInstallmentSplit();
    assert.equal(modalMockEls['#modal-installment-first'].value, '50,000');
    assert.equal(modalMockEls['#modal-installment-monthly'].value, '50,000');
    modalInst.submitInstallment();
    assert.equal(modalInst.isConfirmingSave, true, 'submitInstallment requires confirmation step');
    modalInst.confirmSave();
    const convertEvt = modalEvents.find((e) => e.type === 'convert-to-installment');
    assert.ok(convertEvt, 'confirmSave dispatches convert-to-installment');
    assert.equal(convertEvt.detail.replaceItemId, 'item_edit_1');
    assert.equal(convertEvt.detail.months, 2);
    assert.equal(convertEvt.detail.totalPrice, 100000);

    // Verify ExpenseList redesigned card, centered scroll sentinel & prev-month loader
    listInst._mobileMql = { matches: true };
    listInst.setPreviousMonthTarget({ year: 2026, month: 10 });
    store.setPagination({ totalItems: 2, hasMore: false, isLoadingMore: false });
    listInst.setItems([
      ...sampleRenderItems,
      { id: 'r_nomemo', currency: 'JPY', date: '2026-11-04', kind: '집 - 주거', method: '자동 결제', owner: '차차', price: 2450000, memo: '' }
    ]);
    assert.ok(mockMobileCards.innerHTML.includes('card-top-row') && mockMobileCards.innerHTML.includes('card-bottom-row'), 'Redesigned card uses card-top-row and card-bottom-row');
    assert.ok(mockMobileCards.innerHTML.includes('card-btn-edit') && mockMobileCards.innerHTML.includes('data-action="edit"') && mockMobileCards.innerHTML.includes('card-btn-delete'), 'Item card renders both edit and delete action buttons');
    assert.ok(!mockMobileCards.innerHTML.includes('badge-country'), 'Redesigned card omits redundant currency badge since price displays currency symbol');
    const noMemoCardHtml = listInst.renderMobileCard({ id: 'r_nomemo', currency: 'JPY', date: '2026-11-04', kind: '집 - 주거', method: '자동 결제', owner: '차차', price: 2450000, memo: '' });
    assert.ok(!noMemoCardHtml.includes('card-memo') && noMemoCardHtml.includes('badge-kind') && noMemoCardHtml.includes('card-prop-left'), 'Card highlights date, omits empty memo, and renders property badges in card-prop-left');
    assert.ok(noMemoCardHtml.includes('class="card-date clickable-badge"') && noMemoCardHtml.includes('data-filter-type="date"') && noMemoCardHtml.includes('data-filter-val="2026-11-04 2026-11-04"'), 'Card date element is clickable to filter strictly by that item date');
    assert.ok(noMemoCardHtml.indexOf('badge-owner') < noMemoCardHtml.indexOf('badge-kind') && noMemoCardHtml.indexOf('badge-kind') < noMemoCardHtml.indexOf('badge-method'), 'Card places Owner before Kind and Method in card-prop-left');
    const withMemoHtml = listInst.renderMobileCard({ id: 'r_withmemo', currency: 'JPY', date: '2026-11-04', kind: '외식', method: 'CASH', owner: '차차', price: 1200, memo: '라멘' });
    assert.ok(withMemoHtml.includes('card-main-band') && withMemoHtml.includes('card-content-col') && withMemoHtml.includes('card-price-row') && withMemoHtml.includes('card-memo-row') && withMemoHtml.indexOf('card-bottom-row') < withMemoHtml.indexOf('card-btn-edit') && withMemoHtml.indexOf('card-btn-edit') < withMemoHtml.indexOf('card-btn-delete') && withMemoHtml.indexOf('card-btn-delete') < withMemoHtml.indexOf('card-price-row') && withMemoHtml.indexOf('card-price-row') < withMemoHtml.indexOf('btn-copy-price') && withMemoHtml.indexOf('btn-copy-price') < withMemoHtml.indexOf('card-memo-row'), 'Card places Edit and Delete in main band beside Date/Props, Price in row 3, and optional Memo in row 4');
    assert.equal(mockSentinel.style.display, 'flex', 'Scroll sentinel uses flex display for centering');
    assert.ok(mockSentinel.innerHTML.includes('sentinel-end-message') && mockSentinel.innerHTML.includes('btn-load-prev-month'), 'Sentinel centers end message and provides previous month load button');

    // Verify ExpenseSearch clickable month selection & Search all-period toggle
    const { ExpenseSearch } = await import('../public/js/components/expense-search.js');
    const searchInst = new ExpenseSearch();
    const mockSearchDate = { value: '' };
    const mockMonthLabel = { textContent: '' };
    const mockAllPeriodBtn = { classList: makeClassList() };
    searchInst.querySelector = (sel) => {
      if (sel === '#search-date') return mockSearchDate;
      if (sel === '#month-label') return mockMonthLabel;
      if (sel === '#btn-search-all-period') return mockAllPeriodBtn;
      return null;
    };
    searchInst.querySelectorAll = () => [];
    assert.deepEqual(searchInst.getPreviousMonth(2026, 1), { year: 2025, month: 12 }, 'getPreviousMonth wraps January to previous December');
    searchInst.setYearMonth(2026, 11, false);
    assert.equal(mockSearchDate.value, '2026-11-01 2026-11-30', 'setYearMonth populates search date range');
    assert.equal(mockMonthLabel.textContent, '2026년 11월', 'setYearMonth updates month label');
    assert.equal(mockAllPeriodBtn.classList.contains('active'), false, 'Search all-period toggle inactive for monthly view');
    searchInst.applyPeriod('all', false);
    assert.equal(mockSearchDate.value, '', 'applyPeriod("all") clears search date range');
    assert.equal(mockAllPeriodBtn.classList.contains('active'), true, 'Search all-period toggle active when all-period chosen in Search');

    // Verify Spotlight suggestions rank exact category match ahead of prefix/substring matches
    const mockSpotlightInput = { value: '빵' };
    searchInst.querySelector = (sel) => {
      if (sel === '#spotlight-input') return mockSpotlightInput;
      if (sel === '#search-date') return mockSearchDate;
      if (sel === '#month-label') return mockMonthLabel;
      if (sel === '#btn-search-all-period') return mockAllPeriodBtn;
      return null;
    };
    searchInst.options = {
      currencies: [],
      kinds: ['빵 - 케이크', '빵', '식빵'],
      methods: [],
      owners: []
    };
    const breadSuggestions = searchInst.computeSpotlightSuggestions();
    assert.equal(breadSuggestions.items[0]?.value, '빵', 'Spotlight suggestions rank exact match "빵" ahead of "빵 - 케이크"');
    assert.deepEqual(
      breadSuggestions.items.filter((s) => s.field === 'kind').map((s) => s.value),
      ['빵', '빵 - 케이크', '식빵'],
      'Spotlight suggestions order exact -> prefix -> substring matches'
    );

    assert.equal(searchInst.searchMatchMode, 'similar', 'ExpenseSearch defaults searchMatchMode to similar');
    assert.equal(searchInst.getFilters().searchMode, 'similar', 'getFilters exposes default searchMode=similar');
    searchInst.toggleSearchMatchMode(false);
    assert.equal(searchInst.searchMatchMode, 'equivalent', 'toggleSearchMatchMode switches to equivalent');
    assert.equal(searchInst.getFilters().searchMode, 'equivalent', 'getFilters exposes searchMode=equivalent after toggle');
    searchInst.setSearchMatchMode('similar', false);
    assert.equal(searchInst.searchMatchMode, 'similar', 'setSearchMatchMode restores similar mode');

    modalInst.open({
      id: 'item_inst_1',
      currency: 'Korea',
      date: '2026-11-20',
      kind: 'Shopping',
      method: 'Card',
      owner: 'Mom',
      price: 30000,
      memo: 'Laptop',
      installment_group: 'grp_1',
      installment_index: 1,
      installment_total: 3,
      installment_total_price: 90000
    }, modalSharedOpts);
    assert.equal(modalMockEls['#modal-installment-convert'].style.display, 'none', 'Convert switch hidden when editing an installment item');
    assert.equal(modalMockEls['#modal-installment-banner'].style.display, 'block', 'Installment banner shown when editing an installment item');
    modalInst.close(false);
    assert.equal(modalInst.classList.contains('open'), false, 'ExpenseModal.close removes open class');

    // Verify ExpenseOptions Categories tab rendering & unified card markup
    const { ExpenseOptions } = await import('../public/js/components/expense-options.js');
    const optionsInst = new ExpenseOptions();
    const mockOptionsContainer = { innerHTML: '' };
    optionsInst.querySelector = (sel) => (sel === '#options-container' ? mockOptionsContainer : null);
    optionsInst.setOptions([
      { id: 'opt1', category: 'Currency', option: 'Korea' },
      { id: 'opt2', category: 'Country', option: 'USA' },
      { id: 'opt3', category: 'Kind', option: 'Food & <Drink>' },
      { id: 'opt4', category: 'Owner', option: 'Mom' }
    ]);
    assert.ok(mockOptionsContainer.innerHTML.includes('option-category-block ai-section-card'), 'Category groups use unified ai-section-card styling');
    assert.ok(mockOptionsContainer.innerHTML.includes('<span class="ai-section-badge">2개</span>'), 'Currency/Country counts render in ai-section-badge');
    assert.ok(mockOptionsContainer.innerHTML.includes('<span class="ai-section-badge">0개</span>'), 'Empty Method category renders 0개 count badge');
    assert.ok(mockOptionsContainer.innerHTML.includes('Food &amp; &lt;Drink&gt;'), 'Option labels escape HTML special characters cleanly');
    assert.ok(mockOptionsContainer.innerHTML.includes('data-delete-option-id="opt3"') && mockOptionsContainer.innerHTML.includes('aria-label="Food &amp; &lt;Drink&gt; 삭제"'), 'Delete chip buttons expose option id and accessible aria-label');

    console.log('✓ Unified Add dialog, redesigned Edit modal, owner stepper, latest manual memory & AI prefill verified');

    // 35. Day-of-Week (요일) Date Formatting & UI Wiring Verification
    assert.equal(getWeekdayIndex('2026-11-24'), 2, '2026-11-24 is Tuesday (index 2)');
    assert.equal(getWeekdayIndex('2026-11-21'), 6, '2026-11-21 is Saturday (index 6)');
    assert.equal(getWeekdayIndex('2026-11-22'), 0, '2026-11-22 is Sunday (index 0)');
    assert.equal(getWeekdayIndex('2024-02-29'), 4, 'Leap day 2024-02-29 is Thursday (index 4)');
    assert.equal(getWeekdayIndex('2026-02-31'), -1, 'Invalid calendar date returns -1');
    assert.equal(getWeekdayIndex(''), -1, 'Empty date returns -1');

    assert.equal(getKoreanWeekday('2026-11-24'), '화', 'Short Korean weekday for Tuesday');
    assert.equal(getKoreanWeekday('2026-11-24', { long: true }), '화요일', 'Long Korean weekday for Tuesday');
    assert.equal(getKoreanWeekday('invalid'), '', 'Invalid date returns empty weekday');

    assert.equal(formatDateWithWeekday('2026-11-24'), '2026-11-24 (화)', 'Full date includes Korean weekday');
    assert.equal(formatDateWithWeekday('2026-11-24', { short: true }), '26-11-24 (화)', 'Short date includes Korean weekday');
    assert.equal(formatDateWithWeekday('2026-11-22', { short: true }), '26-11-22 (일)', 'Sunday short date formatted cleanly');
    assert.equal(formatDateWithWeekday('미지정'), '미지정', 'Non-ISO date falls back safely');

    const weekdayCardHtml = listInst.renderMobileCard({
      id: 'wk_1',
      currency: 'KRW',
      date: '2026-11-22',
      kind: 'Food',
      method: 'Card',
      owner: 'Dad',
      price: 15000,
      memo: 'Sunday Brunch'
    });
    assert.ok(weekdayCardHtml.includes('26-11-22 <span class="weekday-label is-sun">(일)</span>'), 'Card date renders short date with Sunday accent class');
    assert.ok(weekdayCardHtml.includes('class="card-date-compact"') && weekdayCardHtml.includes('11-22 <span class="weekday-label is-sun">(일)</span>'), 'Card date includes compact MM-DD format for narrow viewports');
    assert.ok(weekdayCardHtml.includes('data-filter-val="2026-11-22 2026-11-22"'), 'Card date preserves pure ISO filter value');
    assert.ok(weekdayCardHtml.includes("title=\"'2026-11-22 (일)' 필터링\""), 'Card date tooltip includes weekday');

    const weekdayRowHtml = listInst.renderDesktopRow({
      id: 'wk_2',
      currency: 'KRW',
      date: '2026-11-21',
      kind: 'Food',
      method: 'Card',
      owner: 'Mom',
      price: 8000,
      memo: 'Saturday Coffee'
    });
    assert.ok(weekdayRowHtml.includes('2026-11-21 <span class="weekday-label is-sat">(토)</span>'), 'Desktop row renders full date with Saturday accent class');

    // Verify ExpenseAdd live weekday badge sync
    const weekdayClasses = new Set();
    const mockWeekdayBadge = {
      textContent: '',
      style: { display: 'none' },
      classList: {
        toggle(cls, force) { if (force) weekdayClasses.add(cls); else weekdayClasses.delete(cls); },
        remove(...clsList) { clsList.forEach((c) => weekdayClasses.delete(c)); },
        contains(cls) { return weekdayClasses.has(cls); }
      }
    };
    const origAddQuery = addInst.querySelector.bind(addInst);
    addInst.querySelector = (sel) => (sel === '#add-date-weekday' ? mockWeekdayBadge : origAddQuery(sel));
    mockEls['#add-date'].value = '2026-11-21';
    addInst.syncDateWeekdayBadge();
    assert.equal(mockWeekdayBadge.textContent, '토요일', 'Add modal weekday badge shows 토요일 for Saturday');
    assert.equal(mockWeekdayBadge.style.display, 'inline-flex', 'Add modal weekday badge is visible');
    assert.equal(mockWeekdayBadge.classList.contains('is-sat'), true, 'Saturday sets is-sat class');
    addInst.stepDate(1);
    assert.equal(mockEls['#add-date'].value, '2026-11-22', 'stepDate(1) advances to Sunday');
    assert.equal(mockWeekdayBadge.textContent, '일요일', 'stepDate updates weekday badge to 일요일');
    assert.equal(mockWeekdayBadge.classList.contains('is-sun'), true, 'Sunday sets is-sun class');
    assert.equal(mockWeekdayBadge.classList.contains('is-sat'), false, 'Sunday clears is-sat class');
    addInst.querySelector = origAddQuery;
    console.log('✓ Day-of-week (요일) date formatting, card/table rendering, and modal weekday badge verified');

    // Verify modular pure utility exports directly (Issue #30 refactor)
    const { escapeHtml, formatFileSize } = await import('../public/js/utils/format.js');
    const { stepIsoDate, buildCalendarMonthCells } = await import('../public/js/utils/date.js');
    const { recalculateFirstMonthFromMonthly, recalculateMonthlyFromFirstMonth } = await import('../public/js/utils/installment.js');
    const { parseCsvToItems, harvestOptionsFromItems } = await import('../public/js/utils/csv.js');
    const { stepCyclicOption } = await import('../public/js/utils/form-helpers.js');

    assert.strictEqual(escapeHtml('<script>"test"</script>'), '&lt;script&gt;&quot;test&quot;&lt;/script&gt;');
    assert.strictEqual(formatFileSize(1536), '1.5 KB');
    assert.strictEqual(stepIsoDate('2026-04-30', 1), '2026-05-01');
    assert.strictEqual(recalculateFirstMonthFromMonthly(10000, 3, 3000), 4000);
    assert.strictEqual(recalculateMonthlyFromFirstMonth(10000, 3, 4000), 3000);
    assert.strictEqual(buildCalendarMonthCells('2026-04').filter(c => !c.isEmpty).length, 30);
    const parsedCsv = parseCsvToItems('Date,Category,Item,Price\n2026-04-01,식비,점심,12000');
    assert.strictEqual(parsedCsv.length, 1);
    assert.strictEqual(parsedCsv[0].price, 12000);
    const harvestedOpts = harvestOptionsFromItems(parsedCsv);
    assert.ok(harvestedOpts.some(o => o.field === 'category' && o.value === '식비'));
    assert.strictEqual(stepCyclicOption(['A', 'B', 'C'], 'A', -1), 'C');
    console.log('✓ Modular pure utility exports verified');

    // Verify /api/updates endpoint & ExpenseOptions updates tab (Issue #39)
    const updatesRes = await fetch(`${BASE_URL}/api/updates`);
    assert.equal(updatesRes.status, 200, 'GET /api/updates returns 200');
    const updatesPayload = await updatesRes.json();
    assert.equal(updatesPayload.success, true, 'GET /api/updates returns success: true');
    assert.ok(Array.isArray(updatesPayload.updates) && updatesPayload.updates.length >= 1, 'GET /api/updates returns 0.1.0 update entries');
    for (const u of updatesPayload.updates) {
      assert.ok(/^\d+\.\d+\.0$/.test(u.version), `Update version ${u.version} is strictly 0.1.0 minor version`);
    }
    const latestUpdate = updatesPayload.updates[0];
    const latestFileContent = fs.readFileSync(path.join(ROOT_DIR, 'updates', latestUpdate.filename), 'utf-8').replace(/\r\n/g, '\n').trim();
    assert.equal(latestUpdate.content, latestFileContent, 'GET /api/updates serves exact trimmed content from updates/ file');

    store.setUpdates(updatesPayload.updates, updatesPayload.latestVersion, true);
    assert.equal(store.getState().hasUnreadUpdate, true, 'store tracks unread update status');
    assert.equal(store.getState().latestUpdateVersion, updatesPayload.latestVersion, 'store tracks latest update version');

    const { ExpenseOptions } = await import('../public/js/components/expense-options.js');
    const optInst = new ExpenseOptions();
    const mockUpdatesList = { innerHTML: '' };
    const mockUpdatesStatus = { className: '', textContent: '' };
    const mockTabUpdatesBadge = { style: { display: 'inline-block' } };
    optInst.querySelector = (sel) => {
      if (sel === '#updates-list-container') return mockUpdatesList;
      if (sel === '#updates-status') return mockUpdatesStatus;
      if (sel === '#tab-updates-badge') return mockTabUpdatesBadge;
      return null;
    };
    optInst.querySelectorAll = () => [];
    optInst.updates = updatesPayload.updates;
    optInst._lastSeenUpdateVersionOnOpen = '3.13.0';
    optInst.renderUpdatesList();
    assert.ok(mockUpdatesList.innerHTML.includes('update-note-card') && mockUpdatesList.innerHTML.includes(latestUpdate.tag), 'ExpenseOptions renders update-note-card for 0.1.0 updates');
    const renderedUpdateHtml = renderUpdateMarkdownHtml('# v3.20.0 업데이트 안내\n\n## 요약\n- **강조** `코드` <script>alert(1)</script>\n- **연결 항목 탐색 헬퍼 통합 (`format.js`)** `**유지**`\n  - 하위 항목');
    assert.ok(
      !renderedUpdateHtml.includes('v3.20.0 업데이트 안내') &&
      renderedUpdateHtml.includes('<h4 class="update-md-h2">요약</h4>') &&
      renderedUpdateHtml.includes('<strong>강조</strong>') &&
      renderedUpdateHtml.includes('<strong>연결 항목 탐색 헬퍼 통합 (<code>format.js</code>)</strong>') &&
      renderedUpdateHtml.includes('<code>**유지**</code>') &&
      renderedUpdateHtml.includes('<code>코드</code>') &&
      renderedUpdateHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;') &&
      renderedUpdateHtml.includes('<ul class="update-md-list">') &&
      renderedUpdateHtml.includes('<ul><li>하위 항목</li></ul>'),
      'renderUpdateMarkdownHtml renders headings, nested lists, inline formatting including code inside bold, strips leading H1, and escapes HTML'
    );
    console.log('✓ /api/updates endpoint and ExpenseOptions updates tab verified');

    // Verify Item Short ID Display & Click-to-Copy Full ID (Issue #43)
    const fullTestId = 'r7k3m9x2p4q8w1n';
    assert.equal(formatShortId(fullTestId), 'r7k3', 'formatShortId extracts first 4 chars');
    assert.equal(formatShortId('ab'), 'ab', 'formatShortId handles short strings');
    assert.equal(formatShortId(''), '', 'formatShortId handles empty string');

    const idCardHtml = listInst.renderMobileCard({
      id: fullTestId,
      currency: 'KRW',
      date: '2026-11-30',
      kind: 'Food',
      method: 'Card',
      owner: 'Dad',
      price: 12000,
      memo: 'ID Display Card'
    });
    assert.ok(
      idCardHtml.includes('data-action="copy-id"') &&
      idCardHtml.includes(`data-copy-value="${fullTestId}"`) &&
      idCardHtml.includes('<span class="id-text id-text-full">r7k3</span>') &&
      idCardHtml.includes('<span class="id-text id-text-compact">r7</span>') &&
      idCardHtml.indexOf('card-date') < idCardHtml.indexOf('card-btn-delete') &&
      idCardHtml.indexOf('card-btn-delete') < idCardHtml.indexOf('card-price-row') &&
      idCardHtml.indexOf('card-price-row') < idCardHtml.indexOf('card-id-copy') &&
      idCardHtml.indexOf('card-id-copy') < idCardHtml.indexOf('card-memo-row'),
      'Mobile card places 4-char/2-char short ID in the price row below edit/delete and stores full ID for clipboard copy'
    );

    const idRowHtml = listInst.renderDesktopRow({
      id: fullTestId,
      currency: 'KRW',
      date: '2026-11-30',
      kind: 'Food',
      method: 'Card',
      owner: 'Dad',
      price: 12000,
      memo: 'ID Display Row'
    });
    assert.ok(
      idRowHtml.includes('class="col-id"') &&
      idRowHtml.includes('data-action="copy-id"') &&
      idRowHtml.includes(`data-copy-value="${fullTestId}"`) &&
      idRowHtml.includes('<span class="id-text id-text-full">r7k3</span>'),
      'Desktop row displays 4-char short ID in col-id and stores full ID for clipboard copy'
    );

    const modalIdCopyBtn = makeElMock();
    modalIdCopyBtn.dataset = {};
    modalIdCopyBtn.classList = makeClassList();
    modalIdCopyBtn.setAttribute = () => {};
    const modalShortIdSpan = makeElMock();
    modalMockEls['#modal-btn-copy-id'] = modalIdCopyBtn;
    modalMockEls['#modal-item-short-id'] = modalShortIdSpan;

    modalInst.open({
      id: fullTestId,
      currency: 'KRW',
      date: '2026-11-30',
      kind: 'Food',
      method: 'Card',
      owner: 'Dad',
      price: 12000,
      memo: 'ID Display Modal'
    }, modalSharedOpts);
    assert.equal(modalShortIdSpan.textContent, 'r7k3', 'ExpenseModal displays 4-char short ID in header');
    assert.equal(modalIdCopyBtn.dataset.copyValue, fullTestId, 'ExpenseModal stores full ID for copy');
    assert.equal(modalIdCopyBtn.style.display, 'inline-flex', 'ExpenseModal shows ID copy button when item has ID');

    const prevDocForIdCopy = globalThis.document;
    globalThis.document = {
      body: { appendChild() {}, removeChild() {} },
      createElement() {
        return {
          value: '',
          style: {},
          setAttribute() {},
          focus() {},
          select() {},
          setSelectionRange() {},
          blur() {}
        };
      },
      execCommand() { return true; }
    };
    try {
      await modalInst.handleCopyId(modalIdCopyBtn);
    } finally {
      if (prevDocForIdCopy === undefined) delete globalThis.document;
      else globalThis.document = prevDocForIdCopy;
    }
    const idCopiedEvt = modalEvents.find((e) => e.type === 'id-copied');
    assert.ok(idCopiedEvt, 'ExpenseModal.handleCopyId dispatches id-copied event');
    assert.equal(idCopiedEvt.detail.value, fullTestId, 'id-copied detail.value is full item ID');
    assert.equal(idCopiedEvt.detail.shortId, 'r7k3', 'id-copied detail.shortId is 4-char prefix');
    modalInst.close(false);
    console.log('✓ Item short ID display & click-to-copy full ID verified');

    // Verify Cancellation Item Creation, Totals, Stats & UI (Issue #41)
    assert.equal(isCancellationItem({ price: -5000 }), true);
    assert.equal(isCancellationItem({ price: 5000, is_cancellation: true }), true);
    assert.equal(isCancellationItem({ price: 5000 }), false);
    assert.equal(normalizeSignedPrice('12,000', true), -12000);
    assert.equal(normalizeSignedPrice('12,000', false), 12000);
    assert.deepEqual(detectMinusCancellationTrigger('-'), { shouldEnableCancellation: true, shouldDisableCancellation: false, cleanedValue: '' });
    assert.deepEqual(detectMinusCancellationTrigger('-15000'), { shouldEnableCancellation: true, shouldDisableCancellation: false, cleanedValue: '15000' });
    assert.deepEqual(detectMinusCancellationTrigger('15,000-'), { shouldEnableCancellation: true, shouldDisableCancellation: false, cleanedValue: '15,000' });
    assert.deepEqual(detectMinusCancellationTrigger('20000 -5000'), { shouldEnableCancellation: false, shouldDisableCancellation: false, cleanedValue: '20000 -5000' });
    assert.deepEqual(detectMinusCancellationTrigger('5000 -20000'), { shouldEnableCancellation: true, shouldDisableCancellation: false, cleanedValue: '5000 -20000' });
    assert.deepEqual(detectMinusCancellationTrigger('+'), { shouldEnableCancellation: false, shouldDisableCancellation: true, cleanedValue: '' });
    assert.deepEqual(detectMinusCancellationTrigger('+15000'), { shouldEnableCancellation: false, shouldDisableCancellation: true, cleanedValue: '15000' });
    assert.deepEqual(detectMinusCancellationTrigger('15,000+'), { shouldEnableCancellation: false, shouldDisableCancellation: true, cleanedValue: '15,000' });
    assert.deepEqual(detectMinusCancellationTrigger('10000 +5000'), { shouldEnableCancellation: false, shouldDisableCancellation: true, cleanedValue: '10000 5000' });
    assert.deepEqual(detectMinusCancellationTrigger('10000+5000'), { shouldEnableCancellation: false, shouldDisableCancellation: true, cleanedValue: '10000 5000' });
    assert.equal(formatCurrency(-15000, 'KRW'), '-₩15,000', 'Negative KRW formats as -₩15,000');
    assert.equal(formatCurrency(-25.5, 'USD'), '-$25.5', 'Negative USD formats as -$25.5');
    assert.equal(formatCurrency(-1000, ''), '-1,000', 'Negative unknown currency formats as -1,000');

    const unconfirmedCancelTotals = computeCurrencyTotals([
      { currency: 'KRW', price: 50000 },
      { currency: 'KRW', price: -15000, is_cancellation: true, is_cancellation_confirmed: false }
    ]);
    assert.equal(unconfirmedCancelTotals[0].total, 50000, 'computeCurrencyTotals excludes unconfirmed cancellation items');

    const cancelTotals = computeCurrencyTotals([
      { currency: 'KRW', price: 50000 },
      { currency: 'KRW', price: -15000, is_cancellation: true, is_cancellation_confirmed: true }
    ]);
    assert.equal(cancelTotals[0].total, 35000, 'computeCurrencyTotals subtracts confirmed cancellation items');

    const cancelCsv = buildCsvContent([
      { date: '2026-11-30', currency: 'KRW', kind: 'Shopping', method: 'Card', owner: 'Dad', price: -15000, memo: '반품 환불', is_cancellation: true }
    ]);
    assert.ok(cancelCsv.includes('취소여부'), 'CSV header includes 취소여부 column');
    const parsedCancelCsv = parseCsvToItems(cancelCsv);
    assert.equal(parsedCancelCsv[0].price, -15000, 'CSV round-trip preserves negative price');
    assert.equal(parsedCancelCsv[0].is_cancellation, true, 'CSV round-trip preserves is_cancellation=true');

    // Verify ExpenseAdd cancellation switch, mutual exclusion, AI preservation & negative dispatch
    const addCancelBtn = makeElMock();
    addCancelBtn.classList = makeClassList();
    addCancelBtn.setAttribute = () => {};
    mockEls['#btn-toggle-cancellation'] = addCancelBtn;
    const origConfirm = globalThis.confirm;
    globalThis.confirm = () => true;
    const addCancelEvents = [];
    const origAddDispatch = addInst.dispatchEvent;
    addInst.dispatchEvent = (evt) => addCancelEvents.push(evt);
    try {
      addInst.open(false);
      mockEls['#add-price'].value = '-15000';
      addInst.handlePriceInput(mockEls['#add-price']);
      assert.equal(addInst.isCancellation, true, 'Typing minus in #add-price auto-enables cancellation mode without prompt');
      assert.equal(mockEls['#add-price'].value, '15,000', 'Leading minus is stripped and formatted when auto-enabling cancellation');

      mockEls['#add-price'].value = '+15000';
      addInst.handlePriceInput(mockEls['#add-price']);
      assert.equal(addInst.isCancellation, false, 'Typing plus in #add-price auto-disables cancellation mode without prompt');
      assert.equal(mockEls['#add-price'].value, '15,000', 'Leading plus is stripped and formatted when auto-disabling cancellation');

      addInst.setCancellationMode(false);
      addInst.setInstallmentMode(true);
      assert.equal(addInst.isInstallment, true);
      addInst.setCancellationMode(true);
      assert.equal(addInst.isCancellation, true, 'ExpenseAdd.setCancellationMode(true) enables cancellation');
      assert.equal(addInst.isInstallment, false, 'Enabling cancellation disables installment mode');
      assert.equal(mockEls['#btn-add'].textContent, '추가', 'Primary CTA keeps 추가 label in cancellation mode');

      addInst.switchTab('text');
      addInst.applyAiResult({
        inputType: 'text',
        filename: 'refund.txt',
        extracted: {
          currency: 'Korea',
          date: '2026-11-30',
          kind: 'Shopping',
          method: 'Card',
          owner: 'Dad',
          price: 15000,
          memo: '부분 취소',
          installment_months: 1
        }
      });
      assert.equal(addInst.isCancellation, true, 'applyAiResult preserves pre-enabled cancellation toggle for 1-month receipts');

      mockEls['#add-currency'].value = 'Korea';
      mockEls['#add-date'].value = '2026-11-30';
      mockEls['#add-kind'].value = 'Shopping';
      mockEls['#add-method'].value = 'Card';
      mockEls['#add-owner'].value = 'Dad';
      mockEls['#add-price'].value = '15,000';
      mockEls['#add-memo'].value = '부분 취소';
      addInst.submitItem();
      const addCancelEvt = addCancelEvents.find((e) => e.type === 'add-item');
      assert.ok(addCancelEvt, 'ExpenseAdd.submitItem dispatches add-item');
      assert.equal(addCancelEvt.detail.price, -15000, 'ExpenseAdd dispatches negative price in cancellation mode');
      assert.equal(addCancelEvt.detail.is_cancellation, true, 'ExpenseAdd dispatches is_cancellation=true');
      addInst.close(false);
    } finally {
      addInst.dispatchEvent = origAddDispatch;
      globalThis.confirm = origConfirm;
    }

    // Verify ExpenseModal cancellation viewing, toggling & saving
    const modalCancelBtn = makeElMock();
    modalCancelBtn.classList = makeClassList();
    modalCancelBtn.setAttribute = () => {};
    modalMockEls['#modal-btn-toggle-cancellation'] = modalCancelBtn;
    modalEvents.length = 0;
    modalInst.open({
      id: 'cancel_edit_1',
      currency: 'KRW',
      date: '2026-11-30',
      kind: 'Shopping',
      method: 'Card',
      owner: 'Dad',
      price: -15000,
      memo: '환불 건',
      is_cancellation: true
    }, modalSharedOpts);
    const mockModalPrice = modalMockEls['#modal-price'];
    assert.equal(modalInst.isCancellation, true, 'ExpenseModal.open detects cancellation item');
    assert.equal(modalMockEls['#modal-price'].value, '15,000', 'ExpenseModal displays positive magnitude in input');
    modalInst.handleSave();
    modalInst.confirmSave();
    const savedCancelEvt = modalEvents.find((e) => e.type === 'save-item');
    assert.ok(savedCancelEvt, 'ExpenseModal saves cancellation item');
    assert.equal(savedCancelEvt.detail.price, -15000, 'ExpenseModal saves negative price when cancellation is ON');
    assert.equal(savedCancelEvt.detail.is_cancellation, true, 'ExpenseModal saves is_cancellation=true');
    modalInst.setCancellationMode(false);
    mockModalPrice.value = '-8000';
    modalInst.handlePriceInput(mockModalPrice);
    assert.equal(modalInst.isCancellation, true, 'Typing minus in #modal-price auto-enables cancellation mode');
    assert.equal(mockModalPrice.value, '8,000', 'ExpenseModal strips leading minus and formats price');
    mockModalPrice.value = '+8000';
    modalInst.handlePriceInput(mockModalPrice);
    assert.equal(modalInst.isCancellation, false, 'Typing plus in #modal-price auto-disables cancellation mode');
    assert.equal(mockModalPrice.value, '8,000', 'ExpenseModal strips leading plus and formats price');
    modalInst.close(false);

    const cancelSeries = computeDailyCategorySeries([
      { currency: 'KRW', date: '2026-11-05', kind: 'Shopping', price: 50000 },
      { currency: 'KRW', date: '2026-11-05', kind: 'Shopping', price: -15000, is_cancellation: true },
      { currency: 'KRW', date: '2026-11-08', kind: 'Food', price: -8000, is_cancellation: true }
    ], { dateFilter: '2026-11-01 2026-11-30' });
    assert.equal(cancelSeries.totalSpending, 50000, 'Chart tracks gross spending');
    assert.equal(cancelSeries.totalCancelled, 23000, 'Chart tracks total cancelled amount');
    assert.equal(cancelSeries.totalAmount, 27000, 'Chart net total subtracts cancellation items');
    const cancelNov5 = cancelSeries.days.find((d) => d.date === '2026-11-05');
    assert.equal(cancelNov5.cancelledTotal, 15000, 'Nov 5 tracks cancelled amount');
    assert.equal(cancelNov5.netTotal, 35000, 'Nov 5 computes net total');
    const cancelNov8 = cancelSeries.days.find((d) => d.date === '2026-11-08');
    assert.equal(cancelNov8.total, 0);
    assert.equal(cancelNov8.cancelledTotal, 8000, 'Cancellation-only day tracks cancelledTotal');

    const cancelCardHtml = listInst.renderMobileCard({
      id: 'cancel_item_1',
      currency: 'KRW',
      date: '2026-11-30',
      kind: 'Shopping',
      method: 'Card',
      owner: 'Dad',
      price: -15000,
      memo: '반품 환불',
      is_cancellation: true
    });
    assert.ok(
      cancelCardHtml.includes('expense-card is-cancellation') &&
      !cancelCardHtml.includes('badge-cancellation') &&
      cancelCardHtml.includes('card-price is-cancellation'),
      'Mobile card renders cancellation styling without badge-cancellation span'
    );

    const cancelRowHtml = listInst.renderDesktopRow({
      id: 'cancel_item_1',
      currency: 'KRW',
      date: '2026-11-30',
      kind: 'Shopping',
      method: 'Card',
      owner: 'Dad',
      price: -15000,
      memo: '반품 환불',
      is_cancellation: true
    });
    assert.ok(
      cancelRowHtml.includes('item-row is-cancellation') &&
      cancelRowHtml.includes('badge-cancellation'),
      'Desktop row renders cancellation badge and styling'
    );

    const createdCancelRec = await api.addItem({
      currency: 'KRW',
      date: '2026-11-30',
      kind: 'Shopping',
      method: 'Card',
      owner: 'Dad',
      price: '15000',
      memo: 'E2E Cancellation',
      is_cancellation: true
    });
    assert.equal(createdCancelRec.price, -15000, 'PocketBase stores cancellation item with negative price');
    assert.equal(createdCancelRec.is_cancellation, true, 'PocketBase stores is_cancellation=true');
    await api.deleteItem(createdCancelRec.id);
    console.log('✓ Cancellation item creation, totals, stats & UI verified');

    // Issue #42: Cancellation linking E2E (PocketBase CRUD, CSV round-trip, UI rendering)
    const origRec = await api.addItem({
      currency: 'KRW',
      date: '2026-11-30',
      kind: 'Shopping',
      method: 'Card',
      owner: 'Dad',
      price: '30000',
      memo: 'Original Purchase'
    });
    const linkedCancelRec = await api.addItem({
      currency: 'KRW',
      date: '2026-11-30',
      kind: 'Shopping',
      method: 'Card',
      owner: 'Dad',
      price: '15000',
      memo: 'Partial Refund',
      is_cancellation: true,
      linked_item_ids: `${origRec.id}, extra_id_1, ${origRec.id}`
    });
    assert.equal(
      linkedCancelRec.linked_item_ids,
      `${origRec.id},extra_id_1`,
      'PocketBase normalizes and deduplicates linked_item_ids on cancellation record'
    );

    const linkedRowHtml = listInst.renderDesktopRow(linkedCancelRec);
    const linkedCardHtml = listInst.renderMobileCard(linkedCancelRec);
    assert.ok(
      linkedRowHtml.includes('btn-linked-item-ref') &&
      linkedRowHtml.includes(`data-linked-id="${origRec.id}"`),
      'Desktop row renders clickable linked-item reference chips'
    );
    assert.ok(
      linkedCardHtml.includes('card-memo-row') &&
      linkedCardHtml.includes(`data-linked-id="${origRec.id}"`) &&
      linkedCardHtml.indexOf('card-price-row') < linkedCardHtml.indexOf('card-memo-row') &&
      linkedCardHtml.indexOf('card-memo-row') < linkedCardHtml.indexOf(`data-linked-id="${origRec.id}"`),
      'Mobile card renders linked-item reference chips inside card-memo-row'
    );

    const csvWithLinks = buildCsvContent([origRec, linkedCancelRec]);
    assert.ok(csvWithLinks.includes('연결항목ID'), 'CSV export includes 연결항목ID column');
    const parsedFromCsv = parseCsvToItems(csvWithLinks);
    assert.equal(parsedFromCsv.length, 2, 'CSV import parses both original and linked cancellation items');
    assert.equal(
      parsedFromCsv[1].linked_item_ids,
      `${origRec.id},extra_id_1`,
      'CSV import preserves linked_item_ids on cancellation items'
    );

    const normalLinkedRec = await api.addItem({
      currency: 'KRW',
      date: '2026-11-30',
      kind: 'Shopping',
      method: 'Card',
      owner: 'Dad',
      price: '30000',
      memo: 'Original with Cancel Link',
      linked_item_ids: `${linkedCancelRec.id}, ${linkedCancelRec.id}`
    });
    assert.equal(
      normalLinkedRec.linked_item_ids,
      linkedCancelRec.id,
      'PocketBase persists and deduplicates linked_item_ids on normal (non-cancellation) items'
    );
    const normalLinkedRowHtml = listInst.renderDesktopRow(normalLinkedRec);
    const normalLinkedCardHtml = listInst.renderMobileCard(normalLinkedRec);
    assert.ok(
      normalLinkedRowHtml.includes('btn-linked-item-ref') &&
      normalLinkedRowHtml.includes(`data-linked-id="${linkedCancelRec.id}"`) &&
      normalLinkedCardHtml.includes('card-memo-row') &&
      normalLinkedCardHtml.includes(`data-linked-id="${linkedCancelRec.id}"`),
      'Desktop row and mobile card render linked-item reference chips on normal items inside memo'
    );
    const normalCsv = buildCsvContent([normalLinkedRec]);
    const parsedNormalCsv = parseCsvToItems(normalCsv);
    assert.equal(
      parsedNormalCsv[0].linked_item_ids,
      linkedCancelRec.id,
      'CSV round-trip preserves linked_item_ids on normal (non-cancellation) items'
    );

    const unlinkedCancelRec = await api.updateItemLinkedIds(linkedCancelRec.id, ['extra_id_1']);
    assert.equal(
      unlinkedCancelRec.linked_item_ids,
      'extra_id_1',
      'api.updateItemLinkedIds removes unlinked ID via partial PATCH'
    );
    assert.equal(unlinkedCancelRec.price, -15000, 'Partial PATCH preserves negative cancellation price');
    assert.equal(unlinkedCancelRec.is_cancellation, true, 'Partial PATCH preserves is_cancellation');
    assert.equal(unlinkedCancelRec.memo, 'Partial Refund', 'Partial PATCH preserves memo');

    await api.deleteItem(normalLinkedRec.id);
    await api.deleteItem(linkedCancelRec.id);
    await api.deleteItem(origRec.id);
    console.log('✓ Cancellation linking PocketBase CRUD, CSV round-trip & UI verified');

    // Issue #44: Cancellation confirmation toggle, filtering, CSV, and UI
    const confirmTestRec = await api.addItem({
      currency: 'KRW',
      date: '2026-11-30',
      kind: 'Food',
      method: 'Card',
      owner: 'Mom',
      price: '8500',
      memo: 'Pending Refund',
      is_cancellation: true
    });
    assert.equal(Boolean(confirmTestRec.is_cancellation_confirmed), false, 'New cancellation starts unconfirmed');
    const unconfirmedCountBeforeConfirm = await api.getUnconfirmedCancellationCount();
    assert.ok(
      typeof unconfirmedCountBeforeConfirm === 'number' && unconfirmedCountBeforeConfirm >= 1,
      'getUnconfirmedCancellationCount counts unconfirmed cancellation across all periods'
    );

    const confirmedRec = await api.toggleCancellationConfirmed(confirmTestRec.id, true);
    assert.equal(confirmedRec.is_cancellation_confirmed, true, 'toggleCancellationConfirmed sets is_cancellation_confirmed=true');
    assert.equal(confirmedRec.price, -8500, 'toggleCancellationConfirmed preserves negative price');
    const unconfirmedCountAfterConfirm = await api.getUnconfirmedCancellationCount();
    assert.equal(
      unconfirmedCountAfterConfirm,
      unconfirmedCountBeforeConfirm - 1,
      'getUnconfirmedCancellationCount decrements after confirming cancellation'
    );

    const confirmedRowHtml = listInst.renderDesktopRow(confirmedRec);
    const confirmedCardHtml = listInst.renderMobileCard(confirmedRec);
    assert.ok(
      confirmedRowHtml.includes('is-cancellation-confirmed') &&
      confirmedRowHtml.includes('취소 확인') &&
      confirmedCardHtml.includes('is-cancellation-confirmed') &&
      !confirmedCardHtml.includes('badge-cancellation'),
      'Confirmed cancellation renders hatch class on row/card without badge-cancellation on mobile card'
    );

    const confirmCsv = buildCsvContent([confirmedRec]);
    assert.ok(confirmCsv.includes('취소확인'), 'CSV export includes 취소확인 column');
    const parsedConfirmCsv = parseCsvToItems(confirmCsv);
    assert.equal(parsedConfirmCsv[0].is_cancellation_confirmed, true, 'CSV round-trip preserves is_cancellation_confirmed');

    const confirmedFilterClauses = buildFilterClauses({ cancelStatus: 'confirmed' });
    const confirmedListRes = await api.getItems({ filter: confirmedFilterClauses.join(' && ') });
    assert.ok(
      confirmedListRes.items.some((it) => it.id === confirmTestRec.id),
      'PocketBase query filters confirmed cancellation items'
    );

    const unconfirmedRec = await api.toggleCancellationConfirmed(confirmTestRec.id, false);
    assert.equal(unconfirmedRec.is_cancellation_confirmed, false, 'toggleCancellationConfirmed toggles back to false');
    await api.deleteItem(confirmTestRec.id);
    console.log('✓ Cancellation confirmation toggle, filtering, CSV & UI verified');

    // Issue #52: Normal expense defaults to confirmed and toggles to unconfirmed via double-click / API
    const normalConfirmTestRec = await api.addItem({
      currency: 'KRW',
      date: '2026-11-26',
      kind: 'Food',
      method: 'Card',
      owner: 'Dad',
      price: 12000,
      memo: 'Normal Expense Confirm Test'
    });
    assert.equal(Boolean(normalConfirmTestRec.is_unconfirmed), false, 'New normal expense defaults to confirmed (is_unconfirmed=false)');

    const unconfirmedCountBeforeNormal = await api.getUnconfirmedCancellationCount();
    const toggledUnconfirmedRec = await api.toggleItemUnconfirmed(normalConfirmTestRec.id, true);
    assert.equal(toggledUnconfirmedRec.is_unconfirmed, true, 'toggleItemUnconfirmed sets is_unconfirmed=true');
    assert.equal(toggledUnconfirmedRec.price, 12000, 'toggleItemUnconfirmed preserves positive price');
    const unconfirmedCountAfterNormal = await api.getUnconfirmedCancellationCount();
    assert.equal(
      unconfirmedCountAfterNormal,
      unconfirmedCountBeforeNormal + 1,
      'getUnconfirmedCancellationCount increments when a normal expense is marked unconfirmed'
    );

    const unconfirmedRowHtml = listInst.renderDesktopRow(toggledUnconfirmedRec);
    const unconfirmedCardHtml = listInst.renderMobileCard(toggledUnconfirmedRec);
    assert.ok(
      unconfirmedRowHtml.includes('is-unconfirmed') &&
      unconfirmedRowHtml.includes('미확정') &&
      unconfirmedCardHtml.includes('is-unconfirmed') &&
      !unconfirmedCardHtml.includes('badge-unconfirmed'),
      'Unconfirmed normal expense renders is-unconfirmed class on row/card without badge-unconfirmed on mobile card'
    );

    const normalUnconfirmedCsv = buildCsvContent([toggledUnconfirmedRec]);
    assert.ok(normalUnconfirmedCsv.includes('미확정'), 'CSV export includes 미확정 column');
    const parsedNormalUnconfirmedCsv = parseCsvToItems(normalUnconfirmedCsv);
    assert.equal(parsedNormalUnconfirmedCsv[0].is_unconfirmed, true, 'CSV round-trip preserves is_unconfirmed');

    const unconfirmedFilterClauses = buildFilterClauses({ cancelStatus: 'unconfirmed' });
    const unconfirmedListRes = await api.getItems({ filter: unconfirmedFilterClauses.join(' && ') });
    assert.ok(
      unconfirmedListRes.items.some((it) => it.id === normalConfirmTestRec.id),
      'PocketBase query filters unconfirmed normal items under cancelStatus=unconfirmed'
    );

    const reconfirmedNormalRec = await api.toggleItemUnconfirmed(normalConfirmTestRec.id, false);
    assert.equal(reconfirmedNormalRec.is_unconfirmed, false, 'toggleItemUnconfirmed toggles back to false (confirmed)');
    await api.deleteItem(normalConfirmTestRec.id);
    console.log('✓ Normal expense unconfirmed toggle, filtering, CSV & UI verified');

    // Issue #45: Stats breakdown & chart rendering for all 4 cancellation cases
    const stats45Items = [
      { id: 's_n1', currency: 'KRW', date: '2026-11-01', kind: 'Shopping', price: 50000 },
      { id: 's_c1', currency: 'KRW', date: '2026-11-02', kind: 'Shopping', price: -15000, is_cancellation: true, is_cancellation_confirmed: true, linked_item_ids: 's_n1' },
      { id: 's_n2', currency: 'KRW', date: '2026-11-03', kind: 'Food', price: 30000 },
      { id: 's_c2', currency: 'KRW', date: '2026-11-04', kind: 'Food', price: -10000, is_cancellation: true, is_cancellation_confirmed: false, linked_item_ids: 's_n2' },
      { id: 's_c3', currency: 'KRW', date: '2026-11-05', kind: 'Transport', price: -7000, is_cancellation: true, is_cancellation_confirmed: true },
      { id: 's_c4', currency: 'KRW', date: '2026-11-06', kind: 'Cafe', price: -4000, is_cancellation: true, is_cancellation_confirmed: false }
    ];
    const stats45Groups = groupItemsByCurrency(stats45Items);
    assert.equal(stats45Groups[0].total, 58000, 'groupItemsByCurrency excludes unconfirmed cancellations from currency total');
    const stats45Breakdown = computeStatsBreakdown(stats45Items, 'kind');
    assert.equal(stats45Breakdown.total, 58000, 'computeStatsBreakdown excludes unconfirmed cancellations from breakdown total');
    const stats45El = new ExpenseStats();
    stats45El.isOpen = true;
    stats45El.items = stats45Items;
    stats45El.filters = { date: '2026-11-01 2026-11-06' };
    stats45El.render();
    assert.ok(
      stats45El.innerHTML.includes('is-hatched-solid') &&
      stats45El.innerHTML.includes('is-hatched-dashed') &&
      stats45El.innerHTML.includes('is-neg-confirmed') &&
      stats45El.innerHTML.includes('is-neg-unconfirmed') &&
      stats45El.innerHTML.includes('is-zero-line'),
      'ExpenseStats renders all 4 cancellation chart variants and zero baseline'
    );

    const multiDateItemsUnconfirmed = [
      { id: 'md_n1', currency: '유로', date: '2026-11-28', kind: 'Shopping', price: 13.3 },
      { id: 'md_c1', currency: '유로', date: '2026-11-30', kind: 'Shopping', price: -5.0, is_cancellation: true, is_cancellation_confirmed: false, linked_item_ids: 'md_n1' }
    ];
    const resolvedChartDates = resolveChartFilterDates(multiDateItemsUnconfirmed, '2026-11-28');
    assert.deepEqual(
      resolvedChartDates,
      ['2026-11-28', '2026-11-30'],
      'resolveChartFilterDates returns clicked bar date plus linked cancellation dates'
    );
    const multiDateFilteredUnconfirmed = filterItemsByChartSelection(multiDateItemsUnconfirmed, null, resolvedChartDates);
    assert.deepEqual(
      multiDateFilteredUnconfirmed.map((i) => i.id),
      ['md_n1', 'md_c1'],
      'filterItemsByChartSelection includes items on both clicked date and linked cancellation date'
    );
    assert.equal(
      computeCurrencyTotals(multiDateFilteredUnconfirmed)[0].total,
      13.3,
      'computeCurrencyTotals excludes unconfirmed linked cancellation under multi-date chart filter'
    );
    const multiDateItemsConfirmed = multiDateItemsUnconfirmed.map((i) => (
      i.id === 'md_c1' ? { ...i, is_cancellation_confirmed: true } : i
    ));
    assert.equal(
      Number(computeCurrencyTotals(filterItemsByChartSelection(multiDateItemsConfirmed, null, resolvedChartDates))[0].total.toFixed(2)),
      8.3,
      'computeCurrencyTotals subtracts confirmed linked cancellation under multi-date chart filter'
    );

    store.setChartSelectedDate('2026-11-28', resolvedChartDates);
    assert.equal(store.getState().chartSelectedDate, '2026-11-28', 'store keeps primary chartSelectedDate string');
    assert.deepEqual(store.getState().chartSelectedDates, ['2026-11-28', '2026-11-30'], 'store stores multi-date chartSelectedDates');
    store.setChartSelectedDate(null);
    assert.equal(store.getState().chartSelectedDate, null, 'store clears chartSelectedDate');
    assert.equal(store.getState().chartSelectedDates, null, 'store clears chartSelectedDates');

    // Issue #46: Composable cancellation status & link-graph helpers
    const confirmedCancelItem = { id: 'rf_c1', price: -5, is_cancellation: true, is_cancellation_confirmed: true, linked_item_ids: 'rf_n1' };
    const unconfirmedCancelItem = { id: 'rf_c2', price: -5, is_cancellation: true, is_cancellation_confirmed: false };
    const normalItem = { id: 'rf_n1', price: 10, is_cancellation: false, linked_item_ids: '' };
    assert.equal(isConfirmedCancellation(confirmedCancelItem), true, 'isConfirmedCancellation true for confirmed cancel');
    assert.equal(isConfirmedCancellation(unconfirmedCancelItem), false, 'isConfirmedCancellation false for unconfirmed cancel');
    assert.equal(isConfirmedCancellation(normalItem), false, 'isConfirmedCancellation false for normal item');
    assert.equal(isUnconfirmedCancellation(unconfirmedCancelItem), true, 'isUnconfirmedCancellation true for unconfirmed cancel');
    assert.equal(isUnconfirmedCancellation(confirmedCancelItem), false, 'isUnconfirmedCancellation false for confirmed cancel');
    assert.equal(isUnconfirmedCancellation(normalItem), false, 'isUnconfirmedCancellation false for normal item');
    assert.equal(getEffectiveItemPrice(unconfirmedCancelItem), 0, 'getEffectiveItemPrice returns 0 for unconfirmed cancel');
    assert.equal(getEffectiveItemPrice(confirmedCancelItem), -5, 'getEffectiveItemPrice returns -5 for confirmed cancel');
    assert.equal(getEffectiveItemPrice(normalItem), 10, 'getEffectiveItemPrice returns 10 for normal item');
    const linkItems = [normalItem, confirmedCancelItem];
    assert.deepEqual(getConnectedItemIds(confirmedCancelItem, linkItems), ['rf_n1'], 'getConnectedItemIds returns forward link');
    assert.deepEqual(getConnectedItemIds(normalItem, linkItems), ['rf_c1'], 'getConnectedItemIds returns reverse link');
    assert.deepEqual(getReverseLinkedItemIds('rf_n1', [normalItem, { ...confirmedCancelItem, linked_item_ids: 'rf_n1,rf_c1' }]), ['rf_c1'], 'getReverseLinkedItemIds excludes self');
    const lookup46 = buildConnectedItemLookup(linkItems);
    assert.deepEqual(getConnectedItemIds(normalItem, lookup46), ['rf_c1'], 'getConnectedItemIds resolves O(1) via buildConnectedItemLookup');
    const normalViewInfo = getCancellationViewInfo(normalItem);
    const unconfViewInfo = getCancellationViewInfo(unconfirmedCancelItem);
    const confViewInfo = getCancellationViewInfo(confirmedCancelItem);
    assert.equal(normalViewInfo.isCancel, false, 'getCancellationViewInfo marks normal item false');
    assert.equal(unconfViewInfo.stateClasses, ' is-cancellation', 'getCancellationViewInfo sets unconfirmed stateClasses');
    assert.ok(confViewInfo.stateClasses.includes('is-cancellation-confirmed') && confViewInfo.desktopBadgeHtml.includes('취소 확인'), 'getCancellationViewInfo sets confirmed classes and badge');
    const biAxis = computeBidirectionalAxisLayout(50000, 10000);
    assert.ok(biAxis.hasNegativeBars && biAxis.yMax >= 50000 && biAxis.yMin <= -10000 && biAxis.zeroLineBottomPercent > 0, 'computeBidirectionalAxisLayout computes positive/negative axis layout');
    const mdTokens = tokenizeUpdateMarkdown('# Title\n\n## Sec\n- Item\n  - Sub');
    assert.deepEqual(
      mdTokens.map((t) => t.type),
      ['blank', 'h2', 'li', 'li'],
      'tokenizeUpdateMarkdown strips leading H1 and emits structured block tokens'
    );
    console.log('✓ Stats chart 4-case cancellation rendering & total exclusion verified');

    // Cleanup SSE connection
    sseReq.destroy();
    console.log('✓ Multi-Device Real-Time SSE Synchronization verified (create, update, delete, options)');

    console.log('\n--- All PocketBase Integration Tests Passed! ---\n');
  } finally {
    mockGeminiServer.close();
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
