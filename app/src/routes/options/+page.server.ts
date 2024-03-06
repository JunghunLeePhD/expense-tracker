import type { $Option$Id } from '$lib/data.d.ts';
import type { PageServerLoad } from './$types';
import { showOption } from '$lib/server/DB';

export const load: PageServerLoad = async (): Promise<{
	options: $Option$Id[];
}> => {
	const options = showOption();
	return {
		options
	};
};
