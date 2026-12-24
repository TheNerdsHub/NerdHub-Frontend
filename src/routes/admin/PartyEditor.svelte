<script lang="ts">
  import { untrack } from 'svelte'
  import { editionLabel, type GameDetails, type PartyPlay } from '#lib/game-service'
  import PartySettings from './PartySettings.svelte'

  let { game, busy, save, cancel }: {
    game: GameDetails
    busy: boolean
    save: (profile: PartyPlay | null, id: string, revision: number) => Promise<void>
    cancel: () => void
  } = $props()

  let selected = $state(untrack(() => game.id))
  const edition = $derived(game.editions?.find(item => item.id === selected))
  const target = $derived(edition ? {
    ...game, id: edition.id, name: editionLabel(edition),
    editRevision: edition.editRevision, partyPlay: edition.partyPlay ?? null,
  } : game)
</script>

{#if game.editions?.length}
  <label>Edition to review
    <select disabled={busy} bind:value={selected}>
      {#each game.editions as item}
        <option value={item.id}>{editionLabel(item)}</option>
      {/each}
    </select>
  </label>
  <p class="muted">{target.partyPlay ? 'Reviewed' : 'Unreviewed'} · Switching editions discards unsaved edits.</p>
{/if}
{#key target.id}
  <PartySettings game={target} {busy} {cancel} save={profile => save(profile, target.id!, target.editRevision)} />
{/key}

<style>
  select { display: block; width: 100%; }
</style>
