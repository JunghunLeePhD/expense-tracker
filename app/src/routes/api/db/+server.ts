import type { $Item } from '$lib/data.d';
import { EnumAction } from '$lib/data.d';
import { addItem, removeItem } from '$lib/server/DB';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from '@sveltejs/kit';

export const POST: RequestHandler = async ({ request }) => {
	const { action, item }: { action: EnumAction; item: $Item } = await request.json();

	switch (action) {
		case EnumAction.addItem:
			addItem(item);
			break;
		case EnumAction.removeItem:
			removeItem(item);
			break;
		default:
			undefined;
	}

	return json(item);
};
