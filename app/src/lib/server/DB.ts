import Database from 'better-sqlite3';
import { DB_PATH } from '$env/static/private';
import type { $Item$Id, $Item } from '$lib/data.d';

const db = new Database(DB_PATH, { verbose: console.log });

export function addItem(item: $Item): $Item$Id[] {
	const sql = `
    INSERT INTO items 
        (country, date, kind, method, owner, price, memo) 
    VALUES 
        (@country, @date, @kind, @method, @owner, @price, @memo) 
 `;
	db.prepare(sql).run(item);
	return showItem();
}

export function removeItem(item: $Item$Id): $Item$Id[] {
	const sql = `
    DELETE FROM 
        items
    WHERE
        id = @id
 `;
	db.prepare(sql).run({ id: item.id });
	return showItem();
}

export function showItem(
	item: $Item = {
		country: '',
		date: '',
		kind: '',
		method: '',
		owner: '',
		price: '',
		memo: ''
	}
): $Item$Id[] {
	const { country, date, kind, method, owner, price, memo } = item;
	const [date_min, date_max] = date
		? [...date.split(' '), '2099-12-31'].slice(0, 2)
		: ['2000-01-01', '2099-12-31'];
	const [price_min, price_max] = price
		? [...price.split(' '), `${Number.MAX_SAFE_INTEGER}`].slice(0, 2).map((val) => +val)
		: [`-${Number.MAX_SAFE_INTEGER}`, `${Number.MAX_SAFE_INTEGER}`];

	const sql = `
    SELECT
        *
    FROM
        items
    WHERE
        country LIKE ?
        AND
        kind LIKE ?
        AND
        method LIKE ?
        AND
        owner LIKE ?
        AND
        memo LIKE ?
        AND
        date >= date(?) AND date <= date(?)
        AND
        price >= ? AND price <= ?
    ORDER BY
        date DESC,
        id DESC
`;
	const rows = db
		.prepare(sql)
		.bind(
			`%${country}%`,
			`%${kind}%`,
			`%${method}%`,
			`%${owner}%`,
			`%${memo}%`,
			date_min,
			date_max,
			price_min,
			price_max
		)
		.all();
	return rows as $Item$Id[];
}
