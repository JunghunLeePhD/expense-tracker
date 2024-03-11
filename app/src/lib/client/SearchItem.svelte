<script lang="ts">
	import { createEventDispatcher } from 'svelte';
	const dispatch = createEventDispatcher();
	export let limit: boolean;

	let country: string = '',
		date: string = '',
		kind: string = '',
		method: string = '',
		owner: string = '',
		price: string = '',
		memo: string = '';

	function searchItem() {
		dispatch('searchItem', { item: { country, kind, date, method, owner, price, memo } });
	}
</script>

<th>
	<input type="string" placeholder="Country" size="10" bind:value={country} />
</th>
<th>
	<input type="string" placeholder="Date" size="20" bind:value={date} />
</th>
<th>
	<input type="string" placeholder="Kind" size="11" bind:value={kind} />
</th>
<th>
	<input type="string" placeholder="Method" size="9" bind:value={method} />
</th>
<th>
	<input type="string" placeholder="Owner" size="6" bind:value={owner} />
</th>
<th>
	<input type="string" placeholder="Price" size="10" bind:value={price} />
</th>
<th>
	<input type="string" placeholder="Memo" size="15" bind:value={memo} />
</th>
<th>
	<button on:click={searchItem}>&#128269</button>
	<input type="checkbox" bind:checked={limit} />
</th>

<style>
	th {
		padding: 20px 0 20px 0;
		opacity: 1;
	}
</style>
