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
	select {
		background: rgba(255, 255, 255, 0.7);
		border: 0.2em solid rgba(30, 115, 233, 1);
		border-radius: 2em;
		padding: 0.5em 0.6em;
		color: rgba(30, 115, 233, 1);
	}
	input[type='date'] {
		border: 0.2em solid rgba(30, 115, 233, 1);
		padding: 0.5em 0.6em;
		border-radius: 2em;
		color: rgba(30, 115, 233, 1);
		background: rgba(255, 255, 255, 0.7);
		&::-webkit-inner-spin-button {
			display: none;
		}
		&::-webkit-calendar-picker-indicator {
			background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='rgba(30, 115, 233, 1)' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3' y='4' width='18' height='18' rx='2' ry='2'/%3E%3Cline x1='16' y1='2' x2='16' y2='6'/%3E%3Cline x1='8' y1='2' x2='8' y2='6'/%3E%3Cline x1='3' y1='10' x2='21' y2='10'/%3E%3C/svg%3E");
		}
	}

	input[type='string'] {
		appearance: none;
		border: none;
		outline: none;
		border-bottom: 0.2em solid rgba(30, 115, 233, 1);
		background: rgba(255, 255, 255, 0.7);
		border-radius: 0.2em 0.2em 0 0;
		padding: 0.4em;
		color: rgba(30, 115, 233, 1);
	}
	th,
	svg {
		height: 4vh;
	}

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
		font-size: 1rem;

		cursor: pointer;
	}
</style>
