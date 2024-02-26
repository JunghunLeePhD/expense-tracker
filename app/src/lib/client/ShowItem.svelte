<script lang="ts">
	import type { $Item } from '$lib/data.d';
	import { createEventDispatcher } from 'svelte';
	export let item: $Item;

	const dispatch = createEventDispatcher();

	function removeItem(): void {
		dispatch('removeItem', { item });
	}
</script>

<tr>
	<!-- <td>{item.id}</td> -->
	<td>{item.country}</td>
	<td>{item.date}</td>
	<td>{item.kind}</td>
	<td>{item.method}</td>
	<td>{item.owner}</td>
	<td>{item.price}</td>
	<td>{item.memo}</td>
	<button on:click={removeItem}>X</button>
</tr>
