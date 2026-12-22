<script lang="ts">
  import DOMPurify from 'dompurify'
  import { afterNavigate } from '$app/navigation'
  import { getCatalogLocation, priceText } from '#lib/catalog'
  import { formatDate, formatDateTime, formatPlaytime, calculateTotalPlaytime, getLastPlayedDate, getProxyImageUrl, gameService } from '#lib/services'
  import { useSession } from '#lib/session.svelte'
  import OwnerActions from '#lib/ui/OwnerActions.svelte'
  import SteamAchievements from '#lib/ui/SteamAchievements.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
  const session = useSession()
  let fromCatalog = $state(false)
  let sort = $state<'playtime' | 'name'>('playtime')
  let expanded = $state<string[]>([])
  let owners = $state<Awaited<PageProps['data']['owners']>>([])
  afterNavigate(({ from, type, to }) => {
    if (to?.route.id === '/games/[gameId]') {
      fromCatalog = from?.route.id === '/games' && type === 'link'
      expanded = []
    }
  })
  $effect(() => {
    let active = true
    void data.owners.then(value => { if (active) owners = value })
    return () => { active = false }
  })
  const game = $derived(data.game)
  const index = $derived(new Map(owners.map(user => [user.steamId, user])))
  const platforms = $derived([
    game.platforms?.windows && 'Windows', game.platforms?.mac && 'Mac', game.platforms?.linux && 'Linux',
  ].filter(Boolean))
  const requirements = $derived([
    ['PC', game.pcRequirements?.minimum], ['Mac', game.platforms?.mac && game.macRequirements?.minimum],
    ['Linux', game.platforms?.linux && game.linuxRequirements?.minimum],
  ].filter((entry): entry is [string, string] => typeof entry[1] === 'string' && Boolean(entry[1])))
  const playtime = $derived(Object.entries(game.playtimeByUser ?? {}).sort(([a, aTime], [b, bTime]) => sort === 'playtime'
    ? bTime.playtime_forever - aTime.playtime_forever : displayName(a).localeCompare(displayName(b))))
  const gameOwners = $derived([
    ...(game.ownedBy?.steamId ?? []).map(id => ({
      steamId: id, name: displayName(id), minutes: game.playtimeByUser?.[id]?.playtime_forever,
    })),
    ...(game.manualOwners ?? []).map(owner => ({
      steamId: null, name: owner.name, minutes: owner.playtimeMinutes,
    })),
  ].sort((a, b) => a.name.localeCompare(b.name)))
  const otherOwners = $derived(gameOwners.filter(owner => !owner.steamId || !game.playtimeByUser?.[owner.steamId]))
  const platformAndSource = $derived([game.platformName, game.librarySource].filter(Boolean).join(' · '))
  const lastPlayed = $derived(getLastPlayedDate(game))
  const sale = $derived(game.priceObservation?.status === 'priced' ? game.priceOverview?.discountPercent ?? 0 : 0)
  const adminTools = $derived(session.canAdmin && game.appid ? import('#lib/ui/JobRunner.svelte') : null)

  function displayName(id: string) {
    const user = index.get(id)
    return user?.nickname || user?.username || `User ${id.slice(0, 8)}`
  }
  function backToCatalog(event: MouseEvent) {
    if (!fromCatalog || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    history.back()
  }
  function cleanRequirements(value: string) {
    const decoder = document.createElement('textarea')
    decoder.innerHTML = value
    return DOMPurify.sanitize(decoder.value)
  }
</script>

{#snippet ownerList(entries: typeof gameOwners)}
  <ul>
    {#each entries as owner}
      <li>
        {#if owner.steamId}
          <a href={`/games?owner=${encodeURIComponent(owner.steamId)}`}>{owner.name}</a>
        {:else}
          {owner.name}
        {/if}
        {#if owner.minutes != null} · {formatPlaytime(owner.minutes)}{/if}
      </li>
    {/each}
  </ul>
{/snippet}

<svelte:head><title>{game.name} · NerdHub</title></svelte:head>
<a class="return" href={getCatalogLocation()} onclick={backToCatalog}>← Back to catalog</a>
<section class="detail-hero">
  {#if game.headerImage}<img src={getProxyImageUrl(game.headerImage)} alt={game.name} width="460" height="215" fetchpriority="high">{/if}
  <div>
    <div class="tag-list">{#each game.genres ?? [] as genre}<span>{genre.description}</span>{/each}</div>
    <h1>{game.name}</h1>
    {#if platformAndSource}<p>{platformAndSource}</p>{/if}
    {#if game.appid}
    <p>{game.shortDescription ?? ''}</p>
    <div class="pricing">
      {#if sale > 0}<span class="sale">−{sale}%</span>{#if game.priceOverview?.initialFormatted}<s>{game.priceOverview.initialFormatted}</s>{/if}{/if}
      <strong>{priceText(game)}</strong>
    </div>
    <nav aria-label="Game links" class="detail-links">
      <a href="#achievements">Achievements</a>
      <a href={`https://store.steampowered.com/app/${game.appid}`} target="_blank" rel="noreferrer">Steam</a>
      <a href={`https://steamdb.info/app/${game.appid}`} target="_blank" rel="noreferrer">SteamDB</a>
      <a href={`https://www.protondb.com/app/${game.appid}`} target="_blank" rel="noreferrer">ProtonDB</a>
    </nav>
    {/if}
  </div>
</section>
{#if game.editions?.length}
  <section class="panel">
    <h2>Merged Entries</h2>
    <ul>
      {#each game.editions as edition (edition.id)}
        <li>
          {edition.name || game.name}
          {#if edition.platformName} · {edition.platformName}{/if}
          {#if edition.appid}
            · <a href={`https://store.steampowered.com/app/${edition.appid}`} target="_blank" rel="noreferrer">Steam</a>
          {:else if edition.librarySource} · {edition.librarySource}{/if}
        </li>
      {/each}
    </ul>
  </section>
{/if}
{#if !game.appid}
  <div class="detail-panels">
    {#if game.shortDescription}
      <section class="panel">
        <h2>Game details</h2>
        <p class="manual-description">{game.shortDescription}</p>
      </section>
    {/if}
    {#if gameOwners.length}
      <section class="panel">
        <h2>Owners</h2>
        {#if gameOwners.some(owner => owner.minutes != null)}
          <p>Total playtime: {formatPlaytime(calculateTotalPlaytime(game))}</p>
        {/if}
        {@render ownerList(gameOwners)}
      </section>
    {/if}
  </div>
{:else}
<div class="detail-panels">
  <section class="panel">
    <h2>Game details</h2>
    {#if game.detailedDescription}<div class="description">{@html DOMPurify.sanitize(game.detailedDescription)}</div>{/if}
    {#if game.categories?.length}
      <div class="tag-list">{#each game.categories as category}<span>{category.description}</span>{/each}</div>
    {/if}
    {#if requirements.length}
      <h3>System Requirements</h3>
      {#each requirements as [platform, requirement]}
        <div class="requirements"><strong>{platform}</strong><div>{@html cleanRequirements(requirement)}</div></div>
      {/each}
    {/if}
  </section>
  <div class="details-side">
    {#if adminTools}
      {#await adminTools then { default: JobRunner }}
        {#key game.appid}
          <section class="panel"><h2>Refresh game data</h2>
            <JobRunner title={`metadata for App ${game.appid}`} start={() => gameService.startGameInfoUpdate(game.appid ?? undefined)} />
          </section>
        {/key}
      {/await}
    {/if}
    <section class="panel">
      <h2>Specs</h2>
      <dl class="specs">
        <dt>Acquisition Cost</dt><dd>{priceText(game)}</dd>
        <dt>Launched</dt><dd>{game.releaseDate?.date || 'Unknown'}{game.releaseDate?.comingSoon ? ' (Soon)' : ''}</dd>
        {#if game.metacritic?.score}<dt>Rating</dt><dd>{game.metacritic.score}</dd>{/if}
        {#if platforms.length}<dt>Systems</dt><dd>{platforms.join(' / ')}</dd>{/if}
        {#if game.controllerSupport}<dt>Controller</dt><dd>{game.controllerSupport}</dd>{/if}
      </dl>
    </section>

    {#if playtime.length}
      <section class="panel">
        <h2>Playtime Statistics</h2>
        <p>Total Playtime: {formatPlaytime(calculateTotalPlaytime(game))}</p>
        {#if lastPlayed}<p>Last Played: {formatDate(lastPlayed)}</p>{/if}
        <div class="section-heading">
          <span>{playtime.length} {playtime.length === 1 ? 'user' : 'users'}</span>
          <label>Sort: <select bind:value={sort}><option value="playtime">Playtime</option><option value="name">Name</option></select></label>
        </div>
        {#each playtime as [id, time] (id)}
          {@const open = expanded.includes(id)}
          {@const values = [['Windows', time.playtime_windows_forever], ['Mac', time.playtime_mac_forever],
            ['Linux', time.playtime_linux_forever], ['Steam Deck', time.playtime_deck_forever],
            ['Offline', time.playtime_disconnected]].filter((entry): entry is [string, number] =>
              typeof entry[1] === 'number' && entry[1] > 0)}
          <div class="playtime-player">
            <div class="section-heading">
              <button aria-expanded={open} onclick={() => {
                expanded = open ? expanded.filter(value => value !== id) : [...expanded, id]
              }}>{displayName(id)} · {formatPlaytime(time.playtime_forever)}</button>
              <OwnerActions steamId={id} user={index.get(id)} name={displayName(id)} />
            </div>
            {#if open}
              <h3>Platform Breakdown:</h3>
              {#if time.rtime_last_played > 0}<p>Last played {formatDate(time.rtime_last_played * 1000)}</p>{/if}
              {#if values.length}<dl class="specs">{#each values as [label, minutes]}
                <dt>{label}</dt><dd>{formatPlaytime(minutes)}</dd>
              {/each}</dl>{:else}<p>No platform-specific data available</p>{/if}
            {/if}
          </div>
        {/each}
      </section>
    {/if}
    {#if otherOwners.length}
      <section class="panel">
        <h2>{playtime.length ? 'Other Owners' : 'Owners'}</h2>
        {@render ownerList(otherOwners)}
      </section>
    {/if}
    <section class="panel">
      <h2>DB Record</h2>
      <dl class="specs">
        <dt>Steam ID</dt><dd><a href={`https://store.steampowered.com/app/${game.appid}`} target="_blank" rel="noreferrer">[{game.appid}]</a></dd>
        <dt>Last Modified</dt><dd>{game.lastModifiedTime ? formatDateTime(game.lastModifiedTime) : 'Not available'}</dd>
      </dl>
    </section>
  </div>
</div>
{#key game.appid}
  <SteamAchievements appId={game.appid} />
{/key}
{/if}

<style>
  .manual-description { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
