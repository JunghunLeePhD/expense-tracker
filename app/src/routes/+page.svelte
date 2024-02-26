<script lang="ts">
	import type { PageData } from './$types';
	import type { $Item$Id, $Item } from '$lib/data.d';
	import AddItem from '$lib/client/AddItem.svelte';
	import ShowItem from '$lib/client/ShowItem.svelte';

	export let data: PageData;
	let { items }: { items: $Item$Id[] } = data;

	$: totalPrice = (items.reduce((acc, { price }) => acc + price, 0).toFixed(2) || 0) as number;

	async function handleAddItem(event: CustomEvent<{ item: $Item }>): Promise<void> {
		const { item } = event.detail;

		const res = await fetch('/api/db', {
			method: 'POST',
			body: JSON.stringify({ item }),
			headers: {
				'content-type': 'application/json'
			}
		});
		items = await res.json();
	}

	async function handleRemoveItem(event: CustomEvent<{ item: $Item$Id }>): Promise<void> {
		const { item } = event.detail;

		const res = await fetch('/api/db', {
			method: 'POST',
			body: JSON.stringify({ item }),
			headers: {
				'content-type': 'application/json'
			}
		});
		items = await res.json();
	}

	// $: keyword = '';

	// async function searchItem() {
	// 	const item = { country: keyword };
	// 	const res = await fetch(`/api/db?${new URLSearchParams(item)}`);
	// 	items = await res.json();
	// }
</script>

<main>
	<div>
		<p>{totalPrice}</p>
	</div>
	<table>
		<!-- <input type="string" placeholder="Keyword" size="10" bind:value={keyword} />
		<button on:click={searchItem}>Search</button> -->
		<AddItem on:addItem={handleAddItem} />

		{#each items as item}
			<ShowItem {item} on:removeItem={handleRemoveItem} />
		{/each}
	</table>
</main>

<style>
</style>
