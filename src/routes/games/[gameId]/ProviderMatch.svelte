<script lang="ts">
  import { onDestroy, tick, untrack } from 'svelte'
  import { gameService, type IgdbMatch } from '#lib/game-service'
  import { previewLink, steamCandidates, steamReviewChanged, type Editor, type Preview } from '#lib/game-editor'
  import { fitHeader, getProxyImageUrl } from '#lib/get-proxy-image'
  import type { JobProgress } from '#lib/jobs'
  import JobRunner from '#lib/ui/JobRunner.svelte'

  let { editor, busy = $bindable(false), dirty, onSaved, onMatched }: {
    editor: Editor; busy: boolean; dirty: boolean; onSaved: () => Promise<void>; onMatched: () => void
  } = $props()
  const game = untrack(() => editor.edition)
  const candidates = $derived(steamCandidates(editor))
  let query = $state(game.igdbId?.toString() || game.name || '')
  let results = $state<IgdbMatch[]>()
  let preview = $state<Preview>()
  let reviewHeading = $state<HTMLElement>()
  let error = $state('')
  let working = $state(false)
  let runner = $state<{ isRunning: () => boolean }>()
  let started = ''
  let needsReload = $state(false)
  const blocked = $derived(busy || needsReload || !!runner?.isRunning())
  const controller = new AbortController()
  onDestroy(() => controller.abort())

  async function matchSteam() {
    if (busy || dirty || needsReload || !game.appid || game.igdbId)
      throw new Error('Save or discard the draft before matching this Steam app.')
    results = preview = undefined
    error = ''
    const job = await gameService.matchSteamIgdb(game.id)
    started = job.operationId
    return job
  }
  function completed(id: string, progress: JobProgress) {
    if (progress.phase !== 'Completed' || (id !== started && !steamReviewChanged(editor, progress.result))) return
    if (dirty || busy) needsReload = true
    else onMatched()
  }

  async function run(action: () => Promise<void>) {
    if (blocked) return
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
      results = /^\d+$/.test(term) ? await gameService.lookupIgdb(term, controller.signal) :
        await gameService.searchIgdb(term, controller.signal)
    })
  }
  function review(id: number) {
    void run(async () => {
      preview = undefined
      preview = await previewLink(editor, id)
      await tick()
      reviewHeading?.focus()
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
  <p>Steam app {game.appid} supplies this edition’s game details. IGDB adds available platforms and store links.
    Your Steam price, artwork, achievements and owners stay in place.</p>
  {#if editor.steamIgdbStatus === 'conflict'}
    <p role="status">IGDB no longer confirms this Steam product. NerdHub kept the last saved platforms and links.
      Check the edition below and confirm the correct match.</p>
  {/if}
{/if}
{#if !editor.igdbEnabled}
  <p>IGDB is not configured. The existing metadata and manual uploads are still available.</p>
{:else}
  {#if game.appid && !game.igdbId}
    <p>Match by Steam App ID saves an exact, unique result automatically. You can review uncertain matches below.</p>
    <JobRunner bind:this={runner} title={'IGDB match for ' + game.id} label="Match by Steam App ID"
      disabled={busy || dirty || needsReload} start={matchSteam} onComplete={completed} />
    {#if needsReload}
      <p role="status">Matching finished while you were editing. Your draft is still open. Copy any unsaved changes before reloading the result.</p>
    {:else if dirty}
      <p class="muted">Save or discard the draft before matching this Steam app.</p>
    {/if}
    {#if !preview && candidates.length}
      <p>{editor.steamIgdbStatus === 'duplicate' ? 'Another edition may share this IGDB match.' :
        'Check the edition and platforms before choosing a match.'}</p>
      <div class="actions">
        {#each candidates as id (id)}
          <button type="button" disabled={blocked} onclick={() => review(id)}>Preview IGDB {id}</button>
        {/each}
      </div>
    {:else if !preview && editor.steamIgdbStatus === 'unmatched'}
      <p>No exact Steam match was found. Search by title or enter an IGDB ID below.</p>
    {/if}
  {:else if game.appid}
    <p>IGDB {game.igdbId} is linked. Search by title or ID to correct this match.</p>
  {:else}
    <p>Look up an exact IGDB ID or review the edition and platforms of each title match. Linking saves separately.</p>
  {/if}
  <form class="actions" onsubmit={find}>
    <label>IGDB Title or ID <input maxlength="200" required disabled={blocked} bind:value={query}
      oninput={() => { preview = results = undefined }}></label>
    <button type="submit" disabled={blocked || !query.trim()}>Find Matches</button>
  </form>
  {#if results && !preview}
    <ul>
      {#each results as match}
        <li>
          <div><strong>{match.name}</strong> · IGDB {match.id}
            <small>{[match.year, match.type, match.platforms?.join(', ')].filter(Boolean).join(' · ')}</small>
          </div>
          <button type="button" disabled={blocked} onclick={() => review(match.id)}>Preview {match.name}</button>
        </li>
      {:else}<li>No IGDB games found.</li>{/each}
    </ul>
  {/if}
  {#if preview}
    <section aria-label="Review IGDB Match" class="review">
      <h3 tabindex="-1" bind:this={reviewHeading}>{preview.name} · IGDB {preview.id}</h3>
      <p>Current edition · {preview.currentName}{preview.previousId ? ' · IGDB ' + preview.previousId : ''}</p>
      {#if game.appid}
        {#if preview.steamEvidence === 'exact'}
          <p>IGDB lists Steam App ID {game.appid} for this game.</p>
        {:else}
          <p class="caution">IGDB can’t confirm a unique Steam product. Check that the game and edition match before confirming.</p>
        {/if}
        {#if preview.duplicateGameId}
          <p class="caution">Another edition already uses this IGDB match.
            <a href={'/games/' + preview.duplicateGameId} target="_blank" rel="noreferrer">Compare the other edition ↗</a>.
            Both editions stay separate.</p>
        {/if}
      {:else}
        <div class="artwork">
          {#if preview.header}
            <img class="header" src={getProxyImageUrl(preview.header.url)} alt="Proposed provider header"
              onload={event => fitHeader(event.currentTarget)}>
          {/if}
          {#if preview.portrait}
            <img class="portrait" src={getProxyImageUrl(preview.portrait.url)} alt="Proposed provider portrait">
          {/if}
        </div>
      {/if}
      <p>{[preview.releaseDate, preview.systems?.join(', '), preview.genres?.join(', ')].filter(Boolean).join(' · ')}</p>
      {#if preview.summary || !game.appid}<p>{preview.summary || 'No summary supplied.'}</p>{/if}
      {#if preview.developers?.length}<p>Developed by {preview.developers.join(', ')}</p>{/if}
      {#if preview.publishers?.length}<p>Published by {preview.publishers.join(', ')}</p>{/if}
      <p>Store matches · {preview.stores.join(', ') || 'None'}</p>
      {#if preview.ambiguousStores?.length}
        <p>Multiple products found for {preview.ambiguousStores.join(', ')}.
          After confirming, review missing links in <strong>Store Links → Find Missing Links</strong>.</p>
      {/if}
      {#if game.appid}
        <p>{#if preview.previousId && preview.id !== preview.previousId}This replaces IGDB {preview.previousId}.{/if}
          Confirming updates platforms and store links only. Steam details, artwork, prices, owners and manual store choices stay in place.</p>
      {:else}
        <p>Available platforms and matching store links update automatically. Manual links and hidden stores stay in place.</p>
        {#if preview.previousId}
          <p>Updates the synced title, summary, release date, genres, developers, publishers and store links.
            Missing values can clear synced fields. Existing artwork stays when no replacement is available.
            {#if preview.id !== preview.previousId}The previous price match and its offers will be cleared.{/if}</p>
        {:else}<p>Fills missing metadata and updates linked stores.</p>{/if}
      {/if}
      {#if preview.manualFields.length}
        <p>Manual overrides stay in place · {preview.manualFields.map(key => key.replace(/[A-Z]/g, c => ' ' + c.toLowerCase())).join(', ')}</p>
      {/if}
      {#if dirty}<p role="status">Save or discard the draft before confirming a match.</p>{/if}
      <div class="actions">
        <button type="button" class="primary" disabled={blocked || dirty} onclick={confirmMatch}>Confirm IGDB Match</button>
        <button type="button" disabled={blocked} onclick={() => preview = undefined}>Back to Matches</button>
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
  li > div { min-width: 0; overflow-wrap: anywhere; }
  li button { max-width: 100%; overflow-wrap: anywhere; }
  li small { display: block; }
  .caution { border-left: .2rem solid var(--gold); padding-left: .6rem; }
  .review { border-left: .2rem solid var(--accent); padding: .75rem; margin-block: .85rem; overflow-wrap: anywhere; }
  .artwork { display: flex; flex-wrap: wrap; gap: .75rem; align-items: center; }
  img { background: var(--hover); border-radius: .4rem; object-fit: contain; }
  .header { width: min(100%, 460px); aspect-ratio: 460 / 215; }
  .header:global(.wide-art) { object-fit: cover; }
  .portrait { width: min(100%, 144px); aspect-ratio: 2 / 3; }
</style>
