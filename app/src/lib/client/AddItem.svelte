<script lang="ts">
	import { itemsInfo, searchInfo, priceInfo, optionInfo } from '$lib/client/store';
	import type { $Action, $Item } from '$lib/data.d';

	const { countries, kinds, methods, owners } = $optionInfo;

	let country: string = countries[0],
		kind: string = kinds[0],
		method: string = methods[0],
		owner: string = owners[0],
		date: string = new Date().toISOString().split('T')[0],
		price: string = '0',
		memo: string = '';

	$: $priceInfo.current = (price
		.split(' ')
		.map((val) => +val || 0)
		.reduce((acc, val) => acc + +val, 0)
		.toFixed(2) || 0) as number;

	async function addItem(): Promise<void> {
		const data: { item: $Item; action: $Action } = {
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
		};

		await fetch('/api/db', {
			method: 'POST',
			body: JSON.stringify(data),
			headers: {
				'content-type': 'application/json'
			}
		});

		$itemsInfo = await fetch(`/api/db?${new URLSearchParams($searchInfo)}`).then(
			async (res) => await res.json()
		);
	}

	// async function onKeyDown(event: KeyboardEvent): Promise<void> {
	// 	switch (event.key) {
	// 		case 'Enter':
	// 			await addItem();
	// 			break;
	// 	}
	// }
</script>

<!-- <svelte:window on:keydown={onKeyDown} /> -->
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
	<input type="string" placeholder="Price" size="10" bind:value={price} />
</th>
<th>
	<input type="string" placeholder="Memo" size="15" bind:value={memo} />
</th>
<th>
	<div class="buttons">
		<div class="add">
			<button on:click={() => addItem()}>
				<svg
					class="w-4 h-4"
					aria-hidden="true"
					xmlns="http://www.w3.org/2000/svg"
					fill="none"
					viewBox="0 0 64 64"
				>
					<path
						stroke="currentColor"
						stroke-linecap="round"
						stroke-linejoin="round"
						stroke-width="5"
						d="M31 48V3M16 20L31 3l15 16"
					/>
					<path
						stroke="currentColor"
						stroke-linecap="round"
						stroke-linejoin="round"
						stroke-width="5"
						d="M8 46v16h46V46"
					/>
				</svg>
			</button>
		</div>
	</div></th
>

<style>
	.buttons {
		height: 100%;
		width: 100%;
		display: flex;
		flex-direction: row;
		justify-content: center;
		align-items: center;
	}

	.buttons .add {
		height: 100%;
		width: 100%;
		display: flex;
		justify-content: center;
		align-items: center;
	}
	.buttons .add button {
		background-color: transparent;
		width: 100%;
		border: 0.05rem dashed white;
		color: black;
		padding: 0.5rem 1rem;
		text-align: center;
		text-decoration: none;
		display: inline-block;
		font-size: 1.5rem;

		cursor: pointer;
	}
	svg {
		height: 5vh;
	}
	th input {
		/* background-color: blue; */
	}
	th {
		height: 1vh;
		padding: 0;

		/* background-color: red; */
	}
</style>
