<script lang="ts">
	import { itemsInfo, priceInfo, optionInfo } from '$lib/client/store';
	import { goto } from '$app/navigation';
	import type { PageData } from './$types';
	import type { $Item$Id, $Item, $Option$Id } from '$lib/data.d';
	import AddItem from '$lib/client/AddItem.svelte';
	import ShowItem from '$lib/client/ShowItem.svelte';
	import SearchItem from '$lib/client/SearchItem.svelte';
	import { afterUpdate } from 'svelte';

	export let data: PageData;
	let { items, selection }: { items: $Item$Id[]; selection: any } = data;
	itemsInfo.set(items);
	optionInfo.set(selection);

	let dialog = false;
	function toggleDialog() {
		dialog = !dialog;
	}

	function onKeyDown(event: KeyboardEvent): void {
		switch (event.key) {
			case 'Control':
				toggleDialog();
				break;
		}
	}

	let alertBox: any;
	let timer: any;
	$: stopper = (dialog || !dialog) as boolean;

	afterUpdate(() => {
		if (timer) {
			clearTimeout(timer);
		}
		if (stopper) {
			alertBox.style.opacity = '1';
			alertBox.style.zIndex = '1';
			timer = setTimeout(() => {
				alertBox.style.opacity = '0';
				alertBox.style.zIndex = '-1';
				stopper = false;
			}, 500);
		}
	});
</script>

<svelte:window on:keydown={onKeyDown} />
<body>
	<div class={dialog ? 'alert add' : 'alert search'} bind:this={alertBox}>
		<div class:hide={dialog}>
			<p>검색</p>
		</div>
		<div class:hide={!dialog}>
			<p>추가</p>
		</div>
	</div>
	<div class="container">
		<div class="header sticky">
			<div class={dialog ? 'mode search' : 'mode add'} on:click={() => toggleDialog()} />
		</div>
		<div class="main">
			<div class="table">
				<table>
					<tr class="search sticky" class:hide={dialog}>
						<SearchItem />
					</tr>
					<tr class="add sticky" class:hide={!dialog}>
						<AddItem />
					</tr>
					<ShowItem />
				</table>
			</div>
			<div class="info">
				<div class="search" class:hide={dialog}>
					{$priceInfo.total}
				</div>
				<div class="add" class:hide={!dialog}>
					{$priceInfo.current}
				</div>
			</div>
		</div>
	</div>
</body>

<style>
	th {
		/* width: 5vw; */
	}
	.alert {
		font-family: Arial, Helvetica, sans-serif;
		text-align: center;
		font-weight: 900;
		font-size: 9em;
		color: black;

		display: flex;
		justify-content: center;
		align-items: center;

		-webkit-text-stroke-width: 0.05rem;
		-webkit-text-stroke-color: white;
	}
	.alert {
		position: fixed;

		display: flex;
		justify-content: center;
		align-items: center;

		height: 50vh;
		width: 50vw;
		top: 25vh;
		left: 25vw;
	}

	.main .info div {
		width: 100%;
		font-family: Arial, Helvetica, sans-serif;
		text-align: center;
		font-weight: 900;
		font-size: 4vh;
		color: black;

		-webkit-text-stroke-width: 0.05rem;
		-webkit-text-stroke-color: white;
	}
	.main .info {
		height: 5vh;
		width: 100%;
		display: flex;
		flex-direction: row;
		justify-content: center;
		align-items: bottom;

		position: -webkit-sticky; /* Safari */
		position: sticky;
		bottom: 0;
	}

	.search {
		background-color: rgba(231, 24, 69, 0.6);
	}
	.add {
		background-color: rgba(24, 76, 231, 0.6);
	}

	.main .table table {
		width: 100%;
		font-family: Arial, Helvetica, sans-serif;
		border-collapse: collapse;

		table-layout: fixed;
	}

	.main .table {
		width: 97vw;
	}

	.main {
		width: 100%;
		display: flex;
		flex-direction: column;
	}

	.header .mode {
		width: 100%;
		height: 100%;

		cursor: pointer;
	}

	.header {
		min-height: 100vh;
		width: 3vw;
		display: flex;
		flex-direction: column;
		justify-content: center;
		align-items: center;
	}

	.container {
		width: 100vw;
		display: flex;
		flex-direction: row;
	}

	.sticky {
		position: -webkit-sticky; /* Safari */
		position: sticky;
		top: 0;
	}

	body {
		margin: 0;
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
