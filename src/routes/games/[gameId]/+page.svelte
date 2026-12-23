<script lang="ts">
  import DOMPurify from 'dompurify'
  import { afterNavigate } from '$app/navigation'
  import { getCatalogLocation, priceText } from '#lib/catalog'
  import { formatDate, formatDateTime, formatPlaytime, calculateTotalPlaytime, getLastPlayedDate, getProxyImageUrl, gameService } from '#lib/services'
  import { useSession } from '#lib/session.svelte'
  import OwnerActions from '#lib/ui/OwnerActions.svelte'
  import SteamAchievements from '#lib/ui/SteamAchievements.svelte'
  import Storefronts from './Storefronts.svelte'
  import GameEditor from './GameEditor.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
  const session = useSession()
  let fromCatalog = $state(false)
  let sort = $state<'playtime' | 'name'>('playtime')
  let expanded = $state<string[]>([])
  let editing = $state(false)
  let owners = $state<Awaited<PageProps['data']['owners']>>([])
  afterNavigate(({ from, type, to }) => {
    if (to?.route.id === '/games/[gameId]') {
      fromCatalog = from?.route.id === '/games' && type === 'link'
      expanded = []
      editing = false
    }
  })
  $effect(() => {
    let active = true
    void data.owners.then(value => { if (active) owners = value })
    return () => { active = false }
  })
  const game = $derived(data.game)
  function itadUrl(id: string) {
    return `https://isthereanydeal.com/game/id:${encodeURIComponent(id)}/info/`
  }

  const appId = $derived(game.appid)
  const igdbIds = $derived([...new Set([game.igdbId, ...(game.editions ?? []).map(edition => edition.igdbId)])]
    .filter((id): id is number => id != null && id > 0))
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
  const adminTools = $derived(session.canAdmin && appId ? import('#lib/ui/JobRunner.svelte') : null)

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

{#snippet dbRecord()}
  <section class="panel">
    <h2>DB Record</h2>
    <dl class="specs">
      {#if appId}<dt>Steam ID</dt><dd><a href={`https://store.steampowered.com/app/${appId}`} target="_blank" rel="noreferrer">[{appId}]</a></dd>{/if}
      {#each igdbIds as id (id)}<dt>IGDB ID</dt><dd>[{id}]</dd>{/each}
      {#if game.itadId}<dt>ITAD ID</dt><dd><a href={itadUrl(game.itadId)} target="_blank" rel="noreferrer">{game.itadId}</a></dd>{/if}
      <dt>Last Modified</dt><dd>{game.lastModifiedTime ? formatDateTime(game.lastModifiedTime) : 'Not available'}</dd>
    </dl>
  </section>
{/snippet}

<svelte:head><title>{game.name} · NerdHub</title></svelte:head>
<a class="return" href={getCatalogLocation()} onclick={backToCatalog}>← Back to Catalog</a>
<section class="detail-hero">
  {#if game.headerImage}<img class:portrait-cover={game.headerImage.startsWith('https://images.igdb.com/')} src={getProxyImageUrl(game.headerImage)} alt={game.name} width="460" height="215" fetchpriority="high">{/if}
  <div>
    <div class="tag-list">{#each game.genres ?? [] as genre}<span>{genre.description}</span>{/each}</div>
    <div class="section-heading">
      <h1>{game.name}</h1>
      {#if session.canAdmin && game.id}<button type="button" aria-expanded={editing} onclick={() => { editing = !editing }}>Edit game</button>{/if}
    </div>
    {#if platformAndSource}<p>{platformAndSource}</p>{/if}
    {#if game.appid}
    {#if game.shortDescription}<p class="manual-description">{game.shortDescription}</p>{/if}
    <div class="pricing">
      {#if sale > 0}<span class="sale">−{sale}%</span>{#if game.priceOverview?.initialFormatted}<s>{game.priceOverview.initialFormatted}</s>{/if}{/if}
      <strong>{priceText(game)}</strong> <small>Steam</small>
    </div>
    {/if}
    {#if game.appid || game.itadId}
    <nav aria-label="Game links" class="detail-links">
      {#if game.appid}
      <a href="#achievements">Achievements</a>
      <a href={`https://store.steampowered.com/app/${game.appid}`} target="_blank" rel="noreferrer">Steam</a>
      <a href={`https://steamdb.info/app/${game.appid}`} target="_blank" rel="noreferrer">SteamDB</a>
      <a href={`https://www.protondb.com/app/${game.appid}`} target="_blank" rel="noreferrer">ProtonDB</a>
      {/if}
      {#if game.itadId}<a href={itadUrl(game.itadId)} target="_blank" rel="noreferrer">IsThereAnyDeal</a>{/if}
    </nav>
    {/if}
  </div>
</section>
{#if session.canAdmin && game.id && editing}
  {#key game.id}
    <GameEditor {game} onClose={() => { editing = false }} />
  {/key}
{/if}
<Storefronts {game} />
<section class="panel game-notes">
  <h2>Game notes</h2>
  {#if game.notes}<p class="manual-description">{game.notes}</p>{:else}<p class="muted">No notes yet.</p>{/if}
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
          {#if edition.itadId} · <a href={itadUrl(edition.itadId)} target="_blank" rel="noreferrer">IsThereAnyDeal</a>{/if}
        </li>
      {/each}
    </ul>
  </section>
{/if}
{#if !game.appid}
  <div class="detail-panels">
    {#if game.shortDescription || game.igdbId}
      <section class="panel">
        <h2>Game details</h2>
        {#if game.shortDescription}<p class="manual-description">{game.shortDescription}</p>{/if}
        {#if game.releaseDate?.date || game.developers?.length || game.publishers?.length}
          <dl class="specs">
            {#if game.releaseDate?.date}<dt>First release</dt><dd>{game.releaseDate.date}</dd>{/if}
            {#if game.developers?.length}<dt>Developers</dt><dd>{game.developers.join(', ')}</dd>{/if}
            {#if game.publishers?.length}<dt>Publishers</dt><dd>{game.publishers.join(', ')}</dd>{/if}
          </dl>
        {/if}
        {#if game.igdbId}<p class="muted">Metadata from <a href="https://www.igdb.com/" target="_blank" rel="noreferrer">IGDB</a></p>{/if}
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
    {#if igdbIds.length || game.itadId}{@render dbRecord()}{/if}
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
        <dl class="playtime-summary">
          <div><dt>Total playtime</dt><dd>{formatPlaytime(calculateTotalPlaytime(game))}</dd></div>
          {#if lastPlayed}
            <div><dt>Last played</dt><dd>{formatDate(lastPlayed)}</dd></div>
          {/if}
        </dl>
        <div class="section-heading">
          <h3>Players ({playtime.length})</h3>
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
              <button class="player-toggle" aria-expanded={open} onclick={() => {
                expanded = open ? expanded.filter(value => value !== id) : [...expanded, id]
              }}>
                <span class="player-chevron" aria-hidden="true"></span>
                <span>
                  <strong>{displayName(id)}</strong> · {formatPlaytime(time.playtime_forever)}
                  {#if time.rtime_last_played > 0}
                    <span class="muted player-date">Last played {formatDate(time.rtime_last_played * 1000)}</span>
                  {/if}
                </span>
              </button>
              <OwnerActions steamId={id} user={index.get(id)} name={displayName(id)} />
            </div>
            {#if open}
              <div class="platform-breakdown">
                <h4>Platform breakdown</h4>
                {#if values.length}<dl class="specs">{#each values as [label, minutes]}
                  <dt>{label}</dt><dd>{formatPlaytime(minutes)}</dd>
                {/each}</dl>{:else}<p class="muted">No platform-specific data available.</p>{/if}
              </div>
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
    {@render dbRecord()}
  </div>
</div>
{#key game.appid}
  <SteamAchievements appId={game.appid} />
{/key}
{/if}

<style>
  .return { position: relative; padding-block-end: .2rem; text-decoration: none; }
  .return::after {
    content: '';
    position: absolute;
    inset: auto 0 0;
    height: 2px;
    background: currentColor;
    transform: scaleX(0);
    transform-origin: left;
  }
  .return:is(:hover, :focus-visible)::after { transform: scaleX(1); }
  @media (prefers-reduced-motion: no-preference) {
    .return::after { transition: transform .3s ease; }
  }
  .playtime-summary {
    display: flex; flex-wrap: wrap; gap: .75rem 2rem;
    margin: 0 0 1rem; padding: .75rem 1rem;
    border-inline-start: 3px solid var(--gold); border-radius: .5rem; background: var(--hover);
  }
  .playtime-summary dt { color: var(--muted); font-size: .92rem; }
  .playtime-summary dd { margin: .15rem 0 0; font-size: 1.2rem; font-weight: 700; }
  .playtime-summary + .section-heading h3 { margin: 0; }
  .player-toggle {
    display: flex; align-items: baseline; gap: .55rem; flex: 1 1 11rem; min-width: 0;
    text-align: start; overflow-wrap: anywhere;
  }
  .player-toggle:hover { background: var(--hover); }
  .player-chevron {
    width: .45em; height: .45em; flex: none; border-inline-end: .12em solid var(--gold);
    border-block-start: .12em solid var(--gold); transform: rotate(45deg);
  }
  .player-toggle[aria-expanded='true'] .player-chevron { transform: rotate(135deg); }
  .player-date { display: block; margin-top: .15rem; }
  .platform-breakdown { padding: .65rem .85rem 0; }
  .platform-breakdown h4, .platform-breakdown dl, .platform-breakdown p { margin: 0 0 .35rem; }
  .detail-hero .portrait-cover { object-fit: contain; object-position: left center; }
  .manual-description { white-space: pre-wrap; overflow-wrap: anywhere; }
  .game-notes { margin-block: 1.1rem; }
</style>
