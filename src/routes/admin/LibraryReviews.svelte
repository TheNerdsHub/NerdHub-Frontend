<script lang="ts">
  import { onMount } from 'svelte'
  import { api, formatDateTime } from '#lib/services'

  type Review = {
    id: string; owner: string; source: string; status: string; checkedAt: string
    lastComplete: string | null; lastSuccess: string | null; added: number; missing: number
  }
  type Details = {
    revision: number; page: number; last: number; deleted: number
    items: { id: string; name: string | null; appid: number | null; librarySource: string | null }[]
  }
  const root = '/api/library-reviews'
  let items = $state<Review[]>([])
  let selected = $state('')
  let additions = $state(false)
  let page = $state<Details>()
  let busy = $state(true)
  let error = $state('')
  let notice = $state('')
  const stop = new AbortController()

  onMount(() => {
    void refresh()
    return () => stop.abort()
  })

  async function refresh(id = '', added = false, position = 1, reload = true) {
    busy = true
    error = ''
    page = undefined
    selected = id
    additions = added
    try {
      if (reload) items = await api.get<Review[]>(root, stop.signal)
      if (id) page = await api.get<Details>(`${root}/${id}?added=${added}&page=${position}`, stop.signal)
    } catch (failure) { error = failure instanceof Error ? failure.message : 'Review unavailable.' }
    finally { busy = false }
  }

  async function keep(gameId: string) {
    if (!page || busy) return
    busy = true
    error = notice = ''
    try {
      await api.postEmpty(`${root}/${selected}/keep`, { gameId, revision: page.revision })
      notice = 'Kept this copy. We’ll flag it again only if it returns to Steam and goes missing later.'
      await refresh(selected, false, page.page)
    } catch (failure) { error = failure instanceof Error ? failure.message : 'Could not acknowledge this copy.' }
    finally { busy = false }
  }
</script>

<section class="panel">
  <div class="actions">
    <h2>Library Changes</h2>
    <button disabled={busy} onclick={() => { notice = ''; void refresh() }}>Refresh</button>
  </div>
  <p class="muted">Only a complete Steam library can flag a missing copy. Imports never remove ownership.
    Filtered updates and Playnite files can add copies. They leave the last full comparison in place.</p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if !busy && !error && !items.length}<p>Sync a library or import a Playnite file to see changes here.</p>{/if}
  {#if busy}<p role="status">Loading library changes…</p>{/if}
  {#each items as review (review.id)}
    <article>
      <h3>{review.owner} · {review.source}</h3>
      <p>{review.status} · {formatDateTime(review.checkedAt)}</p>
      <p class="muted">Last successful update {review.lastSuccess ? formatDateTime(review.lastSuccess) : '—'}
        {#if review.source === 'Steam'} · Last complete library {review.lastComplete ? formatDateTime(review.lastComplete) : '—'}{/if}
      </p>
      <div class="actions">
        <button disabled={busy || !review.added} aria-pressed={selected === review.id && additions}
          onclick={() => refresh(review.id, true, 1, false)}>Added ({review.added})</button>
        {#if review.source === 'Steam'}
          <button disabled={busy || !review.missing} aria-pressed={selected === review.id && !additions}
            onclick={() => refresh(review.id, false, 1, false)}>Missing ({review.missing})</button>
        {/if}
        {#if selected === review.id}<button disabled={busy} onclick={() => { page = undefined; selected = '' }}>Close</button>{/if}
      </div>
      {#if selected === review.id && page}
        <ul>
          {#each page.items as game (game.id)}
            <li>
              <a href={`/games/${game.id}`}>{game.name || 'Untitled game'} · {game.appid ? `Steam #${game.appid}` : game.librarySource || review.source}</a>
              {#if !additions}<button disabled={busy} onclick={() => keep(game.id)}>Keep Copy</button>{/if}
            </li>
          {/each}
        </ul>
        {#if page.deleted}<p>{page.deleted} removed from the catalog since this check.</p>{/if}
        {#if page.last > 1}
          <div class="actions">
            <button disabled={busy || page.page === 1} onclick={() => page && refresh(selected, additions, page.page - 1, false)}>Previous</button>
            {page.page} of {page.last}
            <button disabled={busy || page.page === page.last} onclick={() => page && refresh(selected, additions, page.page + 1, false)}>Next</button>
          </div>
        {/if}
      {/if}
    </article>
  {/each}
</section>

<style>
  article { border-top: 1px solid var(--line); padding-block: 1rem; }
  article h3, article p { margin: 0 0 .5rem; }
  ul { list-style: none; padding: 0; }
  li { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .5rem; padding: .5rem 0; }
  article, a { overflow-wrap: anywhere; }
</style>
