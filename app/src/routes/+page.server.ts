import type { $Item } from '$lib/data.d.ts';
import type { PageServerLoad } from './$types';
import { getAllItems } from '$lib/server/DB';

export const load: PageServerLoad = async (): Promise<{ items: $Item[] }> => {
	const items = getAllItems();
	return {
		items
	};
};
