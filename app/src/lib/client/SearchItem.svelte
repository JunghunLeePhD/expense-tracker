<script lang="ts">
	import { itemsInfo, searchInfo } from '$lib/client/store';

	let searchValue = {
		country: '',
		date: '',
		kind: '',
		method: '',
		owner: '',
		price: '',
		memo: '',
		...{ limit: true }
	};

	$: $searchInfo = {
		...searchValue,
		...{ limit: new Boolean(searchValue.limit).toString() }
	};
	async function searchItem() {
		await fetch(`/api/db?${new URLSearchParams($searchInfo)}`)
			.then(async (res) => await res.json())
			.then((res) => itemsInfo.update((_) => res));
	}
</script>

<th>
	<input type="string" placeholder="Country" size="10" bind:value={searchValue.country} />
</th>
<th>
	<input type="string" placeholder="Date" size="20" bind:value={searchValue.date} />
</th>
<th>
	<input type="string" placeholder="Kind" size="11" bind:value={searchValue.kind} />
</th>
<th>
	<input type="string" placeholder="Method" size="9" bind:value={searchValue.method} />
</th>
<th>
	<input type="string" placeholder="Owner" size="6" bind:value={searchValue.owner} />
</th>
<th>
	<input type="string" placeholder="Price" size="10" bind:value={searchValue.price} />
</th>
<th>
	<input type="string" placeholder="Memo" size="15" bind:value={searchValue.memo} />
</th>
<th>
	<button on:click={searchItem}>&#128269</button>
	<input type="checkbox" bind:checked={searchValue.limit} />
</th>

<style>
	th {
		padding: 20px 0 20px 0;
		opacity: 1;
	}
</style>
