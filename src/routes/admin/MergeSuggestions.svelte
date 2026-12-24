<script lang="ts">
  import MergePreview from './MergePreview.svelte'
  let preview: MergePreview
  import { SvelteSet } from 'svelte/reactivity'
  import { catalogChanged, gameHref } from '#lib/catalog'
  import { gameService, type GameEdition, type GameMergeSuggestion, type MergeSuggestionPage } from '#lib/game-service'

  let { refresh, onMerged }: { refresh: number; onMerged: () => void } = $props()
  let requestedPage = $state(1)
  let pageSize = $state(50)
  let jumpPage = $state<number | undefined>(1)
  let reload = $state(0)
  let result = $state<MergeSuggestionPage | null>(null)
  let keep = $state<Record<string, string>>({})
  const selected = new SvelteSet<string>()
  const reasons = ['Matching Title or Merged Name', 'Matching Title with a Platform Suffix', 'Similar Title Across Stores']
  let loading = $state(true)
  let saving = $state(false)
  let loadError = $state('')
  let actionError = $state('')
  let notice = $state('')
  const busy = $derived(loading || saving)
  const scan = $derived({ page: requestedPage, pageSize, refresh, reload })

  $effect(() => {
    const controller = new AbortController()
    void load(scan.page, scan.pageSize, controller.signal)
    return () => controller.abort()
  })

  async function load(page: number, size: number, signal: AbortSignal) {
    loading = true
    loadError = ''
    try {
      const data = await gameService.getMergeSuggestions(page, size, signal)
      if (signal.aborted) return
      result = data
      jumpPage = data.page
      selected.clear()
      keep = {}
    } catch (failure) {
      if (!signal.aborted) loadError = failure instanceof Error ? failure.message : 'Could not scan the catalog.'
    } finally {
      if (!signal.aborted) loading = false
    }
  }

  function navigate(page: number) {
    requestedPage = page
    reload++
  }

  function label(game: GameEdition) {
    const detail = [game.platformName, game.librarySource, game.appid ? `Steam App ID ${game.appid}` : '']
      .filter(Boolean).join(' · ')
    return detail ? `${game.name ?? 'Untitled Game'} (${detail})` : game.name ?? 'Untitled Game'
  }

  async function accept(items: GameMergeSuggestion[]) {
    if (busy || !items.length) return
    const pending = items.map(item => keep[item.source.id] === item.source.id
      ? { source: item.target, target: item.source }
      : item)
    const pairs: typeof pending = []
    if (new Set(pending.map(pair => pair.source.id)).size !== pending.length) {
      actionError = 'An entry has two titles selected to keep. Change the keep choices or merge those matches individually.'
      return
    }
    while (pending.length) {
      const targets = new Set(pending.map(pair => pair.target.id))
      const index = pending.findIndex(pair => !targets.has(pair.source.id))
      if (index < 0) {
        actionError = 'The selected keep choices form a loop. Choose which title should remain.'
        return
      }
      pairs.push(pending.splice(index, 1)[0])
    }
    saving = true
    notice = actionError = ''
    const failures: string[] = []
    let merged = 0
    try {
      const revision = await preview.review(pairs.map(({ source, target }) => ({ sourceId: source.id, targetId: target.id })))
      if (revision == null) return
      for (const { source, target } of pairs) {
        try {
          await gameService.mergeGames(source.id, target.id, revision + merged)
          merged++
        } catch (failure) {
          const message = failure instanceof Error ? failure.message : 'Could not merge.'
          failures.push(`${source.name} and ${target.name}. ${message} Review the remaining selections before continuing.`)
          break
        }
      }
      if (merged) {
        onMerged()
        catalogChanged()
        notice = `Merged ${merged} ${merged === 1 ? 'match' : 'matches'}.`
      }
      actionError = failures.join(' ')
    } catch (failure) {
      actionError = failure instanceof Error ? failure.message : 'Could not preview the selected merges.'
    } finally {
      saving = false
      reload++
    }
  }

  async function dismiss(item: GameMergeSuggestion) {
    if (busy) return
    saving = true
    notice = actionError = ''
    try {
      await gameService.dismissMergeSuggestion(item.source.id, item.target.id)
      notice = `Kept ${item.source.name} and ${item.target.name} separate.`
    } catch (failure) {
      actionError = failure instanceof Error ? failure.message : 'Could not dismiss the match.'
    } finally {
      saving = false
      reload++
    }
  }
</script>

<MergePreview bind:this={preview} />
<section class="panel merge-suggestions" id="merge-suggestions">
  <div class="section-heading">
    <h2>Likely Duplicate Games</h2>
    <button type="button" disabled={busy} onclick={() => { reload++ }}>Scan Catalog</button>
  </div>
  <p class="muted">Review matches from the current catalog, including earlier imports. Choose which title to keep before merging.</p>
  {#if loading}<p role="status">Scanning the catalog…</p>{/if}
  {#if loadError}<p class="error" role="alert">{loadError}</p>{/if}
  {#if actionError}<p class="error" role="alert">{actionError}</p>{/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if result?.total}
    {@const first = (result.page - 1) * result.pageSize + 1}
    {@const last = first + result.items.length - 1}
    <div class="actions">
      <span role="status">
        Showing {first === last ? first.toLocaleString() : `${first.toLocaleString()}–${last.toLocaleString()}`}
        of {result.total.toLocaleString()} {result.total === 1 ? 'suggestion' : 'suggestions'}
      </span>
      <label>Per Page
        <select aria-label="Suggestions per Page" bind:value={pageSize} disabled={busy}
          onchange={() => navigate(1)}>
          <option value={20}>20</option>
          <option value={50}>50</option>
          <option value={100}>100</option>
        </select>
      </label>
      {#if result.items.some(item => item.reason < 2 && !selected.has(item.source.id))}
        <button type="button" disabled={busy}
          onclick={() => result?.items.filter(item => item.reason < 2).forEach(item => selected.add(item.source.id))}>
          Select Title Matches
        </button>
      {/if}
      {#if selected.size}
        <button type="button" disabled={busy} onclick={() => selected.clear()}>Clear Selection</button>
        <button type="button" disabled={busy}
          onclick={() => accept(result?.items.filter(item => selected.has(item.source.id)) ?? [])}>
          Merge {selected.size} Selected
        </button>
      {/if}
    </div>
    <ul class="matches">
      {#each result.items as item (`${item.source.id}:${item.target.id}`)}
        <li class="match">
          <div>
            <label>
              <input type="checkbox" checked={selected.has(item.source.id)} disabled={busy}
                aria-label={`Select Match Between ${label(item.source)} and ${label(item.target)}`}
                onchange={event => event.currentTarget.checked ? selected.add(item.source.id) : selected.delete(item.source.id)}>
              {reasons[item.reason]}
            </label>
            <div class="entries">
              <a href={gameHref(item.source)}>{label(item.source)}</a>
              <a href={gameHref(item.target)}>{label(item.target)}</a>
            </div>
          </div>
          <div class="actions">
            <label>Keep
              <select value={keep[item.source.id] ?? item.target.id} disabled={busy}
                onchange={event => { keep[item.source.id] = event.currentTarget.value }}>
                <option value={item.target.id}>{label(item.target)}</option>
                <option value={item.source.id}>{label(item.source)}</option>
              </select>
            </label>
            <button type="button" disabled={busy} aria-label={`Merge ${label(item.source)} and ${label(item.target)}`}
              onclick={() => accept([item])}>Merge</button>
            <button type="button" disabled={busy} aria-label={`Keep ${label(item.source)} and ${label(item.target)} Separate`}
              onclick={() => dismiss(item)}>Keep Separate</button>
          </div>
        </li>
      {/each}
    </ul>
    {#if result.lastPage > 1}
      <form class="actions" onsubmit={event => {
        event.preventDefault()
        if (!busy && jumpPage !== undefined) navigate(jumpPage)
      }}>
        <button type="button" disabled={busy || result.page === 1} onclick={() => navigate(result!.page - 1)}>Previous</button>
        <label>Page
          <input type="number" min="1" max={result.lastPage} step="1" required bind:value={jumpPage} disabled={busy}>
          of {result.lastPage.toLocaleString()}
        </label>
        <button type="submit" disabled={busy}>Go</button>
        <button type="button" disabled={busy || result.page === result.lastPage} onclick={() => navigate(result!.page + 1)}>Next</button>
      </form>
    {/if}
  {:else if result && !loading}
    <p>No likely duplicates found.</p>
  {/if}
</section>

<style>
  .merge-suggestions { grid-column: 1 / -1; }
  .matches { list-style: none; padding: 0; }
  .match { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .75rem; padding: .7rem 0; }
  .match + .match { border-top: 1px solid color-mix(in srgb, currentColor 16%, transparent); }
  .entries { display: grid; gap: .15rem; padding-left: 1.25rem; }
  input[type='number'] { width: 5.5rem; }
  select { max-width: min(24rem, 76vw); }
</style>
