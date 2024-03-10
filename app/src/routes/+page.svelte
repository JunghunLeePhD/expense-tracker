<script lang="ts">
	import type { PageData } from './$types';
	import type { $Item$Id, $Item, $Option$Id, $Action } from '$lib/data.d';
	import AddItem from '$lib/client/AddItem.svelte';
	import ShowItem from '$lib/client/ShowItem.svelte';
	import SearchItem from '$lib/client/SearchItem.svelte';

	export let data: PageData;
	let { items, options }: { items: $Item$Id[]; options: $Option$Id[] } = data;
	$: limit = true;
	$: totalPrice = (items.reduce((acc, { price }) => acc + +price, 0).toFixed(2) || 0) as number;

	async function handleAddItem(
		event: CustomEvent<{ item: $Item; action: $Action }>
	): Promise<void> {
		const { item, action } = event.detail;
		await fetch('/api/db', {
			method: 'POST',
			body: JSON.stringify({ item, action }),
			headers: {
				'content-type': 'application/json'
			}
		});

		const query = new URLSearchParams({
			country: '',
			date: '',
			kind: '',
			method: '',
			owner: '',
			price: '',
			memo: '',
			limit: new Boolean(limit).toString()
		});
		items = await fetch(`/api/db?${query}`).then(async (res) => await res.json());
	}

	async function handleRemoveItem(
		event: CustomEvent<{ item: $Item$Id; action: $Action }>
	): Promise<void> {
		const { item, action } = event.detail;
		await fetch('/api/db', {
			method: 'POST',
			body: JSON.stringify({ item, action }),
			headers: {
				'content-type': 'application/json'
			}
		});

		const query = new URLSearchParams({
			country: '',
			date: '',
			kind: '',
			method: '',
			owner: '',
			price: '',
			memo: '',
			limit: new Boolean(limit).toString()
		});
		items = await fetch(`/api/db?${query}`).then(async (res) => await res.json());
	}

	async function handleSearchItem(event: CustomEvent<{ item: $Item; limit: boolean }>) {
		const { item } = event.detail;
		const { country, date, kind, method, owner, price, memo } = item;
		const query = new URLSearchParams({
			country,
			date,
			kind,
			method,
			owner,
			price,
			memo,
			limit: new Boolean(limit).toString()
		});
		const res = await fetch(`/api/db?${query}`);
		items = await res.json();
	}
</script>

<main>
	<div class="navbar">
		<div class="content">
			<a href="/options">Option</a>
		</div>
	</div>
	<table>
		<SearchItem bind:limit on:searchItem={handleSearchItem} />
		<AddItem {options} on:addItem={handleAddItem} />
		{#each items as item}
			<ShowItem {item} on:removeItem={handleRemoveItem} />
		{/each}
	</table>

	<div class="container">
		<div class="content">
			<p>{totalPrice}</p>
		</div>
	</div>
</main>

<style>
	.navbar {
		height: 5vh;
		display: flex;
		justify-content: center;
		align-items: center;
	}
	.container {
		position: absolute;
		top: 1vh;
		left: 1vw;
		height: 5vh;
		width: 20vw;
		background-color: rosybrown;
		text-align: center;
	}
</style>
