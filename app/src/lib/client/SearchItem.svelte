<script lang="ts">
	import { itemsInfo, searchInfo } from '$lib/client/store';

	let limit: boolean = true;
	$: $searchInfo.limit = new Boolean(limit).toString();
	async function searchItem() {
		$itemsInfo = await fetch(`/api/db?${new URLSearchParams($searchInfo)}`).then(
			async (res) => await res.json()
		);
	}

	async function onKeyDown(event: KeyboardEvent): Promise<void> {
		if (event.altKey && event.key == 'Enter') {
			// if (event.key == ' ') {
			limit = !limit;
		} else if (event.ctrlKey && event.key == 'Enter') {
			await searchItem();
		} else if (event.key == 'Escape') {
			$searchInfo = {
				country: '',
				date: '',
				kind: '',
				method: '',
				owner: '',
				price: '',
				memo: '',
				limit: $searchInfo.limit
			};
			await searchItem();
		}
	}
</script>

<svelte:window on:keydown={onKeyDown} />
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
	<div class="buttons">
		<div class="search">
			<button on:click={searchItem}>
				<svg
					class="w-4 h-4"
					aria-hidden="true"
					xmlns="http://www.w3.org/2000/svg"
					fill="none"
					viewBox="0 0 20 20"
				>
					<path
						stroke="currentColor"
						stroke-linecap="round"
						stroke-linejoin="round"
						stroke-width="2"
						d="m19 19-4-4m0-7A7 7 0 1 1 1 8a7 7 0 0 1 14 0Z"
					/>
				</svg>
			</button>
		</div>
		<div class="limit">
			<div class="checkbox-wrapper-49">
				<div class="block">
					<input data-index="0" id="cheap-49" type="checkbox" bind:checked={limit} />
					<label for="cheap-49" />
				</div>
			</div>
		</div>
	</div>
</th>

<style>
	input[type='string'] {
		appearance: none;
		border: none;
		outline: none;
		border-bottom: 0.2em solid rgba(233, 30, 99, 1);
		background: rgba(255, 255, 255, 0.7);
		border-radius: 0.2em 0.2em 0 0;
		padding: 0.4em;
		color: rgba(233, 30, 99, 1);
	}

	svg,
	th {
		height: 4vh;
	}

	.checkbox-wrapper-49 input[type='checkbox'] {
		display: none;
		visibility: hidden;
	}

	.checkbox-wrapper-49 {
		--size: 4em;
	}

	.checkbox-wrapper-49 .block {
		position: relative;
		clear: both;
		float: left;
	}

	.checkbox-wrapper-49 label {
		width: var(--size);
		height: calc(var(--size) / 2);
		box-sizing: border-box;
		border: 3px solid;
		float: left;
		border-radius: 100px;
		position: relative;
		cursor: pointer;
		transition: 0.3s ease;
		color: black;
	}
	.checkbox-wrapper-49 input[type='checkbox']:checked + label {
		background: rgba(233, 30, 99, 1);
	}
	.checkbox-wrapper-49 input[type='checkbox']:checked + label:before {
		left: calc(var(--size) / 2);
	}
	.checkbox-wrapper-49 label:before {
		transition: 0.3s ease;
		content: '';
		width: calc((var(--size) / 2) - 10px);
		height: calc((var(--size) / 2) - 10px);
		position: absolute;
		background: white;
		left: 2px;
		top: 2px;
		box-sizing: border-box;
		border: 3px solid;
		color: black;
		border-radius: 100px;
	}

	.buttons {
		height: 100%;
		width: 100%;
		display: flex;
		flex-direction: row;
		justify-content: center;
		align-items: center;
	}

	.buttons .search {
		height: 100%;
		width: 100%;
		display: flex;
		justify-content: center;
		align-items: center;
	}
	.buttons .search button {
		background-color: transparent;
		width: 100%;
		border: 0.05rem dashed white;
		color: blackwhite;
		padding: 0.5rem 1rem;
		text-align: center;
		text-decoration: none;
		display: inline-block;

		cursor: pointer;
	}
	.buttons .limit {
		background-color: transparent;
		height: 100%;
		width: 100%;
		display: flex;
		justify-content: center;
		align-items: center;

		cursor: pointer;
	}
</style>
