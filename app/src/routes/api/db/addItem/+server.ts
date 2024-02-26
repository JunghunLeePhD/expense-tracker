import type { $Item } from '$lib/data.d';
import { addItem } from '$lib/server/DB';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from '@sveltejs/kit';

export const POST: RequestHandler = async ({ request }) => {
	const { item }: { item: $Item } = await request.json();
	addItem(item);
	return json(item);
};
