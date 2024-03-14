<script lang="ts">
	import { itemsInfo, searchInfo, priceInfo } from '$lib/client/store';
	import { goto } from '$app/navigation';
	import type { $Item$Id, $Action } from '$lib/data.d';

	let items: $Item$Id[] = $itemsInfo;
	itemsInfo.subscribe((val) => (items = val));

	$: $priceInfo.total = (items.reduce((acc, { price }) => acc + +price, 0).toFixed(2) ||
		0) as number;

	function updateItem(item: $Item$Id): void {
		goto(`/${item.id}`);
	}

	async function removeItem(item: $Item$Id): Promise<void> {
		const is_confirmed = confirm(
			`정말?: \n${item.country}, ${item.date}, ${item.kind}, ${item.method}, ${item.owner}, ${item.price}, ${item.memo}`
		);

		if (is_confirmed) {
			const data: { item: $Item$Id; action: $Action } = { item, action: 'remove' };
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
	}

	async function onKeyDown(event: KeyboardEvent): Promise<void> {
		if (event.metaKey && event.key == 'Backspace') {
			await removeItem(items[0]);
		}
	}
</script>

<svelte:window on:keydown={onKeyDown} />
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
			<div class="buttons">
				<div class="remove" on:click={() => removeItem(item)}>
					<svg
						class="w-4 h-4"
						aria-hidden="true"
						xmlns="http://www.w3.org/2000/svg"
						fill="#000000"
						viewBox="0 0 482.428 482.429"
					>
						<path
							stroke="currentColor"
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="5"
							d="M381.163,57.799h-75.094C302.323,25.316,274.686,0,241.214,0c-33.471,0-61.104,25.315-64.85,57.799h-75.098 c-30.39,0-55.111,24.728-55.111,55.117v2.828c0,23.223,14.46,43.1,34.83,51.199v260.369c0,30.39,24.724,55.117,55.112,55.117 h210.236c30.389,0,55.111-24.729,55.111-55.117V166.944c20.369-8.1,34.83-27.977,34.83-51.199v-2.828 C436.274,82.527,411.551,57.799,381.163,57.799z M241.214,26.139c19.037,0,34.927,13.645,38.443,31.66h-76.879 C206.293,39.783,222.184,26.139,241.214,26.139z M375.305,427.312c0,15.978-13,28.979-28.973,28.979H136.096 c-15.973,0-28.973-13.002-28.973-28.979V170.861h268.182V427.312z M410.135,115.744c0,15.978-13,28.979-28.973,28.979H101.266 c-15.973,0-28.973-13.001-28.973-28.979v-2.828c0-15.978,13-28.979,28.973-28.979h279.897c15.973,0,28.973,13.001,28.973,28.979 V115.744z"
						/>
						<path
							stroke="currentColor"
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="5"
							d="M171.144,422.863c7.218,0,13.069-5.853,13.069-13.068V262.641c0-7.216-5.852-13.07-13.069-13.07 c-7.217,0-13.069,5.854-13.069,13.07v147.154C158.074,417.012,163.926,422.863,171.144,422.863z"
						/>
						<path
							stroke="currentColor"
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="5"
							d="M241.214,422.863c7.218,0,13.07-5.853,13.07-13.068V262.641c0-7.216-5.854-13.07-13.07-13.07 c-7.217,0-13.069,5.854-13.069,13.07v147.154C228.145,417.012,233.996,422.863,241.214,422.863z"
						/>
						<path
							stroke="currentColor"
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="5"
							d="M311.284,422.863c7.217,0,13.068-5.853,13.068-13.068V262.641c0-7.216-5.852-13.07-13.068-13.07 c-7.219,0-13.07,5.854-13.07,13.07v147.154C298.213,417.012,304.067,422.863,311.284,422.863z"
						/>
					</svg>
				</div>
				<div class="update" on:click={() => updateItem(item)}>
					<svg
						class="w-4 h-4"
						aria-hidden="true"
						xmlns="http://www.w3.org/2000/svg"
						fill="none"
						viewBox="0 0 24 24"
					>
						<path
							stroke="currentColor"
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="2"
							d="M6,5H16a2,2,0,0,1,2,2v7"
						/>
						<path
							stroke="currentColor"
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="2"
							d="M18,19H8a2,2,0,0,1-2-2V10"
						/>
						<polyline
							stroke="currentColor"
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="2"
							points="15 11 18 14 21 11"
						/>
						<polyline
							stroke="currentColor"
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="2"
							points="9 13 6 10 3 13"
						/>
					</svg>
				</div>
			</div>
		</td>
	</tr>
{/each}

<style>
	.buttons svg {
		height: 4vh;
	}
	.buttons {
		display: flex;
		flex-direction: row;
	}
	.buttons div {
		background-color: transparent;
		width: 100%;
		border: 0.05rem dashed white;
		color: black;
		padding: 0.5rem 1rem;
		text-align: center;
		text-decoration: none;
		display: inline-block;
		font-size: 1.5rem;
	}
	.buttons .remove {
		background-color: rgba(233, 30, 99, 0.8);
		/* background-color: rgba(231, 24, 69, 0.4); */
		/* background-color: #04aa6d; */
		/* background-color: #04aa6d; */

		cursor: pointer;
	}
	.buttons .update {
		background-color: rgba(24, 76, 231, 0.8);
		/* background-color: rgba(24, 76, 231, 0.4); */
		/* background-color: rgb(102, 172, 27); */
		/* background-color: rgb(102, 172, 27); */

		cursor: pointer;
	}
	td {
		padding: 0;
		max-width: 30vw;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	tr:nth-child(even) {
		background-color: #f2f2f2;
	}
	tr:hover {
		background-color: #ddd;
	}
	tr {
		font-family: Arial, Helvetica, sans-serif;
		border-collapse: collapse;
		text-align: center;
		font-size: 1.5em;
	}
</style>
