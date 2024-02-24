import Database from 'better-sqlite3';
import { DB_PATH } from '$env/static/private';
import type { $Item } from '$lib/data.d';

const db = new Database(DB_PATH, { verbose: console.log });

export function getAllItems(limit = 50): $Item[] {
	const sql = `
    SELECT
        *
    FROM
        items
  `;
	const stmnt = db.prepare(sql);
	const rows = stmnt.all({ limit });
	return rows as $Item[];
}
