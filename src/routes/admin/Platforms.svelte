<script lang="ts">
  import { onMount, tick } from 'svelte'
  import { HttpError } from '#lib/api'
  import { catalogChanged } from '#lib/catalog'
  import { availabilityIcon, availabilityLabel, findPlatform, hasRole, platformsChanged, spelling } from '#lib/platforms'
  import { directory, emptyEntry, remap, roleLabels, roles, type Directory, type Entry, type ImportedLabel, type Impact } from '#lib/platform-admin'
  import AvailabilityRefresh from '#lib/ui/AvailabilityRefresh.svelte'
  import PlatformIcon from '#lib/ui/PlatformIcon.svelte'
  import PlatformEditor from './PlatformEditor.svelte'
  import SteamIgdbMatch from './SteamIgdbMatch.svelte'

  let { igdbEnabled }: { igdbEnabled?: boolean } = $props()
  let data = $state<Directory>()
  let busy = $state(false)
  let error = $state('')
  let stale = $state(false)
  let saved = $state('')
  let query = $state('')
  let review = $state(false)
  let limit = $state(50)
  let selected = $state<Entry>()
  let mapping = $state<ImportedLabel>()
  let target = $state('')
  let scoped = $state(false)
  let pending = $state<Impact & { title: string }>()
  let section = $state<HTMLElement>()
  let feedback = $state<HTMLParagraphElement>()
  const entries = $derived(data?.entries ?? [])
  const labels = $derived(data?.labels ?? [])
  const needsReview = $derived(labels.filter(item => !item.entryId || item.ambiguous))
  const matches = (values: (string | null)[]) => values.some(value => spelling(value ?? '').includes(spelling(query)))
  const filtered = $derived(entries.filter(entry =>
    matches([entry.id, entry.name, entry.group, entry.cardLabel, entry.systemLabel, entry.profileLabel, entry.storeLabel,
      entry.availabilityGroup ?? null, entry.icon ?? null, ...entry.aliases, ...entry.rules.map(rule => rule.alias)])))
  const matchingLabels = $derived((review ? needsReview : labels).filter(item =>
    matches([item.label, item.platform, ...item.examples]) || filtered.some(entry => entry.id === item.entryId)))
  const context = $derived(findPlatform(entries, mapping?.platform, 'platform'))
  const mappedName = (id: string | null) => entries.find(entry => entry.id === id)?.name || 'Unresolved'

  async function focus() {
    await tick()
    const element = error ? feedback : section
    element?.focus({ preventScroll: true })
    element?.scrollIntoView({ block: 'start' })
  }
  function fail(failure: unknown) {
    stale = failure instanceof HttpError && failure.status === 409
    error = failure instanceof Error ? failure.message : 'Could not update platforms and stores.'
    void focus()
  }
  async function load(signal?: AbortSignal) {
    error = ''
    busy = true
    stale = false
    try { data = await directory.read(signal) }
    catch (failure) { if (!signal?.aborted) fail(failure) }
    finally { busy = false }
  }
  onMount(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  })
  function reset() {
    selected = mapping = pending = undefined
    error = saved = ''
    stale = false
    void focus()
  }
  function edit(entry: Entry) {
    reset()
    selected = entry
  }
  function map(item: ImportedLabel) {
    reset()
    mapping = item
    target = item.entryId ?? ''
    const platform = findPlatform(entries, item.platform, 'platform')
    scoped = !!platform && (item.role === 'source' || item.role === 'store') &&
      (!item.entryId || entries.some(entry => entry.id === item.entryId && entry.rules.some(rule =>
        rule.platformId === platform.id && rule.role === item.role && spelling(rule.alias) === spelling(item.label))))
  }
  async function preview(next: Entry[] | undefined, title: string) {
    if (!data || busy) return
    error = saved = ''
    busy = true
    try {
      pending = { ...await directory.preview(data.revision, next), title }
      void focus()
    } catch (failure) { fail(failure) }
    finally { busy = false }
  }
  function mapSpelling(remove = false) {
    if (!mapping) return
    try {
      const entryId = remove ? '' : target
      const next = remap(entries, mapping, entryId, scoped ? context?.id ?? null : null)
      void preview(next, remove ? 'Remove mapping for ' + mapping.label : 'Map ' + mapping.label + ' to ' + mappedName(entryId))
    } catch (failure) { fail(failure) }
  }
  async function save() {
    if (!pending || busy) return
    busy = true
    error = ''
    try {
      const result = await directory.save(pending.token)
      reset()
      saved = 'Platforms and stores saved.'
      catalogChanged()
      await Promise.all([load(), platformsChanged(result.revision)])
    } catch (failure) { fail(failure) }
    finally { busy = false }
  }
  function toggleReview(value: boolean) {
    review = value
    query = ''
    limit = 50
  }
</script>

<section bind:this={section} tabindex="-1" aria-labelledby="platform-heading">
  <div class="section-heading">
    <h2 id="platform-heading">Platforms &amp; Stores</h2>
    {#if data && !pending && !selected && !mapping}
      <div class="actions">
        {#if data.canUndo}
          <button disabled={busy} onclick={() => preview(undefined, 'Undo the last change')}>Undo Last Change</button>
        {/if}
        <button class="primary" disabled={busy} onclick={() => edit(emptyEntry())}>Add Entry</button>
      </div>
    {/if}
  </div>
  {#if saved}<p role="status">{saved}</p>{/if}
  {#if error}
    <p class="error" role="alert" bind:this={feedback} tabindex="-1">{error}</p>
    {#if stale || !data}
      <button disabled={busy} onclick={() => { reset(); void load() }}>{stale ? 'Reload Configuration' : 'Retry'}</button>
    {/if}
  {/if}
  {#if busy}<p role="status">Loading platforms and stores…</p>{/if}
  {#if pending}
    <section class="panel" aria-label="Preview Changes">
      <h3>{pending.title}</h3>
      <p>{pending.games} {pending.games === 1 ? 'game' : 'games'} affected ·
        {pending.compatibility} potential compatibility {pending.compatibility === 1 ? 'change' : 'changes'} ·
        {pending.handles} profile {pending.handles === 1 ? 'field' : 'fields'} affected</p>
      {#if pending.examples.length}<p>{pending.examples.join(' · ')}</p>{/if}
      <p class="muted">Original import IDs, ownership, playtime and prices stay unchanged. Only the previous configuration can be restored.</p>
      <div class="actions">
        <button class="primary" disabled={busy || stale} onclick={save}>Confirm Save</button>
        <button disabled={busy} onclick={() => { pending = undefined; error = ''; void focus() }}>Cancel Preview</button>
      </div>
    </section>
  {/if}
  {#if selected}
    <div hidden={!!pending}>
      <PlatformEditor original={selected} {entries} {busy} {preview} cancel={reset} />
    </div>
  {:else if mapping && !pending}
    <form class="panel control-stack" onsubmit={event => { event.preventDefault(); mapSpelling() }}>
      <h3>Map {mapping.label}</h3>
      <p>{mapping.games} {mapping.games === 1 ? 'game' : 'games'} · {mapping.examples.join(' · ')}</p>
      <label>Map To
        <select bind:value={target} required>
          <option value="">Choose an Entry</option>
          {#each entries.filter(entry => hasRole(entry, mapping!.role) && !entry.retired) as entry}
            <option value={entry.id}>{entry.name}</option>
          {/each}
        </select>
      </label>
      {#if context && (mapping.role === 'source' || mapping.role === 'store')}
        <label><input type="checkbox" bind:checked={scoped}> Only for {context.name}</label>
        <small>Leave this unchecked to change the general mapping. Platform-specific rules take precedence.</small>
      {/if}
      <div class="actions">
        <button class="primary" disabled={busy || !target} type="submit">Preview Changes</button>
        {#if mapping.entryId}<button class="danger" type="button" disabled={busy} onclick={() => mapSpelling(true)}>Remove Mapping</button>{/if}
        <button disabled={busy} type="button" onclick={reset}>{mapping.entryId ? 'Cancel' : 'Leave Unresolved'}</button>
      </div>
    </form>
  {:else if data && !pending}
    <div class="refresh">
      <SteamIgdbMatch {igdbEnabled} {busy} onChanged={() => void load()} />
      <AvailabilityRefresh {igdbEnabled} {busy} onrefreshed={() => void load()} />
    </div>
    <p class="muted">Review new names from imports, including skipped rows. <a href="/admin?section=imports#scan-labels">Scan labels only</a></p>
    <div class="search">
      <div class="actions">
        <button aria-pressed={!review} onclick={() => toggleReview(false)}>All</button>
        <button aria-pressed={review} onclick={() => toggleReview(true)}>Needs Review ({needsReview.length})</button>
      </div>
      <label>Search Entries and Spellings
        <input type="search" placeholder="Name, alias or example game" bind:value={query} oninput={() => limit = 50}>
      </label>
    </div>
    {#if !review}
      <h3>Configured Entries ({filtered.length})</h3>
      {#if !entries.length}
        <p>No platforms or stores are configured. Use Add Entry to get started.</p>
      {:else if !filtered.length}
        <p>No entries match this search.</p>
      {:else}
        <div class="responsive-table">
          <table aria-label="Configured Entries">
            <thead><tr><th>Name and aliases</th><th>Roles</th><th>Availability</th><th>Storefront Group</th><th>Order</th><th>Action</th></tr></thead>
            <tbody>
              {#each filtered.slice(0, limit) as entry (entry.id)}
                {@const label = availabilityLabel(entry)}
                <tr>
                  <td><strong>{entry.name}</strong>
                    {#if entry.retired}<span class="badge">Retired</span>{:else if entry.hidden}<span class="badge">Hidden</span>{/if}
                    {#if entry.aliases.length}<div class="muted">{entry.aliases.join(' · ')}</div>{/if}
                  </td>
                  <td data-label="Roles">
                    {[...roles.filter(role => entry[role]).map(role => roleLabels[role]),
                      ...(entry.showOnProfile ? ['Profile'] : []), ...(entry.otherRetailers ? ['Unlisted retailers'] : [])].join(' · ') || 'None'}
                  </td>
                  <td data-label="Availability">
                    {#if label && !entry.retired}
                      <span class="availability"><PlatformIcon icon={availabilityIcon(entries, label)} />{label}</span>
                    {:else}—{/if}
                  </td>
                  <td data-label="Storefront Group">{entry.store || entry.otherRetailers ? entry.group : '—'}</td>
                  <td data-label="Order">{entry.order}</td>
                  <td><button disabled={busy} aria-label={'Edit ' + entry.name} onclick={() => edit(entry)}>Edit</button></td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    {/if}
    <h3>Imported Spellings ({matchingLabels.length})</h3>
    {#if matchingLabels.length}
      <div class="responsive-table">
        <table aria-label="Imported Spellings">
          <thead><tr><th>Original spelling</th><th>Current mapping</th><th>Games</th><th>Actions</th></tr></thead>
          <tbody>
            {#each matchingLabels.slice(0, limit) as item}
              <tr>
                <td><strong>{item.label}</strong>
                  <div class="muted">{item.role === 'copy' ? 'Owner Copy' : roleLabels[item.role]}{item.platform ? ' · ' + item.platform : ''}</div>
                </td>
                <td data-label="Current mapping">{mappedName(item.entryId)}{item.ambiguous ? ' · Check platform' : ''}</td>
                <td data-label="Games">{item.games}<div class="muted">{item.examples.join(' · ')}</div></td>
                <td><div class="actions">
                  <button disabled={busy} onclick={() => map(item)}>{item.entryId ? 'Change Mapping' : 'Map'}</button>
                  {#if !item.entryId}<button disabled={busy} onclick={() => edit(emptyEntry(item))}>Create Entry</button>{/if}
                </div></td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {:else}
      <p>{review ? 'No unresolved spellings match this search.' : 'No imported spellings found.'}</p>
    {/if}
    {#if matchingLabels.length > limit || !review && filtered.length > limit}
      <button onclick={() => limit += 50}>Show More</button>
    {/if}
  {/if}
</section>

<style>
  section, [role="alert"] { scroll-margin-top: 6rem; overflow-wrap: anywhere; }
  .section-heading, .actions { flex-wrap: wrap; }
  .section-heading { gap: .8rem; }
  .refresh { display: grid; gap: 1rem 2rem; margin-block: 1rem; padding-block: 1rem; border-block: 1px solid var(--line); }
  @media (min-width: 52rem) {
    .refresh { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  .search { display: flex; flex-wrap: wrap; gap: 1rem; align-items: end; margin-block: 1rem; }
  .search label { display: grid; gap: .4rem; min-width: 0; flex: 1 1 16rem; max-width: 34rem; }
  .search input, select { width: 100%; min-width: 0; }
  .search button[aria-pressed="true"] { background: var(--hover); color: var(--accent); border-color: var(--accent); }
  h3 { margin-top: 1.25rem; }
  .badge { margin-inline-start: .6rem; }
  .availability { display: inline-flex; align-items: center; gap: .45rem; }
  td { vertical-align: top; }
  td:first-child { max-width: 28rem; }
  tr .muted { margin-top: .2rem; }
  .panel { margin-top: 1rem; }
</style>
