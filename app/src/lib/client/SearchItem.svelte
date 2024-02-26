<script lang="ts">
	import { createEventDispatcher } from 'svelte';
	const dispatch = createEventDispatcher();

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

<tr>
	<td>
		<input type="string" placeholder="Country" size="10" bind:value={country} />
	</td>
	<td>
		<input type="string" placeholder="Date" size="10" bind:value={date} />
	</td>
	<td>
		<input type="string" placeholder="Kind" size="10" bind:value={kind} />
	</td>
	<td>
		<input type="string" placeholder="Method" size="10" bind:value={method} />
	</td>
	<td>
		<input type="string" placeholder="Owner" size="10" bind:value={owner} />
	</td>
	<td>
		<input type="string" placeholder="Price" size="10" bind:value={price} />
	</td>
	<td>
		<input type="string" placeholder="Memo" size="10" bind:value={memo} />
	</td>
	<td>
		<button on:click={searchItem}>&#128269</button>
		<!-- <button on:click={searchItem}>&#x21bb</button> -->
	</td>
</tr>
