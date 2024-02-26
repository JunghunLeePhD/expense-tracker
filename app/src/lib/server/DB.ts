import Database from 'better-sqlite3';
import { DB_PATH } from '$env/static/private';
import type { $Item } from '$lib/data.d';

const db = new Database(DB_PATH, { verbose: console.log });

export function showItems(): $Item[] {
	const sql = `
    SELECT
        *
    FROM
        items
    ORDER BY
        id DESC
    LIMIT 50
  `;
	const stmnt = db.prepare(sql);
	const rows = stmnt.all();
	return rows as $Item[];
}

export function addItem(item: $Item): void {
	const sql = `
    INSERT INTO items 
        (id, country, date, kind, method, owner, price, memo) 
    VALUES 
        (@id, @country, @date, @kind, @method, @owner, @price, @memo) 
 `;
	db.prepare(sql).run(item);
}

export function removeItem(item: $Item): void {
	const sql = `
    DELETE FROM 
        items
    WHERE
        id = @id
 `;
	db.prepare(sql).run({ id: item.id });
}
