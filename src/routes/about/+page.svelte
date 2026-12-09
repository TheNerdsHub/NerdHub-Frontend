<script lang="ts">
  import { browser } from '$app/env'
  import { readJson } from '#lib/catalog'
  const info = browser ? readJson<{ appVersion: string | null }>(fetch, '/api/Version', 300_000) : null
  const version = import.meta.env.VITE_VERSION
</script>
<svelte:head><title>System Info · NerdHub</title></svelte:head>
<h1>System Info</h1>
<section class="panel">
  <h2>Deployed app version</h2>
  {#if info}
    {#await info}<p>{version || 'Loading…'}</p>
    {:then metadata}<p>{metadata.appVersion || version || 'Unknown'}</p>
    {:catch}<p>{version || 'Unknown'}</p><p role="status">The app version API is unavailable.</p>
    {/await}
  {:else}<p>{version || 'Loading…'}</p>{/if}
</section>
