import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';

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

    const jsRes = await fetch(`${baseUrl}/js/components/expense-app.js`);
    assert.equal(jsRes.status, 200, 'expense-app.js served');
    console.log('✓ PocketBase serving custom Web Components directly from public/');

    // 3. Admin UI endpoint
    const adminRes = await fetch(`${baseUrl}/_/`);
    assert.equal(adminRes.status, 200, 'Admin UI available at /_/');
    console.log('✓ PocketBase Admin Web Dashboard accessible at /_/');

    // 4. Auto-seeded Category Options
    const optRes = await fetch(`${baseUrl}/api/collections/options/records?perPage=50`);
    assert.equal(optRes.status, 200, 'Options API status 200');
    const optData = await optRes.json();
    assert.ok(optData.items.length >= 18, 'All default categories auto-seeded');
    console.log(`✓ Seeded options verified (${optData.items.length} options across Country, Kind, Method, Owner)`);

    // 5. Create Item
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
    assert.ok(createdItem.id, 'Item has PocketBase ID');
    assert.equal(createdItem.price, 35000);
    console.log('✓ Item creation succeeded');

    // 6. Query with Filter
    const filterRes = await fetch(`${baseUrl}/api/collections/items/records?filter=${encodeURIComponent("owner ~ 'Dad' && country ~ 'Korea'")}`);
    assert.equal(filterRes.status, 200, 'Filter query status 200');
    const filterData = await filterRes.json();
    assert.equal(filterData.items.length, 1, 'Filter matches 1 item');
    assert.equal(filterData.items[0].memo, 'Family Dinner');
    console.log('✓ PocketBase filtering query verified');

    // 7. Update Item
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
    console.log('✓ Item update succeeded');

    // 8. Delete Item
    const delRes = await fetch(`${baseUrl}/api/collections/items/records/${createdItem.id}`, {
      method: 'DELETE'
    });
    assert.equal(delRes.status, 204, 'Delete status 204');
    console.log('✓ Item deletion succeeded');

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
