<script lang="ts">
	import { priceInfo, itemsInfo } from '$lib/client/store';
	import { goto } from '$app/navigation';
	import type { $Item$Id, $Action } from '$lib/data.d';

	let items: $Item$Id[] = $itemsInfo;
	itemsInfo.subscribe((val) => (items = val));

	$: $priceInfo.total = (items.reduce((acc, { price }) => acc + +price, 0).toFixed(2) ||
		0) as number;

	function updateItem(item: $Item$Id): void {
		goto(`/${item}`);
	}

	async function removeItem(item: $Item$Id): Promise<void> {
		const is_confirmed = confirm('정말?');
		if (is_confirmed) {
			const data: { item: $Item$Id; action: $Action } = { item, action: 'remove' };
			await fetch('/api/db', {
				method: 'POST',
				body: JSON.stringify(data),
				headers: {
					'content-type': 'application/json'
				}
			});

			const query = new URLSearchParams({
				country: '',
				date: '',
				kind: '',
				method: '',
				owner: '',
				price: '',
				memo: '',
				limit: new Boolean(true).toString()
				// limit: new Boolean(limit).toString()
			});

			await fetch(`/api/db?${query}`)
				.then(async (res) => await res.json())
				.then((res) => itemsInfo.update((_) => res));
		}
	}
</script>

{#each items as item}
	<tr>
		<td>
			{item.country}
		</td>
		<td>
			{item.date}
		</td>
		<td>
			{item.kind}
		</td>
		<td>
			{item.method}
		</td>
		<td>
			{item.owner}
		</td>
		<td>
			{item.price}
		</td>
		<td>
			{item.memo}
		</td>
		<td>
			<button on:click={() => removeItem(item)}>X</button>
			<button on:click={() => updateItem(item)}>U</button>
		</td>
	</tr>
{/each}
