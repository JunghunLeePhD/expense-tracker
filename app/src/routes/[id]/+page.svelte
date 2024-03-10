<script lang="ts">
	import { goto } from '$app/navigation';
	import type { $Action, $Item$Id } from '$lib/data';
	import type { PageData } from './$types';
	export let data: PageData;
	const { items, options } = data;
	const item: $Item$Id = items[0];
	const action: $Action = 'update';
	let { country, date, kind, method, owner, price, memo } = item;

	const country_options = options
		.filter(({ category }) => category.toLowerCase() == 'country')
		.map(({ option }) => option);
	const kind_options = options
		.filter(({ category }) => category.toLowerCase() == 'kind')
		.map(({ option }) => option);
	const method_options = options
		.filter(({ category }) => category.toLowerCase() == 'method')
		.map(({ option }) => option);
	const owner_options = options
		.filter(({ category }) => category.toLowerCase() == 'owner')
		.map(({ option }) => option);

	async function updateItem() {
		await fetch('/api/db', {
			method: 'POST',
			body: JSON.stringify({
				item: { id: item.id, country, date, kind, method, owner, price, memo },
				action
			}),
			headers: {
				'content-type': 'application/json'
			}
		});

		goto('/');
	}
</script>

<tr>
	<td>
		<select bind:value={country}>
			{#each country_options as option}
				<option value={option}>
					{option}
				</option>
			{/each}
		</select>
	</td>
	<td>
		<input type="date" placeholder="Date" size="15" bind:value={date} />
	</td>
	<td>
		<select bind:value={kind}>
			{#each kind_options as option}
				<option value={option}>
					{option}
				</option>
			{/each}
		</select>
	</td>
	<td>
		<select bind:value={method}>
			{#each method_options as option}
				<option value={option}>
					{option}
				</option>
			{/each}
		</select>
	</td>
	<td>
		<select bind:value={owner}>
			{#each owner_options as option}
				<option value={option}>
					{option}
				</option>
			{/each}
		</select>
	</td>
	<td>
		<input type="string" placeholder="Price" size="10" bind:value={price} />
	</td>
	<td>
		<input type="string" placeholder="Memo" size="15" bind:value={memo} />
	</td>
	<td>
		<button on:click={updateItem}>O</button>
	</td>
</tr>
