<script lang="ts">
  import './catalog.css'
  import { onMount } from 'svelte'
  import { afterNavigate } from '$app/navigation'
  import { page } from '$app/state'
  import { BrowserSession, provideSession } from '#lib/session.svelte'
  import { getPreference, savePreference } from '#lib/preferences'

  let { children } = $props()
  const session = provideSession(new BrowserSession())
  let navigationOpen = $state(false)
  let light = $state(false)
  let canScrollUp = $state(false)
  const links = [
    { path: '/games', label: 'Games' }, { path: '/about', label: 'About' },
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
    return () => controller.abort()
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
<a class="skip" href="#content">Skip to content</a>
<header class="site-header">
  <div class="shell site-bar">
    <a class="brand" href="/"><img src="/NerdHubIcon.webp" alt="" width="36" height="36">NerdHub</a>
    <button class="mobile-nav-toggle" type="button" aria-label="Open navigation" aria-expanded={navigationOpen}
      aria-controls="site-nav" onclick={() => { navigationOpen = !navigationOpen }}>Menu</button>
    <nav id="site-nav" aria-label="Main navigation" class:open={navigationOpen}>
      {#each visibleLinks as link (link.path)}
        <a href={link.path} aria-current={page.url.pathname.startsWith(link.path) ? 'page' : undefined}>{link.label}</a>
      {/each}
      {#if session.user}
        <a href="/profile">Profile</a>
        <button type="button" onclick={session.logout}>Sign out</button>
      {:else if session.loginEnabled}
        <button type="button" onclick={session.login}>Sign in</button>
      {/if}
      <button type="button" aria-label={light ? 'Use dark theme' : 'Use light theme'} onclick={toggleTheme}>
        {light ? 'Dark theme' : 'Light theme'}
      </button>
    </nav>
  </div>
</header>
{#if session.logoutError}<p class="shell error" role="alert">{session.logoutError}</p>{/if}
<main id="content" class="shell">
  {@render children()}
</main>
{#if canScrollUp}
  <button class="back-top" type="button" aria-label="Back to top"
    onclick={() => window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })}>↑</button>
{/if}
