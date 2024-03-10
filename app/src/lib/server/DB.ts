import Database from 'better-sqlite3';
import { DB_PATH } from '$env/static/private';
import type { $Item$Id, $Item, $Option, $Option$Id } from '$lib/data.d';

const db = new Database(DB_PATH, { verbose: console.log });

export function updateItem(item: $Item$Id): void {
	const sql = `
	UPDATE 
		items
	SET
	 	country = @country,
		date = @date,
		kind = @kind,
		method = @method,
		owner = @owner,
		price = @price,
		memo = @memo
	WHERE
		id = @id
	`;
	db.prepare(sql).run(item);
	return;
}

export function updateOption(opt: $Option$Id): void {
	const sql = `
	UPDATE 
		options
	SET
		option = @option
	WHERE
		id = @id
	`;
	db.prepare(sql).run({ option: opt.option, id: opt.id });

	return;
}

export function removeItem(item: $Item$Id): void {
	const sql = `
    DELETE FROM 
        items
    WHERE
        id = @id
 `;
	db.prepare(sql).run({ id: item.id });
	return;
}

export function removeOption(opt: $Option$Id): void {
	const sql = `
    DELETE FROM 
        options
    WHERE
        id = @id
 `;
	db.prepare(sql).run({ id: opt.id });
	return;
}

export function addItem(item: $Item): void {
	const sql = `
    INSERT INTO items 
        (country, date, kind, method, owner, price, memo) 
    VALUES 
        (@country, @date, @kind, @method, @owner, @price, @memo) 
 `;
	const { country, date, kind, method, owner, price, memo } = item;
	console.log(price);
	db.prepare(sql).run({
		country,
		date,
		kind,
		method,
		owner,
		price: price
			.split(' ')
			.map((val) => +val || 0)
			.reduce((acc, val) => acc + +val, 0),
		memo
	});
	return;
}

export function addOption(opt: $Option): void {
	const sql = `
    INSERT INTO options 
        (option, category)
    VALUES 
        (@option, @category)
 `;
	const { option, category } = opt;
	db.prepare(sql).run({
		option,
		category: category.toLowerCase()
	});
	return;
}

export function showItem(
	item: $Item$Id = {
		id: 0,
		country: '',
		date: '',
		kind: '',
		method: '',
		owner: '',
		price: '',
		memo: ''
	},
	limit = 'true'
): $Item$Id[] {
	const { id, country, date, kind, method, owner, price, memo } = item;
	const [id_min, id_max] = id ? [id, id] : [1, Number.MAX_SAFE_INTEGER];
	const [country_fst, country_snd] = country
		? [...country.split(' '), ...country.split(' ')].slice(0, 2)
		: ['', ''];
	const [date_min, date_max] = date
		? [...date.split(' '), '2099-12-31'].slice(0, 2)
		: ['2000-01-01', '2099-12-31'];
	const [price_min, price_max] = price
		? [...price.split(' '), `${Number.MAX_SAFE_INTEGER}`].slice(0, 2).map((val) => +val)
		: [`-${Number.MAX_SAFE_INTEGER}`, `${Number.MAX_SAFE_INTEGER}`];
	const [kind_fst, kind_snd] = kind
		? [...kind.split(' '), ...kind.split(' ')].slice(0, 2)
		: ['', ''];
	const [method_fst, method_snd] = method
		? [...method.split(' '), ...method.split(' ')].slice(0, 2)
		: ['', ''];
	const [memo_fst, memo_snd] = memo
		? [...memo.split(' '), ...memo.split(' ')].slice(0, 2)
		: ['', ''];

	const sql = `
    SELECT
        *
    FROM
        items
    WHERE
		(ID >= ? AND ID <= ?)
		AND
        (country LIKE ? OR country LIKE ?)
        AND
        (kind LIKE ? OR kind LIKE ?)
        AND
        (method LIKE ? OR method LIKE?)
        AND
        owner LIKE ?
        AND
        (memo LIKE ? OR memo LIKE ?)
        AND
        date >= date(?) AND date <= date(?)
        AND
        price >= ? AND price <= ?
    ORDER BY
        date DESC,
        id DESC
	LIMIT
		?
`;
	const rows = db
		.prepare(sql)
		.bind(
			id_min,
			id_max,
			`%${country_fst}%`,
			`%${country_snd}%`,
			`%${kind_fst}%`,
			`%${kind_snd}%`,
			`%${method_fst}%`,
			`%${method_snd}%`,
			`%${owner}%`,
			`%${memo_fst}%`,
			`%${memo_snd}%`,
			date_min,
			date_max,
			price_min,
			price_max,
			limit == 'true' ? 1000 : Number.MAX_SAFE_INTEGER
		)
		.all();
	return rows as $Item$Id[];
}

export function showOption(): $Option$Id[] {
	const sql = `
		SELECT
			*
		FROM
			options
		ORDER BY
			category ASC,
			option ASC
	`;
	const rows = db.prepare(sql).all() as $Option$Id[];
	return rows.map(({ id, option, category }) => {
		return { id, option, category: category[0].toUpperCase() + category.slice(1) };
	});
}
