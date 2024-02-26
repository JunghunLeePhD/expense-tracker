<script lang="ts">
	import type { PageData } from './$types';
	import type { $Item } from '$lib/data.d';
	import AddItem from '$lib/client/AddItem.svelte';

	export let data: PageData;
	let { items }: { items: $Item[] } = data;

	$: totalPrice = (items.reduce((acc, { price }) => acc + price, 0).toFixed(2) || 0) as number;
	$: id = items.reduce((acc, { id }) => Math.max(acc, id), 0) + 1;

	async function handleAddItem(event: CustomEvent<{ item: $Item }>): Promise<void> {
		const { item } = event.detail;
		items = [item, ...items];

		await fetch('/api/db/addItem', {
			method: 'POST',
			body: JSON.stringify({ item }),
			headers: {
				'content-type': 'application/json'
			}
		});
	}

	function hideItem(item_id: number): void {
		items = items.filter((item) => item.id != item_id);
	}
</script>

<main>
	<div>
		<p>{totalPrice}</p>
	</div>
	<table>
		<AddItem bind:id on:addItem={handleAddItem} />

		{#each items as item}
			<tr>
				<td>{item.id}</td>
				<td>{item.country}</td>
				<td>{item.date}</td>
				<td>{item.kind}</td>
				<td>{item.method}</td>
				<td>{item.owner}</td>
				<td>{item.price}</td>
				<td>{item.memo}</td>
				<button on:click={() => hideItem(item.id)}>X</button>
			</tr>
		{/each}
	</table>
</main>

<style>
</style>
