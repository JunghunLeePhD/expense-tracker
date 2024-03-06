<script lang="ts">
	import type { PageData } from './$types';
	import type { $Option$Id, $Option } from '$lib/data.d';
	import AddOption from '$lib/client/AddOption.svelte';
	import ShowOption from '$lib/client/ShowOption.svelte';

	export let data: PageData;
	let { options }: { options: $Option$Id[] } = data;

	async function handleAddOption(event: CustomEvent<{ option: $Option }>): Promise<void> {
		const { option } = event.detail;

		const res = await fetch('/api/db/option', {
			method: 'POST',
			body: JSON.stringify({ option }),
			headers: {
				'content-type': 'application/json'
			}
		});
		options = await res.json();
	}

	async function handleRemoveOption(event: CustomEvent<{ option: $Option$Id }>): Promise<void> {
		const { option } = event.detail;

		const res = await fetch('/api/db/option', {
			method: 'POST',
			body: JSON.stringify({ option }),
			headers: {
				'content-type': 'application/json'
			}
		});
		options = await res.json();
	}
</script>

<main>
	<table>
		<AddOption {options} on:addOption={handleAddOption} />
		{#each options as option}
			<ShowOption {option} on:removeOption={handleRemoveOption} />
		{/each}
	</table>
</main>

<style>
</style>
