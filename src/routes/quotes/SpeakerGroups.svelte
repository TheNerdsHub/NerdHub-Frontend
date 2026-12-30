<script lang="ts">
  import { tick } from 'svelte'
  import { quoteService, type SpeakerGroup, type SpeakerList } from '#lib/quote-service'
  import ConfirmDialog from '#lib/ui/ConfirmDialog.svelte'

  let { disabled, onChange }: { disabled: boolean; onChange: () => void } = $props()
  const uid = $props.id()
  let dialog: HTMLDialogElement
  let confirm: ConfirmDialog
  let createButton = $state<HTMLButtonElement>()
  let nameInput = $state<HTMLInputElement>()
  let list = $state.raw<SpeakerList>()
  let busy = $state(false)
  let notice = $state('')
  let error = $state('')
  let editing = $state(false)
  let groupId = $state<string>()
  let name = $state('')
  let search = $state('')
  let members = $state<string[]>([])

  // Keep a member removable even when their last quote was deleted or reassigned.
  const choices = $derived.by(() => {
    const speakers = new Map<string, { name: string; count: number; group?: SpeakerGroup }>()
    for (const speaker of list?.speakers ?? []) speakers.set(speaker.name.toLowerCase(), { ...speaker })
    for (const group of list?.groups ?? []) {
      for (const member of group.members) {
        const key = member.toLowerCase()
        const speaker = speakers.get(key) ?? { name: member, count: 0 }
        speakers.set(key, { ...speaker, group })
      }
    }
    // Keep existing members together when opening a group, without moving
    // the focused checkbox as the selection changes.
    const all = [...speakers.values()]
    return groupId ? all.sort((a, b) => Number(b.group?.id === groupId) - Number(a.group?.id === groupId)) : all
  })
  const term = $derived(search.trim().toLowerCase())
  const matches = $derived(choices.filter(speaker => speaker.name.toLowerCase().includes(term)))
  const duplicate = $derived(list?.groups.some(group =>
    group.id !== groupId && group.name.toLowerCase() === name.trim().toLowerCase()))

  async function reload() {
    busy = true
    error = ''
    editing = false
    list = undefined
    try {
      list = await quoteService.speakers()
      await tick()
      createButton?.focus()
    } catch {
      error = 'Could not load speaker groups.'
    } finally {
      busy = false
    }
  }

  async function edit(group?: SpeakerGroup) {
    error = notice = search = ''
    groupId = group?.id
    name = group?.name ?? ''
    members = group ? choices.filter(speaker => speaker.group?.id === group.id).map(speaker => speaker.name) : []
    editing = true
    await tick()
    nameInput?.focus()
  }

  async function cancel() {
    editing = false
    error = ''
    await tick()
    createButton?.focus()
  }

  async function change(remove?: SpeakerGroup) {
    if (!list || busy || (!remove && (!name.trim() || duplicate))) return
    if (remove && !await confirm.ask('Delete “' + remove.name + '”?',
      'Members will appear under their own names again. All quotes and speaker credits will stay intact.')) return
    busy = true
    error = notice = ''
    try {
      if (remove) await quoteService.deleteGroup(remove.id, list.revision)
      else await quoteService.saveGroup(groupId, name.trim(), members, list.revision)
      notice = remove ? 'Deleted ' + remove.name + '.' : 'Saved ' + name.trim() + '.'
      onChange()
      await reload()
    } catch (reason) {
      error = reason instanceof Error ? reason.message : 'Could not update this group.'
      dialog.scrollTop = 0
    } finally {
      busy = false
    }
  }
</script>

<ConfirmDialog bind:this={confirm} />
<button type="button" aria-haspopup="dialog" disabled={disabled || busy} onclick={() => {
  notice = ''
  dialog.showModal()
  void reload()
}}>Manage Speaker Groups</button>

<dialog bind:this={dialog} aria-labelledby={uid} oncancel={event => {
  if (busy || editing) event.preventDefault()
  if (!busy && editing) void cancel()
}}>
  <div class="section-heading">
    <h2 id={uid}>{editing ? groupId ? 'Edit Speaker Group' : 'Create Speaker Group' : 'Manage Speaker Groups'}</h2>
    {#if !editing}<button type="button" disabled={busy} onclick={() => dialog.close()}>Close</button>{/if}
  </div>
  {#if error}<p role="alert" class="error">{error} <button disabled={busy} onclick={reload}>Reload</button></p>{/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if !list}
    {#if busy}<p role="status">Loading speakers…</p>{/if}
  {:else if !editing}
    <p>Group By → Person shows one section for these speakers. Each quote keeps its speaker names.</p>
    <p class="muted">Groups apply to active, archived and future quotes. Counts include the archive.</p>
    <button class="primary" type="button" bind:this={createButton} onclick={() => edit()}>Create Group</button>
    {#each list.groups as group (group.id)}
      <div class="section-heading row">
        <div>
          <strong>{group.name}</strong>
          <small class="muted">{group.members.length} {group.members.length === 1 ? 'speaker' : 'speakers'} ·
            {group.count} {group.count === 1 ? 'quote' : 'quotes'}</small>
        </div>
        <div class="actions">
          <button type="button" aria-label={'Edit ' + group.name} disabled={busy} onclick={() => edit(group)}>Edit</button>
          <button type="button" class="danger" aria-label={'Delete ' + group.name} disabled={busy}
            onclick={() => change(group)}>Delete</button>
        </div>
      </div>
    {:else}
      <p class="muted empty">No speaker groups yet.</p>
    {/each}
  {:else}
    <form onsubmit={event => { event.preventDefault(); void change() }}>
      <label>Group Name
        <input bind:this={nameInput} bind:value={name} required maxlength="80" disabled={busy} placeholder="Professors">
      </label>
      {#if duplicate}<span role="alert" class="error">A group already uses this name.</span>{/if}
      <label>Search Speakers
        <input type="search" bind:value={search} disabled={busy} placeholder="Find a speaker"
          onkeydown={event => { if (event.key === 'Enter') event.preventDefault() }}>
      </label>
      <small class="muted">Each speaker can belong to one group. To move someone, remove them from their current group first.</small>
      <div class="speakers" role="group" aria-label="Speakers">
        {#each matches as speaker (speaker.name)}
          {@const other = speaker.group && speaker.group.id !== groupId ? speaker.group : undefined}
          <label class:unavailable={other}>
            <input type="checkbox" checked={members.includes(speaker.name)} disabled={busy || !!other}
              onchange={event => members = event.currentTarget.checked
                ? [...members, speaker.name] : members.filter(member => member !== speaker.name)}>
            <span>{speaker.name} {#if other}<small>{other.name}</small>{/if}</span>
            <small class="muted">{speaker.count} {speaker.count === 1 ? 'quote' : 'quotes'}</small>
          </label>
        {:else}
          <p class="muted">No matching speakers.</p>
        {/each}
      </div>
      <div class="section-heading">
        <span role="status">{members.length} selected</span>
        <div class="actions">
          <button type="button" disabled={busy} onclick={cancel}>Cancel</button>
          <button type="submit" class="primary" disabled={busy || !name.trim() || duplicate}>Save Group</button>
        </div>
      </div>
    </form>
  {/if}
</dialog>

<style>
  dialog { width: min(38rem, 95vw); max-height: 90dvh; overflow-wrap: anywhere; padding: 1.25rem; }
  dialog > .section-heading:first-child { margin-bottom: .8rem; }
  .row, .empty { border-top: 1px solid var(--line); margin-top: 1rem; padding-top: .85rem; }
  .row > div:first-child { flex: 1 1 10rem; }
  small { display: block; }
  form, form > label { display: grid; grid-template-columns: minmax(0, 1fr); gap: .4rem; }
  form { gap: .8rem; }
  .speakers { border: 1px solid var(--line); border-radius: .55rem; max-height: 36dvh; overflow: auto; }
  .speakers label { display: flex; align-items: center; gap: .6rem; padding: .5rem; min-height: 2.75rem; cursor: pointer; }
  .speakers span { flex: 1; }
  .speakers label:has(:checked) { background: var(--hover); }
  .speakers label:focus-within { outline: 2px solid var(--accent); outline-offset: -2px; }
  .speakers .unavailable { color: var(--muted); cursor: default; }
  .speakers p { margin: .7rem; }
  @media (max-width: 480px) { dialog { padding: .85rem; } }
</style>
