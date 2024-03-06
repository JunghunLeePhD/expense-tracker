import type { $Option$Id, $Option } from '$lib/data.d';
import { addOption, removeOption } from '$lib/server/DB';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from '@sveltejs/kit';

export const POST: RequestHandler = async ({ request }) => {
	const { option }: { option: $Option | $Option$Id } = await request.json();
	if ('id' in option) {
		return json(removeOption(option));
	}
	return json(addOption(option));
};

// export const GET: RequestHandler = async ({ url }) => {
// 	const { country, date, kind, method, owner, price, memo } = Object.fromEntries(url.searchParams);
// 	return json(
// 		showItem({
// 			country,
// 			date,
// 			kind,
// 			method,
// 			owner,
// 			price,
// 			memo
// 		})
// 	);
// };
