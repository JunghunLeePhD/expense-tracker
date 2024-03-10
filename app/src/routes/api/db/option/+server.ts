import type { $Option$Id, $Option } from '$lib/data.d';
import { addOption, removeOption, updateOption, showOption } from '$lib/server/DB';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from '@sveltejs/kit';

export const POST: RequestHandler = async ({ request }) => {
	const { option, action }: { option: $Option | $Option$Id; action: string } = await request.json();

	if (action == 'update' && 'id' in option) {
		updateOption(option);
		return json('');
	}
	if (action == 'remove' && 'id' in option) {
		removeOption(option);
		return json('');
	}
	if (action == 'add') {
		addOption(option);
		return json('');
	}
	return json('');
};

// export const GET: RequestHandler = async ({ url }) => {
export const GET: RequestHandler = async ({ url }) => {
	return json(showOption());
	// const { country, date, kind, method, owner, price, memo, limit } = Object.fromEntries(
	// 	url.searchParams
	// );
	// return json(
	// 	showItem(
	// 		{
	// 			country,
	// 			date,
	// 			kind,
	// 			method,
	// 			owner,
	// 			price,
	// 			memo
	// 		},
	// 		limit
	// 	)
	// );
};
