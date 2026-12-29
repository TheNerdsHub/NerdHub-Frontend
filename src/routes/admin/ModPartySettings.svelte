<script lang="ts">
  import { onDestroy } from 'svelte'
  import { catalogChanged } from '#lib/catalog'
  import { gameService, type GameDetails, type GameMergeSuggestion, type PartyPlay } from '#lib/game-service'
  import PartyEditor from './PartyEditor.svelte'

  let { onSaved }: { onSaved: (title: string) => void } = $props()
  let modal: HTMLDialogElement
  let mod = $state<GameMergeSuggestion['mod']>()
  let game = $state<GameDetails>()
  let saving = $state(false)
  let error = $state('')
  let request: AbortController | undefined
  onDestroy(() => request?.abort())

  export async function open(item: GameMergeSuggestion) {
    if (!item.mod || modal.open) return
    mod = item.mod
    game = undefined
    error = ''
    const { baseEdition } = item.mod
    request = new AbortController()
    const { signal } = request
    modal.showModal()
    try {
      const base = await gameService.getById(baseEdition.id, signal)
      if (signal.aborted) return
      if (base.id !== item.target.id || (base.id !== baseEdition.id && !base.editions?.some(row => row.id === baseEdition.id))) {
        error = 'The base game changed. Scan the catalog again to review the new editions.'
        return
      }
      game = base
    } catch (failure) {
      if (!signal.aborted) error = failure instanceof Error ? failure.message : 'Could not load the base game.'
    }
  }

  async function save(profile: PartyPlay | null, id: string, revision: number) {
    if (saving || !game?.id || !profile?.mod || id !== mod?.baseEdition.id) return
    saving = true
    error = ''
    try {
      await gameService.setPartyPlay(id, profile, revision, game.id)
      catalogChanged()
      onSaved(mod.baseEdition.name ?? 'the base game')
      modal.close()
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Could not save the mod settings.'
    } finally {
      saving = false
    }
  }
</script>

<dialog bind:this={modal} aria-labelledby="mod-settings-heading"
  oncancel={event => { if (saving) event.preventDefault() }}
  onclose={() => { request?.abort(); game = undefined }}>
  <h2 id="mod-settings-heading">Base Game Party Play</h2>
  {#if game && mod}
    <PartyEditor {game} initialEdition={mod.baseEdition.id} suggestedMod={mod.edition.name ?? ''}
      busy={saving} {save} cancel={() => modal.close()} />
  {:else}
    {#if !error}<p role="status">Loading party settings…</p>{/if}
    <button type="button" onclick={() => modal.close()}>Close</button>
  {/if}
  {#if error}<p role="alert" class="error">{error}</p>{/if}
</dialog>

<style>
  dialog { width: min(42rem, 95vw); max-height: 90dvh; overflow: auto; overflow-wrap: anywhere; }
</style>
