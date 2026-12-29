<script lang="ts">
  import { tick } from 'svelte'
  import { useSession } from '#lib/session.svelte'
  import {
    connections, providerName, providers, validId, type ConnectionStatus, type LinkedAccounts,
    type MemberAction, type PersonalLink, type Provider,
  } from '#lib/connections'

  let { status, accounts, refresh }: {
    status: ConnectionStatus
    accounts?: LinkedAccounts
    refresh: () => void
  } = $props()
  const session = useSession()
  const sessionId = $derived(session.current?.sessionId)
  const isAdmin = $derived(session.user?.isAdmin)
  const steam = $derived(accounts?.steamAccounts ?? (accounts?.steamId ? [accounts] : []))
  let connecting = $state<Provider>()
  let accountId = $state('')
  let input = $state<HTMLInputElement>()
  let dialog: HTMLDialogElement
  let disconnecting = $state<PersonalLink>()
  let busy = $state(false)
  let error = $state('')

  async function connect(provider: Provider, hint: string | null) {
    connecting = provider
    accountId = hint ?? ''
    error = ''
    await tick()
    input?.focus()
  }
  async function disconnect(link: PersonalLink) {
    error = ''
    disconnecting = link
    await tick()
    dialog.showModal()
  }
  async function update(action: MemberAction, provider: Provider, id: string) {
    if (busy || !sessionId) return
    busy = true
    error = ''
    try {
      await connections.change(sessionId, status.revision, action, provider, id)
      if (dialog.open) dialog.close()
      refresh()
    } catch (reason) {
      error = reason instanceof Error ? reason.message : 'Could not update linked accounts.'
    } finally { busy = false }
  }
</script>

<section aria-labelledby="linked-heading" class="panel connections">
  <div class="section-heading">
    <h2 id="linked-heading">Linked Accounts</h2>
    <button type="button" onclick={refresh} disabled={busy}>Refresh Links</button>
  </div>
  {#if isAdmin}
    <p>To link accounts for yourself or others, go to <a href="/admin?section=accounts">Admin → Accounts</a>
      and choose <strong>Link Profiles</strong>. No request is needed.</p>
  {:else if providers.some(provider => !status.links.some(link => link.provider === provider))}
    <p>An administrator can link your existing accounts for you. You don’t need to look up any numbers.
      If you know your account number, you can also request a link below.</p>
  {/if}
  <p class="muted">Links are private. To share usernames with other members, use Edit Profile.</p>
  {#if !sessionId}<p>Sign out and back in before changing accounts.</p>{/if}
  {#if status.claimMismatch}
    <p>Your sign-in suggests different accounts. {isAdmin ? 'Check Admin → Accounts.' : 'Ask an administrator to check your links.'}</p>
  {/if}
  <div class="providers">
    {#each providers as provider (provider)}
      {@const label = providerName(provider)}
      {@const link = status.links.find(item => item.provider === provider)}
      {@const hint = provider === 'steam' ? status.suggestedSteamId : status.suggestedDiscordId}
      {@const last = status.lastActions[provider]}
      <section>
        <h3>{label}</h3>
        {#if link?.verifiedAt}
          {#if link.needsReview}
            <p>{link.accountId} · The linked accounts changed.
              {isAdmin ? 'Choose Link Profiles in Admin → Accounts to check the group.' : 'Ask an administrator to check this account.'}</p>
          {:else if provider === 'steam'}
            {#each steam as account (account.steamId)}
              <p>{account.steamId === accounts?.steamId ? 'Primary' : 'Alt'} ·
                <a href={'https://steamcommunity.com/profiles/' + account.steamId}
                  target="_blank" rel="noopener noreferrer">{account.username}</a>
                <small>{account.steamId}</small>
              </p>
            {/each}
          {:else}
            <p>Linked · <a href={'https://discord.com/users/' + link.accountId}
              target="_blank" rel="noopener noreferrer">{link.accountId}</a></p>
            <p><a href="/wishlists?view=alerts">Manage Discord DMs for price alerts</a></p>
          {/if}
          <button type="button" onclick={() => disconnect(link)} disabled={busy || !sessionId}>Disconnect {label}</button>
        {:else if link}
          <p role="status">Awaiting approval · {link.accountId}</p>
          {#if isAdmin}
            <p>Choose <strong>Review Profile Links</strong> in Admin → Accounts to approve your own request.</p>
          {:else}
            <p>Your administrator can review the request now. Choose <strong>Refresh Links</strong> to check its status.</p>
          {/if}
          <button type="button" onclick={() => update('cancel', provider, link.accountId)}
            disabled={busy || !sessionId}>Cancel {label} Request</button>
        {:else if connecting === provider}
          <form class="control-stack" onsubmit={event => {
            event.preventDefault()
            if (validId(provider, accountId.trim())) void update('request', provider, accountId.trim())
          }}>
            <label>{label} ID
              <input required inputmode="numeric" autocomplete="off" maxlength={provider === 'steam' ? 17 : 20}
                bind:this={input} bind:value={accountId} disabled={busy}
                placeholder={provider === 'steam' ? '17-digit Steam ID' : 'Numeric user ID'}>
            </label>
            {#if hint}<small>Suggested by your sign-in. Check the number before sending.</small>{/if}
            {#if accountId && !validId(provider, accountId.trim())}
              <small class="error">Enter {provider === 'steam' ? 'a 17-digit Steam ID' : 'a numeric Discord user ID'}.</small>
            {/if}
            <div class="actions">
              <button type="submit" class="primary" disabled={busy || !sessionId || !validId(provider, accountId.trim())}>Request {label} Link</button>
              <button type="button" onclick={() => connecting = undefined} disabled={busy}>Cancel</button>
            </div>
          </form>
        {:else}
          {#if last === 'reject' || last === 'revoke'}
            <p>Your {label} {last === 'reject' ? 'request was declined' : 'link was revoked'}.
              {isAdmin ? 'Check Admin → Accounts.' : 'Contact an administrator for help.'}</p>
          {:else}
            <p>{provider === 'steam' ? 'Use your Steam account when adding games you own.' : 'Get private price alerts on Discord.'}</p>
          {/if}
          <button type="button" onclick={() => connect(provider, hint)} disabled={busy || !sessionId}>Connect {label}</button>
        {/if}
      </section>
    {/each}
  </div>
  {#if error && !disconnecting}<p role="alert" class="error">{error}</p>{/if}
</section>

<dialog bind:this={dialog} aria-labelledby="unlink-title" oncancel={event => { if (busy) event.preventDefault() }}
  onclose={() => { disconnecting = undefined; error = '' }}>
  {#if disconnecting}
    {@const link = disconnecting}
    <h2 id="unlink-title">Disconnect {providerName(link.provider)}?</h2>
    <p>This removes the private profile link for {link.accountId}. An administrator can link it again later.</p>
    {#if link.provider === 'discord'}
      <p>Discord price alerts will stop. Your targets and alerts on NerdHub stay in place.
        If you reconnect, you’ll need to opt in to DMs again.</p>
    {/if}
    <p>Your library, Steam alts, Game Night, Discord matching, quote bylines, roles and shared handles stay unchanged.</p>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <div class="actions">
      <button type="button" disabled={busy} onclick={() => dialog.close()}>Cancel</button>
      <button type="button" disabled={busy} onclick={() => update('disconnect', link.provider, link.accountId)}>Confirm Disconnect</button>
    </div>
  {/if}
</dialog>

<style>
  .connections { margin-block: 1rem; }
  .providers { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(18rem, 100%), 1fr)); gap: 1rem; }
  .providers section { min-width: 0; overflow-wrap: anywhere; }
  h3 { margin-bottom: .6rem; }
  small { display: block; }
  dialog { width: min(34rem, 94vw); overflow-wrap: anywhere; }
</style>
