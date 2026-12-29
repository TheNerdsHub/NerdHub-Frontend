<script lang="ts">
  import { useSession } from '#lib/session.svelte'
  import { formatDateTime } from '#lib/services'
  import { money, wishlist, type WishlistDeal, type DealPage, type PriceWatch, type PriceSettings } from '#lib/wishlist'
  import Alerts from './Alerts.svelte'

  let { inbox, filters = $bindable(), restorePosition }: {
    inbox: boolean
    filters: { search: string; shared: boolean; sales: boolean; store: string; page: number }
    restorePosition: () => Promise<void>
  } = $props()
  const session = useSession()
  let data = $state<DealPage>()
  let loading = $state(true)
  let failed = $state(false)
  let refresh = $state(0)
  let watch = $state<PriceWatch>()
  let watchLoad = $state(0)
  const regionChanged = $derived(!!watch && (watch.currentCountry !== watch.settings.country ||
    watch.currentCurrency !== watch.settings.currency))
  let saving = $state(false)
  let alertError = $state('')
  let notice = $state('')
  let editing = $state<number>()
  let target = $state<number>()

  $effect(() => {
    if (inbox) return
    void refresh
    const { search, store, shared, sales, page } = filters
    const params = new URLSearchParams({ search, store, shared: String(shared), sales: String(sales), page: String(page) })
    const controller = new AbortController()
    loading = true
    failed = false
    const timer = setTimeout(() => {
      wishlist.deals(params, controller.signal).then(result => {
        if (!controller.signal.aborted) data = result
      }).catch(() => { if (!controller.signal.aborted) failed = true })
        .finally(() => {
          if (!controller.signal.aborted) {
            loading = false
            void restorePosition()
          }
        })
    }, search ? 220 : 0)
    return () => { clearTimeout(timer); controller.abort() }
  })
  $effect(() => {
    if (!session.user) return
    void refresh
    const controller = new AbortController()
    alertError = ''
    wishlist.read(controller.signal).then(result => {
      if (controller.signal.aborted) return
      watch = result
      watchLoad++
      if (inbox) void restorePosition()
    }).catch(() => { if (!controller.signal.aborted) alertError = 'Could not load price alerts.' })
    return () => controller.abort()
  })

  async function save(edit: PriceSettings) {
    if (saving) return
    saving = true
    notice = alertError = ''
    try {
      const changedRegion = regionChanged
      watch = await wishlist.save(edit)
      if (changedRegion) watchLoad++
      editing = undefined
      notice = edit.enabled ? 'Saved. Alerts are on.' : 'Saved. Turn on delivery in Price Alerts to receive matches.'
    } catch (error) {
      alertError = error instanceof Error ? error.message : 'Could not save your price alerts.'
    } finally { saving = false }
  }

  function switchRegion() {
    if (!watch || !regionChanged || saving) return
    const reset = watch.currentCurrency !== watch.settings.currency
    if (reset && watch.settings.targets.length &&
        !confirm('Clear your existing targets to switch currencies? Your previous alerts will be kept.')) return
    void save({ ...watch.settings, enabled: false, country: watch.currentCountry, currency: watch.currentCurrency,
      targets: reset ? [] : watch.settings.targets })
  }

  function edit(game: WishlistDeal) {
    const saved = watch?.settings.targets.find(t => t.appId === game.appId)
    editing = game.appId
    target = saved ? saved.amount / 100 : undefined
    notice = ''
  }
  function saveTarget(event: SubmitEvent, game: WishlistDeal) {
    event.preventDefault()
    if (!watch || !data || target == null) return
    const other = watch.settings.targets.filter(t => t.appId !== game.appId)
    void save({ ...watch.settings, targets: [...other, {
      appId: game.appId, name: game.name.slice(0, 200), amount: Math.round(target * 100),
    }] })
  }
</script>

{#if alertError}
  <p role="alert" class="error">{alertError} <button onclick={() => refresh++}>Reload Alerts</button></p>
{:else if notice}
  <p role="status">{notice}</p>
{/if}
{#if regionChanged && watch}
  <section class="panel control-stack">
    <h2>Store Region Changed</h2>
    <p>Your alerts for {watch.settings.country.toUpperCase()} / {watch.settings.currency} are paused.
      The current store uses {watch.currentCountry.toUpperCase()} / {watch.currentCurrency}.
      {watch.currentCurrency === watch.settings.currency
        ? 'You can keep your targets and review them before switching delivery back on.'
        : 'Switching currencies clears your targets. Your inbox will be kept.'}</p>
    <button disabled={saving} onclick={switchRegion}>Use Current Region</button>
  </section>
{/if}
{#if inbox}
  {#if watch}
    {#key watchLoad}
      <Alerts {watch} {save} {saving} {regionChanged} />
    {/key}
  {:else if !alertError}
    <p role="status">Loading price alerts…</p>
  {/if}
{:else}
  <section class="panel control-stack">
    <div class="section-heading">
      <h2>Deals &amp; Overlap</h2>
      {#if data}<span class="badge">{data.total} {data.total === 1 ? 'game' : 'games'} · {data.country.toUpperCase()} / {data.currency}</span>{/if}
    </div>
    <div class="actions">
      <label>Game <input type="search" placeholder="Search Wishlists" maxlength="120" bind:value={filters.search} oninput={() => filters.page = 1}></label>
      <label>Store
        <select bind:value={filters.store} onchange={() => filters.page = 1}>
          <option value="">All Stores</option>
          {#each data?.stores ?? [] as option}<option value={option}>{option}</option>{/each}
        </select>
      </label>
      <label><input type="checkbox" bind:checked={filters.shared} onchange={() => filters.page = 1}> Two or More People</label>
      <label><input type="checkbox" bind:checked={filters.sales} onchange={() => filters.page = 1}> On Sale or Free</label>
    </div>
    <small>Wishlist sync updates who is interested. Prices and sale status come from the catalog.</small>
  </section>

  {#if loading}
    <p role="status">Comparing wishlists…</p>
  {:else if failed}
    <p role="alert" class="error">Could not compare wishlists.</p><button onclick={() => refresh++}>Retry</button>
  {:else if data?.items.length}
    <div class="deals">
      {#each data.items as item (item.appId)}
        {@const existing = watch?.settings.targets.find(t => t.appId === item.appId)}
        <article class="panel control-stack">
          <h3>
            {#if item.inCatalog}<a href={`/games/${item.appId}`}>{item.name}</a>
            {:else}<a href={`https://store.steampowered.com/app/${item.appId}`} target="_blank" rel="noreferrer">{item.name}</a>{/if}
          </h3>
          <div><span class="badge">{item.interested.length} interested</span> · {item.interested.join(', ')}</div>
          {#if item.syncedAt}<small>Oldest list sync {formatDateTime(item.syncedAt)}</small>{/if}
          {#each item.offers as { offer, compatible }}
            <div class="offer">
              <div class="section-heading">
                {#if offer.url?.startsWith('https://')}<a href={offer.url} target="_blank" rel="noreferrer">{offer.store}</a>
                {:else}<span>{offer.store}</span>{/if}
                <strong>
                  {#if offer.status === 'expired'}Expired
                  {:else if offer.status === 'free'}Free
                  {:else if offer.price}
                    {money(offer.price.final, data.currency)}
                    {#if offer.status === 'stale'} · Last known
                    {:else if !offer.current} · Unverified
                    {:else if offer.price.discountPercent} · {offer.price.discountPercent}% off{/if}
                  {:else}Unavailable{/if}
                </strong>
              </div>
              <small>{compatible ? 'Compatible' : 'Check compatibility'}
                {#if offer.observedAt} · Observed {formatDateTime(offer.observedAt)}{/if}
                {#if offer.expiry} · {offer.status === 'expired' ? 'Ended' : 'Ends'} {formatDateTime(offer.expiry)}{/if}
              </small>
            </div>
          {:else}
            <small>{item.inCatalog ? 'No current price.' : 'Outside the library. No prices tracked yet.'}</small>
          {/each}
          {#if watch && !regionChanged && item.inCatalog}
            {#if editing === item.appId}
              <form class="control-stack" onsubmit={event => saveTarget(event, item)}>
                <label>Target Price ({data.currency})
                  <input type="number" inputmode="decimal" required min="0" max="1000000" step="0.01" bind:value={target}>
                </label>
                <div class="actions">
                  <button class="primary" disabled={saving}>Save Target</button>
                  <button type="button" disabled={saving} onclick={() => editing = undefined}>Cancel</button>
                </div>
              </form>
            {:else}
              <button class="target" disabled={saving || !existing && watch.settings.targets.length >= 50} onclick={() => edit(item)}>
                {existing ? `Edit Target · ${money(existing.amount, watch.settings.currency)}` : 'Set Target Price'}
              </button>
            {/if}
          {/if}
        </article>
      {/each}
    </div>
    {#if data.total > data.pageSize}
      <div class="actions">
        <button disabled={filters.page === 1} onclick={() => filters.page--}>Previous</button>
        <span>Page {filters.page} of {Math.ceil(data.total / data.pageSize)}</span>
        <button disabled={filters.page * data.pageSize >= data.total} onclick={() => filters.page++}>Next</button>
      </div>
    {/if}
  {:else}
    <p>No synced games match these filters.</p>
    <button onclick={() => { filters = { search: '', store: '', shared: false, sales: false, page: 1 } }}>Reset Filters</button>
  {/if}
{/if}

<style>
  .deals { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr)); margin-block: 1rem; }
  article { align-content: start; }
  h3 { margin: 0; }
  .offer { padding-block-start: .6rem; border-top: 1px solid var(--line); }
  .offer small { color: var(--muted); }
  .target { justify-self: start; }
</style>
