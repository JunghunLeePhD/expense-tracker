<script lang="ts">
	import { itemsInfo, priceInfo, optionInfo } from '$lib/client/store';
	import { goto } from '$app/navigation';
	import type { PageData } from './$types';
	import type { $Item$Id, $Item, $Option$Id } from '$lib/data.d';
	import AddItem from '$lib/client/AddItem.svelte';
	import ShowItem from '$lib/client/ShowItem.svelte';
	import SearchItem from '$lib/client/SearchItem.svelte';

	export let data: PageData;
	let { items, selection }: { items: $Item$Id[]; selection: any } = data;
	itemsInfo.set(items);
	optionInfo.set(selection);
	priceInfo.set({ total: 0, current: 0 });

	let dialog = false;
</script>

<main>
	<table>
		<tr class="th search" class:hide={dialog}>
			<SearchItem />
		</tr>
		<tr class="th add" class:hide={!dialog}>
			<AddItem />
		</tr>
		<ShowItem />
	</table>

	<div class="container">
		<div class="search" class:hide={dialog}>
			{$priceInfo.total}
		</div>
		<div class="add" class:hide={!dialog}>
			{$priceInfo.current}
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
