<script lang="ts">
	import { createEventDispatcher } from 'svelte';

	const dispatch = createEventDispatcher();
	let country_options = [
		'일본',
		'독일',
		'미국',
		'한국',
		'인도네시아',
		'싱가폴',
		'대만',
		'프랑스',
		'오스트리아',
		'폴란드',
		'리투아니아',
		'스위스'
	];
	let kind_options = [
		'음식및식료품',
		'빵',
		'빵 - 케이크',
		'빵 - 케이크집',
		'외식',
		'생활용품',
		'욕실용품',
		'의약품',
		'그외',
		'노래방',
		'집 - 주거',
		'집 - 통신',
		'집 - 전기',
		'집 - 가스',
		'집 - 수도',
		'보험',
		'기부',
		'우편',
		'의류',
		'전자기기',
		'의료기기',
		'생리대',
		'클리닝',
		'교통카드충전',
		'렌터카',
		'숙박',
		'교통',
		'고속도로',
		'휘발유',
		'주차',
		'입장료',
		'선물',
		'운동'
	];
	let method_options = ['AEON', 'UC', 'CASH', 'WAON', '자동 결제'];
	let owner_options = ['차차', '보보'];
	let country: string = country_options[0],
		date: string = new Date().toISOString().split('T')[0],
		kind: string = kind_options[0],
		method: string = method_options[0],
		owner: string = owner_options[0],
		price: string = '0',
		memo: string = '';

	function addItem() {
		dispatch('addItem', {
			item: {
				country,
				memo,
				price: `${price}`,
				owner,
				method,
				date,
				kind
			}
		});
	}
</script>

<tr>
	<td>
		<select bind:value={country}>
			{#each country_options as option}
				<option value={option}>
					{option}
				</option>
			{/each}
		</select>
	</td>
	<td>
		<input type="date" placeholder="Date" size="15" bind:value={date} />
	</td>
	<td>
		<select bind:value={kind}>
			{#each kind_options as option}
				<option value={option}>
					{option}
				</option>
			{/each}
		</select>
	</td>
	<td>
		<select bind:value={method}>
			{#each method_options as option}
				<option value={option}>
					{option}
				</option>
			{/each}
		</select>
	</td>
	<td>
		<select bind:value={owner}>
			{#each owner_options as option}
				<option value={option}>
					{option}
				</option>
			{/each}
		</select>
	</td>
	<td>
		<input type="string" placeholder="Price" size="10" bind:value={price} />
	</td>
	<td>
		<input type="string" placeholder="Memo" size="15" bind:value={memo} />
	</td>
	<button on:click={addItem}>O</button>
</tr>

<div class="container">
	<div class="content">
		<p>
			{price
				.split(' ')
				.map((val) => +val || 0)
				.reduce((acc, val) => acc + +val, 0)}
		</p>
	</div>
</div>

<style>
	.container {
		position: absolute;
		top: 1vh;
		right: 1vw;
		height: 5vh;
		width: 20vw;
		background-color: skyblue;
		text-align: center;
	}
</style>
