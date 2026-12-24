<script lang="ts">
  import './catalog.css'
  import { onMount } from 'svelte'
  import { watchCatalog } from '#lib/catalog'
  import { afterNavigate, invalidate } from '$app/navigation'
  import { page } from '$app/state'
  import { BrowserSession, provideSession } from '#lib/session.svelte'
  import { getPreference, savePreference } from '#lib/preferences'

  let { children } = $props()
  const session = provideSession(new BrowserSession())
  let navigationOpen = $state(false)
  const wide = $derived(page.url.pathname === '/games')
  let light = $state(false)
  let canScrollUp = $state(false)
  const links = [
    { path: '/games', label: 'Games' }, { path: '/game-night', label: 'Game Night', member: true },
    { path: '/about', label: 'About' },
    { path: '/wishlists', label: 'Wishlists', member: true },
    { path: '/brackets', label: 'Brackets', member: true },
    { path: '/quotes', label: 'Quotes', member: true },
    { path: '/admin', label: 'Admin', admin: true },
  ]
  const visibleLinks = $derived(links.filter(link =>
    (!link.member || session.canViewQuotes) && (!link.admin || session.canAdmin)))

  onMount(() => {
    light = getPreference('nerdhub-light', false)
    document.documentElement.classList.toggle('light', light)
    const controller = new AbortController()
    void session.load(controller.signal)
    const stopWatching = watchCatalog(() => { void invalidate('nerdhub:catalog') },
      () => page.url.pathname === '/' || page.url.pathname.startsWith('/games'))
    return () => { controller.abort(); stopWatching() }
  })
  afterNavigate(() => { navigationOpen = false })

  function toggleTheme() {
    light = !light
    document.documentElement.classList.toggle('light', light)
    savePreference('nerdhub-light', light)
  }
</script>

<svelte:window onscroll={() => { canScrollUp = window.scrollY > 400 }}
  onkeydown={event => { if (event.key === 'Escape' && !event.defaultPrevented) navigationOpen = false }} />
<a class="skip" href="#content">Skip to Content</a>
<header class="site-header">
  <div class="shell site-bar" class:wide>
    <a class="brand" href="/"><img src="/NerdHubIcon.webp" alt="" width="36" height="36">NerdHub</a>
    <button class="mobile-nav-toggle" type="button" aria-label="Open Navigation" aria-expanded={navigationOpen}
      aria-controls="site-nav" onclick={() => { navigationOpen = !navigationOpen }}>Menu</button>
    <nav id="site-nav" aria-label="Main Navigation" class:open={navigationOpen}>
      {#each visibleLinks as link (link.path)}
        <a href={link.path} aria-current={page.url.pathname.startsWith(link.path) ? 'page' : undefined}>{link.label}</a>
      {/each}
      {#if session.user}
        <a href="/profile" aria-current={page.url.pathname === '/profile' ? 'page' : undefined}>Profile</a>
        <button type="button" onclick={session.logout}>Sign Out</button>
      {:else if session.loginEnabled}
        <button type="button" onclick={session.login}>Sign In</button>
      {/if}
      <button type="button" aria-label={light ? 'Use Dark Theme' : 'Use Light Theme'} onclick={toggleTheme}>
        {light ? 'Dark Theme' : 'Light Theme'}
      </button>
    </nav>
  </div>
</header>
{#if session.logoutError}<p class="shell error" role="alert">{session.logoutError}</p>{/if}
<main id="content" class="shell" class:wide>
  {@render children()}
</main>
{#if canScrollUp}
  <button class="back-top" type="button" aria-label="Back to Top"
    onclick={() => window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })}>↑</button>
{/if}
