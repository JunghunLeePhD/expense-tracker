<script lang="ts">
	import type { PageData } from './$types';
	import type { $Item } from '$lib/data.d';
	import { EnumAction } from '$lib/data.d';
	import AddItem from '$lib/client/AddItem.svelte';
	import ShowItem from '$lib/client/ShowItem.svelte';

	export let data: PageData;
	let { items }: { items: $Item[] } = data;

	$: totalPrice = (items.reduce((acc, { price }) => acc + price, 0).toFixed(2) || 0) as number;
	$: addId = items.reduce((acc, { id }) => Math.max(acc, id), 0) + 1;

	async function handleAddItem(event: CustomEvent<{ item: $Item }>): Promise<void> {
		const { item } = event.detail;
		items = [item, ...items];

		await fetch('/api/db', {
			method: 'POST',
			body: JSON.stringify({ action: EnumAction.addItem, item }),
			headers: {
				'content-type': 'application/json'
			}
		});
	}

	async function handleRemoveItem(event: CustomEvent<{ item: $Item }>): Promise<void> {
		const { item } = event.detail;
		items = items.filter(({ id }) => id != item.id);

		await fetch('/api/db', {
			method: 'POST',
			body: JSON.stringify({ action: EnumAction.removeItem, item }),
			headers: {
				'content-type': 'application/json'
			}
		});
	}
</script>

<main>
	<div>
		<p>{totalPrice}</p>
	</div>
	<table>
		<AddItem bind:id={addId} on:addItem={handleAddItem} />

		{#each items as item}
			<ShowItem {item} on:removeItem={handleRemoveItem} />
		{/each}
	</table>
</main>

<style>
</style>
