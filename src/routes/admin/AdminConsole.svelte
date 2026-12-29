<script lang="ts">
  import { page } from '$app/state'
  import { gameService, type Providers, type UserMapping } from '#lib/game-service'
  import ManageGames from './ManageGames.svelte'
  import ManualGame from './ManualGame.svelte'
  import MergeHistory from './MergeHistory.svelte'
  import Blacklist from './Blacklist.svelte'
  import Accounts from './Accounts.svelte'
  import Maintenance from './Maintenance.svelte'
  import PlayniteImport from './PlayniteImport.svelte'

  const sections = [
    ['games', 'Games'], ['accounts', 'Accounts'], ['imports', 'Imports'], ['platforms', 'Platforms & Stores'],
    ['maintenance', 'Maintenance'], ['schedules', 'Schedules'], ['about', 'About'],
  ] as const
  const tools = [
    ['manage', 'Manage Games'], ['party', 'Party Play'], ['add', 'Add Game'], ['matches', 'Metadata Review'],
    ['duplicates', 'Merge Suggestions'], ['history', 'Merge History'], ['blacklist', 'Blacklist'],
  ] as const
  const section = $derived(sections.find(([key]) => key === page.url.searchParams.get('section'))?.[0] ?? 'games')
  const tool = $derived(tools.find(([key]) => key === page.url.searchParams.get('tool'))?.[0] ?? 'manage')
  const initialId = $derived(Number(page.url.searchParams.get('appid')))
  let revision = $state(0)
  let retry = $state(0)
  let providers = $state<Providers | null>(null)
  let failed = $state(false)
  let mappings = $state<UserMapping[]>([])
  let accountsError = $state(false)
  const reviewing = $derived(section === 'imports' && page.url.searchParams.get('tool') === 'changes')
  const needsAccounts = $derived((section === 'imports' && !reviewing) || section === 'schedules' || (section === 'games' && tool === 'add'))
  const changed = () => { revision++ }

  $effect(() => {
    void retry
    const controller = new AbortController()
    failed = false
    gameService.providers(controller.signal).then(value => { if (!controller.signal.aborted) providers = value })
      .catch(() => { if (!controller.signal.aborted) failed = true })
    return () => controller.abort()
  })
  $effect(() => {
    void retry
    accountsError = false
    if (!needsAccounts) return
    let current = true
    gameService.getSteamMappings().then(data => { if (current) mappings = data })
      .catch(() => { if (current) accountsError = true })
    return () => { current = false }
  })
</script>

<div class="section-heading">
  <h1>Admin Dashboard</h1>
  <a class="slide-link" href="/games">View Library →</a>
</div>
<nav class="sections" aria-label="Admin Sections">
  {#each sections as [key, label]}
    <a href={`/admin?section=${key}`} aria-current={section === key ? 'page' : undefined}>{label}</a>
  {/each}
</nav>

{#if failed || accountsError}
  <p class="error" role="alert">
    {failed ? 'Provider availability could not be checked.' : 'Linked accounts failed to load.'}
    <button onclick={() => retry++}>Retry</button>
  </p>
{/if}

{#if section === 'games'}
  <div class="workspace">
    <nav aria-label="Game Tools" class="tools">
      {#each tools as [key, label]}
        <a href={`/admin?section=games&tool=${key}`} aria-current={tool === key ? 'page' : undefined}>{label}</a>
      {/each}
    </nav>
    <div class="tool">
      {#if tool === 'manage'}
        {#key initialId}<ManageGames {initialId} onRenamed={changed} />{/key}
      {:else if tool === 'party'}
        {#await import('./PartyQueue.svelte') then component}<component.default />{/await}
      {:else if tool === 'add'}
        <ManualGame admin {mappings} igdb={providers?.igdb ?? false} onSaved={changed} />
      {:else if tool === 'matches'}
        {#await import('./UnlinkedGames.svelte')}
          <p role="status">Loading metadata review…</p>
        {:then component}
          <component.default refresh={revision} onChanged={changed} />
        {/await}
      {:else if tool === 'duplicates'}
        {#await import('./MergeSuggestions.svelte')}
          <p role="status">Loading duplicate review…</p>
        {:then component}
          <component.default refresh={revision} onMerged={changed} />
        {/await}
      {:else if tool === 'history'}
        <MergeHistory onChanged={changed} />
      {:else}
        <Blacklist />
      {/if}
    </div>
  </div>
{:else if section === 'accounts'}
  <Accounts enabled={providers?.steamLibraries ?? false} />
{:else if section === 'imports'}
  <nav class="sections" aria-label="Library Tools">
    <a href="/admin?section=imports" aria-current={!reviewing ? 'page' : undefined}>Playnite Import</a>
    <a href="/admin?section=imports&tool=changes" aria-current={reviewing ? 'page' : undefined}>Library Changes</a>
  </nav>
  {#if reviewing}
    {#await import('./LibraryReviews.svelte') then component}<component.default />{/await}
  {:else}
    <PlayniteImport {mappings} onImported={changed} />
  {/if}
{:else if section === 'platforms'}
  {#await import('./Platforms.svelte')}
    <p role="status">Loading platforms and stores…</p>
  {:then component}
    <component.default igdbEnabled={providers?.igdb} />
  {/await}
{:else if section === 'maintenance'}
  {@const history = page.url.searchParams.get('tool') === 'runs'}
  <nav class="sections" aria-label="Maintenance Tools">
    <a href="/admin?section=maintenance" aria-current={!history ? 'page' : undefined}>Catalog Updates</a>
    <a href="/admin?section=maintenance&tool=runs" aria-current={history ? 'page' : undefined}>Run History</a>
  </nav>
  {#if history}
    {#await import('./RunHistory.svelte') then component}<component.default />{/await}
  {:else}
    <Maintenance {providers} />
  {/if}
{:else if section === 'about'}
  {#await import('./About.svelte') then component}<component.default />{/await}
{:else}
  {#await import('./ScheduledTasks.svelte')}
    <p role="status">Loading schedules…</p>
  {:then component}
    <component.default {mappings} igdbEnabled={providers?.igdb} />
  {/await}
{/if}

<style>
  .sections, .tools { display: flex; flex-wrap: wrap; gap: .35rem; }
  nav a { padding: .7rem .9rem; border: 1px solid transparent; border-radius: .6rem; text-decoration: none; color: var(--muted); font-weight: 600; }
  nav a:hover { color: var(--ink); border-color: var(--line); }
  nav a[aria-current] { color: var(--accent); background: var(--hover); }
  .sections { padding-block: .4rem .95rem; margin-bottom: 1.25rem; border-bottom: 1px solid var(--line); }
  .sections a[aria-current] { border-color: var(--accent); }
  .workspace { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; align-items: start; }
  .tools a { font-size: var(--text-small); }
  .tool { min-width: 0; }
  @media (min-width: 60rem) {
    .workspace { grid-template-columns: 13rem minmax(0, 1fr); }
    .tools { position: sticky; top: 1rem; flex-direction: column; }
  }
  @media (max-width: 36rem) {
    nav a { flex: 1 1 auto; padding: .6rem; text-align: center; }
    .tools { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .sections { margin-bottom: .65rem; }
    .sections a { flex: 1 1 30%; font-size: var(--text-small); padding-inline: .35rem; }
  }
</style>
