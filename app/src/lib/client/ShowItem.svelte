<script lang="ts">
	import type { $Item$Id, $Action } from '$lib/data.d';
	import { createEventDispatcher } from 'svelte';
	export let item: $Item$Id;

	const dispatch = createEventDispatcher<{
		updateItem: { item: $Item$Id; action: $Action };
		removeItem: { item: $Item$Id; action: $Action };
	}>();

	function updateItem(): void {
		dispatch('updateItem', {
			item,
			action: 'update'
		});
		alert('Update complete!');
	}
	function removeItem(): void {
		dispatch('removeItem', { item, action: 'remove' });
	}
</script>

<tr>
	<td>{item.country}</td>
	<!-- <td>
		<input type="string" size="7" bind:value={item.country} />
	</td> -->
	<td>
		<input type="date" size="15" bind:value={item.date} />
	</td>
	<td>{item.kind}</td>
	<!-- <td>
		<input type="string" size="10" bind:value={item.kind} />
	</td> -->

	<td>{item.method}</td>
	<!-- <td>
		<input type="string" size="7" bind:value={item.method} />
	</td> -->
	<td>{item.owner}</td>
	<!-- <td>
		<input type="string" size="4" bind:value={item.owner} />
	</td> -->
	<td>
		<input type="string" size="10" bind:value={item.price} />
	</td>

	<td>
		<input type="string" placeholder="" size="15" bind:value={item.memo} />
	</td>

	<td>
		<button on:click={updateItem}>U</button>
		<button on:click={removeItem}>X</button>
	</td>
</tr>
