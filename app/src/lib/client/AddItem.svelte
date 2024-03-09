<script lang="ts">
	import { createEventDispatcher } from 'svelte';
	import type { $Action, $Option$Id, $Item } from '$lib/data.d';

	export let options: $Option$Id[];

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

	let country: string = country_options[0],
		kind: string = kind_options[0],
		method: string = method_options[0],
		owner: string = owner_options[0],
		date: string = new Date().toISOString().split('T')[0],
		price: string = '0',
		memo: string = '';

	const dispatch = createEventDispatcher<{ addItem: { item: $Item; action: $Action } }>();
	function addItem() {
		dispatch('addItem', {
			item: {
				country,
				memo,
				price: `${price}`,
				owner,
				method,
				date,
				kind
			},
			action: 'add'
		});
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
		<button on:click={addItem}>O</button>
	</td>
</tr>

<div class="container">
	<div class="content">
		<p>
			{price
				.split(' ')
				.map((val) => +val || 0)
				.reduce((acc, val) => acc + +val, 0)}
		</p>
	</div>
</div>

<style>
	.container {
		position: absolute;
		top: 1vh;
		right: 1vw;
		height: 5vh;
		width: 20vw;
		background-color: skyblue;
		text-align: center;
	}
</style>
