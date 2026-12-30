<script lang="ts">
  import { onMount, tick } from 'svelte'
  import { availabilityScopes, availabilityTarget, libraryAppIds, steamIgdbReview, steamIgdbScopes, type AvailabilityScope } from '#lib/jobs'
  import AvailabilityTarget from '#lib/ui/AvailabilityTarget.svelte'
  import { scheduledTasks, taskLabels, frequencyLabels, type ScheduleRequest, type ScheduledTask } from '#lib/scheduled-tasks'
  import type { UserMapping } from '#lib/game-service'
  import ConfirmDialog from '#lib/ui/ConfirmDialog.svelte'

  let confirmDialog: ConfirmDialog

  let { mappings, igdbEnabled }: { mappings: UserMapping[]; igdbEnabled?: boolean } = $props()
  let browserZone = ''
  let timeZoneId = $state('')
  let tasks = $state<ScheduledTask[]>([])
  let kind = $state<ScheduleRequest['task']['kind']>('libraries')
  let frequency = $state<ScheduleRequest['frequency']>('daily')
  let runAt = $state('')
  let intervalHours = $state<number | undefined>(6)
  let steamIds = $state('')
  let appIds = $state('')
  let batchSize = $state<number | undefined>(400)
  let scope = $state<AvailabilityScope>('all')
  let editionId = $state('')
  const matchSteam = $derived(kind === 'steam-igdb')
  const usesIgdb = $derived(matchSteam || kind === 'availability')
  const target = $derived(availabilityTarget(scope, editionId, matchSteam))
  let editing = $state<string | null>(null)
  let form: HTMLFormElement
  let loading = $state(true)
  let busy = $state(false)
  let loadError = $state('')
  let actionError = $state('')
  let notice = $state('')
  let listRequest: AbortController | undefined
  let mounted = false

  function localInput(date: Date, zone: string) {
    const parts = new Intl.DateTimeFormat('en', {
      timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(date)
    const fields = Object.fromEntries(parts.map(part => [part.type, part.value]))
    return `${fields.year}-${fields.month}-${fields.day}T${fields.hour}:${fields.minute}`
  }

  function displayDate(value: string, zone: string) {
    return new Intl.DateTimeFormat('en', {
      dateStyle: 'medium', timeStyle: 'short', timeZone: zone,
    }).format(new Date(value))
  }

  const defaultTime = (zone: string) => localInput(new Date(Date.now() + 60 * 60_000), zone)

  function selectKind(event: Event & { currentTarget: HTMLSelectElement }) {
    kind = event.currentTarget.value as ScheduleRequest['task']['kind']
    scope = 'all'
    editionId = ''
    if (kind !== 'prices' || editing) return
    frequency = 'hours'
    intervalHours = 6
    const now = new Date()
    const first = new Date(now)
    const hour = [3, 9, 15, 21].find(value => value > now.getHours()) ?? 27
    first.setHours(hour, 0, 0, 0)
    runAt = localInput(first, timeZoneId)
  }

  async function reload() {
    if (!mounted) return
    listRequest?.abort()
    const request = new AbortController()
    listRequest = request
    try {
      const next = await scheduledTasks.list(request.signal)
      if (request.signal.aborted) return
      tasks = next
      loadError = ''
    } catch (failure) {
      if (!request.signal.aborted)
        loadError = failure instanceof Error ? failure.message : 'Could not load scheduled tasks.'
    } finally {
      if (!request.signal.aborted) loading = false
    }
  }

  onMount(() => {
    mounted = true
    browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone
    timeZoneId = browserZone
    runAt = defaultTime(timeZoneId)
    void reload()
    const refresh = () => { if (!document.hidden) void reload() }
    document.addEventListener('visibilitychange', refresh)
    const timer = setInterval(refresh, 10_000)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      mounted = false
      clearInterval(timer)
      listRequest?.abort()
    }
  })

  function reset() {
    editing = null
    kind = 'libraries'
    frequency = 'daily'
    timeZoneId = browserZone
    runAt = defaultTime(timeZoneId)
    intervalHours = 6
    steamIds = ''
    appIds = ''
    batchSize = 400
    scope = 'all'
    editionId = ''
  }

  async function edit(task: ScheduledTask) {
    editing = task.id
    kind = task.task.kind
    frequency = task.frequency
    timeZoneId = task.timeZoneId
    intervalHours = task.intervalHours ?? 6
    runAt = task.nextRunAt && new Date(task.nextRunAt).getTime() > Date.now()
      ? localInput(new Date(task.nextRunAt), timeZoneId)
      : defaultTime(timeZoneId)
    steamIds = task.task.steamIds?.join(', ') ?? ''
    appIds = task.task.appIds?.join(', ') ?? ''
    batchSize = task.task.batchSize ?? 400
    scope = task.task.gameId ? 'edition' : task.task.missingOnly ? 'missing' : 'all'
    editionId = task.task.gameId ?? ''
    actionError = ''
    notice = ''
    await tick()
    form.querySelector('select')?.focus()
  }

  async function change(action: () => Promise<void>, message: string) {
    if (busy) return
    busy = true
    actionError = ''
    notice = ''
    try {
      await action()
      notice = message
      await reload()
    } catch (failure) {
      actionError = failure instanceof Error ? failure.message : 'Could not save the schedule.'
    } finally { busy = false }
  }

  function save(event: SubmitEvent) {
    event.preventDefault()
    void change(async () => {
      const request: ScheduleRequest = { task: { kind }, frequency, timeZoneId, localRunAt: runAt }
      if (frequency === 'hours') request.intervalHours = intervalHours
      if (kind === 'libraries') {
        request.task.steamIds = steamIds.split(',').map(id => id.trim()).filter(Boolean)
        request.task.appIds = libraryAppIds(appIds)
      }
      if (kind === 'metadata') request.task.appIds = libraryAppIds(appIds)
      if (kind === 'prices') request.task.batchSize = batchSize
      if (usesIgdb) {
        if (!target) throw new Error(matchSteam ? 'Choose a Steam edition without an IGDB match first.' :
          'Choose a game and an edition with an IGDB match first.')
        request.task = { kind, ...target }
      }
      if (editing) await scheduledTasks.edit(editing, request)
      else await scheduledTasks.create(request)
      reset()
    }, editing ? 'Schedule updated.' : 'Task scheduled.')
  }

  function toggle(task: ScheduledTask) {
    void change(async () => { await scheduledTasks.setEnabled(task.id, !task.enabled) },
      task.enabled ? 'Schedule paused.' : 'Schedule resumed.')
  }

  async function remove(task: ScheduledTask) {
    if (!await confirmDialog.ask(`Delete the schedule for ${taskLabels[task.task.kind].toLowerCase()}?`)) return
    void change(async () => {
      await scheduledTasks.delete(task.id)
      if (editing === task.id) reset()
    }, 'Schedule deleted.')
  }
</script>

<ConfirmDialog bind:this={confirmDialog} />

<section class="panel schedules" aria-labelledby="scheduled-tasks">
  <h2 id="scheduled-tasks">Scheduled Tasks</h2>
  <div class="schedule-grid">
    <form class="control-stack" bind:this={form} onsubmit={save}>
      <h3>{editing ? 'Edit Schedule' : 'Create Schedule'}</h3>
      <fieldset class="control-stack" disabled={busy}>
        <div class="schedule-field">
          <label for="schedule-kind">Task</label>
          <select id="schedule-kind" value={kind} onchange={selectKind}>
            {#each Object.entries(taskLabels) as [value, label]}<option {value}>{label}</option>{/each}
          </select>
        </div>
        {#if kind === 'libraries'}
          <label>Steam IDs
            <textarea rows="2" required placeholder="Comma-separated Steam IDs" bind:value={steamIds}></textarea>
          </label>
          {#if mappings.length}
            <button type="button" onclick={() => { steamIds = mappings.map(account => account.steamId).join(', ') }}>
              Use Linked Steam IDs
            </button>
          {/if}
        {/if}
        {#if kind === 'libraries' || kind === 'metadata'}
          <label>{kind === 'metadata' ? 'App ID (Optional)' : 'App IDs (Optional)'}
            <input bind:value={appIds} placeholder={kind === 'metadata' ? 'Leave empty for the full catalog' : 'Leave empty for full libraries'}>
          </label>
        {/if}
        {#if kind === 'prices'}
          <label>Batch Size
            <input type="number" min="1" max="500" required bind:value={batchSize}>
          </label>
        {/if}
        {#if usesIgdb}
          {#key kind + editing}
            <AvailabilityTarget bind:scope bind:editionId {matchSteam} />
          {/key}
          {#if igdbEnabled === false}
            <small>{matchSteam ? 'Configure IGDB before scheduling Steam matches.' : 'Configure IGDB before scheduling a refresh.'}</small>
          {:else if matchSteam}
            <small>New Steam imports are checked automatically. Schedule a check to look for matches that become available later.</small>
          {:else}
            <small>Price updates already check IGDB links after seven days. Schedule this task for additional checks.</small>
          {/if}
        {/if}
        <div class="schedule-field">
          <label for="schedule-frequency">Repeat</label>
          <select id="schedule-frequency" bind:value={frequency}>
            {#each Object.entries(frequencyLabels) as [value, label]}<option {value}>{label}</option>{/each}
          </select>
        </div>
        {#if frequency === 'hours'}
          <label>Hours Between Runs
            <input type="number" min="1" max="23" required bind:value={intervalHours}>
          </label>
        {/if}
        <label>{frequency === 'once' ? 'Run At' : 'First Run'} {timeZoneId ? `(${timeZoneId})` : ''}
          <input type="datetime-local" required bind:value={runAt}>
        </label>
        <div class="actions">
          <button type="submit" disabled={usesIgdb && (igdbEnabled === false || !target)}>
            {editing ? 'Save Changes' : 'Schedule Task'}
          </button>
          {#if editing}<button type="button" onclick={reset}>Cancel Edit</button>{/if}
        </div>
      </fieldset>
    </form>
    <div>
      <h3>Saved Schedules</h3>
      {#if loadError}
        <p class="error" role="alert">{loadError}</p>
        <button type="button" onclick={() => void reload()}>Retry Schedules</button>
      {:else if loading}
        <p class="muted">Loading schedules…</p>
      {:else if !tasks.length}
        <p class="muted">No tasks scheduled.</p>
      {/if}
      <ul class="schedule-list">
        {#each tasks as task (task.id)}
          <li>
            <div class="section-heading">
              <strong>{taskLabels[task.task.kind]}</strong>
              <span class="muted">
                {task.frequency === 'hours'
                  ? task.intervalHours === 1 ? 'Hourly' : `Every ${task.intervalHours} hours`
                  : frequencyLabels[task.frequency]}
              </span>
            </div>
            {#if task.task.steamIds?.length}
              <p class="muted accounts">{task.task.steamIds.map(id => {
                const account = mappings.find(mapping => mapping.steamId === id)
                return account?.nickname || account?.username || id
              }).join(', ')}</p>
            {/if}
            {#if task.task.appIds?.length}<p class="muted">App IDs {task.task.appIds.join(', ')}</p>{/if}
            {#if task.task.kind === 'prices'}<p class="muted">Batch Size {task.task.batchSize}</p>{/if}
            {#if task.task.kind === 'steam-igdb'}
              <p class="muted">
                {#if task.task.gameId}
                  <a href={steamIgdbReview(task.task.gameId)}>Steam edition {task.task.gameId.slice(-6)}</a>
                {:else}
                  {steamIgdbScopes.all}
                {/if}
              </p>
            {:else if task.task.kind === 'availability'}
              <p class="muted">
                {#if task.task.gameId}
                  <a href={'/games/' + task.task.gameId}>Edition {task.task.gameId.slice(-6)}</a>
                {:else}
                  {availabilityScopes[task.task.missingOnly ? 'missing' : 'all']}
                {/if}
              </p>
            {/if}
            {#if task.nextRunAt}
              <p>{task.enabled ? 'Next run' : 'Paused'} · {displayDate(task.nextRunAt, task.timeZoneId)} ({task.timeZoneId})</p>
            {/if}
            {#if task.lastQueuedAt && task.lastProgress}
              <p>Last run · {displayDate(task.lastQueuedAt, task.timeZoneId)} ({task.timeZoneId}) · {task.lastProgress.phase}</p>
              {#if task.lastProgress.progress < 100}
                <progress aria-label="Last Run Progress" value={task.lastProgress.progress} max="100"></progress>
              {/if}
              <p class="muted">{task.lastProgress.message}</p>
            {/if}
            <div class="actions">
              <button type="button" disabled={busy} onclick={() => void edit(task)}>Edit</button>
              {#if task.nextRunAt}
                <button type="button" disabled={busy} onclick={() => toggle(task)}>{task.enabled ? 'Pause' : 'Resume'}</button>
              {/if}
              <button type="button" disabled={busy} onclick={() => remove(task)}>Delete</button>
            </div>
          </li>
        {/each}
      </ul>
    </div>
  </div>
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if actionError}<p class="error" role="alert">{actionError}</p>{/if}
</section>

<style>
  .schedules { grid-column: 1 / -1; }
  h3 { margin: 0 0 .5rem; }
  .schedule-grid { display: grid; gap: 1.5rem; align-items: start; }
  .schedule-field { display: grid; gap: .35rem; }
  fieldset { border: 0; padding: 0; margin: 0; min-inline-size: 0; }
  .schedule-list { list-style: none; padding: 0; margin: 0; }
  .schedule-list li { padding: .85rem 0; border-bottom: 1px solid var(--line); }
  .schedule-list li:last-child { border-bottom: 0; }
  .schedule-list p { margin: .4rem 0; overflow-wrap: anywhere; }
  .schedule-list .actions { margin-top: .65rem; }
  progress { width: 100%; }
  @media (min-width: 48rem) {
    .schedule-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  }
</style>
