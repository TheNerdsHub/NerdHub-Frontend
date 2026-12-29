<script lang="ts">
  import { untrack } from 'svelte'
  import { gameService, type IgdbMatch } from '#lib/game-service'
  import { previewLink, type Editor, type Preview } from '#lib/game-editor'
  import { fitHeader, getProxyImageUrl } from '#lib/get-proxy-image'

  let { editor, busy = $bindable(false), dirty, onSaved }: {
    editor: Editor; busy: boolean; dirty: boolean; onSaved: () => Promise<void>
  } = $props()
  const game = untrack(() => editor.edition)
  let query = $state(game.igdbId?.toString() || game.name)
  let results = $state<IgdbMatch[]>()
  let preview = $state<Preview>()
  let error = $state('')
  let working = $state(false)

  async function run(action: () => Promise<void>) {
    if (busy) return
    busy = working = true
    error = ''
    try { await action() }
    catch (failure) { error = failure instanceof Error ? failure.message : 'Could not load the provider.' }
    finally { busy = working = false }
  }
  function find(event: SubmitEvent) {
    event.preventDefault()
    const term = query.trim()
    if (!term) return
    void run(async () => {
      results = preview = undefined
      results = /^\d+$/.test(term) ? await gameService.lookupIgdb(term) : await gameService.searchIgdb(term)
    })
  }
  function review(id: number) {
    void run(async () => {
      preview = undefined
      preview = await previewLink(editor, id)
    })
  }
  function confirmMatch() {
    const choice = preview
    if (!choice || dirty) return
    void run(async () => {
      await gameService.linkIgdb(game.id, choice.id, choice.previewToken)
      await onSaved()
    })
  }
</script>

{#if game.appid}
  <p>Steam app {game.appid} supplies this edition’s metadata. Use Refresh Game Data for updates or Merge Suggestions to review duplicates.</p>
{:else if !editor.igdbEnabled}
  <p>IGDB is not configured. The existing metadata and manual uploads are still available.</p>
{:else}
  <p>Look up an exact IGDB ID or review the edition and platforms of each title match. Linking saves separately.</p>
  <form class="actions" onsubmit={find}>
    <label>IGDB Title or ID <input maxlength="200" required disabled={busy} bind:value={query}
      oninput={() => { preview = results = undefined }}></label>
    <button disabled={busy || !query.trim()}>Find Matches</button>
  </form>
  {#if results && !preview}
    <ul>
      {#each results as match}
        <li>
          <div><strong>{match.name}</strong> · IGDB {match.id}
            <small>{[match.year, match.type, match.platforms?.join(', ')].filter(Boolean).join(' · ')}</small>
          </div>
          <button disabled={busy} onclick={() => review(match.id)}>Preview {match.name}</button>
        </li>
      {:else}<li>No IGDB games found.</li>{/each}
    </ul>
  {/if}
  {#if preview}
    <section aria-label="Review IGDB Match" class="review">
      <h3>{preview.name} · IGDB {preview.id}</h3>
      <p>Current edition · {preview.currentName}{preview.previousId ? ' · IGDB ' + preview.previousId : ''}</p>
      <div class="artwork">
        {#if preview.header}
          <img class="header" src={getProxyImageUrl(preview.header.url)} alt="Proposed provider header"
            onload={event => fitHeader(event.currentTarget)}>
        {/if}
        {#if preview.portrait}
          <img class="portrait" src={getProxyImageUrl(preview.portrait.url)} alt="Proposed provider portrait">
        {/if}
      </div>
      <p>{[preview.releaseDate, preview.systems?.join(', '), preview.genres?.join(', ')].filter(Boolean).join(' · ')}</p>
      <p>{preview.summary || 'No summary supplied.'}</p>
      {#if preview.developers?.length}<p>Developed by {preview.developers.join(', ')}</p>{/if}
      {#if preview.publishers?.length}<p>Published by {preview.publishers.join(', ')}</p>{/if}
      <p>Store matches · {preview.stores.join(', ') || 'None'}</p>
      {#if preview.ambiguousStores?.length}
        <p>Multiple products found for {preview.ambiguousStores.join(', ')}.
          After confirming, review missing links in <strong>Store Links → Find Missing Links</strong>.</p>
      {/if}
      <p>Available platforms and matching store links update automatically. Manual links and hidden stores stay in place.</p>
      {#if preview.previousId}
        <p>Updates the synced title, summary, release date, genres, developers, publishers and store links.
          Missing values can clear synced fields. Existing artwork stays when no replacement is available.
          {#if preview.id !== preview.previousId}The previous price match and its offers will be cleared.{/if}</p>
      {:else}<p>Fills missing metadata and updates linked stores.</p>{/if}
      {#if preview.manualFields.length}
        <p>Manual overrides stay in place · {preview.manualFields.map(key => key.replace(/[A-Z]/g, c => ' ' + c.toLowerCase())).join(', ')}</p>
      {/if}
      {#if dirty}<p role="status">Save or discard the draft before confirming a match.</p>{/if}
      <div class="actions">
        <button class="primary" disabled={busy || dirty} onclick={confirmMatch}>Confirm IGDB Match</button>
        <button disabled={busy} onclick={() => preview = undefined}>Back to Matches</button>
      </div>
    </section>
  {/if}
  {#if working}<p role="status">Checking IGDB…</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
{/if}

<style>
  form { align-items: end; flex-wrap: wrap; }
  label { flex: 1; min-width: min(14rem,100%); }
  input { width: 100%; }
  ul { padding: 0; }
  li { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: .6rem; border-top: 1px solid var(--line); padding: .6rem 0; }
  li small { display: block; }
  .review { border-left: .2rem solid var(--accent); padding: .75rem; margin-block: .85rem; overflow-wrap: anywhere; }
  .artwork { display: flex; flex-wrap: wrap; gap: .75rem; align-items: center; }
  img { background: var(--hover); border-radius: .4rem; object-fit: contain; }
  .header { width: min(100%, 460px); aspect-ratio: 460 / 215; }
  .header:global(.wide-art) { object-fit: cover; }
  .portrait { width: min(100%, 144px); aspect-ratio: 2 / 3; }
</style>
