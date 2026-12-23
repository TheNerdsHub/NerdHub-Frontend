<script lang="ts">
  import { invalidate } from '$app/navigation'
  import { invalidateReads } from '#lib/catalog'
  import { gameService, type GameDetails } from '#lib/game-service'

  let { game, onClose }: { game: GameDetails; onClose: () => void } = $props()
  const fields = ['name', 'platformName', 'shortDescription', 'notes'] as const
  let saving = $state(false)
  let error = $state('')

  async function save(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault()
    if (saving || !game.id) return
    const form = new FormData(event.currentTarget)
    const changes = Object.fromEntries(fields.flatMap(field => {
      const value = String(form.get(field) ?? '').replace(/\r\n/g, '\n').trim()
      return value === (game[field] ?? '').replace(/\r\n/g, '\n').trim() ? [] : [[field, value]]
    }))
    if (Object.keys(changes).length === 0) {
      onClose()
      return
    }
    saving = true
    error = ''
    try {
      await gameService.editDetails(game.id, changes)
      invalidateReads('/api/Games/', '/api/catalog?', '/api/catalog/')
      await invalidate('nerdhub:game-details')
      onClose()
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Could not save game details.'
    } finally {
      saving = false
    }
  }
</script>

<section class="panel" aria-label="Edit game details">
  <form onsubmit={save}>
    <fieldset class="control-stack" disabled={saving}>
      <legend>Edit game details</legend>
      <label>Game title <input name="name" value={game.name} required maxlength="200"></label>
      <label>Platform <input name="platformName" value={game.platformName ?? ''} maxlength="80"></label>
      <label>Summary <textarea name="shortDescription" value={game.shortDescription ?? ''} rows="4" maxlength="4000"></textarea></label>
      <label>Game notes
        <textarea name="notes" value={game.notes ?? ''} rows="6" maxlength="12000"
          placeholder="Recommended settings, emulator or recomp setup, and required mods"></textarea>
      </label>
      <div class="actions">
        <button type="submit">{saving ? 'Saving…' : 'Save changes'}</button>
        <button type="button" onclick={onClose}>Cancel</button>
      </div>
    </fieldset>
  </form>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
  fieldset { border: 0; margin: 0; padding: 0; min-inline-size: 0; max-height: none; overflow: visible; }
  legend { font-size: 1.2rem; font-weight: 700; margin-bottom: .65rem; }
</style>
