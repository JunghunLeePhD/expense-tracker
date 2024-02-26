import type { $Item$Id } from '$lib/data.d.ts';
import type { PageServerLoad } from './$types';
import { showItems } from '$lib/server/DB';

export const load: PageServerLoad = async (): Promise<{ items: $Item$Id[] }> => {
	const items = showItems();
	return {
		items
	};
};
