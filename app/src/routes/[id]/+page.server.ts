import type { $Item$Id, $Option$Id } from '$lib/data.d.ts';
import type { PageServerLoad } from './$types';
import { showItem, showOption } from '$lib/server/DB';

export const load: PageServerLoad = async ({
	params
}): Promise<{
	items: $Item$Id[];
	options: $Option$Id[];
}> => {
	const id: number = +params.id;

	const items = showItem({
		id,
		country: '',
		date: '',
		kind: '',
		method: '',
		owner: '',
		price: '',
		memo: ''
	});
	const options: $Option$Id[] = showOption();
	return {
		items,
		options
	};
};
