<script lang="ts">
  import { onMount } from 'svelte'
  import { gameService } from '#lib/services'
  import AppLinks from './AppLinks.svelte'

  let ids = $state<number[]>([])
  let query = $state('')
  let loading = $state(true)
  let removing = $state(false)
  let notice = $state('')
  let error = $state('')
  let controller: AbortController | undefined
  const matches = $derived(ids.filter(id => String(id).includes(query.trim())))

  onMount(() => {
    void reload()
    return () => controller?.abort()
  })

  export async function reload() {
    controller?.abort()
    controller = new AbortController()
    const { signal } = controller
    loading = true
    error = notice = ''
    try {
      const entries = await gameService.getBlacklist(signal)
      if (!signal.aborted) ids = entries
    } catch (failure) {
      if (!signal.aborted) error = failure instanceof Error ? failure.message : 'Could not load the blacklist.'
    } finally {
      if (!signal.aborted) loading = false
    }
  }

  async function remove(id: number) {
    if (!confirm(`Remove App ID ${id} from the blacklist? Future syncs can try this game again.`)) return
    removing = true
    notice = error = ''
    try {
      await gameService.removeFromBlacklist(id)
      await reload()
      notice = `App ID ${id} is no longer blacklisted.`
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Could not remove this App ID.'
    } finally { removing = false }
  }
</script>

<section class="panel blacklist">
  <div class="section-heading">
    <h2>Game Blacklist{loading || error ? '' : ` (${ids.length})`}</h2>
    <button disabled={loading || removing} onclick={() => reload()}>Refresh blacklist</button>
  </div>
  <p class="muted">Library syncs and game detail updates skip these App IDs. Removing one lets the next update try again. Prices are unaffected.</p>
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if loading}
    <p>Loading blacklist…</p>
  {:else if error}
    <p role="alert" class="error">{error}</p>
  {:else if !ids.length}
    <p>No games are blacklisted.</p>
  {:else}
    <label>Search blacklist by App ID
      <input type="search" inputmode="numeric" bind:value={query}>
    </label>
    <ul>
      {#each matches as id (id)}
        <li>
          <strong>App ID {id}</strong>
          <AppLinks {id} />
          <button aria-label={`Remove App ID ${id} from blacklist`} disabled={removing} onclick={() => remove(id)}>Remove</button>
        </li>
      {:else}
        <li>No matching App IDs.</li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .blacklist { grid-column: 1 / -1; }
  label { display: grid; gap: .35rem; max-width: 22rem; }
  ul { list-style: none; padding: .25rem; margin-bottom: 0; max-height: 21rem; overflow: auto; }
  li { display: flex; gap: .75rem; align-items: center; flex-wrap: wrap; padding: .55rem .25rem; }
  li + li { border-top: 1px solid color-mix(in srgb, currentColor 16%, transparent); }
  strong { min-width: 10rem; }
  li button { margin-left: auto; }
</style>
