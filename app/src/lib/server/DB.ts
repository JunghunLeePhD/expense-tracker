import Database from 'better-sqlite3';
import { DB_PATH } from '$env/static/private';
import type { $Item$Id, $Item } from '$lib/data.d';

const db = new Database(DB_PATH, { verbose: console.log });

export function showItems(): $Item$Id[] {
	const sql = `
    SELECT
        *
    FROM
        items
    ORDER BY
        date DESC,
        id DESC
  `;
	const rows = db.prepare(sql).all();
	return rows as $Item$Id[];
}

export function addItem(item: $Item): $Item$Id[] {
	const sql = `
    INSERT INTO items 
        (country, date, kind, method, owner, price, memo) 
    VALUES 
        (@country, @date, @kind, @method, @owner, @price, @memo) 
 `;
	db.prepare(sql).run(item);
	return showItems();
}

export function removeItem(item: $Item$Id): $Item$Id[] {
	const sql = `
    DELETE FROM 
        items
    WHERE
        id = @id
 `;
	db.prepare(sql).run({ id: item.id });
	return showItems();
}

// export function showItem(item: $Item): $Item[] {
// 	const sql = `
//     SELECT
//         *
//     FROM
//         items
//     WHERE
//         country = ?
//     ORDER BY
//         date DESC,
//         id DESC
// `;
// 	const rows = db.prepare(sql).bind(item.country).all();
// 	return rows as $Item[];
// }
