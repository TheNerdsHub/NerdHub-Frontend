<script lang="ts">
  import { invalidateReads } from '#lib/catalog'
  import { gameService, type UserMapping } from '#lib/game-service'

  let { mappings }: { mappings: UserMapping[] } = $props()
  let importing = $state(false)
  let error = $state('')
  let result = $state<{ imported: number; skipped: number } | null>(null)
  const accounts = $derived([...mappings].sort((a, b) =>
    (a.nickname || a.username).localeCompare(b.nickname || b.username)))

  async function upload(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault()
    if (importing) return
    const form = event.currentTarget
    const data = new FormData(form)
    const file = data.get('file')
    result = null
    error = ''
    if (!(file instanceof File) || file.size === 0 || file.size > 4 * 1024 * 1024) {
      error = 'Choose a CSV file up to 4 MB.'
      return
    }

    importing = true
    try {
      result = await gameService.importPlaynite(data)
      form.reset()
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Could not import the library.'
    } finally {
      invalidateReads('/api/catalog?', '/api/catalog/')
      importing = false
    }
  }
</script>

<section class="panel">
  <h2>Import Playnite Library</h2>
  <p class="muted">Export an English CSV with Name, Sources and Game Id. Include Platforms to show platform names.</p>
  <form class="control-stack" onsubmit={upload}>
    <label>Library owner
      <select name="steamId" disabled={importing} required>
        <option value="">Choose a linked account</option>
        {#each accounts as account (account.steamId)}
          <option value={account.steamId}>{account.nickname || account.username} ({account.steamId})</option>
        {/each}
      </select>
    </label>
    <label>Library CSV <input name="file" type="file" accept=".csv,text/csv" disabled={importing} required></label>
    <button type="submit" disabled={importing || !accounts.length}>{importing ? 'Importing…' : 'Import library'}</button>
  </form>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if result}<p role="status">Imported {result.imported} games. Skipped {result.skipped} rows.</p>{/if}
</section>
