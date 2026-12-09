<script lang="ts">
  import { goto } from '$app/navigation'
  import { page } from '$app/state'
  import { onDestroy } from 'svelte'
  import { useSession } from '#lib/session.svelte'
  import { quoteService, formatDateTime, type Quote, type PageResult } from '#lib/services'
  import { getPreference, savePreference } from '#lib/preferences'
  import { groupQuotes, quoteRequest, type GroupBy, type QuoteFilters, type SortBy } from '#lib/quotes'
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
  let filters = $state<QuoteFilters>(savedFilters)
  let search = $state(savedFilters.search)
  let groupBy = $state<GroupBy>('quotedPersons')
  let data = $state<PageResult<Quote> | null>(null)
  let total = $state<number | null>(null)
  let error = $state(false)
  let loading = $state(true)
  let notice = $state('')
  let revision = $state(0)
  let timer: ReturnType<typeof setTimeout> | undefined

  const activeTab = $derived(tabs.find(([value]) => value === page.url.searchParams.get('view'))?.[0] ?? 'cards')
  const currentPage = $derived(Math.max(1, Math.min(2147483647, Number.parseInt(page.url.searchParams.get('page') ?? '1', 10) || 1)))
  const query = $derived(quoteRequest(filters, currentPage))
  const resultGroups = $derived(groupQuotes(data?.items ?? [], groupBy))
  const facets = $derived.by(() => {
    void revision
    return quoteService.getFilters().catch(() => ({ persons: [], submitters: [], channels: [] }))
  })
  onDestroy(() => clearTimeout(timer))

  $effect(() => {
    const request = query
    void revision
    const controller = new AbortController()
    loading = true
    error = false
    void quoteService.getPage(new URLSearchParams(request), controller.signal).then(result => {
      if (controller.signal.aborted) return
      data = result
      if (result.total !== null) total = result.total
    }).catch(() => { if (!controller.signal.aborted) error = true })
      .finally(() => { if (!controller.signal.aborted) loading = false })
    return () => controller.abort()
  })

  function navigate(update: (params: URLSearchParams) => void, replace = true) {
    const url = new URL(page.url.href)
    update(url.searchParams)
    if (url.href !== page.url.href) void goto(url.pathname + url.search, { replaceState: replace, reset: !replace })
  }
  function setPage(value: number, replace = false) {
    navigate(params => value === 1 ? params.delete('page') : params.set('page', String(value)), replace)
  }
  function update(patch: Partial<QuoteFilters>) {
    filters = { ...filters, ...patch }
    savePreference(filtersKey, filters)
    if (currentPage > 1) {
      total = null
      setPage(1, true)
    }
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
    if (!quote.id || !window.confirm('Are you sure you want to delete this quote?')) return
    notice = ''
    try {
      await quoteService.deleteQuote(quote.id)
      if (currentPage > 1 && data?.items.length === 1) setPage(currentPage - 1, true)
      revision++
    } catch (error) {
      notice = error instanceof Error ? error.message : 'Quote could not be deleted.'
    }
  }
</script>

{#snippet controls()}
  <label>Search quotes<input type="search" placeholder="Search quotes..." bind:value={search} oninput={() => {
    clearTimeout(timer)
    timer = setTimeout(() => update({ search }), 200)
  }}></label>
  <div role="tablist" aria-label="Quote view" class="pill-bar">
    {#each tabs as [value, label], index}
      <button type="button" role="tab" id={`${uid}-${value}`} aria-controls={`${uid}-panel`}
        tabindex={activeTab === value ? 0 : -1} aria-selected={activeTab === value}
        onkeydown={event => tabKeys(event, index)}
        onclick={() => navigate(params => value === 'cards' ? params.delete('view') : params.set('view', value))}>{label}</button>
    {/each}
  </div>
  <div class="pill-bar" role="group" aria-label="Group quotes">
    {#each groups as [value, label]}<button type="button" aria-pressed={groupBy === value}
      onclick={() => { groupBy = value }}>{label}</button>{/each}
  </div>
  <div class="pill-bar" role="group" aria-label="Sort quotes">
    {#each sorts as [value, label]}<button type="button" aria-pressed={filters.sort === value}
      onclick={() => sort(value)}>{label}{#if filters.sort === value}<span aria-hidden="true"> {filters.descending ? '↓' : '↑'}</span>{/if}</button>{/each}
  </div>
  {#await facets then values}
    {#each [['persons', 'All Quotees'], ['submitters', 'All Submitters'], ['channels', 'All Channels']] as [key, label]}
      {@const field = key as 'persons' | 'submitters' | 'channels'}
      <Facet {label} selected={filters[field]} options={values[field].map(value => ({ value, label: value }))}
        change={selected => update({ [field]: selected })} />
    {/each}
  {/await}
  <div class="date-range">
    <label>From date<input type="date" min="2020-01-01" value={filters.from} onchange={event => update({ from: event.currentTarget.value })}></label>
    <label>Through date<input type="date" min="2020-01-01" value={filters.through} onchange={event => update({ through: event.currentTarget.value })}></label>
    {#if filters.from || filters.through}<button onclick={() => update({ from: '', through: '' })}>Clear dates</button>{/if}
  </div>
  {#if filters.from || filters.through || filters.persons.length || filters.channels.length || filters.submitters.length}
    <button onclick={() => update({ from: '', through: '', persons: [], channels: [], submitters: [] })}>Clear All Filters</button>
  {/if}
{/snippet}

{#snippet deleteQuote(quote: Quote)}
  {#if session.user?.isAdmin && quote.id}
    <button class="danger" type="button" title="Delete quote" aria-label="Delete quote" onclick={() => void remove(quote)}>Delete</button>
  {/if}
{/snippet}

<Library title="Quote Library" subtitle={total === null ? 'Quotes' : `${total} Quotes`} storageKey="quotes" {controls}>
  {#if notice}<p role="alert" class="error">{notice}</p>{/if}
  <div role="tabpanel" id={`${uid}-panel`} aria-label={tabs.find(([value]) => value === activeTab)?.[1]}
    aria-busy={loading} class:kanban={activeTab === 'kanban'}>
    {#if error}
      <p role="alert">Quotes could not be loaded.</p>
      <button onclick={() => { revision++ }}>Try again</button>
    {:else if !data}
      <p role="status">Loading quotes…</p>
    {:else if !resultGroups.length}
      <p>No matching quotes.</p>
    {:else}
      {#each resultGroups as [label, quotes] (label)}
        <section class="quote-group">
          <div class="section-heading"><h2>{label}</h2><span class="muted">{quotes.length} {quotes.length === 1 ? 'Quote' : 'Quotes'}</span></div>
          {#if activeTab === 'table'}
            <div class="table-wrap panel"><table>
              <thead><tr><th>Quote</th><th>Quotee</th><th>Channel</th><th>Submitter</th><th>Timestamp</th>{#if session.user?.isAdmin}<th>Actions</th>{/if}</tr></thead>
              <tbody>{#each quotes as quote}
                <tr><td><QuoteText value={quote.quoteText} /></td><td>{quote.quotedPersons.join(', ')}</td>
                  <td>{quote.channelName || '—'}</td><td>{quote.submitter}</td><td>{formatDateTime(quote.timestamp)}</td>
                  {#if session.user?.isAdmin}<td>{@render deleteQuote(quote)}</td>{/if}</tr>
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
                  {@render deleteQuote(quote)}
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
