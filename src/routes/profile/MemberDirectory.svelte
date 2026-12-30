<script lang="ts">
  import { onDestroy } from 'svelte'
  import type { PlatformEntry } from '#lib/platforms'
  import { copyHandle, linkError, profiles, type MemberSearch } from '#lib/profile'
  import ProfileIcon from './ProfileIcon.svelte'

  let { fields }: { fields: PlatformEntry[] } = $props()
  let dialog: HTMLDialogElement
  let input: HTMLInputElement
  let name = $state('')
  let query = $state('')
  let page = $state(1)
  let results = $state<MemberSearch>()
  let error = $state('')
  let copied = $state('')
  let request: AbortController | undefined

  function clear() {
    request?.abort()
    results = undefined
    error = copied = ''
  }
  onDestroy(clear)

  async function find(search: string, number = 1) {
    clear()
    const controller = request = new AbortController()
    page = number
    query = search.trim()
    try {
      const data = await profiles.members(query, page, controller.signal)
      if (!controller.signal.aborted) results = data
    } catch (reason) {
      if (!controller.signal.aborted)
        error = reason instanceof Error ? reason.message : 'Could not search members.'
    }
  }
</script>

<button type="button" onclick={() => { dialog.showModal(); input.focus(); void find('') }}>Find Members</button>
<dialog bind:this={dialog} aria-labelledby="directory-title" onclose={() => { clear(); name = '' }}>
  <div class="section-heading">
    <h2 id="directory-title">Find Members</h2>
    <button type="button" onclick={() => dialog.close()}>Close</button>
  </div>
  <p class="muted">These handles and links are shared by members. They may be unverified.</p>
  <form class="actions" onsubmit={event => { event.preventDefault(); void find(name) }}>
    <input type="search" aria-label="Search by display name" placeholder="Search by display name"
      maxlength="80" bind:this={input} bind:value={name}>
    <button class="primary" type="submit">Search</button>
  </form>
  {#if error}
    <p class="error" role="alert">{error}</p>
  {:else if results}
    <p role="status">{copied || (results.members.length ? 'Select a name to see a member’s profile.' : 'No shared profiles found.')}</p>
    {#each results.members as member}
      <details>
        <summary>{member.displayName}</summary>
        {#each fields as field (field.id)}
          {@const handle = member.platforms[field.id]}
          {@const label = field.profileLabel || field.name}
          {#if handle}
            <div class="actions">
              <strong><ProfileIcon id={field.id} icon={field.icon} /> {label}</strong>
              {#if handle.username}
                <span>{handle.username}</span>
                <button type="button" aria-label={'Copy ' + label + ' Handle'}
                  onclick={async () => copied = await copyHandle(handle.username!, label)}>Copy Handle</button>
              {/if}
              {#if handle.url && !linkError(handle.url)}
                <a href={handle.url} target="_blank" rel="noopener noreferrer">Open {label} Profile ↗</a>
              {/if}
            </div>
          {/if}
        {/each}
      </details>
    {/each}
    {#if page > 1 || results.hasMore}
      <div class="actions">
        <button type="button" disabled={page === 1} onclick={() => find(query, page - 1)}>Previous</button>
        Page {page}
        <button type="button" disabled={!results.hasMore} onclick={() => find(query, page + 1)}>Next</button>
      </div>
    {/if}
  {:else}
    <p role="status">Searching…</p>
  {/if}
</dialog>

<style>
  dialog { width: min(36rem, 94vw); overflow-wrap: anywhere; }
  input { flex: 1 1 12rem; min-width: 0; }
  details { border-top: 1px solid var(--line); padding-block: .8rem; }
  summary { font-weight: 650; }
  .actions { margin-top: .6rem; }
  span { user-select: all; }
</style>
