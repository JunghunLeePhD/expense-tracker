import type { $Item$Id, $Option$Id } from '$lib/data.d.ts';
import type { PageServerLoad } from './$types';
import { showItem, showOption } from '$lib/server/DB';

export const load: PageServerLoad = async (): Promise<{
	items: $Item$Id[];
	selection: any;
}> => {
	const items = showItem();
	const options = showOption();
	return {
		items,
		selection: {
			countries: options
				.filter(({ category }) => category.toLowerCase() == 'country')
				.map(({ option }) => option),
			kinds: options
				.filter(({ category }) => category.toLowerCase() == 'kind')
				.map(({ option }) => option),
			methods: options
				.filter(({ category }) => category.toLowerCase() == 'method')
				.map(({ option }) => option),
			owners: options
				.filter(({ category }) => category.toLowerCase() == 'owner')
				.map(({ option }) => option)
		}
	};
};
