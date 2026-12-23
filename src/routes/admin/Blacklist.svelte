<script lang="ts">
  import { onMount } from 'svelte'
  import { gameService, type ManualBlacklistEntry } from '#lib/game-service'
  import AppLinks from './AppLinks.svelte'
  import ManageGames from './ManageGames.svelte'

  let { onGameRenamed }: { onGameRenamed: () => void } = $props()
  let manager: ManageGames
  let ids = $state<number[]>([])
  let query = $state('')
  let loading = $state(true)
  let saving = $state(false)
  let notice = $state('')
  let error = $state('')
  let controller: AbortController | undefined
  const input = $derived(query.trim())
  const candidate = $derived(/^[1-9]\d{0,9}$/.test(input) && Number(input) <= 2147483647 ? Number(input) : null)
  const matches = $derived(ids.filter(id => String(id).includes(input)))
  let saveError = $state('')
  let manual = $state<ManualBlacklistEntry[]>([])
  let manualLoading = $state(true)
  let manualSaving = $state(false)
  let manualError = $state('')
  let manualController: AbortController | undefined

  onMount(() => {
    void reload()
    void reloadManual()
    return () => { controller?.abort(); manualController?.abort() }
  })

  export async function reloadManual() {
    manualController?.abort()
    manualController = new AbortController()
    const { signal } = manualController
    manualLoading = true
    manualError = ''
    try {
      const entries = await gameService.getManualBlacklist(signal)
      if (!signal.aborted) manual = entries
    } catch (failure) {
      if (!signal.aborted) manualError = failure instanceof Error ? failure.message : 'Could not load the non-Steam blacklist.'
    } finally {
      if (!signal.aborted) manualLoading = false
    }
  }

  async function unblock(entry: ManualBlacklistEntry) {
    if (manualSaving || !confirm(`Allow “${entry.name ?? 'Untitled game'}” to be added again? You can then re-import it or add it manually.`)) return
    manualSaving = true
    manualError = ''
    try {
      await gameService.unblockManualGame(entry.id)
      manual = manual.filter(item => item.id !== entry.id)
    } catch (failure) {
      manualError = failure instanceof Error ? failure.message : 'Could not remove the blacklist entry.'
    } finally { manualSaving = false }
  }

  export async function reload() {
    controller?.abort()
    controller = new AbortController()
    const { signal } = controller
    loading = true
    saveError = error = notice = ''
    try {
      const entries = await gameService.getBlacklist(signal)
      if (!signal.aborted) ids = entries
    } catch (failure) {
      if (!signal.aborted) error = failure instanceof Error ? failure.message : 'Could not load the blacklist.'
    } finally {
      if (!signal.aborted) loading = false
    }
  }

  async function change(id: number, add: boolean) {
    const question = add
      ? `Add App ID ${id} to the blacklist? Future library, game detail and price updates will skip it.`
      : `Remove App ID ${id} from the blacklist? Future updates can try this game again.`
    if (saving || !confirm(question)) return
    saving = true
    notice = saveError = ''
    try {
      let message: string
      if (add) {
        const { added } = await gameService.addToBlacklist(id)
        message = added ? `Added App ID ${id} to the blacklist.` : `App ID ${id} was already blacklisted.`
      } else {
        await gameService.removeFromBlacklist(id)
        message = `App ID ${id} is no longer blacklisted.`
      }
      await reload()
      notice = message
    } catch (failure) {
      saveError = failure instanceof Error ? failure.message : 'Could not update the blacklist.'
    } finally { saving = false }
  }
</script>

<ManageGames bind:this={manager} blacklist={ids} onRenamed={onGameRenamed} />

<section class="panel blacklist">
  <div class="section-heading">
    <h2>Game Blacklist{loading || error ? '' : ` (${ids.length})`}</h2>
    <button disabled={loading || saving} onclick={() => reload()}>Refresh blacklist</button>
  </div>
  <p class="muted">Library syncs, game detail refreshes and price updates skip these App IDs. Blacklisting keeps existing games in the catalog. Use Find in catalog to review or delete one.</p>
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if loading}
    <p>Loading blacklist…</p>
  {:else if error}
    <p role="alert" class="error">{error}</p>
  {:else}
    <label>Search blacklist by App ID
      <input type="search" inputmode="numeric" placeholder="Enter a Steam App ID" disabled={saving} bind:value={query}>
    </label>
    {#if saveError}<p role="alert" class="error">{saveError}</p>{/if}
    {#if input && !candidate}
      <p>Enter a whole App ID from 1 to 2147483647 without leading zeros.</p>
    {:else if candidate && !ids.includes(candidate)}
      {@const id = candidate}
      <div class="actions candidate">
        <span>App ID {id} isn’t blacklisted.</span>
        <AppLinks {id} />
        <button class="primary" disabled={saving} onclick={() => change(id, true)}>Add App ID {id} to blacklist</button>
      </div>
    {:else if !ids.length}
      <p>No games are blacklisted.</p>
    {/if}
    <ul>
      {#each matches as id (id)}
        <li>
          <strong>App ID {id}</strong>
          <AppLinks {id} />
          <button class="find" disabled={saving} onclick={() => manager.find(id)}>Find in catalog</button>
          <button aria-label={`Remove App ID ${id} from blacklist`} disabled={saving} onclick={() => change(id, false)}>Remove from blacklist</button>
        </li>
      {/each}
    </ul>
  {/if}
  <div class="section-heading">
    <h3>Non-Steam Blacklist{manualLoading ? '' : ` (${manual.length})`}</h3>
    <button type="button" disabled={manualLoading || manualSaving} onclick={reloadManual}>Refresh non-Steam blacklist</button>
  </div>
  {#if manualLoading}<p role="status">Loading non-Steam blacklist…</p>{/if}
  {#if manualError}<p class="error" role="alert">{manualError}</p>{/if}
  {#if manual.length}
    <ul>
      {#each manual as entry (entry.id)}
        <li>
          <strong>{entry.name ?? 'Untitled game'}</strong>
          <span>{[entry.source ?? 'Manual', entry.platform].filter(Boolean).join(' · ')}</span>
          <button class="find" type="button" disabled={manualLoading || manualSaving}
            aria-label={`Remove ${entry.name ?? 'untitled game'} from non-Steam blacklist`}
            onclick={() => unblock(entry)}>Remove from blacklist</button>
        </li>
      {/each}
    </ul>
  {:else if !manualLoading && !manualError}
    <p>No non-Steam games are blacklisted.</p>
  {/if}
</section>

<style>
  .blacklist { grid-column: 1 / -1; }
  label { display: grid; gap: .35rem; max-width: 22rem; }
  .candidate { margin-top: .75rem; }
  ul:empty { display: none; }
  ul { list-style: none; padding: .25rem; margin-bottom: 0; max-height: 21rem; overflow: auto; }
  li { display: flex; gap: .75rem; align-items: center; flex-wrap: wrap; padding: .55rem .25rem; }
  li + li { border-top: 1px solid color-mix(in srgb, currentColor 16%, transparent); }
  strong { min-width: 10rem; }
  li .find { margin-left: auto; }
</style>
