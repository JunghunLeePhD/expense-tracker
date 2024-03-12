<script lang="ts">
	import { itemsInfo, searchInfo } from '$lib/client/store';

	let limit: boolean = true;
	$: $searchInfo.limit = new Boolean(limit).toString();
	async function searchItem() {
		$itemsInfo = await fetch(`/api/db?${new URLSearchParams($searchInfo)}`).then(
			async (res) => await res.json()
		);
	}
</script>

<th>
	<input type="string" placeholder="Country" size="10" bind:value={$searchInfo.country} />
</th>
<th>
	<input type="string" placeholder="Date" size="20" bind:value={$searchInfo.date} />
</th>
<th>
	<input type="string" placeholder="Kind" size="11" bind:value={$searchInfo.kind} />
</th>
<th>
	<input type="string" placeholder="Method" size="9" bind:value={$searchInfo.method} />
</th>
<th>
	<input type="string" placeholder="Owner" size="6" bind:value={$searchInfo.owner} />
</th>
<th>
	<input type="string" placeholder="Price" size="10" bind:value={$searchInfo.price} />
</th>
<th>
	<input type="string" placeholder="Memo" size="15" bind:value={$searchInfo.memo} />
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
