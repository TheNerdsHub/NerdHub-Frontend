<script lang="ts">
  import { onMount } from 'svelte'
  import { api, gameService, formatDateTime, type GameDetails } from '#lib/services'
  import type { PartyPlay } from '#lib/game-service'
  import { catalogChanged } from '#lib/catalog'
  import PartyEditor from './PartyEditor.svelte'

  type Row = {
    id: string; name: string; owners: number; hint: boolean; reviewed: boolean
    reports: { ticket: string; broken: boolean; summary: string; createdAt: string }[]
  }
  type Queue = { page: number; last: number; total: number; unreviewed: number; reports: number; items: Row[] }

  let queue = $state<Queue>()
  let shared = $state(true)
  let editing = $state<GameDetails>()
  let busy = $state(false)
  let notice = $state('')
  let error = $state('')
  const stop = new AbortController()
  onMount(() => { void load(); return () => stop.abort() })

  async function run(action: () => Promise<void>) {
    error = notice = ''
    busy = true
    try { await action() }
    catch (failure) { error = failure instanceof Error ? failure.message : 'Party review unavailable.' }
    finally { busy = false }
  }

  async function refresh(page = 1) {
    queue = await api.get<Queue>(`/api/party/review?page=${page}&shared=${shared}`, stop.signal)
    editing = undefined
  }
  const load = (page = 1) => run(() => refresh(page))
  const edit = (id: string) => run(async () => { editing = await gameService.getById(id, stop.signal) })
  const resolve = (ticket: string) => run(async () => {
    await api.delete('/api/party/suggestions/' + ticket)
    await refresh(queue?.page)
    notice = 'Suggestion resolved.'
  })
  const publish = (profile: PartyPlay | null, id: string, revision: number) => run(async () => {
    if (!editing?.id) return
    await gameService.setPartyPlay(id, profile, revision, editing.id)
    catalogChanged()
    await refresh(queue?.page)
    notice = 'Party settings saved. Resolve any outstanding suggestions you’ve addressed.'
  })
</script>

<section class="panel">
  <h2>Party Play Review</h2>
  <p class="muted">Review member reports first, then games owned together. Store tags are hints. Confirm a mode before the bot recommends it.</p>
  <div class="actions">
    <label><input type="checkbox" checked={shared} disabled={busy || !!editing}
      onchange={() => { shared = !shared; void load() }}> Shared games and reports only</label>
    <button disabled={busy} onclick={() => load(queue?.page)}>{editing ? 'Discard and Refresh' : 'Refresh'}</button>
  </div>
  {#if queue}<p class="counts">{queue.unreviewed} shared {queue.unreviewed === 1 ? 'game' : 'games'} awaiting review · {queue.reports} open {queue.reports === 1 ? 'report' : 'reports'}</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if busy}<p role="status">Working…</p>{/if}
  {#if queue}
    {#each queue.items as row (row.id)}
      <article>
        <div class="section-heading">
          <div><h3><a href={`/games/${row.id}`}>{row.name}</a></h3>
            <small>{row.owners} {row.owners === 1 ? 'owner' : 'owners'}{row.hint ? ' · Store suggests multiplayer' : ''}{row.reviewed ? ' · Reviewed' : ''}</small>
          </div>
          <button disabled={busy || !!editing} onclick={() => edit(row.id)}>Review Mode</button>
        </div>
        {#each row.reports as report (report.ticket)}
          <div class="report">
            <strong>{report.broken ? 'Reported issue' : 'Suggested mode'}</strong> · {formatDateTime(report.createdAt)}
            <p>{report.summary}</p>
            <button disabled={busy || !!editing} onclick={() => resolve(report.ticket)}>Resolve Report</button>
          </div>
        {/each}
        {#if editing?.id === row.id && editing}
          <PartyEditor game={editing} {busy} save={publish} cancel={() => { editing = undefined }} />
        {/if}
      </article>
    {:else}<p>No games are waiting in this view.</p>{/each}
    {#if queue.last > 1}
      <nav class="pagination" aria-label="Review pages">
        <button disabled={busy || !!editing || queue.page === 1} onclick={() => queue && load(queue.page - 1)}>Previous</button>
        {queue.page} of {queue.last}
        <button disabled={busy || !!editing || queue.page === queue.last} onclick={() => queue && load(queue.page + 1)}>Next</button>
      </nav>
    {/if}
  {/if}
</section>

<style>
  article { border-top: 1px solid var(--line); padding-block: .9rem; }
  h3 { margin-bottom: .25rem; }
  .counts, .report, .section-heading { margin-block: .75rem; }
  .report { background: var(--hover); border-radius: .5rem; padding: .8rem; }
  .report p { white-space: pre-wrap; margin-top: .4rem; }
</style>
