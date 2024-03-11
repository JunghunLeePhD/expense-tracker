import type { $Item, $Item$Id } from '$lib/data.d';
import { writable } from 'svelte/store';

export const searchInfo = writable<$Item & { limit: string }>();
export const itemsInfo = writable<$Item$Id[]>();
export const priceInfo = writable<{ total: number; current: number }>();
// export const priceInfo = writable<{ total: number; current: number }>({ total: 0, current: 0 });
export const optionInfo = writable({
	countries: [''],
	kinds: [''],
	methods: [''],
	owners: ['']
});
