import type { $Item, $Item$Id } from '$lib/data.d';
import { writable } from 'svelte/store';

export const searchInfo = writable<$Item & { limit: string }>({
	country: '',
	date: '',
	kind: '',
	method: '',
	owner: '',
	price: '',
	memo: '',
	limit: 'true'
});
export const itemsInfo = writable<$Item$Id[]>([
	{ id: 0, country: '', date: '', kind: '', method: '', owner: '', price: '', memo: '' }
]);
export const priceInfo = writable<{ total: number; current: number }>({ total: 0, current: 0 });
export const optionInfo = writable<{
	countries: string[];
	kinds: string[];
	methods: string[];
	owners: string[];
}>({ countries: [''], kinds: [''], methods: [''], owners: [''] });
