<script lang="ts">
  import { onDestroy } from 'svelte'
  import { platforms } from '#lib/platforms'
  import { remainingStores, reviewStores, type StoreCandidate, type StoreReview } from '#lib/store-suggestions'

  let { game, busy, existing, excludedStoreIds, onadd }: {
    game: { id: string; editRevision: number }
    busy: boolean
    existing: { name: string }[]
    excludedStoreIds: string[]
    onadd: (link: { name: string; url: string }) => void
  } = $props()

  const reviewId = $props.id()
  let title = $state('')
  let review = $state<StoreReview>()
  let loading = $state(false)
  let notice = $state('')
  let error = $state('')
  const remaining = $derived(review && remainingStores(review, $platforms.entries, existing, excludedStoreIds))
  let controller: AbortController | undefined
  onDestroy(() => controller?.abort())

  async function search() {
    if (busy || loading) return
    controller = new AbortController()
    notice = error = ''
    review = undefined
    loading = true
    try {
      review = await reviewStores(game, title, controller.signal)
    } catch (failure) {
      if (!controller.signal.aborted)
        error = failure instanceof Error ? failure.message : 'Could not look for missing links.'
    } finally { loading = false }
  }

  function add(item: StoreCandidate) {
    onadd({ name: item.name, url: item.url })
    notice = item.name + ' added to your draft. Choose Save Changes to keep this manual link.'
  }
</script>

<section aria-label="Find Missing Links">
  <div class="search">
    <label>Search title (optional)
      <input type="search" maxlength="200" placeholder="Use the linked IGDB title" disabled={loading || busy}
        bind:value={title} oninput={event => {
          event.stopPropagation()
          notice = error = ''
          review = undefined
        }} onkeydown={event => {
          if (event.key === 'Enter' && !event.isComposing) {
            event.preventDefault()
            void search()
          }
        }}>
    </label>
    <button type="button" disabled={loading || busy} onclick={search}>Find Missing Links</button>
  </div>
  {#if loading}<p role="status">Checking related editions, ports and matching titles…</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if review && remaining}
    {#if remaining.candidates.length}
      <p>Open each product to check the game and platform. A title match alone can point to a different game.</p>
      <ul>
        {#each remaining.candidates as item, index (item.storeId + item.url)}
          {@const product = reviewId + '-product-' + index}
          <li>
            <div>
              <a href={item.url} target="_blank" rel="noreferrer" aria-describedby={product}>{item.name} ↗</a> · {item.title}
              <small>{[item.reason, 'IGDB ' + item.igdbId, item.releaseDate, item.platforms.join(', ')].filter(Boolean).join(' · ')}</small>
              <small id={product}>{item.url}</small>
            </div>
            <button type="button" disabled={busy} onclick={() => add(item)} aria-describedby={product}
              aria-label={'Add ' + item.name + ' to draft for ' + item.title}>Add to Draft</button>
          </li>
        {/each}
      </ul>
    {:else if !notice}
      <p role="status">No missing product links found for “{review.title}”.</p>
    {/if}
    {#if remaining.searches.length}
      <p>Search a store for “{review.title}”. Use <strong>Add Store Link</strong> to paste a product page you find.</p>
      <div class="searches">
        {#each remaining.searches as store (store.storeId)}
          <a href={store.url} target="_blank" rel="noreferrer" aria-label={'Search ' + store.name}>{store.name} ↗</a>
        {/each}
      </div>
    {/if}
  {/if}
</section>

<style>
  section { border-top: 1px solid var(--line); padding-block: .9rem; overflow-wrap: anywhere; }
  .search, .searches, li { display: flex; flex-wrap: wrap; align-items: end; gap: .6rem 1rem; }
  .search label { flex: 1; min-width: min(16rem, 100%); }
  input { width: 100%; }
  ul { list-style: none; padding: 0; }
  li { padding-block: .7rem; border-top: 1px solid var(--line); align-items: center; }
  li > div { flex: 1 1 21rem; min-width: 0; }
  small { display: block; margin-block-start: .25rem; color: var(--muted); }
</style>
