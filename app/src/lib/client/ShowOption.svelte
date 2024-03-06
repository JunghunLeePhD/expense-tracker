<script lang="ts">
	import type { $Option$Id } from '$lib/data.d';
	import { createEventDispatcher } from 'svelte';
	export let option: $Option$Id;

	const dispatch = createEventDispatcher();

	function removeOption(): void {
		dispatch('removeOption', { option });
	}
</script>

<tr>
	<td>{option.category}</td>
	<td>{option.option}</td>
	<button on:click={removeOption}>X</button>
</tr>
