#!/usr/bin/env node

/**
 * CLI Migration Tool for ExpenseTracker
 * Migrates data from previous version SQLite database into PocketBase
 *
 * Usage:
 *   node bin/migrate-legacy.js [path/to/legacy/db.sqlite] [--url=http://localhost:8193]
 */

import path from 'node:path';
import fs from 'node:fs';

const args = process.argv.slice(2);
let dbPath = './data/db.sqlite';
let pbUrl = process.env.POCKETBASE_URL || 'http://localhost:8193';

for (const arg of args) {
  if (arg.startsWith('--url=')) {
    pbUrl = arg.split('=')[1].trim();
  } else if (!arg.startsWith('--')) {
    dbPath = arg.trim();
  }
}

const resolvedPath = path.resolve(process.cwd(), dbPath);

console.log('====================================================');
console.log(' ExpenseTracker Legacy SQLite Data Migration Tool');
console.log('====================================================');
console.log(`- Database path: ${resolvedPath}`);
console.log(`- Target server: ${pbUrl}`);
console.log('----------------------------------------------------');

if (!fs.existsSync(resolvedPath)) {
  console.warn(`[Warning] Database file not found at: ${resolvedPath}`);
  console.log('Please ensure the legacy database file exists, or specify its path:');
  console.log('  npm run migrate /path/to/db.sqlite\n');
}

async function runMigration() {
  try {
    console.log('Initiating migration request to PocketBase...');
    const res = await fetch(`${pbUrl}/api/migrate-legacy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: resolvedPath })
    });

    const result = await res.json().catch(() => ({}));

    if (!res.ok) {
      console.error(`\n❌ Migration failed (Status ${res.status}):`, result.error || result.message || res.statusText);
      process.exit(1);
    }

    console.log('\n✓ Migration Succeeded!');
    console.log(`  - Items imported:      ${result.itemsMigrated || 0}`);
    console.log(`  - Categories imported: ${result.optionsMigrated || 0}`);
    console.log(`  - Duplicates skipped:  ${result.skippedDuplicates || 0}`);
    console.log('====================================================\n');
  } catch (err) {
    console.error('\n❌ Error connecting to PocketBase server:', err.message);
    console.log('Make sure PocketBase is running (npm run dev or docker compose up).');
    process.exit(1);
  }
}

runMigration();
