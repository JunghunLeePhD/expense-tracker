<script lang="ts">
	import { createEventDispatcher } from 'svelte';
	import type { $Option, $Action } from '$lib/data.d';

	export let options: $Option[];
	const categories = [...new Set(options.map(({ category }) => category))];
	let cat: string = categories[0];
	let opt: string = '';

	const dispatch = createEventDispatcher<{ addOption: { option: $Option; action: $Action } }>();
	function addOption() {
		dispatch('addOption', {
			option: {
				category: cat,
				option: opt
			},
			action: 'add'
		});
	}
</script>

<tr>
	<td>
		<select bind:value={cat}>
			{#each categories as category}
				<option value={category}>
					{category}
				</option>
			{/each}
		</select>
	</td>
	<td>
		<input type="string" placeholder="Option" size="15" bind:value={opt} />
	</td>
	<td>
		<button on:click={addOption}>O</button>
	</td>
</tr>

<style>
</style>
