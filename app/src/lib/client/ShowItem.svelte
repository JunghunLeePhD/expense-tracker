<script lang="ts">
	import { goto } from '$app/navigation';
	import type { $Item$Id, $Action } from '$lib/data.d';
	import { createEventDispatcher } from 'svelte';
	export let item: $Item$Id;

	const dispatch = createEventDispatcher<{
		removeItem: { item: $Item$Id; action: $Action };
	}>();

	function updateItem(): void {
		goto(`/${item.id}`);
	}

	function removeItem(): void {
		const is_confirmed = confirm('정말?');
		if (is_confirmed) {
			dispatch('removeItem', { item, action: 'remove' });
		}
	}
</script>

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
		<button on:click={removeItem}>X</button>
		<button on:click={updateItem}>U</button>
	</td>
</tr>
