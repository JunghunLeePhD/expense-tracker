import type { $Item$Id, $Option } from '$lib/data.d.ts';
import type { PageServerLoad } from './$types';
import { showItem, showOption } from '$lib/server/DB';

export const load: PageServerLoad = async (): Promise<{
	items: $Item$Id[];
	options: $Option[];
}> => {
	const items = showItem();
	const options = showOption();
	return {
		items,
		options
	};
};
