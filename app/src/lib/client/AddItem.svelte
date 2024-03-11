<script lang="ts">
	import { priceInfo, optionInfo } from '$lib/client/store';
	import { createEventDispatcher } from 'svelte';
	import type { $Action, $Item } from '$lib/data.d';

	const { countries, kinds, methods, owners } = $optionInfo;

	let country: string = countries[0],
		kind: string = kinds[0],
		method: string = methods[0],
		owner: string = owners[0],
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

	function onChangePrice() {
		$priceInfo.current = price
			.split(' ')
			.map((val) => +val || 0)
			.reduce((acc, val) => acc + +val, 0);
	}
</script>

<th>
	<select bind:value={country}>
		{#each countries as option}
			<option value={option}>
				{option}
			</option>
		{/each}
	</select>
</th>
<th>
	<input type="date" placeholder="Date" size="20" bind:value={date} />
</th>
<th>
	<select bind:value={kind}>
		{#each kinds as option}
			<option value={option}>
				{option}
			</option>
		{/each}
	</select>
</th>
<th>
	<select bind:value={method}>
		{#each methods as option}
			<option value={option}>
				{option}
			</option>
		{/each}
	</select>
</th>
<th>
	<select bind:value={owner}>
		{#each owners as option}
			<option value={option}>
				{option}
			</option>
		{/each}
	</select>
</th>
<th>
	<input type="string" placeholder="Price" size="10" bind:value={price} on:input={onChangePrice} />
</th>
<th>
	<input type="string" placeholder="Memo" size="15" bind:value={memo} />
</th>
<th>
	<button on:click={addItem}>O</button>
</th>

<style>
	th {
		padding: 20px 0 20px 0;
		opacity: 1;
	}
</style>
