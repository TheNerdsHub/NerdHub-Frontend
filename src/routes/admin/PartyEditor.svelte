<script lang="ts">
  import { untrack } from 'svelte'
  import { editionLabel, type GameDetails, type PartyPlay } from '#lib/game-service'
  import { platforms } from '#lib/platforms'
  import PartySettings from './PartySettings.svelte'

  let { game: current, busy, save, cancel, initialEdition, suggestedMod }: {
    game: GameDetails
    initialEdition?: string
    suggestedMod?: string
    busy: boolean
    save: (profile: PartyPlay | null, id: string, revision: number) => Promise<void>
    cancel: () => void
  } = $props()

  // Keep the edition revisions paired with this draft during background catalog refreshes.
  const game = untrack(() => current)
  const matched = game.matchedAppId && game.editions?.find(item => item.appid === game.matchedAppId)
  let selected = $state(untrack(() => initialEdition ?? game.matchedEditionId ?? (matched ? matched.id : game.id)))
  const edition = $derived(game.editions?.find(item => item.id === selected))
  const target = $derived(edition ? {
    ...game, id: edition.id, name: editionLabel(edition, $platforms.entries, true),
    editRevision: edition.editRevision, partyPlay: edition.partyPlay ?? null,
  } : game)
</script>

{#if game.editions?.length && !suggestedMod}
  <label>Edition to Review
    <select disabled={busy} bind:value={selected}>
      {#each game.editions as item}
        <option value={item.id}>{editionLabel(item, $platforms.entries, true)}</option>
      {/each}
    </select>
  </label>
  <p class="muted">{target.partyPlay ? 'Reviewed' : 'Unreviewed'} · Switching editions discards unsaved edits.</p>
{/if}
{#key target.id}
  <PartySettings game={target} {busy} {cancel} {suggestedMod} save={profile => save(profile, target.id!, target.editRevision)} />
{/key}

<style>
  select { display: block; width: 100%; }
</style>
