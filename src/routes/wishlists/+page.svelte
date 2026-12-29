<script lang="ts">
  import { page } from '$app/state'
  import { gameService, type SteamWishlistPage } from '#lib/game-service'
  import { formatDate, formatDateTime } from '#lib/date-utils'
  import { useSession } from '#lib/session.svelte'
  import Access from '#lib/ui/Access.svelte'
  import JobRunner from '#lib/ui/JobRunner.svelte'

  import { rememberGameList } from '#lib/game-return'
  import Deals from './Deals.svelte'

  const session = useSession()
  let view = $state<'account' | 'deals' | 'alerts'>(page.url.searchParams.get('view') === 'alerts' ? 'alerts' : 'account')
  let saving = $state(false)
  let selected = $state('')
  let filters = $state({ search: '', store: '', shared: false, sales: false, page: 1 })
  const restorePosition = rememberGameList('wishlist', () => ({
    view, selected: selected || data?.steamId || '', filters: $state.snapshot(filters),
  }), state => {
    view = state.view
    selected = state.selected
    filters = state.filters
  })
  let data = $state<SteamWishlistPage | null>(null)
  let loading = $state(true)
  let failed = $state(false)
  let refresh = $state(0)
  const items = $derived.by(() => {
    // Older servers can return repeated Steam rows. Show and count only the
    // highest-ranked entry for each app, keeping the table keys unique.
    const seen = new Set<number>()
    return [...(data?.items ?? [])].sort((a, b) =>
      a.priority - b.priority || (a.name ?? '').localeCompare(b.name ?? '') || a.appId - b.appId)
      .filter(item => {
        if (seen.has(item.appId)) return false
        seen.add(item.appId)
        return true
      })
  })

  $effect(() => {
    // Trusted-network installs have no personal subscriptions. A shared DM
    // link still needs to load the ordinary account view in that mode.
    if (!session.loading && !session.loginEnabled && view === 'alerts') view = 'account'
    if (!session.hasMemberAccess || view !== 'account') return
    const account = selected
    const controller = new AbortController()
    void refresh
    loading = true
    failed = false
    void gameService.getWishlists(account, controller.signal).then(value => {
      if (!controller.signal.aborted) data = value
    }).catch(() => {
      if (!controller.signal.aborted) failed = true
    }).finally(() => {
      if (!controller.signal.aborted) {
        loading = false
        void restorePosition()
      }
    })
    return () => controller.abort()
  })
</script>

<svelte:head><title>Steam Wishlists · NerdHub</title></svelte:head>
<Access>
  <h1>Steam Wishlists</h1>
  <div class="pill-bar title-row" role="group" aria-label="Wishlist Views">
    <button disabled={saving} aria-pressed={view === 'account'} onclick={() => view = 'account'}>By Account</button>
    <button disabled={saving} aria-pressed={view === 'deals'} onclick={() => view = 'deals'}>Deals &amp; Overlap</button>
    {#if session.user}
      <button disabled={saving} aria-pressed={view === 'alerts'} onclick={() => view = 'alerts'}>Price Alerts</button>
    {/if}
  </div>
  {#if view === 'deals' || (view === 'alerts' && session.user)}
    <Deals inbox={view === 'alerts'} bind:filters bind:saving {restorePosition} />
  {:else}
  <section class="panel control-stack">
    {#if data?.accounts.length}
      <label>Linked Account
        <select value={selected || data.steamId || ''} onchange={event => { selected = event.currentTarget.value }}>
          {#each data.accounts as account (account.steamId)}
            <option value={account.steamId}>{account.name}</option>
          {/each}
        </select>
      </label>
    {/if}
    {#if session.canAdmin}
      <JobRunner title="Steam wishlists" label="Sync Wishlists" start={gameService.startWishlistSync}
        onComplete={() => { refresh++ }} />
    {/if}
    {#if loading}
      <p role="status">Loading wishlists…</p>
    {:else if failed}
      <p class="error" role="alert">Could not load Steam wishlists.</p>
      <button type="button" onclick={() => { refresh++ }}>Retry</button>
    {:else if !data?.accounts.length}
      <p class="muted">No Steam accounts are linked.</p>
    {:else if data.status === 'unavailable'}
      <p class="muted">Steam did not provide a wishlist for this account.</p>
    {:else if data.status === 'failed'}
      <p class="error">The last wishlist sync for this account failed.</p>
    {:else if data.status === 'pending'}
      <p class="muted">This account’s wishlist is waiting for its first sync.</p>
    {:else}
      <div class="section-heading">
        <strong>{items.length} {items.length === 1 ? 'item' : 'items'}</strong>
        {#if data.syncedAt}<small class="muted">Synced {formatDateTime(data.syncedAt)}</small>{/if}
      </div>
      {#if items.length}
        <div class="table-wrap">
          <table>
            <thead><tr><th scope="col">Game</th><th scope="col">Added</th></tr></thead>
            <tbody>
              {#each items as item (item.appId)}
                <tr>
                  <td>
                    {#if item.inCatalog}
                      <a href={`/games/${item.appId}`}>{item.name || `Steam App ${item.appId}`}</a>
                    {:else}
                      <a href={`https://store.steampowered.com/app/${item.appId}`} target="_blank" rel="noreferrer">
                        {item.name || `Steam App ${item.appId}`}
                      </a>
                    {/if}
                  </td>
                  <td>{item.addedAt ? formatDate(item.addedAt) : '—'}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    {/if}
  </section>
  {/if}
</Access>
