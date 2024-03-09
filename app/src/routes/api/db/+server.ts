import type { $Item$Id, $Item, $Action } from '$lib/data.d';
import { addItem, removeItem, showItem, updateItem } from '$lib/server/DB';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from '@sveltejs/kit';

export const POST: RequestHandler = async ({ request }) => {
	const { item, action }: { item: $Item | $Item$Id; action: $Action } = await request.json();
	if (action == 'update' && 'id' in item) {
		return json(updateItem(item));
	}
	if (action == 'remove' && 'id' in item) {
		return json(removeItem(item));
	}
	if (action == 'add') {
		return json(addItem(item));
	}
	return json('');
};

export const GET: RequestHandler = async ({ url }) => {
	const { country, date, kind, method, owner, price, memo, limit } = Object.fromEntries(
		url.searchParams
	);
	return json(
		showItem(
			{
				country,
				date,
				kind,
				method,
				owner,
				price,
				memo
			},
			limit
		)
	);
};
