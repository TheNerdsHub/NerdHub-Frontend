<script lang="ts">
  import { tick, untrack } from 'svelte'
  import { useSession } from '#lib/session.svelte'
  import { useTheme } from '#lib/theme'
  import { choices, loadPlatforms, platforms } from '#lib/platforms'
  import { copyHandle, draft, linkError, profiles, type Profile } from '#lib/profile'
  import ProfileConnections from './ProfileConnections.svelte'
  import ProfileIcon from './ProfileIcon.svelte'
  import MemberDirectory from './MemberDirectory.svelte'
  import Access from '#lib/ui/Access.svelte'
  import ThemeSwitch from '#lib/ui/ThemeSwitch.svelte'
  import { HttpError } from '#lib/api'
  const session = useSession()
  const theme = useTheme()
  let failedAvatar = $state<string>()
  let current = $state<Profile>()
  let editing = $state(false)
  let form = $state(draft({ revision: 0, displayName: '', platforms: {} }, [], 0))
  let saving = $state(false)
  let reload = $state(0)
  let saved = $state(false)
  let failed = $state('')
  let conflict = $state(false)
  let nameInput = $state<HTMLInputElement>()
  let editButton = $state<HTMLButtonElement>()
  const name = $derived(current?.displayName || session.user?.username || '')
  const initials = $derived(name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase() || '?')
  const fields = $derived(choices($platforms.entries, 'profile'))
  const hasLinks = $derived(fields.some(field => current?.platforms[field.id]))
  const visible = $derived(form.platforms.filter(item => fields.some(field => field.id === item.key)))
  const sharing = $derived(visible.filter(item => item.shared && (item.username.trim() || item.url.trim())))
  let copied = $state('')
  let previousRevision = 0
  $effect(() => {
    const revision = $platforms.revision
    if (!revision) return
    if (previousRevision && previousRevision !== revision && !untrack(() => editing))
      reload = untrack(() => reload) + 1
    previousRevision = revision
  })

  $effect(() => {
    if (!session.user) return
    void reload
    const controller = new AbortController()
    failed = ''
    current = undefined
    profiles.get(controller.signal).then(data => {
      if (!controller.signal.aborted) current = data
    }).catch(error => { if (!controller.signal.aborted) failed = error.message })
    return () => controller.abort()
  })

  async function startEdit() {
    if (!current) return
    form = draft(current, fields, $platforms.revision)
    copied = ''
    saved = conflict = false
    failed = ''
    editing = true
    await tick()
    nameInput?.focus()
  }
  async function close() {
    editing = conflict = false
    if (form.platformRevision !== $platforms.revision) reload++
    failed = ''
    await tick()
    editButton?.focus()
  }
  async function save(event: SubmitEvent) {
    event.preventDefault()
    if (saving || !current) return
    if (!form.displayName.trim() || visible.some(item => linkError(item.url))) {
      document.querySelector<HTMLInputElement>('form input[aria-invalid="true"]')?.focus()
      return
    }
    saving = true
    failed = ''
    try {
      current = await profiles.save(current.revision, form)
      saved = true
      await close()
    } catch (error) {
      conflict = error instanceof HttpError && error.status === 409
      failed = error instanceof Error ? error.message : 'Your changes could not be saved.'
    } finally { saving = false }
  }
</script>
<svelte:head><title>My Profile · NerdHub</title></svelte:head>
<Access simple>
  {#if session.user}
    <div class="profile">
      <div class="section-heading">
        <h1>My Profile</h1>
        <div class="actions">
          {#if !editing && fields.length}<MemberDirectory {fields} />{/if}
          <button type="button" onclick={session.logout} disabled={saving}>Sign Out</button>
        </div>
      </div>
      <section class="panel identity">
        {#if session.user.avatar && session.user.avatar !== failedAvatar}
          {@const avatar = session.user.avatar}
          <img src={avatar} alt="" width="72" height="72" referrerpolicy="no-referrer"
            onerror={() => { failedAvatar = avatar }}>
        {:else}
          <div class="initials" aria-hidden="true">{initials}</div>
        {/if}
        <div class="name">
          <div class="names">
            <h2>{name}</h2>
            {#if session.user.username && session.user.username !== name}
              <span class="muted" title="Username">{session.user.username}</span>
            {/if}
          </div>
          {#if session.user.email}<span class="muted">{session.user.email}</span>{/if}
          {#if session.user.profileSettingsUrl}
            <div class="picture">
              <a href={session.user.profileSettingsUrl} target="_blank" rel="noopener noreferrer">Change Picture</a>
              <small class="muted">Sign out of NerdHub and back in to refresh.</small>
            </div>
          {/if}
        </div>
        {#if current && !editing && !$platforms.loading && !$platforms.error}
          <button class="primary" bind:this={editButton} onclick={startEdit}>Edit Profile</button>
        {/if}
      </section>
      {#if session.loginEnabled && !editing}
        <section class="panel preferences" aria-labelledby="preferences-heading">
          <h2 id="preferences-heading">User Preferences</h2>
          <div class="theme-settings">
            <div class="actions"><strong>Theme</strong><ThemeSwitch /></div>
            <label>
              <input type="checkbox" checked={!$theme.manual}
                onchange={event => theme.useSystem(event.currentTarget.checked)}>
              Use System
            </label>
            <label>
              <input type="checkbox" checked={$theme.inNavigation} disabled={$theme.inNavigation === undefined}
                onchange={event => theme.showInNavigation(event.currentTarget.checked)}>
              Show Theme Switch in Navigation
            </label>
          </div>
          <small class="muted">Changes apply immediately in this browser.</small>
        </section>
      {/if}
      {#if current?.connections && !editing}
        <ProfileConnections status={current.connections} accounts={current.accounts} refresh={() => reload++} />
      {/if}
      {#if $platforms.error}
        <p class="error" role="alert">{$platforms.error} <button type="button" onclick={loadPlatforms}>Retry</button></p>
      {/if}
      {#if copied}<p role="status">{copied}</p>{:else if saved}<p role="status">Profile saved.</p>{/if}
      {#if !current}
        {#if failed}
          <p class="error" role="alert">{failed}</p><button onclick={() => reload++}>Retry</button>
        {:else}<p role="status">Loading profile…</p>{/if}
      {:else if editing}
        <form onsubmit={save} novalidate>
          <label>Display Name
            <input required maxlength="80" autocomplete="nickname" bind:this={nameInput} bind:value={form.displayName}
              disabled={saving} aria-invalid={!form.displayName.trim()} aria-describedby="name-error">
            <small class="error" id="name-error">{!form.displayName.trim() ? 'Enter your NerdHub display name.' : ''}</small>
          </label>
          <h2>Platform Profiles</h2>
          <p class="muted">Each field is optional. Clearing a name or link leaves synced libraries and Discord matching unchanged.</p>
          <p>Private by default. Sharing a platform shows your display name, username and any profile link
            to everyone signed in to this NerdHub.</p>
          {#if form.platformRevision !== $platforms.revision}
            <p class="muted">Platform settings changed. Disabled fields keep their saved values.
              Editing or unsharing a disabled handle makes it private. Reopen this form to see new fields.</p>
          {/if}
          <div class="platforms">
            {#each visible as item (item.key)}
              {@const error = linkError(item.url)}
              <fieldset class="panel control-stack" class:with-url={item.showUrl} disabled={saving}>
                <legend><ProfileIcon id={item.key} icon={item.icon} /> {item.label}</legend>
                <div class="inputs">
                  <label>Username
                    <input type="text" autocomplete="off" maxlength="80" placeholder={item.hint ?? undefined} bind:value={item.username}>
                  </label>
                  {#if item.showUrl}
                    <label>Profile URL
                      <input type="url" maxlength="2048" placeholder="https://" bind:value={item.url}
                        aria-invalid={!!error} aria-describedby={item.key + '-error'}>
                      <small class="error" id={item.key + '-error'}>{error}</small>
                    </label>
                  {/if}
                </div>
                <label class="share">
                  <input type="checkbox" bind:checked={item.shared}>
                  Share with signed-in members
                </label>
              </fieldset>
            {/each}
          </div>
          <section class="panel preview" aria-labelledby="directory-preview">
            <h3 id="directory-preview">Member Preview</h3>
            {#if sharing.length}
              <strong>{form.displayName.trim()}</strong>
              {#each sharing as item (item.key)}
                <p><ProfileIcon id={item.key} icon={item.icon} /> {item.label} · {item.username.trim()}
                  {#if item.url.trim() && !linkError(item.url)} {item.url.trim()}{/if}</p>
              {/each}
            {:else}
              <p>Your profile will stay out of member search.</p>
            {/if}
            <button type="button" disabled={saving || (form.makeAllPrivate && !form.platforms.some(item => item.shared))}
              onclick={() => { form.platforms.forEach(item => item.shared = false); form.makeAllPrivate = true }}>
              Make All Private
            </button>
            <small class="muted">Includes disabled platforms. Save to apply.</small>
          </section>
          <div class="save-bar">
            {#if failed}<p role="alert" class="error">{failed}</p>{/if}
            <div class="actions">
              {#if conflict}
                <button type="button" onclick={() => { void close(); reload++ }}>Discard Changes and Reload</button>
              {:else}
                <button class="primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
              {/if}
              <button type="button" disabled={saving} onclick={close}>Cancel</button>
            </div>
          </div>
        </form>
      {:else}
        <h2>Platform Profiles</h2>
        {#if hasLinks}
          <div class="platforms">
            {#each fields as field (field.id)}
              {@const label = field.profileLabel || field.name}
              {@const link = current.platforms[field.id]}
              {#if link}
                <section class="panel">
                  <h3><ProfileIcon id={field.id} icon={field.icon} /> {label}</h3>
                  <small class="muted">{link.shared ? 'Shared with signed-in members' : 'Private'}</small>
                  {#if link.username}
                    <p class="handle">{link.username}</p>
                    <button type="button" aria-label={'Copy ' + label + ' Handle'}
                      onclick={async () => copied = await copyHandle(link.username!, label)}>Copy Handle</button>
                  {/if}
                  {#if link.url && !linkError(link.url)}
                    <p><a href={link.url} rel="noopener noreferrer" target="_blank">Open {label} Profile ↗</a></p>
                  {/if}
                </section>
              {/if}
            {/each}
          </div>
        {:else if !$platforms.loading && !$platforms.error}
          <p class="muted">{fields.length ? 'Use Edit Profile to add a username or link.' : 'No profile platforms are enabled.'}</p>
        {/if}
      {/if}
    </div>
  {:else}
    <p class="panel">Profiles are available when sign-in is enabled.</p>
  {/if}
</Access>

<style>
  @media (width < 1920px) { .profile { max-width: 56rem; margin-inline: auto; } }
  .identity { display: flex; flex-wrap: wrap; gap: 1rem; align-items: center; margin-block: .8rem 1.5rem; }
  img, .initials { width: 4.5rem; height: 4.5rem; border-radius: 50%; object-fit: cover; }
  .initials { display: grid; place-items: center; background: var(--hover); color: var(--accent); font-size: var(--text-section); font-weight: 750; }
  .name { min-width: 0; flex: 1 1 10rem; }
  .names { display: flex; flex-wrap: wrap; align-items: baseline; gap: .15rem .6rem; margin-bottom: .15rem; }
  .names h2 { margin: 0; }
  .picture { display: flex; flex-wrap: wrap; align-items: baseline; gap: .2rem .6rem; margin-top: .4rem; }
  .preferences { margin-bottom: 1rem; }
  .theme-settings { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem 1.5rem; margin-bottom: .5rem; }
  .theme-settings label { display: flex; align-items: center; gap: .4rem; min-height: 2.75rem; cursor: pointer; color: var(--ink); }
  .platforms { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(20rem, 100%), 1fr)); gap: 1rem; }
  @media (min-width: 1920px) {
    .platforms { grid-template-columns: repeat(auto-fit, minmax(17rem, 1fr)); }
    form .platforms { display: flex; flex-wrap: wrap; }
    .platforms fieldset { flex: 1 1 17rem; }
    .platforms .with-url { flex: 2 1 35rem; }
  }
  .platforms fieldset { min-width: 0; grid-template-rows: auto 1fr; }
  .inputs { display: flex; flex-wrap: wrap; align-items: start; gap: .65rem; }
  .inputs label { min-width: 0; flex: 1 1 10rem; }
  .inputs label:has(input[type="url"]) { flex: 2 1 14rem; }
  .platforms input:not([type="checkbox"]) { min-width: 0; width: 100%; }
  .share { display: flex; align-items: center; gap: .5rem; }
  .preview { margin-block-start: 1rem; overflow-wrap: anywhere; }
  .preview small { display: block; margin-block-start: .4rem; }
  .handle { user-select: all; overflow-wrap: anywhere; }
  .platforms :is(legend, h3) { color: var(--accent); }
  .platforms legend { padding-inline: .35rem; }
  form > label { display: grid; max-width: 26rem; gap: .4rem; margin-bottom: 1.25rem; }
  .save-bar { position: sticky; bottom: 0; background: var(--surface); padding-block: .85rem; margin-top: 1rem; border-top: 1px solid var(--line); }
  small:empty { display: none; }
</style>
