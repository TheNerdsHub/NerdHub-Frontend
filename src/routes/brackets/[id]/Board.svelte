<script lang="ts">
  import { onMount } from 'svelte'
  import { api, HttpError, formatDateTime } from '#lib/services'
  import { useSession } from '#lib/session.svelte'
  import type { Bracket, Match, Picks, Standing } from '../types'
  import ConfirmDialog from '#lib/ui/ConfirmDialog.svelte'

  let confirmDialog: ConfirmDialog

  let { id }: { id: string } = $props()
  const session = useSession()
  const path = $derived('/api/brackets/' + encodeURIComponent(id))
  let master = $state<Bracket>()
  let picks = $state<Picks>()
  let personal = $state(false)
  let round = $state(-1)
  let manualView = false
  let busy = $state(false)
  let error = $state('')
  let notice = $state('')
  const sheet = $derived(personal ? picks : master)
  const matches = $derived(sheet?.matches ?? [])
  const champion = $derived(matches.at(-1)?.winner)
  const correct = $derived(picks?.matches.filter(m => m.winner && master?.matches[m.number - 1]?.winner === m.winner).length ?? 0)
  const completed = $derived(master?.matches.filter(m => m.winner).length ?? 0)
  const editable = $derived(personal ? !master?.picksLocked : session.canAdmin && (!master?.pickDeadline || master.picksLocked))
  let standings = $state<Standing[]>()
  let standingsError = $state(false)
  let tag: string | undefined
  const stop = new AbortController()

  $effect(() => {
    if (!master?.picksLocked) return
    void master.revision
    const controller = new AbortController()
    standingsError = false
    standings = undefined
    api.get<Standing[]>(path + '/standings', controller.signal).then(rows => {
      if (!controller.signal.aborted) standings = rows
    }).catch(() => { if (!controller.signal.aborted) standingsError = true })
    return () => controller.abort()
  })

  function handleMissing(cause: unknown) {
    if (!(cause instanceof HttpError && cause.status === 404)) return false
    master = undefined
    picks = undefined
    error = 'Bracket not found.'
    return true
  }

  onMount(() => {
    void refresh()
    if (typeof matchMedia !== 'function') return
    const query = matchMedia('(max-width: 699px)')
    const resize = () => { if (master && !manualView) round = query.matches || master.size > 16 ? 0 : -1 }
    query.addEventListener('change', resize)
    const poll = window.setInterval(checkBoard, 15000)
    document.addEventListener('visibilitychange', checkBoard)
    return () => {
      stop.abort()
      clearInterval(poll)
      query.removeEventListener('change', resize)
      document.removeEventListener('visibilitychange', checkBoard)
    }
  })

  let polling = false
  async function checkBoard() {
    if (busy || polling || !master || document.hidden) return
    polling = true
    try {
      const result = await api.conditional<Bracket>(path, tag, stop.signal)
      if (busy || !master || !result.data || result.data.revision < master.revision) return
      master = result.data
      tag = result.tag
    } catch (cause) {
      if (!stop.signal.aborted && !handleMissing(cause)) notice = 'Live updates paused. Refresh to retry.'
    } finally { polling = false }
  }

  $effect(() => {
    if (!master?.pickDeadline || master.picksLocked) return
    const delay = new Date(master.pickDeadline).getTime() - Date.now()
    if (delay > 0 && delay < 2147483000) {
      const timer = setTimeout(checkBoard, delay + 150)
      return () => clearTimeout(timer)
    }
  })

  async function refresh() {
    busy = true
    error = ''
    notice = ''
    try {
      const [response, mine] = await Promise.all([
        api.conditional<Bracket>(path, undefined, stop.signal), api.get<Picks>(path + '/picks', stop.signal),
      ])
      const result = response.data!
      tag = response.tag
      if (!master && (result.size > 16 || window.innerWidth < 700)) round = 0
      master = result
      picks = mine
      if (mine.migrationPending) personal = false
    } catch (cause) {
      if (!handleMissing(cause)) error = 'Could not load this bracket.'
    } finally { busy = false }
  }

  async function choose(select: HTMLSelectElement, match: Match) {
    const winner = select.value || null
    select.value = match.winner ?? ''
    if (busy || !editable || !sheet || winner === match.winner) return
    const change = { match: match.number, winner, revision: sheet.revision }
    const downstream = personal ? undefined : matches.find(m => m.firstFrom === match.number || m.secondFrom === match.number)
    const confirm = !!downstream?.winner
    if (confirm && !await confirmDialog.ask(
      'This will clear match ' + downstream.number + ' and any later results that depend on it. Continue?'
    )) return
    busy = true
    error = ''
    notice = ''
    try {
      if (personal) {
        picks = await api.put<Picks>(path + '/picks', change)
        notice = 'Picks saved'
      } else {
        master = await api.put<Bracket>(path + '/winner', { ...change, confirm })
        notice = 'Results saved'
      }
    } catch (cause) {
      if (!handleMissing(cause)) error = cause instanceof Error ? cause.message : 'Could not save the selection.'
    } finally { busy = false }
  }
</script>

<ConfirmDialog bind:this={confirmDialog} />

<svelte:head><title>{master?.name ?? 'Bracket'} · NerdHub</title></svelte:head>
<a class="return" href="/brackets">← All Brackets</a>
{#if master}
  <div class="section-heading">
    <h1>{master.name}</h1>
    <button disabled={busy} onclick={refresh}>Refresh</button>
  </div>
  <p class="muted meta">{master.size} entrants · {completed} of {master.size - 1} results
    {#if master.pickDeadline} · Picks {master.picksLocked ? 'closed' : 'close'} {formatDateTime(master.pickDeadline)}{/if}
    {#if session.canAdmin && master.discordEnabled} · Discord enabled{/if}
  </p>
  <div class="section-heading">
    <div class="actions">
      <button aria-pressed={!personal} disabled={busy} onclick={() => { personal = false; notice = '' }}>Master Bracket</button>
      <button aria-pressed={personal} disabled={busy || picks?.migrationPending} onclick={() => { personal = true; notice = '' }}>My Picks</button>
    </div>
    <label>View
      <select bind:value={round} onchange={() => { manualView = true }}>
        <option value={-1}>All Rounds</option>
        {#each master.rounds as label, index}
          <option value={index}>{label}</option>
        {/each}
      </select>
    </label>
  </div>
  <div class="section-heading summary">
    <span>
      {#if personal}
        {matches.filter(m => m.winner).length} of {matches.length} picked · {correct} correct
        {#if !session.loginEnabled} · Saved to this browser{/if}
      {:else if master.pickDeadline && !master.picksLocked && !picks?.migrationPending}
        Results unlock after the deadline. Standings will show your profile display name or a generated player label.
      {:else if editable}
        Select the winner of each match.
      {:else if !picks?.migrationPending}
        Open My Picks to {master.picksLocked ? 'review' : 'fill out'} your bracket.
      {/if}
    </span>
    {#if champion}<strong>{personal ? 'My Champion' : 'Champion'} · {champion}</strong>{/if}
    <span role="status">{busy ? 'Updating…' : notice}</span>
  </div>
  {#if picks?.migrationPending}
    <p role="status">Earlier picks are saved. Ask your administrator to verify them, then select Refresh to open My Picks.</p>
  {/if}
{:else if busy}
  <p role="status">Loading bracket…</p>
{/if}
{#if error}
  <p role="alert" class="error">{error}</p>
  <button onclick={refresh} disabled={busy}>Reload</button>
{/if}
{#if master && sheet}
  {#if master.picksLocked}
    <details class="panel competition" open>
      <summary>Standings</summary>
      <p class="muted">One point per correct result. Equal scores share a rank.</p>
      {#if standingsError}
        <p class="error">Could not load standings. Refresh to retry.</p>
      {:else if !standings}
        <p>Loading standings…</p>
      {:else if standings.length}
        <table>
          <thead><tr><th>Rank</th><th>Player</th><th>Picked</th><th>Points</th></tr></thead>
          <tbody>{#each standings as row}
            <tr class:winner={row.mine}><td>{row.rank}</td><td>{row.name}{row.mine ? ' (you)' : ''}</td><td>{row.picked}</td><td>{row.points}</td></tr>
          {/each}</tbody>
        </table>
      {:else}
        <p>No picks were submitted.</p>
      {/if}
    </details>
  {:else if personal && master.pickDeadline}
    <p class="muted">Standings will show your profile display name or a generated player label when picks close.</p>
  {/if}
  {#if master.corrections?.length}
    <details class="panel competition">
      <summary>Correction History ({master.corrections.length})</summary>
      {#each master.corrections as change (change.revision)}
        <p>Match {change.match} · {change.previous} → {change.winner ?? 'Cleared'}
          <small class="muted">{formatDateTime(change.at)}</small>
          {#each change.cleared as cleared}
            <br />Cleared match {cleared.match} · {cleared.winner}
          {/each}
        </p>
      {/each}
    </details>
  {/if}
  <div class="draw" class:single={round >= 0}>
    {#each master.rounds as label, index}
      {#if round === -1 || round === index}
        <section>
          <h2>{label}</h2>
          <div class="games" style:--slots={2 ** (master.rounds.length - index - 1)}>
            {#each matches.filter(m => m.round === index) as match (match.number)}
              {@const result = master.matches[match.number - 1].winner}
              {@const ready = !!match.first && !!match.second}
              <div class="slot" class:lower={match.position % 2 === 1} style:--row={match.position + 1}>
                <article class="panel">
                  <header>
                    Match {match.number}
                    {#if personal && result}
                      <span class:miss={match.winner && match.winner !== result}>
                        {match.winner === result ? 'Correct' : 'Won by ' + result}
                      </span>
                    {/if}
                  </header>
                  <div class:winner={!!match.first && match.winner === match.first}>
                    {match.first ?? 'Winner of #' + match.firstFrom}
                  </div>
                  <div class:winner={!!match.second && match.winner === match.second}>
                    {match.second ?? 'Winner of #' + match.secondFrom}
                  </div>
                  {#if editable}
                    <select aria-label={`${personal ? 'Pick' : 'Winner'} for Match ${match.number}`}
                      value={match.winner ?? ''} disabled={busy || !ready}
                      onchange={event => choose(event.currentTarget, match)}>
                      <option value="">{!ready ? 'Awaiting Teams' : personal ? 'Pick a Winner' : 'Set Winner'}</option>
                      {#if match.first}<option value={match.first}>{match.first}</option>{/if}
                      {#if match.second}<option value={match.second}>{match.second}</option>{/if}
                    </select>
                  {:else}
                    <p class="muted">{personal ? (match.winner ? 'Picked · ' + match.winner : 'No pick') :
                      match.winner ? 'Winner · ' + match.winner : ready ? 'Ready to play' : 'Awaiting Teams'}</p>
                  {/if}
                </article>
              </div>
            {/each}
          </div>
        </section>
      {/if}
    {/each}
  </div>
  {#if round >= 0}
    <div class="pagination">
      <button disabled={round === 0} onclick={() => { manualView = true; round-- }}>← Previous Round</button>
      <button disabled={round === master.rounds.length - 1} onclick={() => { manualView = true; round++ }}>Next Round →</button>
    </div>
  {/if}
{/if}

<style>
  .competition { margin-block: .8rem; }
  summary { font-size: var(--text-subtitle); font-weight: 650; }
  .competition th, .competition td { padding: .5rem .3rem; overflow-wrap: anywhere; }
  .competition .winner::after { content: none; }
  .competition table { min-width: 0; }
  h1, strong, article, h2 { overflow-wrap: anywhere; }
  .meta { margin-block: .7rem 1.4rem; }
  .summary { margin-block: 1rem; color: var(--muted); font-size: var(--text-small); }
  strong { color: var(--gold); }
  .draw { display: flex; overflow-x: auto; gap: 2rem; padding: .25rem 0 1rem; }
  section { display: flex; flex-direction: column; flex: 1 0 15rem; min-width: 0; }
  h2 { font-size: var(--text-body); margin: 0; padding: .7rem 0; border-bottom: 1px solid var(--line); }
  .games { display: grid; flex: 1; grid-template-rows: repeat(var(--slots), 1fr); }
  .slot { grid-row: var(--row); position: relative; display: grid; align-items: center; padding-block: .55rem; min-width: 0; }
  .draw:not(.single) section:not(:last-child) .slot::after {
    content: ''; position: absolute; left: 100%; top: 50%; width: 1rem; height: 50%;
    border-top: 1px solid var(--line); border-right: 1px solid var(--line);
  }
  .draw:not(.single) section:not(:last-child) .slot.lower::after {
    top: 0; border-top: 0; border-bottom: 1px solid var(--line);
  }
  .draw:not(.single) section:not(:first-child) .slot::before {
    content: ''; position: absolute; right: 100%; width: 1rem; border-top: 1px solid var(--line);
  }
  article { min-width: 0; padding: .85rem; }
  header { color: var(--muted); font-size: var(--text-small); margin-bottom: .4rem; display: flex; justify-content: space-between; gap: .5rem; }
  header span, .winner { color: var(--accent); }
  header .miss { color: var(--error); }
  .winner { font-weight: 700; }
  .winner::after { content: ' ✓'; }
  article div { padding-block: .24rem; }
  article div + div { border-top: 1px solid var(--line); }
  article select, article p { width: 100%; margin: .6rem 0 0; }
  .single .games { grid-template-rows: none; grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr)); column-gap: 1rem; }
  .single .slot { grid-row: auto; }
</style>
