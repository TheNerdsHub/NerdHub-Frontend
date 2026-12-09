<script lang="ts">
  import { page } from '$app/state'
  const gameRoute = $derived(/^\/games\/[^/]+\/?$/.test(page.url.pathname))
</script>
<svelte:head><title>{page.status} · NerdHub</title></svelte:head>
<section class="panel centered">
  {#if gameRoute}
    <h1>{page.status === 404 ? 'Data Not Found' : 'Could not load this game'}</h1>
    <p>{page.error?.message}</p><a class="button" href="/games">Abort &amp; Return</a>
  {:else}
    <h1>{page.status === 404 ? 'SYS_404' : 'Page unavailable'}</h1>
    <p>{page.status === 404 ? 'Sector Not Found' : page.error?.message}</p><a class="button" href="/">Return home</a>
  {/if}
</section>
