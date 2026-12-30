<script lang="ts">
  import { afterNavigate, goto, snapshot } from '$app/navigation'
  import { page } from '$app/state'
  import { onDestroy, tick } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import { useSession } from '#lib/session.svelte'
  import { quoteService, formatDateTime, type Quote, type PageResult } from '#lib/services'
  import { groupQuotes, quoteRequest, quoteFacets, readQuoteFilters, readQuoteGroup, writeQuoteFilters, quoteSource, type GroupBy, type QuoteFilters, type SortBy } from '#lib/quotes'
  import Facet from '#lib/ui/Facet.svelte'
  import type { QuoteLibrary } from '#lib/quote-service'
  import Library from '#lib/ui/Library.svelte'
  import QuoteText from '#lib/ui/QuoteText.svelte'
  import MergeSpeakers from './MergeSpeakers.svelte'
  import SpeakerGroups from './SpeakerGroups.svelte'
  import ReassignSpeakers from './ReassignSpeakers.svelte'
  import BulkReassignSpeakers from './BulkReassignSpeakers.svelte'
  import ConfirmDialog from '#lib/ui/ConfirmDialog.svelte'

  let confirmDialog: ConfirmDialog

  let { archived }: { archived: boolean } = $props()
  const session = useSession()
  const tabs = [['cards', 'Grid'], ['table', 'Table'], ['kanban', 'Kanban']] as const
  const groups = [['quotedPersons', 'Person'], ['submitter', 'Submitter'], ['channel', 'Channel']] as const
  const sorts = [['timestamp', 'Time'], ['submitter', 'Submitter'], ['quotedPersons', 'Person'], ['quoteCount', 'Number of Quotes']] as const
  const uid = $props.id()
  const initial = readQuoteFilters(page.url.searchParams, session.quotePreferences.restore())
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
  const canEdit = $derived(editing && session.canAdmin)
  const busy = $derived(!!deleting || saving || !!selecting)
  const archiveAccess = $derived(session.loginEnabled
    ? 'Signed-in members can see archived quotes.'
    : 'Sign-in is off. Everyone with access to NerdHub can see and manage archived quotes.')
  const single = $derived(page.url.searchParams.get('quote') ?? '')
  const active = $derived([filters.persons.length || filters.speakerGroups.length, filters.submitters.length, filters.channels.length,
    filters.from || filters.through].filter(Boolean).length)
  const groupBy = $derived(single || filters.sort === 'quoteCount' ? 'quotedPersons' : readQuoteGroup(page.url.searchParams))
  let panel: HTMLDivElement
  let board = $state<HTMLDivElement>()
  type QuoteTarget = { key: string; href: string }
  type Position = { y: number; x?: number; columns?: number[]; target?: QuoteTarget }
  let target: QuoteTarget | undefined
  type SavedView = Position & { collapsedByDefault: boolean; exceptions: string[] }
  let returning = $state.raw<Position>()
  const column = (group: Element) => group.querySelector<HTMLElement>('.kanban-cards')
  snapshot({
    id: 'quote-group-visibility',
    // Only the opaque lookup key goes into browser history.
    capture: () => single ? null : session.remember('quote-groups', {
      collapsedByDefault, exceptions: [...groupExceptions], y: window.scrollY, x: board?.scrollLeft, target,
      columns: board && Array.from(board.children, group => column(group)?.scrollTop ?? 0),
    }),
    restore: key => {
      const saved = session.recall<SavedView>(key)
      setAllCollapsed(saved?.collapsedByDefault ?? false)
      for (const group of saved?.exceptions ?? []) groupExceptions.add(group)
      returning = saved
    },
  })
  let data = $state.raw<QuoteLibrary | PageResult<Quote> | null>(null)
  const total = $derived(data?.items.length ?? null)
  const unfilteredTotal = $derived(data?.unfilteredTotal ?? total)
  const quoteGroups = $derived.by(() => {
    const result = data
    if (!result) return []
    if (!('groups' in result)) return groupQuotes(result.items, 'quotedPersons', true)
      .map(([label, quotes]) => ({ label, quotes, speakerGroupId: undefined }))
    return result.groups.map(({ label, indexes, speakerGroupId }) =>
      ({ label, speakerGroupId, quotes: indexes.map(i => result.items[i]) }))
  })
  let error = $state(false)
  let loading = $state(true)
  let showLoading = $state(false)
  let displayedScope = ''
  let notice = $state('')
  let confirmation = $state('')
  let revision = $state(0)
  let facetRefresh = $state(0)
  let timer: ReturnType<typeof setTimeout> | undefined

  const activeTab = $derived(tabs.find(([value]) => value === page.url.searchParams.get('view'))?.[0] ?? 'cards')
  const currentPage = $derived(Math.max(1, Math.min(2147483647, Number.parseInt(page.url.searchParams.get('page') ?? '1', 10) || 1)))
  // Read a single URL snapshot. On Back, the controls are still showing the
  // previous view until afterNavigate runs, which would start a second request.
  const query = $derived.by(() => {
    const params = page.url.searchParams
    const applied = readQuoteFilters(params, session.quotePreferences.restore())
    const grouping = applied.sort === 'quoteCount' ? 'quotedPersons' : readQuoteGroup(params)
    return quoteRequest(applied, single ? undefined : grouping)
  })
  const resultsReady = $derived(!loading && !!data?.items.length && search === filters.search)
  const visibleIds = $derived.by(() => {
    const ids = new Set<string>()
    for (const { label, quotes, speakerGroupId } of quoteGroups) {
      if (!single && isCollapsed(groupKey(label, speakerGroupId))) continue
      for (const quote of quotes) if (quote.id) ids.add(quote.id)
    }
    return ids
  })
  const selectionHelp = $derived([
    resultsReady && !single ? visibleIds.size
      ? `Select All Visible replaces the selection with ${visibleIds.size} ${visibleIds.size === 1 ? 'quote' : 'quotes'} in expanded groups.`
      : 'Expand a group to select visible quotes.' : '',
    active || search || single ? 'Selecting by person includes quotes outside these filters.' : '',
  ].filter(Boolean).join(' '))
  let facets = $state.raw<Awaited<ReturnType<typeof quoteService.getFilters>> | null>()
  const groupOptions = $derived(facets?.speakerGroups ?? [])
  const quoteeOptions = $derived([
    ...groupOptions.map(group => ({ value: 'group:' + group.id, label: group.name, section: 'Groups' })),
    ...(facets?.persons ?? []).map(name => ({
      value: 'person:' + name, label: name, section: groupOptions.length ? 'Individuals' : undefined,
    })),
  ])
  const selectedQuotees = $derived([
    ...filters.speakerGroups.map(id => 'group:' + id), ...filters.persons.map(name => 'person:' + name),
  ])
  function filterQuotees(selected: string[]) {
    update({
      persons: selected.filter(item => item.startsWith('person:')).map(item => item.slice('person:'.length)),
      speakerGroups: selected.filter(item => item.startsWith('group:')).map(item => item.slice('group:'.length)),
    })
  }
  let previousPeople: Set<string> | undefined
  let previousGroups: Set<string> | undefined
  $effect(() => {
    void revision
    void facetRefresh
    let current = true
    void quoteService.getFilters(archived).then(values => {
      if (!current) return
      facets = values
      const people = new Set(values.persons.map(person => person.toLowerCase()))
      const available = new Set(values.speakerGroups?.map(group => group.id))
      // Remove an active filter once its last quote disappears. Preserve direct
      // links using historical aliases, which the server can still resolve.
      const persons = filters.persons.filter(person => {
        const name = person.toLowerCase()
        return archived || people.has(name) || !previousPeople?.has(name)
      })
      const speakerGroups = filters.speakerGroups.filter(id => available.has(id) || !previousGroups?.has(id))
      previousPeople = people
      previousGroups = available
      if (persons.length !== filters.persons.length || speakerGroups.length !== filters.speakerGroups.length) {
        clearSelection()
        setAllCollapsed(false)
        filters = { ...filters, persons, speakerGroups }
        if (!archived) session.quotePreferences.save(filters)
        navigate(params => params.delete('page'))
      }
    }).catch(() => { if (current) facets = null })
    return () => { current = false }
  })
  afterNavigate(({ type }) => {
    target = undefined
    if (type === 'popstate' || type === 'link' || page.url.searchParams.has('quote')) {
      clearTimeout(timer)
      stopEditing()
      filters = readQuoteFilters(page.url.searchParams, session.quotePreferences.restore())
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
    void facetRefresh
    const request = currentRequest()
    // Sort changes keep the same groups. Leave their controls mounted so a
    // keyboard toggle cannot lose focus while the new order is in flight.
    const scope = new URLSearchParams(request)
    scope.delete('sort')
    scope.delete('descending')
    const key = JSON.stringify([archived, scope.toString(), revision])
    const controller = new AbortController()
    const { signal } = controller
    if (key !== displayedScope) {
      showLoading = false
      data = null
      loading = true
    }
    error = false
    const delay = setTimeout(() => { showLoading = loading }, 180)
    // A permalink fetches just its one quote and leaves the library cached for Back.
    const response = single
      ? quoteService.getPage(request, signal, archived)
      : session.quoteLibrary.load(request, signal, archived)
    void response.then(result => {
      if (signal.aborted) return
      // Moving a keyed section during a sort can blur its focused control.
      const focused = document.activeElement
      data = result
      displayedScope = key
      if (focused instanceof HTMLElement && panel.contains(focused)) {
        void tick().then(() => {
          if (focused.isConnected && document.activeElement === document.body) {
            focused.focus({ preventScroll: true })
          }
        })
      }
    }).catch(() => {
      if (signal.aborted) return
      displayedScope = ''
      data = null
      error = true
    }).finally(() => {
      clearTimeout(delay)
      if (!signal.aborted) loading = showLoading = false
    })
    return () => { clearTimeout(delay); controller.abort() }
  })

  function groupId(key: string) {
    return uid + '-group-' + encodeURIComponent(key)
  }
  function revealLink(link?: HTMLAnchorElement | null) {
    if (!link) return
    const rect = link.getBoundingClientRect()
    const clip = link.closest('.kanban-cards')?.getBoundingClientRect()
    if (rect.top < Math.max(0, clip?.top ?? 0) || rect.bottom > Math.min(window.innerHeight, clip?.bottom ?? Infinity)
      || rect.left < 0 || rect.right > window.innerWidth) {
      link.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
    }
  }

  let anchoredPage = 1
  $effect(() => {
    if (currentPage === 1) anchoredPage = 1
    if (!data || single || (!returning && currentPage === anchoredPage)) return
    const position = returning
    let frame = requestAnimationFrame(() => {
      anchoredPage = currentPage
      if (position) {
        if (board && position.columns) {
          board.scrollLeft = position.x ?? 0
          Array.from(board.children).forEach((group, i) => {
            const cards = column(group)
            if (cards) cards.scrollTop = position.columns?.[i] ?? 0
          })
        }
        window.scrollTo({ top: position.y, behavior: 'instant' })
        // Offscreen cards use estimated heights. Check the original permalink
        // after layout in case the estimate changed how far down the quote is.
        frame = requestAnimationFrame(() => {
          if (position.target) {
            const group = document.getElementById(groupId(position.target.key))
            const link = group?.querySelector<HTMLAnchorElement>(`a[href="${CSS.escape(position.target.href)}"]`)
            revealLink(link)
            link?.focus({ preventScroll: true })
          }
          returning = undefined
        })
      } else {
        // Old shared links used 48 placements per page. Keep the whole set
        // available and jump directly to the bookmarked row.
        const rows = panel.querySelectorAll('article, tbody tr')
        const row = rows[Math.min((currentPage - 1) * 48, rows.length - 1)]
        row?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
        frame = requestAnimationFrame(() => revealLink(row?.querySelector('a')))
      }
    })
    return () => cancelAnimationFrame(frame)
  })

  function setAllCollapsed(value: boolean) {
    collapsedByDefault = value
    groupExceptions.clear()
  }
  function groupKey(label: string, speakerGroupId?: string) {
    return speakerGroupId ? 'speakerGroup/' + speakerGroupId : groupBy + '/' + label.toLowerCase()
  }
  function isCollapsed(key: string) {
    return collapsedByDefault !== groupExceptions.has(key)
  }

  function navigate(update: (params: URLSearchParams) => void, replace = true) {
    const url = new URL(page.url.href)
    writeQuoteFilters(url.searchParams, filters, groupBy)
    update(url.searchParams)
    if (url.searchParams.has('quote')) url.searchParams.delete('groupBy')
    if (url.href !== page.url.href) void goto(url.pathname + url.search, {
      replace, reset: !replace, state: session.quotePreferences.historyState, persistState: true,
    })
  }
  function clearPage() {
    if (currentPage > 1) navigate(params => params.delete('page'))
  }
  function update(patch: Partial<QuoteFilters>, grouping?: GroupBy) {
    clearTimeout(timer)
    if (search !== filters.search || Object.keys(patch).some(key => key !== 'sort' && key !== 'descending')) {
      clearSelection()
      setAllCollapsed(false)
    }
    notice = confirmation = ''
    filters = { ...filters, search, ...patch }
    if (!archived) session.quotePreferences.save(filters)
    navigate(params => {
      params.delete('page')
      params.delete('quote')
      if (grouping) params.set('groupBy', grouping)
    })
  }
  function reset() {
    search = ''
    update({ from: '', through: '', persons: [], speakerGroups: [], channels: [], submitters: [] })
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
    else clearPage()
    revision++
  }
  function groupsChanged() {
    clearSelection()
    clearPage()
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
    clearPage()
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
      if (!resultsReady || !visibleIds.size) return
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
      if (scope === 'visible') {
        // Check the full result for concurrent changes, then select only IDs
        // still shown. Conversations can appear in more than one group.
        const matches = new Set(ids)
        if (!data || matches.size !== total || data.items.some(quote => !quote.id || !matches.has(quote.id))) {
          notice = 'The matching quotes changed. Review the refreshed results and select again.'
          revision++
          return
        }
        for (const id of visibleIds) selected.add(id)
      } else {
        for (const id of ids) selected.add(id)
        if (!ids.length) notice = 'No quotes found for this person.'
      }
    } catch {
      if (!request.signal.aborted) notice = 'Could not select quotes. Please try again.'
    } finally {
      if (selecting === request) selecting = null
    }
  }
  async function openArchive() {
    if (await confirmDialog.ask(
      'These quotes were archived because they relate to former members of the friend group.',
      'They’re excluded from Quote of the Day and can’t be accessed through the Discord bot.'
    )) await goto('/quotes?archived=true')
  }
  async function changeArchive() {
    if (!canEdit || busy || !selected.size) return
    const ids = [...selected]
    const description = ids.length === 1 ? '1 quote' : ids.length + ' quotes'
    const accepted = archived
      ? await confirmDialog.ask('Restore ' + description + ' to the library and make them eligible for Quote of the Day?')
      : await confirmDialog.ask('Archive ' + description + '?', archiveAccess + ' They are excluded from Quote of the Day.')
    if (!accepted) return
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
    if (!canEdit || busy || !quote.id || !await confirmDialog.ask('Delete this quote?')) return
    notice = ''
    confirmation = ''
    deleting = quote.id
    try {
      await quoteService.deleteQuote(quote.id)
      selected.delete(quote.id)
      clearPage()
      revision++
    } catch (error) {
      notice = error instanceof Error ? error.message : 'Quote could not be deleted.'
    } finally {
      deleting = ''
    }
  }
</script>

<ConfirmDialog bind:this={confirmDialog} />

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
  <div class="actions quote-admin">
    {#if archived}
      <a class="button" href="/quotes">Active Quotes</a>
    {:else}
      <button type="button" aria-haspopup="dialog" onclick={openArchive}>Archived Quotes</button>
    {/if}
    {#if session.canAdmin}
      <button type="button" aria-pressed={editing} onclick={() => editing ? stopEditing() : (editing = true)}>
        {editing ? 'Done Editing' : 'Edit Quotes'}
      </button>
    {/if}
  </div>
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
      {#if field === 'persons'}
        <Facet {label} selected={selectedQuotees} options={quoteeOptions} change={filterQuotees} />
      {:else}
        <Facet {label} selected={filters[field]} options={facets[field].map(value => ({ value, label: value }))}
          change={selected => update({ [field]: selected })} />
      {/if}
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

{#snippet links(quote: Quote, key: string)}
  {@const source = quoteSource(quote)}
  <div class="actions meta">
    {#if quote.id}
      {@const href = `/quotes?${archived ? 'archived=true&' : ''}quote=${quote.id}`}
      <a {href} onclick={event => {
        if (!(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)) target = { key, href }
      }}>Permalink</a>
    {/if}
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

{#snippet results()}
  {#each quoteGroups as { label, quotes, speakerGroupId } (groupKey(label, speakerGroupId))}
    {@const count = quotes.length}
    {@const key = groupKey(label, speakerGroupId)}
    {@const collapsed = !single && isCollapsed(key)}
    {@const sectionId = groupId(key)}
    <section class="quote-group">
      <div class="section-heading">
        <div class="actions">
          <h2>
            {#if !single}
              <button class="quote-group-toggle" type="button" aria-expanded={!collapsed} aria-controls={sectionId}
                onclick={() => groupExceptions.has(key) ? groupExceptions.delete(key) : groupExceptions.add(key)}>
                <span aria-hidden="true">{collapsed ? '▸' : '▾'}</span> {label}
              </button>
            {:else}
              {label}
            {/if}
          </h2>
          {#if speakerGroupId}<small class="group-kind">Speaker Group</small>{/if}
          <span class="muted">{count} {count === 1 ? 'Quote' : 'Quotes'}</span>
        </div>
        {#if canEdit && !speakerGroupId && groupBy === 'quotedPersons' && quotes.some(quote => quote.quotedPersons.includes(label))}
          <button disabled={busy} onclick={() => selectQuotes({ person: label })}>
            Select All By {label}
          </button>
        {/if}
      </div>
      <div id={sectionId} hidden={collapsed}>
        {#if !collapsed}
          {#if activeTab === 'table'}
            <div class="table-wrap panel responsive-table" style:--rows={count}><table>
              <thead><tr><th>Quote</th><th>Quotee</th><th>Channel</th><th>Submitter</th><th>Timestamp</th>{#if canEdit}<th>Actions</th>{/if}</tr></thead>
              <tbody>{#each quotes as quote (quote.id)}
                <tr class:chosen={quote.id && selected.has(quote.id)}><td data-label="Quote"><QuoteText value={quote.quoteText} />{@render links(quote, key)}</td>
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
              role={kanban ? 'group' : undefined} aria-label={kanban ? label : undefined}
              tabindex={kanban && count > 1 ? 0 : undefined}>
              {#each quotes as quote (quote.id)}
                <article class="panel" class:chosen={quote.id && selected.has(quote.id)}>
                  <blockquote><QuoteText value={quote.quoteText} /></blockquote>
                  <p>{quote.quotedPersons.join(', ') || 'Unknown'}</p>
                  <p class="muted">Logged By: {quote.submitter}{quote.channelName ? ` · #${quote.channelName}` : ''}</p>
                  <p class="muted">{formatDateTime(quote.timestamp)}</p>
                  <footer class="section-heading">{@render links(quote, key)}{@render quoteActions(quote)}</footer>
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
      {#each filters.speakerGroups as id}
        <button onclick={() => update({ speakerGroups: filters.speakerGroups.filter(value => value !== id) })}>
          Group · {groupOptions.find(group => group.id === id)?.name ?? 'Unavailable'} ×
        </button>
      {/each}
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
        <button type="button" class="select-visible" disabled={busy || !resultsReady || !visibleIds.size}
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
        <SpeakerGroups disabled={busy} onChange={groupsChanged} />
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
  <div bind:this={panel} role="tabpanel" id={`${uid}-panel`} aria-label={tabs.find(([value]) => value === activeTab)?.[1]}
    aria-busy={loading} class:large={(total ?? 0) > 200} class:kanban={activeTab === 'kanban' && !!single}>
    {#if error}
      <p role="alert">Quotes could not be loaded.</p>
      <button onclick={() => { revision++ }}>Try Again</button>
    {:else if !data}
      {#if showLoading}<p role="status">Loading quotes…</p>{/if}
    {:else if !data.items.length}
      <p>{single ? 'Quote unavailable.' : 'No matching quotes.'}</p>
      {#if active || search}<button onclick={reset}>Reset Filters</button>{/if}
    {:else if activeTab === 'kanban' && !single}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (Arrow keys scroll the board horizontally.) -->
      <div class="kanban" bind:this={board} role="region" aria-label="Quote Columns" tabindex="0">
        {@render results()}
      </div>
    {:else}
      {@render results()}
    {/if}
  </div>
</Library>

{#if canEdit && reassigning}
  <ReassignSpeakers id={reassigning} close={() => { reassigning = '' }} saved={reassigned} />
{/if}
{#if canEdit && bulkIds}
  <BulkReassignSpeakers ids={bulkIds} {archived} close={closeBulk} saved={bulkSaved} />
{/if}

<style>
  .large article { content-visibility: auto; contain-intrinsic-block-size: auto 14rem; }
  .large .table-wrap { content-visibility: auto; contain-intrinsic-block-size: auto calc(var(--rows) * 8rem); }
  @media (max-width: 767px) {
    .large .table-wrap { contain-intrinsic-block-size: auto calc(var(--rows) * 17rem); }
  }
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
  .group-kind { color: var(--accent); font-weight: 600; }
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
    .picker select { min-width: min(100%, 9rem); flex: 1; }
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
