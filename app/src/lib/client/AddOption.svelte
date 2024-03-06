<script lang="ts">
	import { createEventDispatcher } from 'svelte';
	import type { $Option } from '$lib/data.d';

	export let options: $Option[];
	const categories = [...new Set(options.map(({ category }) => category))];
	let category: string = categories[0];
	let option: string = '';

	const dispatch = createEventDispatcher();
	function addOption() {
		dispatch('addOption', {
			option: {
				option,
				category
			}
		});
	}
</script>

<tr>
	<td>
		<select bind:value={category}>
			{#each categories as cat}
				<option value={cat}>
					{cat}
				</option>
			{/each}
		</select>
	</td>
	<td>
		<input type="string" placeholder="Option" size="15" bind:value={option} />
	</td>
	<button on:click={addOption}>O</button>
</tr>

<style>
</style>
