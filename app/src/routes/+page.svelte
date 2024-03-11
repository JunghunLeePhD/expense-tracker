<script lang="ts">
	import { priceInfo, optionInfo } from '$lib/client/store';
	import { goto } from '$app/navigation';
	import type { PageData } from './$types';
	import type { $Item$Id, $Item, $Option$Id, $Action } from '$lib/data.d';
	import AddItem from '$lib/client/AddItem.svelte';
	import ShowItem from '$lib/client/ShowItem.svelte';
	import SearchItem from '$lib/client/SearchItem.svelte';

	export let data: PageData;
	let { items, selection }: { items: $Item$Id[]; selection: any } = data;
	optionInfo.set(selection);

	let priceInfoValue: { total: number; current: number };
	priceInfo.subscribe((value) => (priceInfoValue = value));

	let dialog = false;
	$: limit = true;

	async function handleAddItem(
		event: CustomEvent<{ item: $Item; action: $Action }>
	): Promise<void> {
		const { item, action } = event.detail;
		await fetch('/api/db', {
			method: 'POST',
			body: JSON.stringify({ item, action }),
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
			limit: new Boolean(limit).toString()
		});
		items = await fetch(`/api/db?${query}`).then(async (res) => await res.json());
	}

	async function handleRemoveItem(
		event: CustomEvent<{ item: $Item$Id; action: $Action }>
	): Promise<void> {
		const { item, action } = event.detail;
		await fetch('/api/db', {
			method: 'POST',
			body: JSON.stringify({ item, action }),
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
			limit: new Boolean(limit).toString()
		});
		items = await fetch(`/api/db?${query}`).then(async (res) => await res.json());
	}

	async function handleSearchItem(event: CustomEvent<{ item: $Item; limit: boolean }>) {
		const { item } = event.detail;
		const { country, date, kind, method, owner, price, memo } = item;
		const query = new URLSearchParams({
			country,
			date,
			kind,
			method,
			owner,
			price,
			memo,
			limit: new Boolean(limit).toString()
		});
		const res = await fetch(`/api/db?${query}`);
		items = await res.json();

		$priceInfo.total = (items.reduce((acc, { price }) => acc + +price, 0).toFixed(2) ||
			0) as number;
	}
</script>

<main>
	<table>
		<tr class="th search" class:hide={dialog}>
			<SearchItem bind:limit on:searchItem={handleSearchItem} />
		</tr>
		<tr class="th add" class:hide={!dialog}>
			<AddItem on:addItem={handleAddItem} />
		</tr>

		{#each items as item}
			<ShowItem {item} on:removeItem={handleRemoveItem} />
		{/each}
	</table>

	<div class="container">
		<div class="search" class:hide={dialog}>
			{priceInfoValue.total}
		</div>
		<div class="add" class:hide={!dialog}>
			{priceInfoValue.current}
		</div>
	</div>
	<div class="dialogbtn">
		<!-- <div>
			<button on:click={() => goto('/options')}>OPT</button>
		</div> -->
		<div>
			<button on:click={() => (dialog = !dialog)}>O</button>
		</div>
	</div>
</main>

<style>
	.container {
		position: fixed;
		bottom: 1vh;
		left: 10vw;
	}
	.th {
		position: -webkit-sticky; /* Safari */
		position: sticky;
		top: 0;
	}
	.search {
		background-color: rgba(255, 0, 0, 0.4);
	}
	.add {
		background-color: rgba(0, 0, 255, 0.4);
	}

	.hide {
		display: none;
	}
	.dialogbtn {
		position: fixed;
		bottom: 1vh;
		left: 1vw;
	}
</style>
