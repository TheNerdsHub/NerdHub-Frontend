<script lang="ts">
  import { onMount } from 'svelte'
  import { api, HttpError } from '#lib/services'
  import { useSession } from '#lib/session.svelte'
  import type { Bracket, Match, Sheet } from '../types'

  let { id }: { id: string } = $props()
  const session = useSession()
  const path = $derived('/api/brackets/' + encodeURIComponent(id))
  let master = $state<Bracket>()
  let picks = $state<Sheet>()
  let personal = $state(false)
  let round = $state(-1)
  let busy = $state(false)
  let error = $state('')
  let notice = $state('')
  const sheet = $derived(personal ? picks : master)
  const matches = $derived(sheet?.matches ?? [])
  const champion = $derived(matches.at(-1)?.winner)
  const correct = $derived(picks?.matches.filter(m => m.winner && master?.matches[m.number - 1]?.winner === m.winner).length ?? 0)
  const completed = $derived(master?.matches.filter(m => m.winner).length ?? 0)
  const editable = $derived(personal || session.canAdmin)

  onMount(() => {
    void refresh()
    const poll = window.setInterval(async () => {
      if (busy || !master || document.hidden) return
      try {
        const latest = await api.get<Bracket>(path)
        if (!busy && latest.revision > master.revision) master = latest
      } catch { notice = 'Live updates paused. Refresh to retry.' }
    }, 15000)
    return () => clearInterval(poll)
  })

  async function refresh() {
    busy = true
    error = ''
    notice = ''
    try {
      const [result, mine] = await Promise.all([api.get<Bracket>(path), api.get<Sheet>(path + '/picks')])
      if (!master && (result.size > 16 || window.innerWidth < 700)) round = 0
      master = result
      picks = mine
    } catch (cause) {
      error = cause instanceof HttpError && cause.status === 404 ? 'Bracket not found.' : 'Could not load this bracket.'
    } finally { busy = false }
  }

  async function choose(select: HTMLSelectElement, match: Match) {
    const winner = select.value || null
    select.value = match.winner ?? ''
    if (busy || !sheet || winner === match.winner) return
    const change = { match: match.number, winner, revision: sheet.revision }
    busy = true
    error = ''
    notice = ''
    try {
      if (personal) {
        picks = await api.put<Sheet>(path + '/picks', change)
        notice = 'Picks saved'
      } else {
        const downstream = matches.find(m => m.firstFrom === match.number || m.secondFrom === match.number)
        const confirm = !!downstream?.winner
        if (confirm && !window.confirm('This will clear match ' + downstream.number + ' and any later results that depend on it. Continue?')) return
        master = await api.put<Bracket>(path + '/winner', { ...change, confirm })
        notice = 'Results saved'
      }
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'Could not save the selection.'
    } finally { busy = false }
  }
</script>

<svelte:head><title>{master?.name ?? 'Bracket'} · NerdHub</title></svelte:head>
<a class="return" href="/brackets">← All brackets</a>
{#if master}
  <div class="section-heading">
    <h1>{master.name}</h1>
    <button disabled={busy} onclick={refresh}>Refresh</button>
  </div>
  <p class="muted meta">{master.size} entrants · {completed} of {master.size - 1} results
    {#if session.canAdmin && master.guildId} · Discord server {master.guildId}{/if}
  </p>
  <div class="section-heading">
    <div class="actions">
      <button aria-pressed={!personal} disabled={busy} onclick={() => { personal = false; notice = '' }}>Master bracket</button>
      <button aria-pressed={personal} disabled={busy} onclick={() => { personal = true; notice = '' }}>My picks</button>
    </div>
    <label>View
      <select bind:value={round}>
        <option value={-1}>All rounds</option>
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
      {:else if editable}
        Select the winner of each match.
      {:else}
        Open My picks to fill out your bracket.
      {/if}
    </span>
    {#if champion}<strong>{personal ? 'My champion' : 'Champion'} · {champion}</strong>{/if}
    <span role="status">{busy ? 'Updating…' : notice}</span>
  </div>
{:else if busy}
  <p role="status">Loading bracket…</p>
{/if}
{#if error}
  <p role="alert" class="error">{error}</p>
  <button onclick={refresh} disabled={busy}>Reload</button>
{/if}
{#if master && sheet}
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
                    <select aria-label={`${personal ? 'Pick' : 'Winner'} for match ${match.number}`}
                      value={match.winner ?? ''} disabled={busy || !ready}
                      onchange={event => choose(event.currentTarget, match)}>
                      <option value="">{!ready ? 'Awaiting teams' : personal ? 'Pick a winner' : 'Set winner'}</option>
                      {#if match.first}<option value={match.first}>{match.first}</option>{/if}
                      {#if match.second}<option value={match.second}>{match.second}</option>{/if}
                    </select>
                  {:else}
                    <p class="muted">{match.winner ? 'Winner · ' + match.winner : ready ? 'Ready to play' : 'Awaiting teams'}</p>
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
      <button disabled={round === 0} onclick={() => round--}>← Previous round</button>
      <button disabled={round === master.rounds.length - 1} onclick={() => round++}>Next round →</button>
    </div>
  {/if}
{/if}

<style>
  h1, strong, article, h2 { overflow-wrap: anywhere; }
  .meta { margin-block: .7rem 1.4rem; }
  .summary { margin-block: 1rem; color: var(--muted); font-size: .92rem; }
  strong { color: var(--gold); }
  .draw { display: flex; overflow-x: auto; gap: 2rem; padding: .25rem 0 1rem; }
  section { display: flex; flex-direction: column; flex: 1 0 15rem; min-width: 0; }
  h2 { font-size: 1rem; margin: 0; padding: .7rem 0; border-bottom: 1px solid var(--line); }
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
  header { color: var(--muted); font-size: .8rem; margin-bottom: .4rem; display: flex; justify-content: space-between; gap: .5rem; }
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
