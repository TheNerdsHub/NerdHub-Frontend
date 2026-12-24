<script lang="ts">
  import { untrack } from 'svelte'
  import { editionLabel, type GameDetails, type PartyPlay, type PlayOptions } from '#lib/game-service'

  let { game, busy, save, cancel }: {
    game: GameDetails; busy: boolean; save: (profile: PartyPlay | null) => Promise<void>; cancel: () => void
  } = $props()
  const original = untrack(() => game.partyPlay)
  const modes = ['Native', 'Mod only', 'Native and mod', 'Solo'] as const
  let type = $state<typeof modes[number]>(original?.solo ? 'Solo' : original?.mod
    ? original.minPlayers ? 'Native and mod' : 'Mod only' : 'Native')
  let nativeMin = $state(original?.minPlayers ?? 2)
  let nativeMax = $state(original?.maxPlayers ?? 4)
  let modMin = $state(original?.mod?.minPlayers ?? (original?.mod ? (original.maxPlayers ?? 4) + 1 : 2))
  let modMax = $state(original?.mod?.maxPlayers ?? 4)
  let name = $state(original?.mod?.name ?? '')
  let version = $state(original?.mod?.version ?? '')
  let setupUrl = $state(original?.mod?.setupUrl ?? '')
  let allPlayers = $state(original?.mod?.allPlayers ?? true)
  const native = $derived(type === 'Native' || type === 'Native and mod')
  const modded = $derived(type === 'Mod only' || type === 'Native and mod')
  const options = (spec?: PartyPlay | PartyPlay['mod']) => ({
    connection: spec?.connection ?? original?.connection ?? 'online',
    singleCopy: spec?.singleCopy ?? original?.singleCopy ?? false,
    stores: (spec?.stores ?? original?.stores ?? []).join(', '),
    editionIds: (spec?.editionIds ?? original?.editionIds ?? [])
      .filter(id => game.editions?.some(item => item.id === id && id !== game.id)),
  })
  const base = $state(options(original ?? undefined))
  const mod = $state(options(original?.mod))
  function fields(value: typeof base): PlayOptions {
    return { ...value, stores: [...new Set(value.stores.split(',').map(store => store.trim()).filter(Boolean))] }
  }
  function submit(event: SubmitEvent) {
    event.preventDefault()
    if (type === 'Solo') return void save({ solo: true, singleCopy: false })
    void save({
      ...(native ? { minPlayers: nativeMin, maxPlayers: nativeMax, ...fields(base) } : { singleCopy: false }),
      ...(modded && { mod: { minPlayers: modMin, maxPlayers: modMax, allPlayers,
        name: name.trim(), version: version.trim() || undefined, setupUrl: setupUrl.trim() || undefined, ...fields(mod) } }),
    })
  }
</script>

{#snippet rules(values: typeof base)}
  <label>Connection
    <select bind:value={values.connection}>
      <option value="online">Online</option><option value="remote">Remote play</option>
      <option value="local">Local only</option><option value="lan">LAN only</option>
    </select>
  </label>
  <label><input type="checkbox" bind:checked={values.singleCopy}> One owner can host the group</label>
  <label>Compatible stores
    <input bind:value={values.stores} placeholder="Steam, GOG, Xbox">
  </label>
  <small>Leave blank to match copies from the same store. Only list stores confirmed to work together.</small>
  {#if game.editions?.length}
    <fieldset class="control-stack">
      <legend>Compatible editions</legend>
      {#each game.editions.filter(edition => edition.id !== game.id) as edition}
        <label><input type="checkbox" checked={values.editionIds.includes(edition.id)}
          onchange={event => {
            values.editionIds = event.currentTarget.checked
              ? [...values.editionIds, edition.id] : values.editionIds.filter(id => id !== edition.id)
          }}>
          {editionLabel(edition)}
        </label>
      {/each}
    </fieldset>
  {/if}
{/snippet}

<form class="control-stack" onsubmit={submit}>
  <fieldset class="control-stack" disabled={busy} aria-label={`Party Settings for ${game.name}`}>
    <legend>Party Settings</legend>
    <strong>{game.name}</strong>
    <label>How can people play?
      <select bind:value={type}>{#each modes as mode}<option value={mode}>{mode}</option>{/each}</select>
    </label>
    {#if native}
      <h3>Without mods</h3>
      <div class="range">
        <label>Minimum players<input required min="2" max="2147483647" type="number" bind:value={nativeMin}></label>
        <label>Maximum players<input required min={nativeMin} max="2147483647" type="number" bind:value={nativeMax}></label>
      </div>
      {@render rules(base)}
    {/if}
    {#if modded}
      <h3>With a mod</h3>
      <div class="range">
        <label>Mod minimum<input required min="2" max="2147483647" type="number" bind:value={modMin}></label>
        <label>Mod maximum<input required min={modMin} max="2147483647" type="number" bind:value={modMax}></label>
      </div>
      <label>Mod name<input required maxlength="100" bind:value={name}></label>
      <label>Tested version<input maxlength="80" bind:value={version}></label>
      <label>Setup guide<input type="url" maxlength="500" placeholder="https://" bind:value={setupUrl}></label>
      <label>Who installs it?
        <select bind:value={allPlayers}><option value={true}>All players</option><option value={false}>Host only</option></select>
      </label>
      {@render rules(mod)}
    {/if}
    <p class="muted">Discord suggests confirmed online and remote play options. Solo, LAN and local games stay in the library.</p>
    <div class="actions">
      <button type="submit" class="primary">Save Party Settings</button>
      {#if original}<button type="button" onclick={() => save(null)}>Mark Unreviewed</button>{/if}
      <button type="button" onclick={cancel}>Cancel</button>
    </div>
  </fieldset>
</form>

<style>
  .range { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; }
  fieldset { min-inline-size: 0; max-height: none; }
  input:not([type="checkbox"]), select { width: 100%; }
</style>
