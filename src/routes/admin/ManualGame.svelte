<script lang="ts">
  import { invalidateReads } from '#lib/catalog'
  import { gameHref, gameService, type UserMapping } from '#lib/game-service'

  let { mappings, onSaved }: { mappings: UserMapping[]; onSaved: () => void } = $props()
  let nextOwner = 0
  let owners = $state<{ key: number; steamId: string }[]>([])
  let saving = $state(false)
  let error = $state('')
  let created = $state<{ name: string; href: string | null } | null>(null)
  const accounts = $derived([...mappings].sort((a, b) =>
    (a.nickname || a.username).localeCompare(b.nickname || b.username)))

  async function save(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault()
    if (saving) return
    const form = event.currentTarget
    const data = new FormData(form)
    const cover = data.get('Cover')
    error = ''
    created = null
    if (cover instanceof File && cover.size > 8 * 1024 * 1024) {
      error = 'Choose a cover image up to 8 MB.'
      return
    }

    saving = true
    try {
      const game = await gameService.createManualGame(data)
      invalidateReads('/api/catalog?', '/api/catalog/')
      created = { name: game.name, href: gameHref(game) }
      form.reset()
      owners = []
      onSaved()
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Could not add the game.'
    } finally {
      saving = false
    }
  }
</script>

<section class="panel">
  <h2>Add Game</h2>
  <form onsubmit={save}>
    <fieldset class="control-stack" disabled={saving} aria-label="Game information">
      <div class="game-fields">
        <label>Game title <input name="Name" required maxlength="200"></label>
        <label>Platform <input name="Platform" required maxlength="80" placeholder="e.g. Nintendo 64"></label>
      </div>
      <label>Description <textarea name="Description" rows="3" maxlength="4000"></textarea></label>
      <label>Cover image <input name="Cover" type="file" accept="image/jpeg,image/png,image/webp"></label>
      <details>
        <summary>Match an imported game</summary>
        <div class="control-stack">
          <p class="muted">Use the NerdHub game ID, or enter the source and game ID from the store or Playnite export.</p>
          <label>NerdHub game ID <input name="ExistingGameId" maxlength="24"></label>
          <label>Source <input name="LibrarySource" maxlength="80" placeholder="e.g. Steam or GOG"></label>
          <label>Game ID <input name="LibraryGameId" maxlength="250"></label>
        </div>
      </details>
      {#each owners as owner, i (owner.key)}
        <fieldset class="control-stack owner">
          <legend>Owner {i + 1}</legend>
          {#if accounts.length}
            <label>Account
              <select name={`Owners[${i}].SteamId`} bind:value={owner.steamId}>
                <option value="">Enter an owner name</option>
                {#each accounts as account (account.steamId)}
                  <option value={account.steamId}>{account.nickname || account.username} ({account.steamId})</option>
                {/each}
              </select>
            </label>
          {/if}
          {#if !owner.steamId}
            <label>Owner name <input name={`Owners[${i}].Name`} required maxlength="80"></label>
          {/if}
          <label>Playtime in minutes <input name={`Owners[${i}].PlaytimeMinutes`} type="number" min="0" max="10000000" step="1"></label>
          <div><button type="button" onclick={() => { owners = owners.filter(item => item.key !== owner.key) }}>Remove owner</button></div>
        </fieldset>
      {/each}
      <div class="actions">
        <button type="submit">{saving ? 'Adding…' : 'Add to library'}</button>
        <button type="button" disabled={owners.length >= 100} onclick={() => owners.push({ key: nextOwner++, steamId: '' })}>Add owner</button>
      </div>
    </fieldset>
  </form>
  {#if error}<p role="alert" class="error">{error}</p>{/if}
  {#if created}
    <p role="status">Saved {created.name} to the library. {#if created.href}<a href={created.href}>View game</a>{/if}</p>
  {/if}
</section>

<style>
  fieldset { border: 0; margin: 0; min-inline-size: 0; padding: 0; max-height: none; overflow: visible; }
  .game-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr)); gap: .65rem; }
  .owner { border-block-start: 1px solid var(--line); padding-block: .5rem; }
  legend { padding-inline-end: .4rem; }
</style>
