import type { $Item$Id } from '$lib/data.d.ts';
import type { PageServerLoad } from './$types';
import { showItem } from '$lib/server/DB';

export const load: PageServerLoad = async (): Promise<{ items: $Item$Id[] }> => {
	const items = showItem();
	return {
		items
	};
};
