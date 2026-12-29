<script lang="ts">
  import { onMount, tick } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import { catalogChanged } from '#lib/catalog'
  import { HttpError } from '#lib/api'
  import { useSession } from '#lib/session.svelte'
  import { libraryAppIds } from '#lib/jobs'
  import { gameService, hasSteamId, type AccountMapping, type UserMapping } from '#lib/game-service'
  import JobRunner from '#lib/ui/JobRunner.svelte'
  import ConnectionReviews from './ConnectionReviews.svelte'
  import ProfileAssignments from './ProfileAssignments.svelte'
  import SyncFailures from './SyncFailures.svelte'
  import OwnerActions from '#lib/ui/OwnerActions.svelte'

  let { enabled }: { enabled: boolean } = $props()
  const session = useSession()
  let assignments = $state<ProfileAssignments>()
  let editing = $state<AccountMapping>()
  const conflictingAlt = $derived(!!editing?.primarySteamId && !!editing.discordId)
  const columns = [
    ['nickname', 'Nickname'], ['username', 'Username'],
  ] as const satisfies readonly [keyof AccountMapping, string][]
  const empty = (): AccountMapping => ({ steamId: '', username: '', nickname: '', discordId: '' })
  let mappingForm = $state(empty())
  let mappingFormElement: HTMLFormElement
  let mappings = $state<AccountMapping[]>([])
  let selected = new SvelteSet<string>()
  type SortColumn = typeof columns[number][0]
  let sortBy = $state<SortColumn>('nickname')
  let descending = $state(false)
  let mappingsLoading = $state(true)
  let loadError = $state('')
  let submitting = $state(false)
  let notice = $state('')
  let submitError = $state('')
  let conflict = $state(false)
  let linkDialog: HTMLDialogElement
  let alt = $state<UserMapping>()
  let primarySteamId = $state('')
  let updatingLink = $state(false)
  let linkError = $state('')
  let linkNotice = $state<{ text: string; primaryId?: string | null }>()
  let steamIds = $state('')
  let appIds = $state('')
  const sorted = $derived([...mappings].sort((a, b) => {
    const key = (row: AccountMapping) => sortBy === 'nickname' ? row.nickname || row.username : row[sortBy] ?? ''
    const comparison = key(a).localeCompare(key(b))
    return descending ? -comparison : comparison
  }))
  const steamAccounts = $derived(sorted.filter(hasSteamId))
  const primaries = $derived(steamAccounts.filter(item => !item.primarySteamId))
  const otherPrimaries = $derived(primaries.filter(item => item.steamId !== alt?.steamId))
  const changedPrimary = $derived(primaries.find(item => item.steamId === linkNotice?.primaryId))
  const names = $derived(new Map(steamAccounts.map(item => [item.steamId, item.nickname || item.username])))

  async function reload() {
    mappingsLoading = true
    loadError = ''
    try { mappings = await gameService.getUserMappings(session.user?.isAdmin) }
    catch (error) { loadError = error instanceof Error ? error.message : 'Could not load linked accounts.' }
    finally { mappingsLoading = false }
  }
  onMount(() => { void reload() })

  function resetForm() {
    mappingForm = empty()
    editing = undefined
    submitError = ''
    conflict = false
  }

  async function save(event: SubmitEvent) {
    event.preventDefault()
    if (submitting || conflictingAlt) return
    submitting = true
    submitError = ''
    conflict = false
    notice = ''
    try {
      const { steamId, username, nickname, discordId, primarySteamId } = mappingForm
      await gameService.addOrUpdateUserMapping({
        steamId: steamId?.trim() || null, username: username.trim(), nickname: nickname?.trim(),
        discordId: primarySteamId ? null : discordId?.trim() || null,
      }, editing ?? null)
      resetForm()
      catalogChanged()
      notice = 'Account saved.'
      await reload()
    } catch (error) {
      conflict = error instanceof HttpError && error.status === 409
      submitError = error instanceof Error ? error.message : 'Could not save the account.'
    } finally { submitting = false }
  }
  function select(steamId: string, checked: boolean) {
    if (checked) selected.add(steamId)
    else selected.delete(steamId)
  }
  function selectAll() {
    if (steamAccounts.every(item => selected.has(item.steamId))) selected.clear()
    else for (const item of steamAccounts) selected.add(item.steamId)
  }
  function sort(key: SortColumn) {
    descending = sortBy === key ? !descending : false
    sortBy = key
  }
  async function startSync() {
    if (!steamIds.trim()) throw new Error('Enter at least one Steam ID.')
    return gameService.startUpdate(steamIds, false, libraryAppIds(appIds))
  }
  function edit(item: AccountMapping) {
    editing = item
    notice = submitError = ''
    conflict = false
    mappingForm = { ...item }
    mappingFormElement.scrollIntoView({ block: 'start' })
    mappingFormElement.querySelector('input')?.focus({ preventScroll: true })
  }
  async function reviewLink(item: UserMapping) {
    alt = item
    primarySteamId = ''
    linkError = ''
    linkNotice = undefined
    await tick()
    if (linkDialog?.isConnected && !linkDialog.open) linkDialog.showModal()
  }
  async function updateLink(event: SubmitEvent) {
    event.preventDefault()
    if (!alt || updatingLink) return
    const account = alt
    const primary = account.primarySteamId ? null : primarySteamId
    if (primary === '') return
    const target = otherPrimaries.find(row => row.steamId === primary)
    if (primary && !target) {
      linkError = 'Choose a current primary account.'
      return
    }
    updatingLink = true
    linkError = ''
    try {
      await gameService.setPrimarySteamAccount(account.steamId, primary, account, target)
      if (editing?.steamId === account.steamId) {
        editing = { ...editing, primarySteamId: primary }
        mappingForm.primarySteamId = primary
      }
      catalogChanged()
      const name = account.nickname || account.username
      linkNotice = {
        text: primary ? `Linked ${name} as an alt of ${names.get(primary) ?? primary}.` : `Unlinked ${name}.`,
        primaryId: primary ?? account.primarySteamId,
      }
      linkDialog.close()
      await reload()
    } catch (error) {
      linkError = error instanceof Error ? error.message : 'Could not update the alt account link.'
      if (error instanceof HttpError && error.status === 409) {
        await reload()
        linkError += ' Close this dialog and review the latest accounts.'
      }
    } finally { updatingLink = false }
  }
</script>

<dialog bind:this={linkDialog} aria-labelledby="alt-account-heading"
  oncancel={event => { if (updatingLink) event.preventDefault() }}>
  {#if alt}
    <h2 id="alt-account-heading">{alt.primarySteamId ? 'Unlink Steam Alt' : 'Link Steam Alt'}</h2>
    <p><strong>{alt.nickname || alt.username}</strong> · Steam {alt.steamId}</p>
    <form class="control-stack" onsubmit={updateLink}>
      {#if alt.primarySteamId}
        <p>This account will appear separately from {names.get(alt.primarySteamId) ?? alt.primarySteamId} in ownership and playtime.</p>
      {:else}
        <p>The primary account’s name will appear on games owned by either account. Playtime from both Steam accounts will be added together.</p>
        <label>Primary Account
          <select required bind:value={primarySteamId} disabled={updatingLink}>
            <option value="">Choose a Primary Account</option>
            {#each otherPrimaries as item (item.steamId)}
              <option value={item.steamId}>{item.nickname || item.username} (…{item.steamId.slice(-6)})</option>
            {/each}
          </select>
        </label>
      {/if}
      {#if session.user?.isAdmin}
        <p>Existing profile links for this group will pause until you review the updated accounts.</p>
      {/if}
      {#if linkError}<p class="error" role="alert">{linkError}</p>{/if}
      <div class="actions">
        <button type="button" disabled={updatingLink} onclick={() => linkDialog.close()}>Cancel</button>
        <button type="submit" class="primary" disabled={updatingLink || (!alt.primarySteamId && !primarySteamId)}>
          {alt.primarySteamId ? 'Unlink Alt' : 'Link as Alt'}
        </button>
      </div>
    </form>
  {/if}
</dialog>

<div class="accounts">
  <section class="panel users">
    <div class="section-heading">
      <h2>Linked Accounts ({mappings.length})</h2>
      {#if session.user?.isAdmin}
        <div class="actions">
          <button onclick={() => assignments?.open()}>Link Profiles</button>
          <ConnectionReviews onchanged={reload} />
        </div>
        <ProfileAssignments bind:this={assignments} onchanged={reload} />
      {/if}
    </div>
    <div class="actions">
      <button disabled={!steamAccounts.length} onclick={selectAll}>Select All</button>
      {#if selected.size > 0}
        <button onclick={() => selected.clear()}>Clear All</button>
        <button onclick={() => { steamIds = [...selected].join(', '); document.getElementById('steam-sync-ids')?.focus() }}>
          Use {selected.size} Selected {selected.size === 1 ? 'Account' : 'Accounts'} for Library Update
        </button>
      {/if}
    </div>
    {#if linkNotice}
      <div class="actions">
        <p role="status">{linkNotice.text}</p>
        {#if changedPrimary && session.user?.isAdmin}
          <button type="button" onclick={() => { assignments?.open(changedPrimary); linkNotice = undefined }}>
            Check Profile Links
          </button>
        {/if}
      </div>
    {/if}
    {#if loadError}<p class="error" role="alert">{loadError}</p><button onclick={() => void reload()}>Reload Accounts</button>{/if}
    <div class="table-wrap responsive-table"><table>
      <thead><tr>
        <th scope="col">Select</th>
        {#each columns as [key, label]}
          <th scope="col" aria-sort={sortBy === key ? (descending ? 'descending' : 'ascending') : 'none'}>
            <button type="button" class="text-button" onclick={() => sort(key)}>{label}</button>
          </th>
        {/each}
        <th scope="col">Actions</th>
      </tr></thead>
      <tbody>
        {#if mappingsLoading}
          <tr><td colspan="4">Loading accounts…</td></tr>
        {:else if !sorted.length}
          <tr><td colspan="4">No linked accounts.</td></tr>
        {:else}
          {#each sorted as item (item.steamId ?? `discord:${item.discordId}`)}
            {@const steamId = item.steamId}
            <tr>
              <td data-label="Select">
                {#if steamId}
                  <input type="checkbox" aria-label={`Select ${item.nickname || item.username}`}
                    checked={selected.has(steamId)} onchange={event => select(steamId, event.currentTarget.checked)}>
                {/if}
              </td>
              {#each columns as [key, label]}
                <td data-label={label} class:no-nickname={key === 'nickname' && !item.nickname}>{item[key] || '—'}</td>
              {/each}
              <td>
                <div class="actions">
                  <button type="button" aria-label={`Edit ${item.nickname || item.username}`} onclick={() => edit(item)}>Edit</button>
                  {#if session.user?.isAdmin && item.profileClaimed}
                    <small class="muted">Claimed</small>
                  {:else if session.user?.isAdmin}
                    <button type="button" aria-label={`Link Profile for ${item.nickname || item.username}`}
                      onclick={() => assignments?.open(item)}>Link Profile</button>
                  {/if}
                  {#if hasSteamId(item)}
                    {#if item.primarySteamId}
                      <button type="button" aria-label={`Unlink ${item.nickname || item.username}`}
                        onclick={() => reviewLink(item)}>Unlink Alt</button>
                    {:else if (item.canLinkAsAlt ?? !item.discordId?.trim()) && primaries.length > 1}
                      <button type="button" aria-label={`Link ${item.nickname || item.username} as Alt`}
                        onclick={() => reviewLink(item)}>Link as Alt</button>
                    {/if}
                  {/if}
                  <OwnerActions steamId={item.steamId} name={item.nickname || item.username} user={item} />
                </div>
                {#if !steamId}
                  <small class="muted">Discord only</small>
                {:else if item.primarySteamId}
                  <small class="muted">Alt of {names.get(item.primarySteamId) ?? item.primarySteamId}</small>
                {/if}
                <details>
                  <summary>Account IDs</summary>
                  {#if steamId}<small>Steam · {steamId}</small>{/if}
                  {#if steamId && item.discordId}<br>{/if}
                  {#if item.discordId}<small>Discord · {item.discordId}</small>{/if}
                </details>
              </td>
            </tr>
          {/each}
        {/if}
      </tbody>
    </table></div>
  </section>
  <section class="panel">
    <h2>{editing ? 'Edit Linked Account' : 'Add Linked Account'}</h2>
    {#if conflictingAlt}
      <p class="error" role="alert">This alternate also has its own Discord ID. Review the account IDs and
        unlink the alternate before changing its details.</p>
    {:else if mappingForm.primarySteamId}
      <p class="muted">If this player uses Discord, add the Discord ID to {names.get(mappingForm.primarySteamId) ?? mappingForm.primarySteamId}.</p>
    {:else if editing && !editing.steamId}
      <p class="muted">Add a Steam ID to include this member in game and library tools.</p>
    {:else if !editing}
      <p class="muted">For quotes only, enter a Discord ID and leave Steam ID blank.
        For a Steam alt, leave Discord ID blank and choose <strong>Link as Alt</strong> after saving.</p>
    {/if}
    <form class="control-stack" bind:this={mappingFormElement} onsubmit={save}>
      <label>Steam ID <input inputmode="numeric" readonly={!!editing?.steamId} bind:value={mappingForm.steamId}></label>
      <label>Username <input required maxlength="80" bind:value={mappingForm.username}></label>
      <label>Nickname (Optional) <input bind:value={mappingForm.nickname}></label>
      {#if !mappingForm.primarySteamId}
        <label>Discord ID{mappingForm.steamId?.trim() && (!editing || editing.steamId) ? ' (Optional)' : ''}
          <input inputmode="numeric" required={!mappingForm.steamId?.trim()} readonly={!!editing && !editing.steamId}
            bind:value={mappingForm.discordId}>
        </label>
      {/if}
      {#if editing}<button type="button" disabled={submitting} onclick={resetForm}>Cancel</button>{/if}
      <button type="submit" class="primary" disabled={submitting || conflictingAlt}>{submitting ? 'Saving…' : 'Save Account'}</button>
    </form>
    {#if notice}<p role="status">{notice}</p>{/if}
    {#if submitError}<p class="error" role="alert">{submitError}</p>{/if}
    {#if conflict}
      <button type="button" disabled={mappingsLoading} onclick={() => { resetForm(); void reload() }}>
        Discard Changes and Reload Accounts
      </button>
    {/if}
  </section>
  <section class="panel control-stack">
    <h2>Update Owned Games</h2>
    <label>Steam IDs (Comma Separated)
      <textarea id="steam-sync-ids" rows="3" bind:value={steamIds}></textarea>
    </label>
    <label>App IDs (Optional, Comma Separated)
      <input placeholder="Leave blank to update full libraries" bind:value={appIds}>
    </label>
    {#if !enabled}<small>A Steam Web API key is required to sync libraries.</small>{/if}
    <JobRunner disabled={!enabled} title="Sync" label="Update Libraries" start={startSync}>
      {#snippet resultActions(operationId, result)}
        <SyncFailures {operationId} {result} />
      {/snippet}
    </JobRunner>
    <a href="/admin?section=imports&tool=changes">Review Library Changes</a>
  </section>

</div>
<style>
  dialog { width: min(34rem, 94vw); overflow-wrap: anywhere; }
  .accounts { display: grid; gap: 1rem; align-items: start; }
  .users { grid-row: span 2; }
  .users > .section-heading { margin-bottom: .8rem; }
  @container (max-width: 46rem) {
    .accounts tbody tr { display: grid; grid-template-columns: 2rem minmax(0, 1fr); }
    .accounts tbody td { grid-column: 2; padding-block: .15rem; }
    .accounts tbody td:first-child { grid-column: 1; grid-row: 1 / span 2; align-self: center; }
    .accounts tbody td:nth-child(2) { font-weight: 650; }
    .accounts tbody td:nth-child(3) { color: var(--muted); font-size: var(--text-small); }
    .accounts tbody td.no-nickname { display: none; }
    .accounts tbody td.no-nickname + td { font-weight: 650; color: var(--ink); font-size: var(--text-body); }
    .accounts tbody td:last-child { margin-top: .35rem; }
    .accounts tbody td[data-label]::before { display: none; }
  }
  details { margin-top: .5rem; }
  summary { color: var(--muted); font-size: var(--text-small); }
  .accounts td { vertical-align: middle; }
  .accounts th:first-child { width: 5.25rem; white-space: nowrap; }
  /* Keep Edit in place when the copy menu closes on focus change. */
  .accounts td .actions :global(.owner-actions) { display: contents; }
  .accounts td .actions :global(.action-menu) { flex: 1 0 100%; text-align: start; }
  @container (width > 46rem) {
    .accounts th:last-child, .accounts td:last-child:not([colspan]) { text-align: end; }
    .accounts td:last-child .actions { justify-content: end; }
  }
  @media (min-width: 66rem) {
    .accounts { grid-template-columns: minmax(0, 1fr) minmax(20rem, 30%); }
    .users > .table-wrap { max-height: 65vh; }
  }
</style>
