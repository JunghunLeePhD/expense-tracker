<script lang="ts">
	import type { PageData } from './$types';
	import type { $Item } from '$lib/data.d';
	export let data: PageData;
	let { items }: { items: $Item[] } = data;
</script>

{#each items as item}
	{item.country}
	{item.owner}
{/each}
