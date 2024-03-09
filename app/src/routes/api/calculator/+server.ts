import type { $Item$Id } from '$lib/data.d';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from '@sveltejs/kit';

export const POST: RequestHandler = async ({ request }) => {
	const { items }: { items: $Item$Id[] } = await request.json();
	const totalPrice = (items.reduce((acc, { price }) => acc + +price, 0).toFixed(2) || 0) as number;

	return json({ totalPrice });
};
