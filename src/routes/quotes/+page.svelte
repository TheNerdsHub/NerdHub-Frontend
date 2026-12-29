<script lang="ts">
  import { page } from '$app/state'
  import { useSession } from '#lib/session.svelte'
  import { expiredQuoteHref } from '#lib/quote-preferences'
  import Access from '#lib/ui/Access.svelte'
  import Archive from './Archive.svelte'
  const session = useSession()
  const expired = $derived(!session.loading && session.quotePreferences.staleSearch(page.state)
    ? expiredQuoteHref(page.url) : undefined)
  $effect(() => { if (expired) window.location.replace(expired) })
  const archived = $derived(page.url.searchParams.get('archived') === 'true')
</script>
<svelte:head><title>{archived ? 'Archived Quotes' : 'Quotes'} · NerdHub</title></svelte:head>
{#if !expired}
  <Access admin={archived}>
    {#key archived}<Archive {archived} />{/key}
  </Access>
{/if}
