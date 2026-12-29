<script lang="ts">
  import { afterNavigate, goto, snapshot } from '$app/navigation'
  import { page } from '$app/state'
  import { onDestroy } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import { useSession } from '#lib/session.svelte'
  import { quoteService, formatDateTime, type Quote, type PageResult } from '#lib/services'
  import { getPreference, savePreference } from '#lib/preferences'
  import { groupQuotes, quoteRequest, quoteFacets, readQuoteFilters, readQuoteGroup, writeQuoteFilters, quoteSource, type GroupBy, type QuoteFilters, type SortBy } from '#lib/quotes'
  import Facet from '#lib/ui/Facet.svelte'
  import InfiniteGrid from '#lib/ui/InfiniteGrid.svelte'
  import Library from '#lib/ui/Library.svelte'
  import Pager from '#lib/ui/Pager.svelte'
  import QuoteText from '#lib/ui/QuoteText.svelte'
  import MergeSpeakers from './MergeSpeakers.svelte'
  import ReassignSpeakers from './ReassignSpeakers.svelte'
  import BulkReassignSpeakers from './BulkReassignSpeakers.svelte'

  let { archived }: { archived: boolean } = $props()
  const session = useSession()
  const tabs = [['cards', 'Grid'], ['table', 'Table'], ['kanban', 'Kanban']] as const
  const groups = [['quotedPersons', 'Person'], ['submitter', 'Submitter'], ['channel', 'Channel']] as const
  const sorts = [['timestamp', 'Time'], ['submitter', 'Submitter'], ['quotedPersons', 'Person'], ['quoteCount', 'Number of Quotes']] as const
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
  let reassigning = $state('')
  let bulkIds = $state.raw<string[]>()
  let saving = $state(false)
  let selecting = $state<AbortController | null>(null)
  const selected = new SvelteSet<string>()
  let collapsedByDefault = $state(false)
  const groupExceptions = new SvelteSet<string>()
  let counted = ''
  const canEdit = $derived(editing && session.canAdmin)
  const busy = $derived(!!deleting || saving || !!selecting)
  const archiveAccess = $derived(session.loginEnabled
    ? 'Only admins can see archived quotes.'
    : 'Sign-in is off. Everyone with access to NerdHub can see and manage archived quotes.')
  const single = $derived(page.url.searchParams.get('quote') ?? '')
  const active = $derived([filters.persons.length, filters.submitters.length, filters.channels.length,
    filters.from || filters.through].filter(Boolean).length)
  const groupBy = $derived(single || filters.sort === 'quoteCount' ? 'quotedPersons' : readQuoteGroup(page.url.searchParams))
  snapshot({
    id: 'quote-group-visibility',
    capture: () => ({ collapsedByDefault, exceptions: [...groupExceptions] }),
    restore: state => {
      setAllCollapsed(state.collapsedByDefault)
      for (const key of state.exceptions) groupExceptions.add(key)
    },
  })
  let data = $state.raw<PageResult<Quote> | null>(null)
  let total = $state<number | null>(null)
  let groupedTotal = $state<number | null>(null)
  let unfilteredTotal = $state<number | null>(null)
  let error = $state(false)
  let loading = $state(true)
  let notice = $state('')
  let confirmation = $state('')
  let revision = $state(0)
  let facetRefresh = $state(0)
  let timer: ReturnType<typeof setTimeout> | undefined

  const activeTab = $derived(tabs.find(([value]) => value === page.url.searchParams.get('view'))?.[0] ?? 'cards')
  const currentPage = $derived(Math.max(1, Math.min(2147483647, Number.parseInt(page.url.searchParams.get('page') ?? '1', 10) || 1)))
  const query = $derived(quoteRequest(filters, currentPage, single ? undefined : groupBy))
  const countKey = $derived(JSON.stringify([filters, single, groupBy, revision]))
  const resultsReady = $derived(!loading && !!data?.items.length && search === filters.search)
  const selectionHelp = $derived([
    resultsReady && (data?.hasMore || currentPage > 1) ? `Select All Visible covers all ${total} matches across pages.` : '',
    active || search || single ? 'Selecting by person includes quotes outside these filters.' : '',
  ].filter(Boolean).join(' '))
  let facets = $state.raw<Awaited<ReturnType<typeof quoteService.getFilters>> | null>()
  let previousPeople: Set<string> | undefined
  $effect(() => {
    void revision
    void facetRefresh
    let current = true
    void quoteService.getFilters(archived).then(values => {
      if (!current) return
      facets = values
      if (archived) return
      const people = new Set(values.persons.map(person => person.toLowerCase()))
      // Remove an active filter once its last quote disappears. Preserve direct
      // links using historical aliases, which the server can still resolve.
      const persons = filters.persons.filter(person => {
        const name = person.toLowerCase()
        return people.has(name) || !previousPeople?.has(name)
      })
      previousPeople = people
      if (persons.length !== filters.persons.length) {
        clearSelection()
        setAllCollapsed(false)
        filters = { ...filters, persons }
        savePreference(filtersKey, filters)
        navigate(params => params.delete('page'))
      }
    }).catch(() => { if (current) facets = null })
    return () => { current = false }
  })
  afterNavigate(({ type }) => {
    if (type === 'popstate' || type === 'link' || page.url.searchParams.has('quote')) {
      clearTimeout(timer)
      stopEditing()
      filters = readQuoteFilters(page.url.searchParams, getPreference(filtersKey, savedFilters))
      search = filters.search
    }
  })
  onDestroy(() => { clearTimeout(timer); selecting?.abort() })

  function currentRequest() {
    const request = new URLSearchParams(query)
    if (single) request.set('quote', single)
    return request
  }

  $effect(() => {
    const request = currentRequest()
    const key = countKey
    if (key !== counted) {
      request.set('includeTotal', 'true')
      // Keep the count paired with the displayed results until the next page arrives.
      counted = ''
    }
    const controller = new AbortController()
    data = null
    loading = true
    error = false
    void quoteService.getPage(request, controller.signal, archived).then(result => {
      if (controller.signal.aborted) return
      data = result
      if (result.total !== null) {
        total = result.total
        groupedTotal = result.groupedTotal ?? result.total
        unfilteredTotal = result.unfilteredTotal ?? result.total
        counted = key
      }
    }).catch(() => { if (!controller.signal.aborted) error = true })
      .finally(() => { if (!controller.signal.aborted) loading = false })
    return () => controller.abort()
  })

  function loadMore(next: number, signal: AbortSignal) {
    const request = new URLSearchParams(quoteRequest(filters, next, groupBy))
    return quoteService.getPage(request, signal, archived)
  }

  function setAllCollapsed(value: boolean) {
    collapsedByDefault = value
    groupExceptions.clear()
  }
  function groupKey(label: string) {
    return groupBy + '/' + label.toLowerCase()
  }
  function isCollapsed(key: string) {
    return collapsedByDefault !== groupExceptions.has(key)
  }
  function canAutoLoad(items: Quote[]) {
    const last = items.at(-1)?.group
    return last ? !isCollapsed(groupKey(last.label)) : !collapsedByDefault
  }

  function navigate(update: (params: URLSearchParams) => void, replace = true) {
    const url = new URL(page.url.href)
    writeQuoteFilters(url.searchParams, filters, groupBy)
    update(url.searchParams)
    if (url.searchParams.has('quote')) url.searchParams.delete('groupBy')
    if (url.href !== page.url.href) void goto(url.pathname + url.search, { replaceState: replace, reset: !replace })
  }
  function setPage(value: number, replace = false) {
    navigate(params => value === 1 ? params.delete('page') : params.set('page', String(value)), replace)
  }
  function update(patch: Partial<QuoteFilters>, grouping?: GroupBy) {
    clearTimeout(timer)
    if (search !== filters.search || Object.keys(patch).some(key => key !== 'sort' && key !== 'descending')) {
      clearSelection()
      setAllCollapsed(false)
    }
    notice = confirmation = ''
    filters = { ...filters, search, ...patch }
    if (!archived) savePreference(filtersKey, filters)
    navigate(params => {
      params.delete('page')
      params.delete('quote')
      if (grouping) params.set('groupBy', grouping)
    })
  }
  function reset() {
    search = ''
    update({ from: '', through: '', persons: [], channels: [], submitters: [] })
  }
  function sort(value: SortBy) {
    update({ sort: value, descending: filters.sort === value ? !filters.descending : true })
  }
  function group(value: GroupBy) {
    if (groupBy === value) return
    update(filters.sort === 'quoteCount' ? { sort: 'timestamp', descending: true } : {}, value)
  }
  function tabKeys(event: KeyboardEvent, index: number) {
    const offset = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!offset) return
    const next = tabs[(index + offset + tabs.length) % tabs.length][0]
    event.preventDefault()
    navigate(params => next === 'cards' ? params.delete('view') : params.set('view', next))
    document.getElementById(`${uid}-${next}`)?.focus()
  }
  function clearSelection() {
    selecting?.abort()
    selecting = null
    selected.clear()
  }
  function merged() {
    clearSelection()
    if (filters.persons.length) update({ persons: [] })
    else if (currentPage > 1) setPage(1, true)
    revision++
  }
  function stopEditing() {
    clearSelection()
    reassigning = ''
    bulkIds = undefined
    editing = false
  }
  function reassigned() {
    reassigning = ''
    clearSelection()
    notice = ''
    confirmation = 'Updated speakers for one quote.'
    revision++
  }
  function closeBulk(refresh: boolean) {
    bulkIds = undefined
    if (!refresh) return
    clearSelection()
    if (currentPage > 1) setPage(1, true)
    revision++
  }
  function bulkSaved(changed: number, conflicts: number) {
    closeBulk(true)
    confirmation = 'Updated speakers for ' + changed + (changed === 1 ? ' quote.' : ' quotes.')
    notice = conflicts ? conflicts + (conflicts === 1 ? ' quote changed during saving and was' :
      ' quotes changed during saving and were') + ' skipped. Review the refreshed results.' : ''
  }
  async function selectQuotes(scope: 'visible' | { person: string }) {
    if (!canEdit || busy) return
    if (scope === 'visible') {
      if (!resultsReady) return
      // A previous speaker selection can include quotes outside the current filters.
      selected.clear()
    } else if (!scope.person) return
    const request = new AbortController()
    selecting = request
    notice = confirmation = ''
    try {
      const ids = scope === 'visible'
        ? await quoteService.selectVisible(currentRequest(), archived, request.signal)
        : await quoteService.selectPerson(scope.person, archived, request.signal)
      if (request.signal.aborted) return
      if (scope === 'visible' && ids.length !== total) {
        notice = 'The matching quotes changed. Review the refreshed results and select again.'
        revision++
        return
      }
      for (const id of ids) selected.add(id)
      if (!ids.length) notice = 'No quotes found for this person.'
    } catch {
      if (!request.signal.aborted) notice = 'Could not select quotes. Please try again.'
    } finally {
      if (selecting === request) selecting = null
    }
  }
  async function changeArchive() {
    if (!canEdit || busy || !selected.size) return
    const ids = [...selected]
    const description = ids.length === 1 ? '1 quote' : ids.length + ' quotes'
    const prompt = archived
      ? 'Restore ' + description + ' to the library and make them eligible for Quote of the Day?'
      : 'Archive ' + description + '? ' + archiveAccess + ' They are excluded from Quote of the Day.'
    if (!window.confirm(prompt)) return
    saving = true
    notice = confirmation = ''
    try {
      const { changed } = await quoteService.setArchived(ids, !archived)
      clearSelection()
      confirmation = (archived ? 'Restored ' : 'Archived ') + changed + (changed === 1 ? ' quote.' : ' quotes.')
      if (currentPage > 1 || single) navigate(params => { params.delete('page'); params.delete('quote') })
      revision++
    } catch (error) {
      notice = error instanceof Error ? error.message : 'Quote visibility could not be updated.'
    } finally {
      saving = false
    }
  }
  async function remove(quote: Quote) {
    if (!canEdit || busy || !quote.id || !window.confirm('Are you sure you want to delete this quote?')) return
    notice = ''
    confirmation = ''
    deleting = quote.id
    try {
      await quoteService.deleteQuote(quote.id)
      selected.delete(quote.id)
      if (currentPage > 1 && data?.items.length === 1) setPage(currentPage - 1, true)
      revision++
    } catch (error) {
      notice = error instanceof Error ? error.message : 'Quote could not be deleted.'
    } finally {
      deleting = ''
    }
  }
</script>

<svelte:window onfocus={() => { facetRefresh++ }} onkeydown={event => {
  if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')) stopEditing()
}} />

{#snippet actions()}
  {#if !single && data?.items.length}
    <div class="actions" role="group" aria-label="Quote Groups">
      <button type="button" aria-controls={uid + '-panel'} onclick={() => setAllCollapsed(true)}>Collapse All</button>
      <button type="button" aria-controls={uid + '-panel'} onclick={() => setAllCollapsed(false)}>Expand All</button>
    </div>
  {/if}
  {#if session.canAdmin}
    <div class="actions quote-admin">
      <a class="button" href={archived ? '/quotes' : '/quotes?archived=true'}>{archived ? 'Active Quotes' : 'Archived Quotes'}</a>
      <button type="button" aria-pressed={editing} onclick={() => editing ? stopEditing() : (editing = true)}>
        {editing ? 'Done Editing' : 'Edit Quotes'}
      </button>
    </div>
  {/if}
{/snippet}

{#snippet searchBox()}
  <label class="catalog-controls"><span class="visually-hidden">Search Quotes</span><input type="search" placeholder="Search Quotes..." bind:value={search} oninput={() => {
    clearTimeout(timer)
    clearSelection()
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
      onclick={() => group(value)}>{label}</button>{/each}
  </div>
  <strong class="meta">Sort By</strong>
  <div class="pill-bar" role="group" aria-label="Sort Quotes">
    {#each sorts as [value, label]}<button type="button" aria-pressed={filters.sort === value}
      onclick={() => sort(value)}>{label}{#if filters.sort === value}<span aria-hidden="true">&nbsp;{filters.descending ? '↓' : '↑'}</span>{/if}</button>{/each}
  </div>
  {#if facets}
    {#each quoteFacets as [field, label]}
      <Facet {label} selected={filters[field]} options={facets[field].map(value => ({ value, label: value }))}
        change={selected => update({ [field]: selected })} />
    {/each}
  {:else if facets === null}
    <p role="alert">Filters couldn’t load. <button onclick={() => { facetRefresh++ }}>Retry</button></p>
  {/if}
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
    {#if quote.id}<a href={`/quotes?${archived ? 'archived=true&' : ''}quote=${quote.id}`}>Permalink</a>{/if}
    {#if source}<a href={source} target="_blank" rel="noreferrer">Discord Source</a>{/if}
  </div>
{/snippet}

{#snippet quoteActions(quote: Quote)}
  {#if canEdit && quote.id}
    {@const id = quote.id}
    <div class="actions">
      <label class="select-quote">
        <input type="checkbox" checked={selected.has(id)} disabled={busy}
          aria-label={'Select quote ' + quote.quoteText.slice(0, 80)}
          onchange={event => event.currentTarget.checked ? selected.add(id) : selected.delete(id)}>
        Select
      </label>
      <button type="button" disabled={busy} onclick={() => { reassigning = id }}>Reassign Speakers</button>
      <button class="danger" type="button" disabled={busy} title="Delete Quote" aria-label="Delete Quote" onclick={() => void remove(quote)}>Delete</button>
    </div>
  {/if}
{/snippet}

{#snippet results(items: Quote[])}
  {#each groupQuotes(items, groupBy, !!single) as [label, quotes] (label)}
    {@const count = quotes[0].group?.total ?? quotes.length}
    {@const key = groupKey(label)}
    {@const collapsed = !single && isCollapsed(key)}
    {@const groupId = uid + '-group-' + encodeURIComponent(key)}
    <section class="quote-group">
      <div class="section-heading">
        <div class="actions">
          <h2>
            {#if !single}
              <button class="quote-group-toggle" type="button" aria-expanded={!collapsed} aria-controls={groupId}
                onclick={() => groupExceptions.has(key) ? groupExceptions.delete(key) : groupExceptions.add(key)}>
                <span aria-hidden="true">{collapsed ? '▸' : '▾'}</span> {label}
              </button>
            {:else}
              {label}
            {/if}
          </h2>
          <span class="muted">{count} {count === 1 ? 'Quote' : 'Quotes'}</span>
        </div>
        {#if canEdit && groupBy === 'quotedPersons' && quotes.some(quote => quote.quotedPersons.includes(label))}
          <button disabled={busy} onclick={() => selectQuotes({ person: label })}>
            Select All By {label}
          </button>
        {/if}
      </div>
      <div id={groupId} hidden={collapsed}>
        {#if !collapsed}
          {#if activeTab === 'table'}
            <div class="table-wrap panel responsive-table"><table>
              <thead><tr><th>Quote</th><th>Quotee</th><th>Channel</th><th>Submitter</th><th>Timestamp</th>{#if canEdit}<th>Actions</th>{/if}</tr></thead>
              <tbody>{#each quotes as quote (quote.id)}
                <tr class:chosen={quote.id && selected.has(quote.id)}><td data-label="Quote"><QuoteText value={quote.quoteText} />{@render links(quote)}</td>
                  <td data-label="Quotee">{quote.quotedPersons.join(', ') || 'Unknown'}</td>
                  <td data-label="Channel">{quote.channelName || '—'}</td><td data-label="Submitter">{quote.submitter}</td>
                  <td data-label="Timestamp">{formatDateTime(quote.timestamp)}</td>
                  {#if canEdit}<td data-label="Actions">{@render quoteActions(quote)}</td>{/if}</tr>
              {/each}</tbody>
            </table></div>
          {:else}
            {@const kanban = activeTab === 'kanban'}
            <!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users scroll each column independently.) -->
            <div class={kanban ? 'kanban-cards' : 'quote-grid'}
              data-column={kanban ? quotes.length < count ? 'partial' : 'complete' : undefined}
              role={kanban ? 'group' : undefined} aria-label={kanban ? label : undefined}
              tabindex={kanban && count > 1 ? 0 : undefined}>
              {#each quotes as quote (quote.id)}
                <article class="panel" class:chosen={quote.id && selected.has(quote.id)}>
                  <blockquote><QuoteText value={quote.quoteText} /></blockquote>
                  <p>{quote.quotedPersons.join(', ') || 'Unknown'}</p>
                  <p class="muted">Logged By: {quote.submitter}{quote.channelName ? ` · #${quote.channelName}` : ''}</p>
                  <p class="muted">{formatDateTime(quote.timestamp)}</p>
                  <footer class="section-heading">{@render links(quote)}{@render quoteActions(quote)}</footer>
                </article>
              {/each}
            </div>
          {/if}
        {/if}
      </div>
    </section>
  {/each}
{/snippet}

<Library title={archived ? 'Archived Quotes' : 'Quote Library'} subtitle={total === null ? 'Quotes' : `${total}/${unfilteredTotal} Quotes`}
  storageKey="quotes" {controls} {actions} {active} mobileSearch={searchBox}>
  {#if single}<p><a href={archived ? '/quotes?archived=true' : '/quotes'} onclick={event => { event.preventDefault(); reset() }}>All Quotes</a></p>{/if}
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
  {#if archived}<p class="muted">{archiveAccess} They’re excluded from Discord searches and Quote of the Day.</p>{/if}
  {#if canEdit}
    <div class="quote-toolbar panel" role="group" aria-label="Edit selected quotes">
      <div class="actions picker">
        <button type="button" class="select-visible" disabled={busy || !resultsReady}
          aria-describedby={selectionHelp ? uid + '-selection-help' : undefined}
          onclick={() => selectQuotes('visible')}>Select All Visible</button>
        {#if facets}
          <select aria-label="Select All Quotes by Person" disabled={busy} onchange={event => {
            const name = event.currentTarget.value
            event.currentTarget.value = ''
            void selectQuotes({ person: name })
          }}>
            <option value="">Select by Person...</option>
            {#each facets.persons as name}<option value={name}>{name}</option>{/each}
          </select>
        {/if}
        <MergeSpeakers disabled={busy} onChange={merged} />
      </div>
      {#if selectionHelp}<small id={uid + '-selection-help'}>{selectionHelp}</small>{/if}
      <div class="actions selection">
        <strong role="status">{selecting ? 'Selecting…' : selected.size + ' selected'}</strong>
        <button disabled={saving || (!selected.size && !selecting)} onclick={clearSelection}>Clear</button>
        <button type="button" disabled={!selected.size || busy} onclick={() => {
          notice = confirmation = ''
          bulkIds = [...selected]
        }}>Reassign Selected</button>
        <button class="primary" disabled={!selected.size || busy} onclick={changeArchive}
          aria-label={archived ? 'Restore Selected' : 'Archive Selected'}>
          {#if saving}
            Saving…
          {:else if archived}
            Restore Selected
          {:else}
            Archive Selected
          {/if}
        </button>
      </div>
    </div>
  {/if}
  {#if confirmation}<p role="status">{confirmation}</p>{/if}
  {#if notice}<p role="alert" class="error">{notice}</p>{/if}
  <div role="tabpanel" id={`${uid}-panel`} aria-label={tabs.find(([value]) => value === activeTab)?.[1]}
    aria-busy={loading} class:kanban={activeTab === 'kanban' && !!single}>
    {#if error}
      <p role="alert">Quotes could not be loaded.</p>
      <button onclick={() => { revision++ }}>Try Again</button>
    {:else if !data}
      <p role="status">Loading quotes…</p>
    {:else if !data.items.length}
      <p>{currentPage > 1 ? 'This page is outside the available results.' : single ? 'Quote unavailable.' : 'No matching quotes.'}</p>
      {#if active || search}<button onclick={reset}>Reset Filters</button>{/if}
    {:else if activeTab !== 'table' && !single}
      {#key data}
        <InfiniteGrid first={data} start={currentPage} label="quotes" load={loadMore} goFirst={() => setPage(1)}
          identify={quote => quote.id && quote.id + '/' + (quote.group?.label ?? '')}
          kanban={activeTab === 'kanban'} autoLoad={canAutoLoad} children={results} />
      {/key}
    {:else}
      {@render results(data.items)}
    {/if}
  </div>
  {#if data && (activeTab === 'table' || !data.items.length)}
    <Pager page={currentPage} total={groupedTotal} hasMore={data.hasMore} change={setPage} />
  {/if}
</Library>

{#if canEdit && reassigning}
  <ReassignSpeakers id={reassigning} close={() => { reassigning = '' }} saved={reassigned} />
{/if}
{#if canEdit && bulkIds}
  <BulkReassignSpeakers ids={bulkIds} {archived} close={closeBulk} saved={bulkSaved} />
{/if}

<style>
  .kanban-cards:focus-visible { outline-offset: -3px; }
  .quote-group-toggle {
    background: none;
    border: 0;
    padding: .25rem .35rem;
    font: inherit;
    overflow-wrap: anywhere;
    text-align: start;
  }
  .quote-group-toggle span { color: var(--accent); }
  .quote-toolbar {
    position: sticky; top: .5rem; z-index: 2;
    display: flex; align-items: center; justify-content: space-between;
    flex-wrap: wrap; gap: .55rem; padding: .65rem; margin-bottom: 1rem;
    box-shadow: 0 .4rem 1rem #0002;
  }
  .quote-toolbar .actions { max-width: 100%; gap: .4rem; }
  .quote-toolbar select { max-width: min(100%, 15rem); }
  .quote-toolbar small { color: var(--muted); flex-basis: 100%; order: 1; }
  .select-quote { display: inline-flex; align-items: center; gap: .35rem; cursor: pointer; }
  .chosen { box-shadow: inset 0 0 0 2px var(--accent); }
  @media (max-width: 767px) {
    .quote-toolbar { display: contents; }
    .picker { margin-bottom: .5rem; }
    .select-visible { flex-basis: 100%; }
    .picker select { width: 0; flex: 1; }
    .quote-toolbar small { display: block; margin-bottom: .5rem; }
    .selection {
      position: sticky; top: 3.6rem; z-index: 2; background: var(--panel);
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));
      border: 1px solid var(--line); border-radius: .65rem;
      padding: .45rem; margin-bottom: .75rem; box-shadow: 0 .4rem 1rem #0002;
    }
    .selection strong { margin-right: auto; }
    .selection button:first-of-type { justify-self: end; }
    .selection button { padding-inline: .55rem; }
    .quote-toolbar :global(button), .quote-toolbar select, .quote-toolbar strong { font-size: var(--text-small); }
  }
  @media (max-width: 359px) {
    .quote-admin > *, .picker :global(button) { font-size: var(--text-small); padding-inline: .5rem; min-height: 2.75rem; }
  }
  @media (max-height: 420px) { .quote-toolbar, .selection { position: static; } }
</style>
