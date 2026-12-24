<script lang="ts">
  import { page } from '$app/state'
  import Access from '#lib/ui/Access.svelte'
  import Archive from './Archive.svelte'
  const archived = $derived(page.url.searchParams.get('archived') === 'true')
</script>
<svelte:head><title>{archived ? 'Archived Quotes' : 'Quotes'} · NerdHub</title></svelte:head>
<Access admin={archived}>
  {#key archived}<Archive {archived} />{/key}
</Access>
