<script lang="ts">
	import type { PageData } from './$types';
	import type { $Option$Id, $Option, $Action } from '$lib/data.d';
	import AddOption from '$lib/client/AddOption.svelte';
	import ShowOption from '$lib/client/ShowOption.svelte';

	export let data: PageData;
	let { options }: { options: $Option$Id[] } = data;

	async function handleAddOption(
		event: CustomEvent<{ option: $Option; action: $Action }>
	): Promise<void> {
		const { option, action } = event.detail;
		await fetch('/api/db/option', {
			method: 'POST',
			body: JSON.stringify({ option, action }),
			headers: {
				'content-type': 'application/json'
			}
		});

		options = await fetch(`/api/db/option`).then(async (res) => await res.json());
	}

	async function handleRemoveOption(
		event: CustomEvent<{ option: $Option$Id; action: $Action }>
	): Promise<void> {
		const { option, action } = event.detail;
		await fetch('/api/db/option', {
			method: 'POST',
			body: JSON.stringify({ option, action }),
			headers: {
				'content-type': 'application/json'
			}
		});

		options = await fetch(`/api/db/option`).then(async (res) => await res.json());
	}

	// async function handleUpdateOption(
	// 	event: CustomEvent<{ option: $Option$Id; action: $Action }>
	// ): Promise<void> {
	// 	const { option, action } = event.detail;
	// 	const res = await fetch('/api/db/option', {
	// 		method: 'POST',
	// 		body: JSON.stringify({ option, action }),
	// 		headers: {
	// 			'content-type': 'application/json'
	// 		}
	// 	});
	// 	options = await res.json();
	// }
</script>

<main>
	<div class="navbar">
		<div class="content">
			<a href="/">Home</a>
		</div>
	</div>
	<table>
		<AddOption {options} on:addOption={handleAddOption} />
		{#each options as option}
			<ShowOption {option} on:removeOption={handleRemoveOption} />
			<!-- <ShowOption
				{option}
				on:updateOption={handleUpdateOption}
				on:removeOption={handleRemoveOption}
			/> -->
		{/each}
	</table>
</main>

<style>
	.navbar {
		height: 5vh;
		display: flex;
		justify-content: center;
		align-items: center;
	}
</style>
