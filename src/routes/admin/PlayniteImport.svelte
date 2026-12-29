<script lang="ts">
  import { catalogChanged } from '#lib/catalog'
  import { gameService, type PlayniteImportResult, type UserMapping } from '#lib/game-service'
  import { api } from '#lib/api'

  let { mappings, onImported }: { mappings: UserMapping[]; onImported: () => void } = $props()
  let importing = $state(false)
  let error = $state('')
  let result = $state<PlayniteImportResult | null>(null)
  let scan = $state<{ rows: number; platforms: number; sources: number }>()
  let scanning = $state(false)
  let keepSeparate = $state<number[]>([])
  const accounts = $derived([...mappings].sort((a, b) =>
    (a.nickname || a.username).localeCompare(b.nickname || b.username)))

  function resetReview() {
    result = null
    scan = undefined
    keepSeparate = []
    error = ''
  }

  async function upload(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault()
    if (importing) return
    const form = event.currentTarget
    const data = new FormData(form)
    const file = data.get('file')
    const scanOnly = event.submitter?.id === 'scan-labels'
    scan = undefined
    error = ''
    if (!(file instanceof File) || file.size === 0 || file.size > 4 * 1024 * 1024) {
      error = 'Choose a CSV file up to 4 MB.'
      return
    }

    if (keepSeparate.length) data.set('keepSeparate', keepSeparate.join(','))
    importing = true
    try {
      if (scanOnly) {
        scanning = true
        data.delete('steamId')
        data.set('scanOnly', 'true')
        scan = await api.post('/api/Games/playnite', data)
        return
      }
      result = await gameService.importPlaynite(data)
      if (result.imported) onImported()
      keepSeparate = []
      if (!result.reviewCount) form.reset()
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Could not import the library.'
    } finally {
      if (!scanOnly) catalogChanged()
      importing = false
      scanning = false
    }
  }
</script>

<section class="panel">
  <h2>Import Playnite Library</h2>
  <p class="muted">Export an English CSV with Name, Sources and Game Id. Include Platforms and Time Played to import those fields.</p>
  <form class="control-stack" onsubmit={upload}>
    <label>Library Owner
      <select name="steamId" disabled={importing} onchange={resetReview} required>
        <option value="">Choose a Linked Account</option>
        {#each accounts as account (account.steamId)}
          <option value={account.steamId}>{account.nickname || account.username} ({account.steamId})</option>
        {/each}
      </select>
    </label>
    <label>Library CSV <input name="file" type="file" accept=".csv,text/csv" disabled={importing} onchange={resetReview} required></label>
    {#if result?.reviewCount}
      <fieldset disabled={importing} aria-label={`Possible Duplicates (${result.reviewCount})`}>
        <legend>Possible Duplicates</legend>
        <p class="muted">{result.reviewCount} {result.reviewCount === 1 ? 'row was' : 'rows were'} skipped for review. Check only games you want to keep as separate catalog entries.</p>
        {#if result.reviewCount > result.potentialDuplicates.length}
          <p class="muted">Showing the first {result.potentialDuplicates.length}. Export a smaller selection from Playnite to review the rest.</p>
        {/if}
        <ul class="duplicates">
          {#each result.potentialDuplicates as row (row.row)}
            <li>
              <label>
                <input type="checkbox" bind:group={keepSeparate} value={row.row}>
                {row.name} ({[row.source, row.platform].filter(Boolean).join(' · ')})
              </label>
              <ul>
                {#each row.matches as match}
                  <li>
                    {#if match.id}
                      <a href={`/games/${match.id}`} target="_blank" rel="noopener">{match.name}</a>
                    {:else}
                      {match.name}
                    {/if}
                    {#if match.appId} · Steam {match.appId}{:else if match.source} · {match.source}{/if}
                    {#if match.platform} · {match.platform}{/if}
                  </li>
                {/each}
              </ul>
            </li>
          {/each}
        </ul>
      </fieldset>
      <button type="submit" disabled={importing || !keepSeparate.length}>
        {importing ? 'Importing…' : 'Import Checked Games Separately'}
      </button>
    {:else}
      <div class="actions">
        <button type="submit" disabled={importing || !accounts.length}>{importing && !scanning ? 'Importing…' : 'Import Library'}</button>
        <button id="scan-labels" type="submit" formnovalidate disabled={importing}>{scanning ? 'Scanning…' : 'Scan Labels Only'}</button>
      </div>
      <small>Scan an older export without choosing an owner. Only the names of games, platforms and sources are used for review.</small>
    {/if}
  </form>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if scan}
    <p role="status">Scanned {scan.rows} rows. Found {scan.platforms} platform labels and {scan.sources} sources.
      <a href="/admin?section=platforms">Review Platforms &amp; Stores</a></p>
  {/if}
  {#if result}
    <div role="status">
      <p>Processed {result.imported} library entries. Skipped {result.skipped} rows.</p>
      {#if result.duplicateRows || result.missingIdentityRows || result.blockedSteamRows || result.blockedManualRows}
        <ul>
          {#if result.duplicateRows}<li>{result.duplicateRows} repeated store IDs in this file</li>{/if}
          {#if result.missingIdentityRows}<li>{result.missingIdentityRows} missing a source or game ID</li>{/if}
          {#if result.blockedSteamRows}<li>{result.blockedSteamRows} blocked Steam apps</li>{/if}
          {#if result.blockedManualRows}<li>{result.blockedManualRows} blocked non-Steam games</li>{/if}
        </ul>
      {/if}
      <a href="/admin?section=games&tool=duplicates">Review Likely Duplicates</a>
    </div>
  {/if}
</section>

<style>
  .duplicates {
    display: grid;
    gap: .75rem;
    padding-inline-start: 1rem;
  }
</style>
