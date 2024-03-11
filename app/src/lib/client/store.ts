import { writable } from 'svelte/store';

export const priceInfo = writable({ total: 0, current: 0 });

export const optionInfo = writable({
	countries: [''],
	kinds: [''],
	methods: [''],
	owners: ['']
});
