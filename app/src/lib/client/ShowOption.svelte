<script lang="ts">
	import type { $Option$Id, $Action } from '$lib/data.d';
	import { createEventDispatcher } from 'svelte';
	export let option: $Option$Id;

	const dispatch = createEventDispatcher<{
		removeOption: { option: $Option$Id; action: $Action };
		// updateOption: { option: $Option$Id; action: $Action };
	}>();

	function removeOption(): void {
		dispatch('removeOption', { option, action: 'remove' });
	}
	// function updateOption(): void {
	// 	dispatch('updateOption', {
	// 		option: {
	// 			...option,
	// 			option: opt
	// 		},
	// 		action: 'update'
	// 	});
	// }
</script>

<tr>
	<td>{option.category}</td>
	<td>{option.option}</td>
	<!-- <td>
		<input type="string" size="15" bind:value={opt} />
	</td> -->
	<!-- <button on:click={updateOption}>U</button> -->
	<td>
		<button on:click={removeOption}>X</button>
	</td>
</tr>
