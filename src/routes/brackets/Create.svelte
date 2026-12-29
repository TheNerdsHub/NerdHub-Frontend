<script lang="ts">
  import { goto } from '$app/navigation'
  import { api } from '#lib/services'
  import { roundNames, type Layout, type Bracket } from './types'

  let { layout, template, cancel, saved }: {
    layout: Layout
    template: boolean
    cancel: () => void
    saved: () => void
  } = $props()
  let name = $state('')
  let size = $state<number | undefined>()
  let labels = $state<string[]>([])
  let roster = $state('')
  let discordEnabled = $state(false)
  let deadline = $state('')
  let saving = $state(false)
  let error = $state('')
  const teams = $derived(roster.split(/\r?\n/).map(t => t.trim()).filter(Boolean))
  const count = $derived(size ?? layout.size)
  const rounds = $derived(count === layout.size ? layout.rounds : roundNames(count))
  const byes = $derived(2 ** rounds.length - count)

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    if (saving) return
    if (!template && teams.length !== count) {
      error = `Enter exactly ${count} names, one per line.`
      return
    }
    saving = true
    error = ''
    try {
      const result = await api.post<Bracket>('/api/brackets', {
        pickDeadline: deadline && !template ? new Date(deadline).toISOString() : null,
        name, size: count, teams: template ? [] : teams, discordEnabled: !template && discordEnabled,
        rounds: rounds.map((label, i) => labels[i]?.trim() || label),
      })
      if (template) saved()
      else await goto('/brackets/' + result.id)
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'Could not save the bracket.'
    } finally { saving = false }
  }
</script>

<button id="back-to-brackets" class="return" type="button" disabled={saving} onclick={cancel}>← Back to Brackets</button>
<form class="panel" onsubmit={submit}>
  <div class="section-heading">
    <h2>{template ? 'New Template' : 'New Master Bracket'}</h2>
    <button type="button" disabled={saving} onclick={cancel}>Cancel</button>
  </div>
  <div class="fields">
    <div class="control-stack">
      <label>{template ? 'Template Name' : 'Bracket Name'}
        <input required maxlength="80" bind:value={name} placeholder={template ? 'Weekend doubles' : 'Friday night doubles'} />
      </label>
      <label>Number of Entrants
        <input type="number" min="2" max="128" required value={count}
          oninput={event => {
            const value = event.currentTarget.valueAsNumber
            if (Number.isInteger(value) && value >= 2 && value <= 128) {
              size = value
              labels = []
            }
          }} />
      </label>
      <p class="muted">{count - 1} matches · {rounds.length} rounds{byes ? ' · ' + byes + ' byes' : ''}</p>
      <details open={template}>
        <summary>Round Names</summary>
        <div class="control-stack">
          {#each rounds as label, i}
            <label>Round {i + 1}<input maxlength="40" placeholder={label} bind:value={labels[i]} /></label>
          {/each}
        </div>
      </details>
      {#if !template}
        <label>Pick Deadline (Optional)
          <input type="datetime-local" bind:value={deadline} />
        </label>
        <p class="muted">Use your local time. A deadline locks picks before results can be entered and enables standings. Leave blank for a casual bracket.</p>
        <label><input type="checkbox" bind:checked={discordEnabled}> Enable Discord Commands</label>
        <p class="muted">Members can check status and server managers can record winners with /bracket.</p>
      {/if}
    </div>
    {#if !template}
      <div class="control-stack">
        <label>Teams or Players · {teams.length} of {count}
          <textarea required rows="10" bind:value={roster} placeholder={'Blue\nOrange\nGreen\nRed'}></textarea>
        </label>
        <p class="muted">Paste one name per line in bracket order. {byes ? 'Byes are spread across the first round.' : 'The first two play each other, then the next two, and so on.'} Names lock when you create the bracket.</p>
      </div>
    {/if}
  </div>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <button class="primary" disabled={saving}>{saving ? 'Saving…' : template ? 'Save Template' : 'Create Bracket'}</button>
</form>

<style>
  form { margin-block: 1.4rem; }
  .fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr)); align-items: start; gap: 1.5rem; margin-block: 1.25rem; }
  input:not([type="checkbox"]), textarea { width: 100%; }
  summary { color: var(--accent); }
</style>
