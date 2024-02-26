import type { $Item } from '$lib/data.d.ts';
import type { PageServerLoad } from './$types';
import { showItems } from '$lib/server/DB';

export const load: PageServerLoad = async (): Promise<{ items: $Item[] }> => {
	const items = showItems();
	return {
		items
	};
};
