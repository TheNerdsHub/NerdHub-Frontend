<script lang="ts">
  import { afterNavigate, goto } from '$app/navigation'
  import { page } from '$app/state'
  import { onDestroy } from 'svelte'
  import { useSession } from '#lib/session.svelte'
  import { quoteService, formatDateTime, type Quote, type PageResult } from '#lib/services'
  import { getPreference, savePreference } from '#lib/preferences'
  import { groupQuotes, quoteRequest, quoteFacets, readQuoteFilters, writeQuoteFilters, quoteSource, type GroupBy, type QuoteFilters, type SortBy } from '#lib/quotes'
  import Facet from '#lib/ui/Facet.svelte'
  import Library from '#lib/ui/Library.svelte'
  import Pager from '#lib/ui/Pager.svelte'
  import QuoteText from '#lib/ui/QuoteText.svelte'

  const session = useSession()
  const tabs = [['cards', 'Grid'], ['table', 'Table'], ['kanban', 'Kanban']] as const
  const groups = [['quotedPersons', 'Person'], ['submitter', 'Submitter'], ['channel', 'Channel']] as const
  const sorts = [['timestamp', 'Time'], ['submitter', 'Submitter'], ['quotedPersons', 'Person']] as const
  const filtersKey = 'nerdhub-quotes'
  const uid = $props.id()
  const savedFilters = getPreference<QuoteFilters>(filtersKey, {
    sort: getPreference('quotesPage_sortBy', 'timestamp'),
    descending: getPreference('quotesPage_sortDirection', 'desc') === 'desc',
    search: getPreference('quotesPage_search', ''),
    persons: getPreference('quotesPage_selectedPersons', []),
    submitters: getPreference('quotesPage_selectedSubmitters', []),
    channels: getPreference('quotesPage_selectedChannels', []),
    from: getPreference('quotesPage_dateFrom', ''),
    through: getPreference('quotesPage_dateTo', ''),
  })
  const initial = readQuoteFilters(page.url.searchParams, savedFilters)
  let filters = $state<QuoteFilters>(initial)
  let search = $state(initial.search)
  let editing = $state(false)
  let deleting = $state('')
  let counted = ''
  const canDelete = $derived(editing && session.canAdmin)
  const single = $derived(page.url.searchParams.get('quote') ?? '')
  const active = $derived([filters.persons.length, filters.submitters.length, filters.channels.length,
    filters.from || filters.through].filter(Boolean).length)
  let groupBy = $state<GroupBy>('quotedPersons')
  let data = $state<PageResult<Quote> | null>(null)
  let total = $state<number | null>(null)
  let unfilteredTotal = $state<number | null>(null)
  let error = $state(false)
  let loading = $state(true)
  let notice = $state('')
  let revision = $state(0)
  let timer: ReturnType<typeof setTimeout> | undefined

  const activeTab = $derived(tabs.find(([value]) => value === page.url.searchParams.get('view'))?.[0] ?? 'cards')
  const currentPage = $derived(Math.max(1, Math.min(2147483647, Number.parseInt(page.url.searchParams.get('page') ?? '1', 10) || 1)))
  const query = $derived(quoteRequest(filters, currentPage))
  const countKey = $derived(JSON.stringify([filters, single, revision]))
  const resultGroups = $derived(groupQuotes(data?.items ?? [], groupBy))
  const facets = $derived.by(() => {
    void revision
    return quoteService.getFilters().catch(() => null)
  })
  afterNavigate(({ type }) => {
    if (type === 'popstate' || page.url.searchParams.has('quote')) {
      clearTimeout(timer)
      filters = readQuoteFilters(page.url.searchParams, getPreference(filtersKey, savedFilters))
      search = filters.search
    }
  })
  onDestroy(() => clearTimeout(timer))

  $effect(() => {
    const request = new URLSearchParams(query)
    const key = countKey
    if (single) request.set('quote', single)
    if (key !== counted) {
      request.set('includeTotal', 'true')
      // Keep the count paired with the displayed results until the next page arrives.
      counted = ''
    }
    const controller = new AbortController()
    loading = true
    error = false
    void quoteService.getPage(request, controller.signal).then(result => {
      if (controller.signal.aborted) return
      data = result
      if (result.total !== null) {
        total = result.total
        unfilteredTotal = result.unfilteredTotal ?? result.total
        counted = key
      }
    }).catch(() => { if (!controller.signal.aborted) error = true })
      .finally(() => { if (!controller.signal.aborted) loading = false })
    return () => controller.abort()
  })

  function navigate(update: (params: URLSearchParams) => void, replace = true) {
    const url = new URL(page.url.href)
    writeQuoteFilters(url.searchParams, filters)
    update(url.searchParams)
    if (url.href !== page.url.href) void goto(url.pathname + url.search, { replaceState: replace, reset: !replace })
  }
  function setPage(value: number, replace = false) {
    navigate(params => value === 1 ? params.delete('page') : params.set('page', String(value)), replace)
  }
  function update(patch: Partial<QuoteFilters>) {
    clearTimeout(timer)
    filters = { ...filters, search, ...patch }
    savePreference(filtersKey, filters)
    navigate(params => { params.delete('page'); params.delete('quote') })
  }
  function reset() {
    search = ''
    update({ from: '', through: '', persons: [], channels: [], submitters: [] })
  }
  function sort(value: SortBy) {
    update({ sort: value, descending: filters.sort === value ? !filters.descending : true })
  }
  function tabKeys(event: KeyboardEvent, index: number) {
    const offset = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!offset) return
    const next = tabs[(index + offset + tabs.length) % tabs.length][0]
    event.preventDefault()
    navigate(params => next === 'cards' ? params.delete('view') : params.set('view', next))
    document.getElementById(`${uid}-${next}`)?.focus()
  }
  async function remove(quote: Quote) {
    if (!canDelete || deleting || !quote.id || !window.confirm('Are you sure you want to delete this quote?')) return
    notice = ''
    deleting = quote.id
    try {
      await quoteService.deleteQuote(quote.id)
      if (currentPage > 1 && data?.items.length === 1) setPage(currentPage - 1, true)
      revision++
    } catch (error) {
      notice = error instanceof Error ? error.message : 'Quote could not be deleted.'
    } finally {
      deleting = ''
    }
  }
</script>

<svelte:window onkeydown={event => {
  if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')) editing = false
}} />

{#snippet actions()}
  {#if session.canAdmin}
    <button type="button" aria-pressed={editing} onclick={() => { editing = !editing }}>
      {editing ? 'Done Editing' : 'Edit Quotes'}
    </button>
  {/if}
{/snippet}

{#snippet searchBox()}
  <label class="catalog-controls"><span class="visually-hidden">Search Quotes</span><input type="search" placeholder="Search Quotes..." bind:value={search} oninput={() => {
    clearTimeout(timer)
    timer = setTimeout(() => update({ search }), 200)
  }}></label>
{/snippet}

{#snippet controls()}
  <div class="desktop-search">{@render searchBox()}</div>
  <div role="tablist" aria-label="Quote View" class="pill-bar">
    {#each tabs as [value, label], index}
      <button type="button" role="tab" id={`${uid}-${value}`} aria-controls={`${uid}-panel`}
        tabindex={activeTab === value ? 0 : -1} aria-selected={activeTab === value}
        onkeydown={event => tabKeys(event, index)}
        onclick={() => navigate(params => value === 'cards' ? params.delete('view') : params.set('view', value))}>{label}</button>
    {/each}
  </div>
  <strong class="meta">Group By</strong>
  <div class="pill-bar" role="group" aria-label="Group Quotes">
    {#each groups as [value, label]}<button type="button" aria-pressed={groupBy === value}
      onclick={() => { groupBy = value }}>{label}</button>{/each}
  </div>
  <strong class="meta">Sort By</strong>
  <div class="pill-bar" role="group" aria-label="Sort Quotes">
    {#each sorts as [value, label]}<button type="button" aria-pressed={filters.sort === value}
      onclick={() => sort(value)}>{label}{#if filters.sort === value}<span aria-hidden="true"> {filters.descending ? '↓' : '↑'}</span>{/if}</button>{/each}
  </div>
  {#await facets then values}
    {#if values}
    {#each quoteFacets as [field, label]}
      <Facet {label} selected={filters[field]} options={values[field].map(value => ({ value, label: value }))}
        change={selected => update({ [field]: selected })} />
    {/each}
    {:else}
      <p role="alert">Filters couldn’t load. <button onclick={() => { revision++ }}>Retry</button></p>
    {/if}
  {/await}
  <div class="date-range">
    <label>From Date<input type="date" min="2020-01-01" value={filters.from} onchange={event => update({ from: event.currentTarget.value })}></label>
    <label>Through Date<input type="date" min="2020-01-01" value={filters.through} onchange={event => update({ through: event.currentTarget.value })}></label>
    {#if filters.from || filters.through}<button onclick={() => update({ from: '', through: '' })}>Clear Dates</button>{/if}
  </div>
  <button onclick={reset} disabled={!active && !search && !single}>Clear All Filters</button>
{/snippet}

{#snippet links(quote: Quote)}
  {@const source = quoteSource(quote)}
  <div class="actions meta">
    {#if quote.id}<a href={`/quotes?quote=${quote.id}`}>Permalink</a>{/if}
    {#if source}<a href={source} target="_blank" rel="noreferrer">Discord Source</a>{/if}
  </div>
{/snippet}

{#snippet deleteQuote(quote: Quote)}
  {#if canDelete && quote.id}
    <button class="danger" type="button" disabled={!!deleting} title="Delete Quote" aria-label="Delete Quote" onclick={() => void remove(quote)}>Delete</button>
  {/if}
{/snippet}

<Library title="Quote Library" subtitle={total === null ? 'Quotes' : `${total}/${unfilteredTotal} Quotes`}
  storageKey="quotes" {controls} {actions} {active} mobileSearch={searchBox}>
  {#if single}<p><a href="/quotes" onclick={event => { event.preventDefault(); reset() }}>All Quotes</a></p>{/if}
  {#if active || filters.search}
    <div class="filter-list" aria-label="Active Filters">
      {#if filters.search}<button onclick={() => { search = ''; update({}) }}>Search “{filters.search}” ×</button>{/if}
      {#each quoteFacets as [field]}
        {#each filters[field] as item}
          <button onclick={() => update({ [field]: filters[field].filter(value => value !== item) })}>{item} ×</button>
        {/each}
      {/each}
      {#if filters.from}<button onclick={() => update({ from: '' })}>From {filters.from} ×</button>{/if}
      {#if filters.through}<button onclick={() => update({ through: '' })}>Through {filters.through} ×</button>{/if}
    </div>
  {/if}
  {#if notice}<p role="alert" class="error">{notice}</p>{/if}
  <div role="tabpanel" id={`${uid}-panel`} aria-label={tabs.find(([value]) => value === activeTab)?.[1]}
    aria-busy={loading} class:kanban={activeTab === 'kanban'}>
    {#if error}
      <p role="alert">Quotes could not be loaded.</p>
      <button onclick={() => { revision++ }}>Try Again</button>
    {:else if !data}
      <p role="status">Loading quotes…</p>
    {:else if !resultGroups.length}
      <p>{currentPage > 1 ? 'This page is outside the available results.' : single ? 'Quote unavailable.' : 'No matching quotes.'}</p>
      {#if active || search}<button onclick={reset}>Reset Filters</button>{/if}
    {:else}
      {#each resultGroups as [label, quotes] (label)}
        <section class="quote-group">
          <div class="section-heading"><h2>{label}</h2><span class="muted">{quotes.length} {quotes.length === 1 ? 'Quote' : 'Quotes'} on this page</span></div>
          {#if activeTab === 'table'}
            <div class="table-wrap panel responsive-table"><table>
              <thead><tr><th>Quote</th><th>Quotee</th><th>Channel</th><th>Submitter</th><th>Timestamp</th>{#if canDelete}<th>Actions</th>{/if}</tr></thead>
              <tbody>{#each quotes as quote}
                <tr><td data-label="Quote"><QuoteText value={quote.quoteText} />{@render links(quote)}</td>
                  <td data-label="Quotee">{quote.quotedPersons.join(', ')}</td>
                  <td data-label="Channel">{quote.channelName || '—'}</td><td data-label="Submitter">{quote.submitter}</td>
                  <td data-label="Timestamp">{formatDateTime(quote.timestamp)}</td>
                  {#if canDelete}<td data-label="Actions">{@render deleteQuote(quote)}</td>{/if}</tr>
              {/each}</tbody>
            </table></div>
          {:else}
            <div class={activeTab === 'kanban' ? 'kanban-cards' : 'quote-grid'}>
              {#each quotes as quote}
                <article class="panel">
                  <blockquote><QuoteText value={quote.quoteText} /></blockquote>
                  <p>{quote.quotedPersons.join(', ') || 'Unknown'}</p>
                  <p class="muted">Logged By: {quote.submitter}{quote.channelName ? ` · #${quote.channelName}` : ''}</p>
                  <p class="muted">{formatDateTime(quote.timestamp)}</p>
                  <footer class="section-heading">{@render links(quote)}{@render deleteQuote(quote)}</footer>
                </article>
              {/each}
            </div>
          {/if}
        </section>
      {/each}
    {/if}
  </div>
  {#if data}<Pager page={currentPage} {total} hasMore={data.hasMore} change={setPage} />{/if}
</Library>
