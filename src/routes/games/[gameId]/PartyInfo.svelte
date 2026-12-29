<script lang="ts">
  import { invalidate } from '$app/navigation'
  import { api, gameService, type GameDetails } from '#lib/services'
  import { HttpError } from '#lib/api'
  import { catalogChanged, partyConnectionLabel } from '#lib/catalog'
  import { editionLabel, type PartyPlay, type PartyFreeVersion, type PlayOptions } from '#lib/game-service'
  import { platforms } from '#lib/platforms'

  let { game, member, admin, initialEdition, editing = $bindable(false) }: {
    game: GameDetails; member: boolean; admin: boolean; initialEdition?: string; editing?: boolean
  } = $props()
  let publishing = $state(false)
  let conflict = $state(false)
  let editError = $state('')
  let saved = $state('')
  const reviewed = $derived(game.editions?.filter(item => item.partyPlay) ?? [])
  let broken = $state(false)
  let summary = $state('')
  let saving = $state(false)
  let notice = $state('')
  let error = $state('')
  const range = (low: number, high: number) => low === high ? String(high) : `${low}–${high}`

  function closeEditor() {
    editing = conflict = false
    editError = saved = ''
  }

  async function reload() {
    catalogChanged()
    await invalidate('nerdhub:game-details')
    closeEditor()
  }

  async function publish(profile: PartyPlay | null, id: string, revision: number) {
    if (!admin || publishing || !game.id) return
    editError = saved = ''
    publishing = true
    try {
      await gameService.setPartyPlay(id, profile, revision, game.id)
      await reload()
      saved = profile ? 'Party settings saved.' : 'Marked as unreviewed.'
    } catch (failure) {
      conflict = failure instanceof HttpError && failure.status === 409
      editError = failure instanceof Error ? failure.message : 'Could not save party settings.'
    } finally { publishing = false }
  }

  async function send(event: SubmitEvent) {
    event.preventDefault()
    error = notice = ''
    saving = true
    try {
      await api.postEmpty('/api/party/suggestions', { gameId: game.id, broken, summary })
      notice = 'Sent to the admins for review.'
      summary = ''
    } catch (failure) { error = failure instanceof Error ? failure.message : 'Could not send your suggestion.' }
    finally { saving = false }
  }
</script>

{#snippet stores(names?: string[] | null)}
  {#if names?.length}
    · {names.length > 1 ? 'Crossplay' : 'Store'} · {names.join(' / ')}
  {:else}
    · Same store only
  {/if}
{/snippet}

{#snippet freeVersions(versions?: PartyFreeVersion[] | null)}
  {#if versions?.length}
    <ul>
      {#each versions as version}
        <li><strong>{version.store}</strong> · {version.withAds ? 'Free with ads' : 'Free'}
          {#if version.adFreePrice} · Ad-free option {version.adFreePrice}{/if}
          {#if version.systems?.length} · {version.systems.join(' / ')}{/if}
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#snippet nativeMode(low: number, high: number, mode: PlayOptions)}
  <p>Without Mods · {range(low, high)} players · {partyConnectionLabel(mode.connection ?? 'online')}
    · {mode.singleCopy ? 'one copy' : 'each player needs a copy'}
    {@render stores(mode.stores)}</p>
  {@render freeVersions(mode.freeVersions)}
{/snippet}

{#snippet rules(party: PartyPlay | null | undefined)}
  {#if party?.solo}
    <p>Reviewed for solo play.</p>
  {:else if party}
    {#if party.minPlayers && party.maxPlayers}
      {@render nativeMode(party.minPlayers, party.maxPlayers, party)}
    {/if}
    {#each party.additionalModes ?? [] as mode}
      {@render nativeMode(mode.minPlayers, mode.maxPlayers, mode)}
    {/each}
    {#if party.mod}
      {@const mod = party.mod}
      <p><strong>{mod.name || 'Mod Required'}</strong> {mod.version ?? ''} ·
        {range(mod.minPlayers ?? (party.maxPlayers ?? 1) + 1, mod.maxPlayers)} players ·
        {partyConnectionLabel(mod.connection ?? party.connection ?? 'online')} · {mod.allPlayers ? 'everyone installs' : 'host installs'}
        · {(mod.singleCopy ?? party.singleCopy) ? 'one host copy' : 'each player needs a copy'}
        {@render stores(mod.stores ?? party.stores)}
        {#if mod.setupUrl?.startsWith('https://')} · <a href={mod.setupUrl} target="_blank" rel="noreferrer">Setup Guide</a>{/if}
      </p>
      {@render freeVersions(mod.freeVersions)}
    {/if}
  {:else}
    <p class="muted">Multiplayer support hasn’t been reviewed yet.</p>
  {/if}
{/snippet}

<section class="panel" id="party-play" aria-label="Party Play">
  <div class="section-heading">
    <h2>Party Play</h2>
    <div class="actions">
      {#if member}<a href="/game-night">Plan a Game Night</a>{/if}
      {#if admin && !editing}
        <button onclick={() => { saved = ''; editing = true }}>Edit Party Play</button>
      {/if}
    </div>
  </div>
  {#if saved}<p role="status">{saved}</p>{/if}
  {#if editing && admin}
    {#await import('../../admin/PartyEditor.svelte')}
      <p role="status">Loading editor…</p>
    {:then { default: PartyEditor }}
      <PartyEditor {game} {initialEdition} busy={publishing} save={publish} cancel={closeEditor} />
    {:catch}
      <p role="alert">Could not load the editor. <button onclick={closeEditor}>Close</button></p>
    {/await}
    {#if editError}<p class="error" role="alert">{editError}</p>{/if}
    {#if conflict}<button disabled={publishing} onclick={reload}>Discard Changes and Reload</button>{/if}
  {:else if reviewed.length}
    {#each reviewed as item}
      <h3>{editionLabel(item, $platforms.entries)}</h3>
      {@render rules(item.partyPlay)}
    {/each}
  {:else}
    {@render rules(game.partyPlay)}
  {/if}
  {#if member && !editing}
    <details>
      <summary>Suggest a Mode or Report an Issue</summary>
      <form class="control-stack" onsubmit={send}>
        <label><input type="checkbox" bind:checked={broken}> Report a Broken Mode or Mod</label>
        <label>What Have You Tried?
          <textarea required rows="3" maxlength="1000" bind:value={summary}
            placeholder="Player count, compatible stores, mod version and setup link"></textarea>
        </label>
        <small class="muted">A new submission replaces your previous suggestion for this game.</small>
        <div><button disabled={saving || !summary.trim()}>{saving ? 'Sending…' : 'Send for Review'}</button></div>
        {#if notice}<p role="status">{notice}</p>{/if}
        {#if error}<p role="alert" class="error">{error}</p>{/if}
      </form>
    </details>
  {/if}
</section>

<style>
  .section-heading { margin-bottom: .65rem; }
  textarea { width: 100%; }
</style>
