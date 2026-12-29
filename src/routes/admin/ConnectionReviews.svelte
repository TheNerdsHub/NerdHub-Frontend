<script lang="ts">
  import { onDestroy, tick } from 'svelte'
  import { useSession } from '#lib/session.svelte'
  import { connections, providerName, type ReviewAction, type ReviewLink, type ReviewMember } from '#lib/connections'

  let { onchanged }: { onchanged: () => Promise<void> } = $props()
  const session = useSession()
  let dialog: HTMLDialogElement
  let members = $state<ReviewMember[]>()
  let selected = $state<{ member: ReviewMember; link: ReviewLink; action: ReviewAction }>()
  let confirmInput = $state<HTMLInputElement>()
  let confirmed = $state(false)
  let busy = $state(false)
  let error = $state('')
  let notice = $state('')
  let request: AbortController | undefined

  function reset() {
    selected = undefined
    error = ''
    confirmed = false
  }
  function clear() {
    request?.abort()
    members = undefined
    notice = ''
    reset()
  }
  onDestroy(clear)

  async function load(message = '') {
    clear()
    const controller = request = new AbortController()
    try {
      const data = await connections.reviews(controller.signal)
      if (!controller.signal.aborted) {
        members = data
        notice = message
      }
    } catch (reason) {
      if (!controller.signal.aborted) error = reason instanceof Error ? reason.message : 'Could not load account links.'
    }
  }
  async function choose(member: ReviewMember, link: ReviewLink, action: ReviewAction) {
    reset()
    notice = ''
    selected = { member, link, action }
    await tick()
    confirmInput?.focus()
  }
  async function decide(event: SubmitEvent) {
    event.preventDefault()
    const sessionId = session.current?.sessionId
    if (!selected || !confirmed || !sessionId || busy) return
    const { member, link, action } = selected
    busy = true
    error = ''
    try {
      await connections.review(sessionId, member, link, action)
      if (action !== 'reject') void onchanged()
      const outcome = { approve: 'approved', reject: 'declined', revoke: 'revoked' }[action]
      await load(providerName(link.provider) + ' link ' + outcome + ' for ' + member.login + '.')
    } catch (reason) {
      error = reason instanceof Error ? reason.message : 'Could not update this link.'
    } finally { busy = false }
  }
</script>

{#if session.user?.isAdmin}
  <button type="button" onclick={() => { dialog.showModal(); void load() }}>Review Profile Links</button>
{/if}
<dialog bind:this={dialog} aria-labelledby="review-title" onclose={clear}
  oncancel={event => { if (busy) event.preventDefault() }}>
  <div class="section-heading">
    <h2 id="review-title">Review Profile Links</h2>
    <div class="actions">
      <button type="button" onclick={() => load()} disabled={busy}>Refresh</button>
      <button type="button" onclick={() => dialog.close()} disabled={busy}>Close</button>
    </div>
  </div>
  {#if !session.current?.sessionId}<p>Sign out and back in to review links.</p>{/if}
  {#if selected}
    {@const { member, link, action } = selected}
    <h3>{member.login} · {providerName(link.provider)} {link.accountId}</h3>
    {#if link.claimMismatch}<p>This account differs from the sign-in details. Check the account number before approving.</p>{/if}
    {#if link.group.length}<p>Mapped accounts for {link.username} · {link.group.join(' · ')}</p>{/if}
    <form class="control-stack" onsubmit={decide}>
      {#if action === 'approve'}
        <p>Approving links this {providerName(link.provider)} account to <strong>{member.login}</strong>.
          All accounts in the group above will be reserved for this member.</p>
      {:else if action === 'revoke'}
        <p>Revoking this link removes it from the member’s profile. It preserves libraries, alts,
          roles, Discord matching and audit history. An administrator can link the account again later.</p>
        {#if link.provider === 'discord'}
          <p>Discord price alerts will stop. The member keeps their targets and alerts on NerdHub.</p>
        {/if}
      {:else}
        <p>This closes the request. The member can request a link again.</p>
      {/if}
      <label>
        <input type="checkbox" required bind:this={confirmInput} bind:checked={confirmed} disabled={busy}>
        {action === 'approve' ? 'I checked the member and linked accounts.' : 'I reviewed the impact of this decision.'}
      </label>
      <div class="actions">
        <button type="button" onclick={reset} disabled={busy}>Back</button>
        <button type="submit" class="primary" disabled={busy || !confirmed || !session.current?.sessionId}>
          {action === 'approve' ? 'Approve Link' : action === 'reject' ? 'Reject Request' : 'Revoke Link'}
        </button>
      </div>
    </form>
  {:else if members}
    <p class="muted">Pending requests appear first. You can approve your own requests here.
      To connect an account without a request, use Link Profiles in Accounts.</p>
    {#if notice}<p role="status">{notice}</p>{/if}
    {#each members as member (member.memberId)}
      <section aria-label={member.login}>
        <h3>{member.login} <small class="muted">· {member.memberId.slice(0, 12)}</small></h3>
        {#each member.links as link (link.provider)}
          {@const label = providerName(link.provider)}
          <p><strong>{label} {link.accountId}</strong> · {link.verifiedAt ? 'Linked' : 'Pending'} ·
            {new Date(link.verifiedAt || link.requestedAt).toLocaleString()}</p>
          {#if link.claimMismatch}<p>This account differs from the sign-in details.</p>{/if}
          {#if link.blocked}<p>{link.blocked}</p>{/if}
          <div class="actions">
            {#if link.verifiedAt}
              <button type="button" onclick={() => choose(member, link, 'revoke')}>Revoke {label}</button>
            {:else}
              <button type="button" onclick={() => choose(member, link, 'approve')} disabled={!!link.blocked}>Review {label}</button>
              <button type="button" onclick={() => choose(member, link, 'reject')}>Reject {label}</button>
            {/if}
          </div>
        {/each}
        <details>
          <summary>Recent History</summary>
          <ol>
            {#each member.history as item}
              <li>{new Date(item.at).toLocaleString()} · {item.actorLogin} ({item.actorId.slice(0, 12)}) ·
                {item.action} · {providerName(item.provider)} {item.accountId}
                {#if item.group?.length}<small class="muted">{item.group.join(' · ')}</small>{/if}
              </li>
            {/each}
          </ol>
        </details>
      </section>
    {:else}
      <p>No profile link requests yet.</p>
    {/each}
  {:else if !error}
    <p role="status">Loading profile links…</p>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</dialog>

<style>
  dialog { width: min(42rem, 94vw); overflow-wrap: anywhere; }
  section { padding-block: 1rem; border-top: 1px solid var(--line); }
  details { margin-top: .75rem; }
  li { margin-bottom: .6rem; }
  li small { display: block; }
</style>
