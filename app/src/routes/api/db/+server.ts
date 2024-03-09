import type { $Item$Id, $Item } from '$lib/data.d';
import { addItem, removeItem, showItem, updateItem } from '$lib/server/DB';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from '@sveltejs/kit';

export const POST: RequestHandler = async ({ request }) => {
	const { item, action }: { item: $Item | $Item$Id; action: string } = await request.json();
	if (action == 'update' && 'id' in item) {
		return json(updateItem(item));
	}
	if ('id' in item) {
		return json(removeItem(item));
	}
	return json(addItem(item));
};

export const GET: RequestHandler = async ({ url }) => {
	const { country, date, kind, method, owner, price, memo } = Object.fromEntries(url.searchParams);
	return json(
		showItem({
			country,
			date,
			kind,
			method,
			owner,
			price,
			memo
		})
	);
};
