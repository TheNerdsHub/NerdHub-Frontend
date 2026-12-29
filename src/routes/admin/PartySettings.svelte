<script lang="ts">
  import { untrack } from 'svelte'
  import { editionLabel, type GameDetails, type PartyNativeMode, type PartyPlay, type PlayOptions } from '#lib/game-service'
  import { normalizePartyConnection, partyConnections } from '#lib/catalog'
  import { choices, platforms } from '#lib/platforms'
  import PlatformField from '#lib/ui/PlatformField.svelte'

  let { game, busy, save, cancel, suggestedMod }: {
    game: GameDetails; busy: boolean; save: (profile: PartyPlay | null) => Promise<void>; cancel: () => void
    suggestedMod?: string
  } = $props()
  const original = untrack(() => game.partyPlay)
  const suggestion = untrack(() => suggestedMod?.trim())
  const systems = $derived(choices($platforms.entries, 'system'))
  const modes = ['Native', 'Mod Only', 'Native and Mod', 'Solo'] as const
  let type = $state<typeof modes[number]>(original?.solo ? 'Solo' : original?.mod
    ? original.minPlayers ? 'Native and Mod' : 'Mod Only' : 'Native')
  let nativeMin = $state(original?.minPlayers ?? 2)
  let nativeMax = $state(original?.maxPlayers ?? 4)
  let modMin = $state(original?.mod?.minPlayers ?? (original?.mod ? (original.maxPlayers ?? 4) + 1 : suggestion ? undefined : 2))
  let modMax = $state(original?.mod?.maxPlayers ?? (suggestion ? undefined : 4))
  let name = $state(original?.mod?.name ?? (suggestion && suggestion.length <= 100 && !original?.mod ? suggestion : ''))
  let version = $state(original?.mod?.version ?? '')
  let setupUrl = $state(original?.mod?.setupUrl ?? '')
  let allPlayers = $state(original?.mod?.allPlayers ?? true)
  const native = $derived(!suggestion && (type === 'Native' || type === 'Native and Mod'))
  const modded = $derived(!!suggestion || type === 'Mod Only' || type === 'Native and Mod')
  const freeVersion = () => ({ store: '', withAds: false, adFreePrice: '', systems: [] as string[] })
  const options = (spec?: Partial<PlayOptions>, defaults?: PartyPlay | null) => ({
    connection: normalizePartyConnection(spec?.connection ?? defaults?.connection ?? 'online'),
    singleCopy: spec?.singleCopy ?? defaults?.singleCopy ?? false,
    stores: (spec?.stores ?? defaults?.stores ?? []).join(', '),
    freeVersions: (spec?.freeVersions ?? []).map(item => ({
      store: item.store, withAds: item.withAds, adFreePrice: item.adFreePrice ?? '', systems: [...(item.systems ?? [])],
    })),
    editionIds: (spec?.editionIds ?? defaults?.editionIds ?? [])
      .filter(id => game.editions?.some(item => item.id === id && id !== game.id)),
  })
  const base = $state(options(original ?? undefined))
  const mod = $state(options(original?.mod ? { ...original.mod, singleCopy: original.mod.singleCopy ?? undefined } : undefined,
    suggestion && !original?.mod ? undefined : original))
  let additionalModes = $state((original?.additionalModes ?? []).map(mode => ({
    minPlayers: mode.minPlayers, maxPlayers: mode.maxPlayers, options: options(mode),
  })))
  function fields(value: typeof base): PlayOptions {
    return {
      ...value,
      stores: [...new Set(value.stores.split(',').map(store => store.trim()).filter(Boolean))],
      freeVersions: value.freeVersions.map(item => ({
        store: item.store.trim(), withAds: item.withAds, systems: item.systems,
        adFreePrice: item.withAds ? item.adFreePrice.trim() || undefined : undefined,
      })),
    }
  }
  function submit(event: SubmitEvent) {
    event.preventDefault()
    if (!suggestion && type === 'Solo') return void save({ solo: true, singleCopy: false })
    const settings = modded && modMin != null && modMax != null ? {
      minPlayers: modMin, maxPlayers: modMax, allPlayers, name: name.trim(),
      version: version.trim() || undefined, setupUrl: setupUrl.trim() || undefined, ...fields(mod),
    } : undefined
    if (modded && !settings) return
    // The duplicate-review shortcut edits only the chosen edition's mod.
    if (suggestion) return void save({ singleCopy: false, ...original, solo: false, mod: settings })
    void save({
      ...(native ? { minPlayers: nativeMin, maxPlayers: nativeMax, ...fields(base) } : { singleCopy: false }),
      ...(native && additionalModes.length > 0 && {
        additionalModes: additionalModes.map(mode => ({
          ...fields(mode.options), connection: mode.options.connection, minPlayers: mode.minPlayers, maxPlayers: mode.maxPlayers,
        })) satisfies PartyNativeMode[],
      }),
      ...(settings && { mod: settings }),
    })
  }
</script>

{#snippet rules(values: typeof base)}
  <label>Connection
    <select bind:value={values.connection}>
      {#each partyConnections as [key, label]}<option value={key}>{label}</option>{/each}
    </select>
  </label>
  <label><input type="checkbox" bind:checked={values.singleCopy}> One Owner Can Host the Group</label>
  <PlatformField label="Compatible Stores" multiple bind:value={values.stores} />
  <small><strong>Crossplay</strong> is confirmed by listing two or more different stores, separated by commas.
    Leave this blank for same-store play. One store restricts this mode to that store.
    Aliases count as one store. <a href="/admin?section=platforms">Manage Platforms &amp; Stores</a></small>
  <fieldset class="control-stack versions">
    <legend>Free Versions</legend>
    <small>List stores or platforms that offer this mode for free. Paid store prices stay unchanged.
      If you listed compatible stores above, include each free store there.</small>
    {#each values.freeVersions as version, index}
      <div class="control-stack version">
        <div class="range">
          <PlatformField label="Free Store or Platform" required bind:value={version.store} />
          <label>Access
            <select bind:value={version.withAds}>
              <option value={false}>Free</option>
              <option value={true}>Free with Ads</option>
            </select>
          </label>
        </div>
        {#if version.withAds}
          <label>Ad-Free Price (Optional)
            <input maxlength="40" placeholder="1.99 USD" bind:value={version.adFreePrice}>
          </label>
        {/if}
        <div>
          <strong>Supported Systems</strong>
          <div class="actions">
            {#each systems as system (system.id)}
              <label><input type="checkbox" checked={version.systems.includes(system.name)}
                onchange={event => {
                  version.systems = event.currentTarget.checked
                    ? [...version.systems, system.name] : version.systems.filter(name => name !== system.name)
                }}> {system.systemLabel || system.name}</label>
            {/each}
          </div>
          <small>Leave unchecked if no system has been verified.</small>
        </div>
        <div><button type="button" onclick={() => values.freeVersions.splice(index, 1)}>Remove Free Version</button></div>
      </div>
    {/each}
    <div><button type="button" disabled={values.freeVersions.length >= 32}
      onclick={() => values.freeVersions.push(freeVersion())}>Add Free Version</button></div>
  </fieldset>
  {#if game.editions?.length}
    <fieldset class="control-stack">
      <legend>Compatible Editions</legend>
      <small>Only select editions confirmed to work together. The store rules above apply to their copies too.</small>
      {#each game.editions.filter(edition => edition.id !== game.id) as edition}
        <label><input type="checkbox" checked={values.editionIds.includes(edition.id)}
          onchange={event => {
            values.editionIds = event.currentTarget.checked
              ? [...values.editionIds, edition.id] : values.editionIds.filter(id => id !== edition.id)
          }}>
          {editionLabel(edition, $platforms.entries, true)}
        </label>
      {/each}
    </fieldset>
  {/if}
{/snippet}

<form class="control-stack" onsubmit={submit}>
  <fieldset class="control-stack" disabled={busy} aria-label={`Party Settings for ${game.name}`}>
    <legend>Party Settings</legend>
    <strong>{game.name}</strong>
    {#if suggestion}
      <p>Suggested mod <strong>{suggestion}</strong>. Verify how it works before saving.</p>
      {#if original?.solo}
        <label><input type="checkbox" required> Replace Solo with Mod Only</label>
      {:else if original?.mod}
        <p>This edition already has a mod. Only one can be saved. Check the current settings before making a change.</p>
      {:else if original?.minPlayers}
        <p>Native multiplayer settings will stay unchanged.</p>
      {:else}
        <p>Saving will mark this edition as Mod Only.</p>
      {/if}
    {:else}
      <label>How Can People Play?
        <select bind:value={type}>{#each modes as mode}<option value={mode}>{mode}</option>{/each}</select>
      </label>
    {/if}
    {#if native}
      <h3>Without Mods</h3>
      <div class="range">
        <label>Minimum Players<input required min="2" max="2147483647" type="number" bind:value={nativeMin}></label>
        <label>Maximum Players<input required min={nativeMin} max="2147483647" type="number" bind:value={nativeMax}></label>
      </div>
      {@render rules(base)}
      {#each additionalModes as mode, index (mode)}
        <fieldset class="control-stack">
          <legend>Additional Native Mode {index + 1}</legend>
          <div class="range">
            <label>Minimum Players<input required min="2" max="2147483647" type="number" bind:value={mode.minPlayers}></label>
            <label>Maximum Players<input required min={mode.minPlayers} max="2147483647" type="number" bind:value={mode.maxPlayers}></label>
          </div>
          {@render rules(mode.options)}
          <button type="button" onclick={() => additionalModes.splice(index, 1)}>Remove Native Mode</button>
        </fieldset>
      {/each}
      <div><button type="button" disabled={additionalModes.length >= 12} onclick={() =>
        additionalModes.push({ minPlayers: 2, maxPlayers: 4, options: options({ connection: 'local', singleCopy: true }) })}>
        Add Native Mode
      </button></div>
    {/if}
    {#if modded}
      <h3>With a Mod</h3>
      <div class="range">
        <label>Mod Minimum<input required min="2" max="2147483647" type="number" bind:value={modMin}></label>
        <label>Mod Maximum<input required min={modMin ?? 2} max="2147483647" type="number" bind:value={modMax}></label>
      </div>
      <label>Mod Name<input required maxlength="100" bind:value={name}></label>
      <label>Tested Version<input maxlength="80" bind:value={version}></label>
      <label>Setup Guide<input type="url" maxlength="500" placeholder="https://" bind:value={setupUrl}></label>
      <label>Who Installs It?
        <select bind:value={allPlayers}><option value={true}>All Players</option><option value={false}>Host Only</option></select>
      </label>
      {@render rules(mod)}
    {/if}
    <p class="muted">Discord suggests confirmed Online and Remote Play modes.</p>
    <div class="actions">
      <button type="submit" class="primary">Save Party Settings</button>
      {#if original && !suggestion}<button type="button" onclick={() => save(null)}>Mark Unreviewed</button>{/if}
      <button type="button" onclick={cancel}>Cancel</button>
    </div>
  </fieldset>
</form>

<style>
  .range { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; }
  .version { border-block-start: 1px solid var(--line); padding-block: .75rem; }
  .versions { margin-block: .35rem; }
  .versions .actions label { display: flex; align-items: center; }
  .versions .range { grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr)); }
  fieldset { min-inline-size: 0; max-height: none; }
  input:not([type="checkbox"]), select { width: 100%; }
</style>
