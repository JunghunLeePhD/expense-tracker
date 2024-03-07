<script lang="ts">
	import type { $Option$Id } from '$lib/data.d';
	import { createEventDispatcher } from 'svelte';
	export let option: $Option$Id;
	$: opt = option.option;

	const dispatch = createEventDispatcher();

	function removeOption(): void {
		dispatch('removeOption', { option });
	}
	function updateOption(): void {
		dispatch('updateOption', {
			option: {
				...option,
				option: opt
			}
		});
	}
</script>

<tr>
	<td>{option.category}</td>
	<td>
		<input type="string" placeholder="Option" size="15" bind:value={opt} />
	</td>
	<!-- <button on:click={updateOption}>U</button> -->
	<button on:click={removeOption}>X</button>
</tr>
