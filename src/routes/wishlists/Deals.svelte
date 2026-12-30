<script lang="ts">
  import { useSession } from '#lib/session.svelte'
  import { HttpError } from '#lib/api'
  import { formatDateTime } from '#lib/services'
  import { onOfferExpiry } from '#lib/offer-expiry'
  import { onCatalogChange } from '#lib/catalog'
  import { money, wishlist, type DealPage, type PriceWatch, type PriceSettings } from '#lib/wishlist'
  import TargetForm from './TargetForm.svelte'
  import Alerts from './Alerts.svelte'
  import ConfirmDialog from '#lib/ui/ConfirmDialog.svelte'

  let confirmDialog: ConfirmDialog

  let { inbox, filters = $bindable(), saving = $bindable(), restorePosition }: {
    inbox: boolean
    filters: { search: string; shared: boolean; sales: boolean; store: string; page: number }
    saving: boolean
    restorePosition: () => Promise<void>
  } = $props()
  const session = useSession()
  let data = $state<DealPage>()
  let loading = $state(true)
  let retryDeals = $state<() => void>()
  let refresh = $state(0)
  let watch = $state<PriceWatch>()
  let watchLoad = $state(0)
  const regionChanged = $derived(!!watch && (watch.currentCountry !== watch.settings.country ||
    watch.currentCurrency !== watch.settings.currency))
  let alertError = $state('')
  let notice = $state('')
  let editing = $state<number>()

  $effect(() => {
    if (inbox) return
    void refresh
    const { search, store, shared, sales, page } = filters
    const params = new URLSearchParams({ search, store, shared: String(shared), sales: String(sales), page: String(page) })
    loading = true
    retryDeals = undefined
    let loaded = false
    let active: AbortController | undefined
    let cancelExpiry: (() => void) | undefined
    async function load() {
      active?.abort()
      cancelExpiry?.()
      const controller = active = new AbortController()
      try {
        const result = await wishlist.deals(params, controller.signal)
        if (controller.signal.aborted) return
        // A sale can expire while this page is open or while viewing a
        // game's details. Ask for the new last page before restoring focus.
        const last = Math.max(1, Math.ceil(result.page.total / result.page.pageSize))
        if (page > last) {
          filters.page = last
          return
        }
        retryDeals = undefined
        loaded = true
        data = result.page
        // Re-query the authoritative sale filter without reloading alert
        // settings or remounting the target editor on an unchanged row.
        cancelExpiry = onOfferExpiry(result.expiry, () => void load())
      } catch (error) {
        if (controller.signal.aborted) return
        // Keep an open target form on transient price failures, but never
        // reuse a different query's results or a denied member response.
        if (!loaded || error instanceof HttpError && (error.status === 401 || error.status === 403)) {
          data = undefined
          loaded = false
        }
        retryDeals = () => { loading = !loaded; void load() }
      }
      loading = false
    }
    const timer = setTimeout(() => void load(), search ? 220 : 0)
    const stop = onCatalogChange(() => { clearTimeout(timer); void load() })
    return () => { stop(); clearTimeout(timer); cancelExpiry?.(); active?.abort() }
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
    }).catch(() => { if (!controller.signal.aborted) alertError = 'Could not load price alerts.' })
    return () => controller.abort()
  })
  $effect(() => {
    // Target buttons can change the height of every card. Restore once both
    // the prices and the optional alert settings have finished loading.
    if ((inbox || !loading) && (!session.user || watch || alertError)) void restorePosition()
  })

  function reload() {
    // Close any stale editor before starting the new request. A slow alert
    // response must never attach a newer revision to an old target draft.
    watch = undefined
    editing = undefined
    notice = alertError = ''
    refresh++
  }

  async function save(edit: PriceSettings, onError?: (message: string) => void) {
    if (saving) return false
    saving = true
    notice = alertError = ''
    try {
      const changedRegion = regionChanged
      watch = await wishlist.save(edit)
      if (changedRegion) watchLoad++
      editing = undefined
      notice = edit.enabled ? 'Saved. Alerts are on.' : 'Saved. Turn on delivery in Price Alerts to receive matches.'
      return true
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not save your price alerts.'
      if (onError) onError(message)
      else alertError = message
      return false
    } finally { saving = false }
  }

  async function disableDiscord() {
    if (saving) return
    saving = true
    notice = alertError = ''
    try {
      await wishlist.disableDiscord()
      reload()
      notice = 'Discord DMs are off. Your price targets are unchanged.'
    } catch (error) {
      alertError = error instanceof Error ? error.message : 'Could not stop Discord DMs.'
    } finally { saving = false }
  }

  async function switchRegion() {
    if (!watch || !regionChanged || saving) return
    const reset = watch.currentCurrency !== watch.settings.currency
    if (reset && watch.settings.targets.length &&
        !await confirmDialog.ask('Clear your existing targets to switch currencies?', 'Your previous alerts will be kept.')) return
    void save({ ...watch.settings, enabled: false, discordDm: false, country: watch.currentCountry, currency: watch.currentCurrency,
      targets: reset ? [] : watch.settings.targets })
  }

</script>

<ConfirmDialog bind:this={confirmDialog} />

{#if alertError}
  <p role="alert" class="error">{alertError} <button disabled={saving} onclick={reload}>Reload Alerts</button></p>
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
        : 'Switching currencies clears your targets. Your previous alerts will be kept.'}</p>
    <button disabled={saving} onclick={switchRegion}>Use Current Region</button>
  </section>
{/if}
{#if watch?.discord?.subscribed && (regionChanged || !watch.settings.discordDm)}
  <section class="panel control-stack">
    <p>Discord delivery is paused. You can stop DMs without changing your price targets.</p>
    <button disabled={saving} onclick={disableDiscord}>Turn Off Discord DMs</button>
  </section>
{/if}
{#if inbox}
  {#if watch}
    {#key watchLoad}
      <Alerts {watch} {save} {saving} {regionChanged} {reload} />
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

  {#if retryDeals && !loading}
    <p role="alert" class="error">
      {data ? 'Could not refresh wishlists. Prices and matches may be out of date.' : 'Could not compare wishlists.'}
      <button onclick={retryDeals}>Retry</button>
    </p>
  {/if}
  {#if loading}
    <p role="status">Comparing wishlists…</p>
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
                  {#if retryDeals}Price unconfirmed
                  {:else if offer.status === 'expired'}Expired
                  {:else if offer.status === 'failed'}Price check failed
                  {:else if offer.status === 'free'}Free
                  {:else if offer.price}
                    {money(offer.price.final, data.currency)}
                    {#if offer.status === 'stale'} · Last known
                    {:else if !offer.current} · Unverified
                    {:else if offer.price.discountPercent} · {offer.price.discountPercent}% off{/if}
                  {:else}Unavailable{/if}
                </strong>
              </div>
              <small class="offer-times">
                <span>{compatible ? 'Compatible' : 'Check compatibility'}</span>
                {#if offer.observedAt}<time datetime={offer.observedAt}>Observed {formatDateTime(offer.observedAt)}</time>{/if}
                {#if !retryDeals && offer.expiry}
                  <time datetime={offer.expiry}>{offer.status === 'expired' ? 'Ended' : 'Ends'} {formatDateTime(offer.expiry)}</time>
                {/if}
              </small>
            </div>
          {:else}
            <small>{item.inCatalog ? 'No current price.' : 'Outside the library. No prices tracked yet.'}</small>
          {/each}
          {#if watch && !regionChanged && item.inCatalog}
            {#if editing === item.appId}
              <TargetForm settings={watch.settings} appId={item.appId} name={item.name}
                {saving} {save} {reload} close={() => editing = undefined} />
            {:else}
              <button class="target" disabled={saving || !existing && watch.settings.targets.length >= 50} onclick={() => { editing = item.appId; notice = '' }}>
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
  {:else if !retryDeals}
    <p>No synced games match these filters.</p>
    <button onclick={() => { filters = { search: '', store: '', shared: false, sales: false, page: 1 } }}>Reset Filters</button>
  {/if}
{/if}

<style>
  .deals { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr)); margin-block: 1rem; }
  article { align-content: start; }
  h3 { margin: 0; }
  .offer { padding-block-start: .6rem; border-top: 1px solid var(--line); }
  .target { justify-self: start; }
</style>
