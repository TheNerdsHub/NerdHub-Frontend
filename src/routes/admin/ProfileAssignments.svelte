<script lang="ts">
  import { onDestroy, tick } from 'svelte'
  import { useSession } from '#lib/session.svelte'
  import { providerName, type Provider } from '#lib/connections'
  import type { AccountMapping } from '#lib/game-service'
  import {
    accountLabel, accountOption, assignmentLimit, createProfileLabeler, linkChoices, mappingForRow, matchesAccount,
    profileAssignments, reconfirmsDiscord, suggestedAssignments, type Assignment, type ProfileDirectory, type ProfileMapping,
    type SignInProfile,
  } from '#lib/profile-assignments'

  let { onchanged }: { onchanged: () => Promise<void> } = $props()
  const session = useSession()
  let dialog: HTMLDialogElement
  let heading: HTMLHeadingElement
  let directory = $state.raw<ProfileDirectory>()
  let account = $state.raw<ProfileMapping>()
  let member = $state.raw<SignInProfile>()
  let selected = $state<Provider[]>([])
  let accountSearch = $state('')
  let profileSearch = $state('')
  let pairs = $state.raw<Assignment[]>([])
  let reviewing = $state(false)
  let busy = $state(false)
  let error = $state('')
  let notice = $state('')
  let request: AbortController | undefined

  const usedAccounts = $derived(new Set(pairs.map(pair => pair.mapping.group[0])))
  const usedProfiles = $derived(new Set(pairs.map(pair => pair.member.memberId)))
  const accounts = $derived(directory?.mappings.filter(item =>
    !usedAccounts.has(item.group[0]) && matchesAccount(item, accountSearch)) ?? [])
  const profileLabel = $derived(createProfileLabeler(directory?.members ?? []))
  const profiles = $derived(directory?.members.filter(item =>
    !usedProfiles.has(item.memberId) && profileLabel(item).toLowerCase().includes(profileSearch.trim().toLowerCase())) ?? [])
  const suggestions = $derived(directory ? suggestedAssignments(directory) : [])
  const choices = $derived(account && member ? linkChoices(account, member, directory?.mappings) : undefined)
  const ready = $derived(account && member && choices && !choices.blocked && selected.length &&
    choices.required.every(provider => selected.includes(provider)) &&
    !usedAccounts.has(account.group[0]) && !usedProfiles.has(member.memberId) && pairs.length < assignmentLimit)

  function chooseMember(item?: SignInProfile) {
    member = item
    selected = choices?.available ?? []
  }
  function chooseAccount(item?: ProfileMapping) {
    account = item
    profileSearch = ''
    const preferred = item?.ownerId ?? item?.suggestedMemberId
    chooseMember(preferred && !usedProfiles.has(preferred)
      ? directory?.members.find(person => person.memberId === preferred) : undefined)
  }
  function clear() {
    request?.abort()
    directory = undefined
    accountSearch = error = notice = ''
    pairs = []
    reviewing = false
    chooseAccount()
  }
  onDestroy(clear)

  async function load(row?: AccountMapping, message = '') {
    clear()
    notice = message
    const controller = request = new AbortController()
    try {
      const data = await profileAssignments.directory(controller.signal)
      if (controller.signal.aborted) return
      directory = data
      if (row) {
        chooseAccount(mappingForRow(data.mappings, row))
        if (!account) notice = 'This account is no longer available. Check the account details and refresh.'
      }
    } catch (reason) {
      if (!controller.signal.aborted) error = reason instanceof Error ? reason.message : 'Could not load profiles.'
    }
  }
  export function open(row?: AccountMapping) {
    dialog.showModal()
    void load(row)
  }
  async function showReview(value: boolean) {
    reviewing = value
    await tick()
    dialog.scrollTop = 0
    heading.focus({ preventScroll: true })
  }
  function stage(review: boolean) {
    if (ready && account && member) {
      pairs = [...pairs, { member, mapping: account, providers: [...selected] }]
      accountSearch = ''
      chooseAccount()
    }
    void showReview(review)
  }
  function remove(pair: Assignment) {
    pairs = pairs.filter(item => item !== pair)
    if (!pairs.length) void showReview(false)
  }
  function edit(pair: Assignment) {
    pairs = pairs.filter(item => item !== pair)
    accountSearch = ''
    chooseAccount(pair.mapping)
    chooseMember(pair.member)
    selected = [...pair.providers]
    void showReview(false)
  }

  async function save() {
    const sessionId = session.current?.sessionId
    if (!sessionId || !directory || !reviewing || !pairs.length || busy || error) return
    busy = true
    const signal = request?.signal
    try {
      const result = await profileAssignments.save(sessionId, directory.source, pairs)
      if (signal?.aborted) return
      void onchanged()
      const count = result.assigned.length
      const failed = pairs.filter(item => result.conflicts.includes(item.member.memberId))
      const summary = `Linked ${count} ${count === 1 ? 'profile' : 'profiles'}.`
      const warning = failed.length ? ' Could not link ' +
        failed.map(item => profileLabel(item.member, true)).join(', ') + '. Check their updated accounts before trying again.' : ''
      await load(undefined, summary + warning)
      if (dialog?.open) await showReview(false)
    } catch (reason) {
      if (!signal?.aborted) {
        error = (reason instanceof Error ? reason.message : 'Could not confirm these links.') +
          ' Refresh to check the latest accounts before trying again.'
      }
    } finally { busy = false }
  }
</script>

{#snippet identifiers(mapping: ProfileMapping)}
  <div class="identifiers muted">
    {#each mapping.steamAccounts as steam, index (steam.steamId)}
      <div>{index ? 'Steam alt' : 'Steam'} · {accountLabel(steam)} · {steam.steamId}</div>
    {/each}
    {#each mapping.group as key}
      {#if key.startsWith('discord:')}<div>Discord · {key.slice(8)}</div>{/if}
    {/each}
  </div>
{/snippet}

{#snippet discordNotice(person: SignInProfile, providers: Provider[])}
  {#if reconfirmsDiscord(person, providers)}
    <small>To resume Discord alerts, this member must turn on <strong>Send Discord DMs</strong> again in Price Alerts.</small>
  {/if}
{/snippet}

<dialog bind:this={dialog} aria-labelledby="assign-title" onclose={clear}
  oncancel={event => { if (busy) event.preventDefault() }}>
  <div class="control-stack">
    <div class="section-heading">
      <h2 id="assign-title" bind:this={heading} tabindex="-1">Link Profiles</h2>
      <div class="actions">
        <button onclick={() => load()} disabled={busy}>Refresh</button>
        <button onclick={() => dialog.close()} disabled={busy}>Close</button>
      </div>
    </div>
    {#if notice}<p role="status">{notice}</p>{/if}
    {#if !session.current?.sessionId}
      <p>Sign out and back in to link profiles.</p>
    {:else if directory}
      {#if directory.warning}<p role="alert">{directory.warning}</p>{/if}
      {#if reviewing}
        <h3>Review Links ({pairs.length})</h3>
        <p>Check each person and their account numbers. Each account group, including Steam alts,
          will be reserved for one profile. Members choose whether to receive Discord price alerts.</p>
      {:else if !directory.mappings.length}
        <p>Use Add Linked Account to enter a Steam or Discord account first.</p>
      {:else if !directory.members.length}
        <p>No sign-in profiles found. Check your member group and refresh.</p>
      {:else}
        <p class="muted">
          {#if directory.source === 'authentik'}
            Authentik group and your own profile
          {:else}
            People who have signed in to NerdHub
          {/if}
          · {directory.members.length} {directory.members.length === 1 ? 'profile' : 'profiles'}
        </p>
        {#if directory.source === 'signins' || directory.warning}
          <small>
            {#if directory.source === 'signins'}Missing someone? Ask them to sign in once or{/if}
            <a href="https://github.com/TheNerdsHub/NerdHub-Docker/wiki/Link-member-accounts"
              target="_blank" rel="noopener noreferrer">{directory.source === 'signins'
                ? 'set up the Authentik member list' : 'Check the Authentik member list settings'}</a>.
          </small>
        {/if}
        {#if suggestions.length && !pairs.length && !account}
          <div class="section-heading suggestions">
            <span>Some names match. Check them before linking.</span>
            <button onclick={() => { pairs = suggestions; void showReview(true) }}>
              Review Suggestions ({suggestions.length})
            </button>
          </div>
        {/if}
        {#if pairs.length < assignmentLimit}
          <div class="pickers">
            <div class="control-stack">
              <input type="search" aria-label="Find an Account" autocomplete="off" placeholder="Find an account or ID"
                bind:value={accountSearch} oninput={() => chooseAccount()}>
              <label>Existing Account
                <select bind:value={() => account?.group[0] ?? '', key => chooseAccount(accounts.find(item => item.group[0] === key))}>
                  <option value="">{accounts.length ? 'Choose an account' : 'No matching accounts'}</option>
                  {#each accounts as item (item.group[0])}
                    <option value={item.group[0]}>{accountOption(item)}</option>
                  {/each}
                </select>
              </label>
            </div>
            <div class="control-stack">
              <input type="search" aria-label="Find a Profile" autocomplete="off" placeholder="Find a profile by name"
                disabled={!account || !!account.ownerId} bind:value={profileSearch} oninput={() => chooseMember()}>
              <label>Sign-in Profile
                <select disabled={!account || !!account.ownerId}
                  bind:value={() => member?.memberId ?? '', id => chooseMember(profiles.find(item => item.memberId === id))}>
                  <option value="">{profiles.length ? 'Choose a profile' : 'No matching profiles'}</option>
                  {#each profiles as person (person.memberId)}
                    <option value={person.memberId}>{profileLabel(person)}</option>
                  {/each}
                </select>
              </label>
            </div>
          </div>
          {#if account}
            {@render identifiers(account)}
            {#if account.ownerId}
              <p>Reserved for <strong>{member ? profileLabel(member, true) : account.ownerLogin || 'another member'}</strong>.
                {#if !member}Check Review Profile Links to manage this account.{/if}</p>
            {:else if member && account.suggestedMemberId === member.memberId}
              <p class="badge">Suggested by name · check that this is the right person.</p>
            {/if}
            {#if choices?.blocked}
              <p>{choices.blocked}</p>
            {:else if choices && member}
              <fieldset>
                <legend>Link to {profileLabel(member)}</legend>
                <div class="actions">
                  {#each choices.available as provider}
                    <label>
                      <input type="checkbox" value={provider} bind:group={selected} disabled={choices.required.includes(provider)}>
                      {providerName(provider)}
                    </label>
                  {/each}
                </div>
                {#if choices.required.length}<small>The account group changed. Reconfirm the affected links together.</small>{/if}
                {@render discordNotice(member, selected)}
                {#if account.linked.length}<small>Already linked · {account.linked.map(providerName).join(', ')}</small>{/if}
              </fieldset>
            {/if}
          {/if}
        {/if}
        <div class="actions">
          <button class="primary" disabled={!ready && (!pairs.length || !!account)} onclick={() => stage(true)}>Review Links</button>
          {#if pairs.length + 1 < assignmentLimit}
            <button disabled={!ready} onclick={() => stage(false)}>Add Another</button>
          {/if}
          {#if account}<button onclick={() => { accountSearch = ''; chooseAccount() }}>Clear</button>{/if}
        </div>
        {#if pairs.length}<h3>Ready for review ({pairs.length})</h3>{/if}
      {/if}
      {#each pairs as pair (pair.member.memberId)}
        <section class="pair">
          <div class="section-heading">
            <strong>{accountLabel(pair.mapping)} → {profileLabel(pair.member)}</strong>
            <div class="actions">
              {#if reviewing}
                <button disabled={busy || !!error} aria-label={`Edit link for ${profileLabel(pair.member, true)}`} onclick={() => edit(pair)}>Edit</button>
              {/if}
              <button disabled={busy || !!error} aria-label={`Remove link for ${profileLabel(pair.member, true)}`} onclick={() => remove(pair)}>Remove</button>
            </div>
          </div>
          <div class="badge">{pair.providers.map(providerName).join(' and ')}</div>
          {#if reviewing}{@render identifiers(pair.mapping)}{/if}
          {@render discordNotice(pair.member, pair.providers)}
        </section>
      {/each}
      {#if reviewing}
        <div class="actions">
          <button onclick={() => showReview(false)} disabled={busy || !!error}>Back</button>
          <button class="primary" onclick={save} disabled={busy || !!error || !pairs.length}>
            {busy ? 'Saving…' : 'Save Links'}
          </button>
        </div>
      {/if}
    {:else if !error && !notice}
      <p role="status">Loading sign-in profiles…</p>
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </div>
</dialog>

<style>
  dialog { width: min(45rem, 94vw); overflow-wrap: anywhere; }
  p, h3 { margin: 0; }
  .pickers { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(15rem, 100%), 1fr)); gap: .8rem; }
  .suggestions { background: var(--surface); border-radius: .6rem; padding: .7rem; }
  .identifiers { font-variant-numeric: tabular-nums; }
  .pair { border-top: 1px solid var(--line); padding-top: .65rem; }
  .pair button { font-size: var(--text-small); padding: .35rem .6rem; }
  select { width: 100%; }
</style>
