<script lang="ts">
  import { onDestroy, tick } from 'svelte'
  import { useSession } from '#lib/session.svelte'
  import { connections, providerName, type ReviewAction, type ReviewLink, type ReviewMember } from '#lib/connections'

  const session = useSession()
  let dialog: HTMLDialogElement
  let members = $state<ReviewMember[]>()
  let selected = $state<{ member: ReviewMember; link: ReviewLink; action: ReviewAction }>()
  let codeInput = $state<HTMLInputElement>()
  let confirmInput = $state<HTMLInputElement>()
  let code = $state('')
  let confirmed = $state(false)
  let busy = $state(false)
  let error = $state('')
  let notice = $state('')
  let request: AbortController | undefined

  function reset() {
    selected = undefined
    code = error = ''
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
    ;(action === 'approve' ? codeInput : confirmInput)?.focus()
  }
  async function decide(event: SubmitEvent) {
    event.preventDefault()
    const sessionId = session.current?.sessionId
    if (!selected || !confirmed || !sessionId || busy) return
    const { member, link, action } = selected
    busy = true
    error = ''
    try {
      await connections.review(sessionId, member, link, action, code)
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
    {#if link.claimMismatch}<p>Sign-in claims conflict. Resolve this discrepancy with the member first.</p>{/if}
    {#if link.group.length}<p>Mapped accounts for {link.username} · {link.group.join(' · ')}</p>{/if}
    <form class="control-stack" onsubmit={decide}>
      {#if action === 'approve'}
        <p>Check the member’s login and verify the exact sender ID in {providerName(link.provider)}.
          Use only a code sent from that account. Check every linked account, including Steam alts.</p>
        <label>Verification Code
          <input required autocomplete="off" maxlength="12" bind:this={codeInput} bind:value={code} disabled={busy}>
        </label>
      {:else if action === 'revoke'}
        <p>Revoking this link removes it from the member’s profile. It preserves libraries, alts,
          roles, Discord matching and audit history. Reconnecting requires a fresh review.</p>
        {#if link.provider === 'discord'}
          <p>Discord price alerts will stop. The member keeps their targets and alerts on NerdHub.</p>
        {/if}
      {:else}
        <p>Rejecting this request invalidates its verification code. The member can start again.</p>
      {/if}
      <label>
        <input type="checkbox" required bind:this={confirmInput} bind:checked={confirmed} disabled={busy}>
        {action === 'approve' ? 'I verified the sender, member and mapped accounts.' : 'I reviewed the impact of this decision.'}
      </label>
      <div class="actions">
        <button type="button" onclick={reset} disabled={busy}>Back</button>
        <button type="submit" class="primary"
          disabled={busy || !confirmed || !session.current?.sessionId || (action === 'approve' && !code.trim())}>
          {action === 'approve' ? 'Approve Link' : action === 'reject' ? 'Reject Request' : 'Revoke Link'}
        </button>
      </div>
    </form>
  {:else if members}
    <p class="muted">Pending requests appear first. If an ID is missing, check Linked Accounts before approving.</p>
    {#if notice}<p role="status">{notice}</p>{/if}
    {#each members as member (member.memberId)}
      <section aria-label={member.login}>
        <h3>{member.login} <small class="muted">· {member.memberId.slice(0, 12)}</small></h3>
        {#each member.links as link (link.provider)}
          {@const label = providerName(link.provider)}
          <p><strong>{label} {link.accountId}</strong> · {link.verifiedAt ? 'Verified' : 'Pending'} ·
            {new Date(link.verifiedAt || link.requestedAt).toLocaleString()}</p>
          {#if link.claimMismatch}<p>Sign-in claims conflict. Check with the member.</p>{/if}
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
