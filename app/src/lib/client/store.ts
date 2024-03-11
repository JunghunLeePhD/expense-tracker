import type { $Item$Id } from '$lib/data.d';
import { writable } from 'svelte/store';

export const itemsInfo = writable<$Item$Id[]>();

export const priceInfo = writable({ total: 0, current: 0 });

export const optionInfo = writable({
	countries: [''],
	kinds: [''],
	methods: [''],
	owners: ['']
});
