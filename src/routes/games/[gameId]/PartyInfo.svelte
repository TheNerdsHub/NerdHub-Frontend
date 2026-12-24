<script lang="ts">
  import { api, type GameDetails } from '#lib/services'

  import { editionLabel, type PartyPlay } from '#lib/game-service'
  let { game, member }: { game: GameDetails; member: boolean } = $props()
  const reviewed = $derived(game.editions?.filter(item => item.partyPlay) ?? [])
  let broken = $state(false)
  let summary = $state('')
  let saving = $state(false)
  let notice = $state('')
  let error = $state('')
  const range = (low: number, high: number) => low === high ? String(high) : `${low}–${high}`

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

{#snippet rules(party: PartyPlay | null | undefined)}
  {#if party?.solo}
    <p>Reviewed for solo play.</p>
  {:else if party}
    {#if party.minPlayers && party.maxPlayers}
      <p>Without mods · {range(party.minPlayers, party.maxPlayers)} players · {party.connection ?? 'online'}
        · {party.singleCopy ? 'one host copy' : 'each player needs a copy'}
        {#if party.stores?.length} · {party.stores.join(' / ')}{/if}</p>
    {/if}
    {#if party.mod}
      {@const mod = party.mod}
      <p><strong>{mod.name || 'Mod required'}</strong> {mod.version ?? ''} ·
        {range(mod.minPlayers ?? (party.maxPlayers ?? 1) + 1, mod.maxPlayers)} players ·
        {mod.connection ?? party.connection ?? 'online'} · {mod.allPlayers ? 'everyone installs' : 'host installs'}
        · {(mod.singleCopy ?? party.singleCopy) ? 'one host copy' : 'each player needs a copy'}
        {#if (mod.stores ?? party.stores)?.length} · {(mod.stores ?? party.stores)?.join(' / ')}{/if}
        {#if mod.setupUrl?.startsWith('https://')} · <a href={mod.setupUrl} target="_blank" rel="noreferrer">Setup guide</a>{/if}
      </p>
    {/if}
  {:else}
    <p class="muted">Multiplayer support hasn’t been reviewed yet.</p>
  {/if}
{/snippet}

<section class="panel">
  <div class="section-heading">
    <h2>Party Play</h2>
    {#if member}<a href="/game-night">Plan a game night</a>{/if}
  </div>
  {#if reviewed.length}
    {#each reviewed as item}
      <h3>{editionLabel(item)}</h3>
      {@render rules(item.partyPlay)}
    {/each}
  {:else}
    {@render rules(game.partyPlay)}
  {/if}
  {#if member}
    <details>
      <summary>Suggest a mode or report an issue</summary>
      <form class="control-stack" onsubmit={send}>
        <label><input type="checkbox" bind:checked={broken}> Report a broken mode or mod</label>
        <label>What have you tried?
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
