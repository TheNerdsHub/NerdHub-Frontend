<script lang="ts">
  import './catalog.css'
  import { onMount, tick } from 'svelte'
  import ThemeSwitch from '#lib/ui/ThemeSwitch.svelte'
  import { watchCatalog } from '#lib/catalog'
  import { afterNavigate, beforeNavigate, invalidate, onNavigate, type Navigation } from '$app/navigation'
  import { page } from '$app/state'
  import { BrowserSession, provideSession } from '#lib/session.svelte'
  import { getPreference, savePreference } from '#lib/preferences'

  let { children } = $props()
  const session = provideSession(new BrowserSession())
  let navigationOpen = $state(false)
  const wide = $derived(['/games', '/quotes'].includes(page.url.pathname))
  let light = $state(false)
  let canScrollUp = $state(false)
  const gameLinks = [
    ['/game-night', 'Schedule Game Night'], ['/wishlists', 'Wishlists'], ['/brackets', 'Brackets'],
    ['/games/add', 'Add Game'],
  ]
  let dropdown = $state('')
  let preview = false

  function closeOutside(event: Event) {
    if (!(event.target instanceof Element)) return
    if (event.target.closest('.nav-group')?.id !== dropdown) dropdown = ''
    if (!event.target.closest('.site-bar')) navigationOpen = false
  }

  function escape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    if (dropdown) {
      document.getElementById(dropdown)?.querySelector('button')?.focus()
      dropdown = ''
    } else if (navigationOpen) {
      navigationOpen = false
      document.querySelector<HTMLButtonElement>('.mobile-nav-toggle')?.focus()
    }
  }

  onMount(() => {
    const system = window.matchMedia?.('(prefers-color-scheme: light)')
    const saved = getPreference<unknown>('nerdhub-light', null)
    manual = typeof saved === 'boolean'
    const follow = () => { if (!manual) applyTheme(system?.matches === true) }
    applyTheme(typeof saved === 'boolean' ? saved : system?.matches === true)
    system?.addEventListener?.('change', follow)
    const controller = new AbortController()
    session.watch(controller.signal)
    const stopWatching = watchCatalog(() => { void invalidate('nerdhub:catalog') },
      () => page.url.pathname === '/' || page.url.pathname.startsWith('/games'))
    return () => {
      controller.abort()
      stopWatching()
      system?.removeEventListener?.('change', follow)
    }
  })
  function checkSession({ type, from, to, willUnload }: Navigation) {
    // Quote filters always request a fresh member page. Catalog filters can
    // reuse the entire result, including the owner directory and facets.
    return !willUnload && !(type === 'goto' && from?.route.id === '/quotes' && to?.route.id === '/quotes')
  }
  beforeNavigate(navigation => {
    if (checkSession(navigation)) session.prepareNavigation(navigation.complete)
  })
  onNavigate(navigation => {
    if (checkSession(navigation)) return session.checkNavigation(navigation.complete)
  })
  afterNavigate(() => { navigationOpen = false; dropdown = '' })

  let manual = $state(false)
  function applyTheme(value: boolean) {
    light = value
    document.documentElement.classList.toggle('light', value)
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (meta) meta.content = value ? '#f8f6f1' : '#0c1120'
  }

  function toggleTheme() {
    manual = true
    applyTheme(!light)
    savePreference('nerdhub-light', light)
  }

  function useSystemTheme() {
    manual = false
    try { localStorage.removeItem('nerdhub-light') } catch { /* Apply for this visit. */ }
    applyTheme(window.matchMedia?.('(prefers-color-scheme: light)')?.matches === true)
  }
</script>

<svelte:window onscroll={() => { canScrollUp = window.scrollY > 400 }}
  onkeydown={escape} onpointerdown={closeOutside} onfocusin={closeOutside} />

{#snippet group(id: string, path: string, label: string, links: string[][])}
  {@const expanded = dropdown === id}
  <div {id} role="group" aria-label={label} class="nav-group" class:active={links.some(([href]) => page.url.pathname.startsWith(href))}
    onpointerenter={event => {
      if (links.length && event.pointerType === 'mouse' && window.matchMedia?.('(min-width: 1100px)')?.matches && !expanded) {
        dropdown = id
        preview = true
      }
    }}
    onpointerleave={() => { if (preview && expanded) dropdown = '' }}>
    <a href={path} aria-current={page.url.pathname.startsWith(path) ? 'page' : undefined}>{label}</a>
    {#if links.length}
      <button type="button" class="disclosure" aria-label={label + ' Menu'} aria-expanded={expanded}
        aria-controls={id + '-links'}
        onclick={() => { dropdown = expanded && !preview ? '' : id; preview = false }}
        onkeydown={async event => {
          if (event.key !== 'ArrowDown') return
          event.preventDefault()
          dropdown = id
          preview = false
          await tick()
          document.getElementById(id + '-links')?.querySelector('a')?.focus()
        }}>
        <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16">
          <path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <div class="dropdown" id={id + '-links'} hidden={!expanded} onfocusin={() => preview = false}>
        {#each links as [href, title]}
          <a {href} aria-current={page.url.pathname.startsWith(href) ? 'page' : undefined}>{title}</a>
        {/each}
      </div>
    {/if}
  </div>
{/snippet}

<a class="skip" href="#content">Skip to Content</a>
<header class="site-header">
  <div class="shell site-bar" class:wide>
    <a class="brand" href="/"><img src="/NerdHubIcon.webp" alt="" width="36" height="36">NerdHub</a>
    <button class="mobile-nav-toggle" type="button" aria-label={navigationOpen ? 'Close Navigation' : 'Open Navigation'} aria-expanded={navigationOpen}
      aria-controls="site-nav" onclick={() => { navigationOpen = !navigationOpen }}>Menu</button>
    <nav id="site-nav" aria-label="Main Navigation" class:open={navigationOpen}>
      {@render group('games-nav', '/games', 'Games', session.hasMemberAccess ? gameLinks : [])}
      {#if session.canViewQuotes}
        <a href="/quotes" aria-current={page.url.pathname === '/quotes' ? 'page' : undefined}>Quotes</a>
      {/if}
      {#if session.user}
        {@render group('profile-nav', '/profile', 'Profile', session.canAdmin ? [['/admin', 'Admin']] : [])}
      {:else if session.canAdmin}
        <a href="/admin" aria-current={page.url.pathname === '/admin' ? 'page' : undefined}>Admin</a>
      {:else if session.loginEnabled}
        <button type="button" onclick={session.login}>Sign In</button>
      {/if}
      <ThemeSwitch {light} {manual} toggle={toggleTheme} followSystem={useSystemTheme} />
    </nav>
  </div>
</header>
{#if session.logoutError}<p class="shell error" role="alert">{session.logoutError}</p>{/if}
<main id="content" class="shell" class:wide>
  {#if session.restarting}<p role="status">Refreshing session…</p>{:else}{@render children()}{/if}
</main>
{#if canScrollUp}
  <button class="back-top" type="button" aria-label="Back to Top"
    onclick={() => window.scrollTo({ top: 0, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'instant' : 'smooth' })}>↑</button>
{/if}

<style>
  .nav-group { display: flex; align-items: center; position: relative; }
  .nav-group.active > a, nav a:hover { color: var(--accent); }
  .disclosure { display: grid; place-items: center; padding: 0; width: 2rem; min-height: 2.5rem; background: transparent; border: none; }
  .disclosure:hover, .disclosure[aria-expanded="true"] { color: var(--accent); }
  .disclosure[aria-expanded="true"] svg { transform: rotate(180deg); }
  .dropdown {
    position: absolute; inset: 100% auto auto -.8rem; z-index: 6;
    background: var(--nav); padding: .4rem; min-width: 10rem; width: max-content;
    border: 1px solid var(--line); border-radius: .8rem; box-shadow: 0 .6rem 1.5rem #050a1729;
  }
  .dropdown a { display: block; padding: .6rem .8rem; border-radius: .5rem; }
  .dropdown a:is(:hover, :focus-visible, [aria-current]) { background: var(--hover); color: var(--accent); }
  @media (max-width: 1099px) {
    #site-nav { gap: .5rem 1rem; }
    .nav-group, #site-nav > a { flex: 0 0 100%; }
    .nav-group { flex-wrap: wrap; justify-content: space-between; }
    .nav-group > a { flex: 1; }
    .disclosure { min-width: 2.75rem; min-height: 2.75rem; background: var(--panel); }
    .dropdown { position: static; flex: 0 0 100%; box-shadow: none; margin-top: .25rem; }
  }
</style>
