<script lang="ts">
	import { goto } from '$app/navigation';
	import type { $Item$Id, $Action } from '$lib/data.d';
	import { createEventDispatcher } from 'svelte';
	import { priceInfo } from '$lib/client/store';

	export let items: $Item$Id[];
	$: $priceInfo.total = (items.reduce((acc, { price }) => acc + +price, 0).toFixed(2) ||
		0) as number;

	const dispatch = createEventDispatcher<{
		removeItem: { item: $Item$Id; action: $Action };
	}>();

	function updateItem(item: $Item$Id): void {
		goto(`/${item}`);
	}

	function removeItem(item: $Item$Id): void {
		const is_confirmed = confirm('정말?');
		if (is_confirmed) {
			dispatch('removeItem', { item, action: 'remove' });
		}
	}
</script>

{#each items as item}
	<tr>
		<td>
			{item.country}
		</td>
		<td>
			{item.date}
		</td>
		<td>
			{item.kind}
		</td>
		<td>
			{item.method}
		</td>
		<td>
			{item.owner}
		</td>
		<td>
			{item.price}
		</td>
		<td>
			{item.memo}
		</td>
		<td>
			<button on:click={() => removeItem(item)}>X</button>
			<button on:click={() => updateItem(item)}>U</button>
		</td>
	</tr>
{/each}
