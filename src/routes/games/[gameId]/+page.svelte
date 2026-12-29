<script lang="ts">
  import DOMPurify from 'dompurify'
  import { tick } from 'svelte'
  import { afterNavigate, invalidate, replaceState } from '$app/navigation'
  import { page } from '$app/state'
  import { priceText } from '#lib/catalog'
  import { fitHeader } from '#lib/get-proxy-image'
  import { formatDate, formatDateTime, formatPlaytime, calculateTotalPlaytime, getLastPlayedDate, getProxyImageUrl, gameService } from '#lib/services'
  import { cardLabel, findPlatform, platforms as registry, steamStore } from '#lib/platforms'
  import { useSession } from '#lib/session.svelte'
  import Availability from '#lib/ui/Availability.svelte'
  import OwnerActions from '#lib/ui/OwnerActions.svelte'
  import PartyInfo from './PartyInfo.svelte'
  import Storefronts from './Storefronts.svelte'
  import { steamGridLink, type SteamAchievement } from '#lib/game-service'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
  const session = useSession()
  let origin = $state<{ href: string; label: string }>()
  const destinations = new Map([
    ['/games', 'Catalog'], ['/wishlists', 'Wishlists'], ['/game-night', 'Game Night'], ['/admin', 'Manage Games'],
  ])
  let sort = $state<'playtime' | 'name'>('playtime')
  let expanded = $state<string[]>([])
  let editing = $state(false)
  let reviewMatch = $state(false)
  let editor = $state<{ isBusy: () => boolean }>()
  let editingParty = $state(false)
  let partyEdition = $state<string>()
  function closeEditor() {
    editing = false
    if (reviewMatch && page.url.searchParams.get('review') === 'igdb') {
      const url = new URL(page.url.href)
      url.searchParams.delete('review')
      void replaceState(url, page.state)
    }
    reviewMatch = false
  }
  async function openParty(id: string) {
    closeEditor()
    partyEdition = id
    editingParty = true
    await tick()
    document.getElementById('party-play')?.scrollIntoView({ block: 'start' })
  }
  let owners = $state<Awaited<PageProps['data']['owners']>>([])
  afterNavigate(({ from, type, to, ...navigation }) => {
    if (to?.route.id === '/games/[gameId]') {
      const review = to.url.searchParams.get('review') === 'igdb'
      if (from?.url.pathname === to.url.pathname) {
        if (review && !editing && !editingParty && from.url.searchParams.get('review') !== 'igdb')
          editing = reviewMatch = true
        return
      }
      const label = from?.route.id === '/admin' && review ? 'Admin' : from?.route.id && destinations.get(from.route.id)
      origin = label && from && (type === 'link' || ('delta' in navigation && Number(navigation.delta) > 0))
        ? { href: from.url.pathname + from.url.search + from.url.hash, label } : undefined
      expanded = []
      editing = reviewMatch = review
      editingParty = false
      partyEdition = undefined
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

  const edition = $derived(game.editions?.find(item => item.id === game.matchedEditionId))
  const appId = $derived(game.matchedEditionId ? game.matchedAppId ?? null : game.appid)
  const steamId = $derived(game.matchedAppId ?? appId)
  let failedArt = $state<string>()
  let failedPortrait = $state<string>()
  const website = $derived(game.website && URL.canParse(game.website) && /^https?:\/\//i.test(game.website) ? game.website : '')
  type AchievementPanel = typeof import('#lib/ui/SteamAchievements.svelte').default
  let schema = $state.raw<{ id: number; list: SteamAchievement[]; panel: AchievementPanel }>()
  const achievements = $derived(schema?.id === steamId ? schema : undefined)
  $effect(() => {
    const id = steamId
    schema = undefined
    if (!id || id < 1) return
    const controller = new AbortController()
    gameService.getAchievements(id, controller.signal).then(async list => {
      if (controller.signal.aborted || !list?.length) return
      const { default: panel } = await import('#lib/ui/SteamAchievements.svelte')
      if (!controller.signal.aborted) schema = { id, list, panel }
    }).catch(error => {
      if (!controller.signal.aborted) console.warn('Steam achievement list unavailable', error)
    })
    return () => controller.abort()
  })
  const igdbIds = $derived([...new Set([game.igdbId, ...(game.editions ?? []).map(edition => edition.igdbId)])]
    .filter((id): id is number => id != null && id > 0))
  const index = $derived(new Map(owners.map(user => [user.steamId, user])))
  const nativeStore = $derived(steamId ? steamStore($registry.entries, steamId) : undefined)
  const systemName = (id: string) => {
    const entry = $registry.entries.find(item => item.id === id && item.system)
    return entry?.systemLabel || entry?.name
  }
  const platforms = $derived.by(() => {
    const entries = $registry.entries
    const names = Object.entries(game.platforms ?? {}).filter(([, supported]) => supported)
      .map(([key]) => systemName(key))
    // The root's system flags span all editions. Include the exact platform
    // labels for the same editions, even when a console has no system flags.
    const copies = game.editions?.length && !edition ? game.editions : [game]
    for (const copy of copies) {
      const platform = findPlatform(entries, copy.platformName, 'platform')
      if (platform) names.push(platform.systemLabel || platform.name)
    }
    return [...new Set(names.filter(Boolean))]
  })
  const systemsLabel = $derived(game.editions?.length && !edition ? 'Systems across editions' : 'Systems')
  const requirements = $derived([
    { name: systemName('windows'), values: game.pcRequirements },
    { name: systemName('mac'), values: game.macRequirements },
    { name: systemName('linux'), values: game.linuxRequirements },
  ].filter(item => item.name && (item.values?.minimum || item.values?.recommended)))
  const hasExtra = $derived(game.portraitImage || game.detailedDescription?.trim() || game.aboutTheGame?.trim() ||
    game.categories?.length || requirements.length)
  const hasSpecs = $derived(platforms.length || game.releaseDate?.date || game.releaseDate?.comingSoon || game.developers?.length ||
    game.publishers?.length || game.controllerSupport || game.supportedLanguages || website)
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
  const platformLabel = $derived(cardLabel($registry.entries, game.platformName))
  const lastPlayed = $derived(getLastPlayedDate(game))
  const offer = $derived(game.bestOffer ?? game.steamOffer)
  const headline = $derived(offer ? { ...game, priceOverview: offer.price ?? undefined,
    priceObservation: { status: offer.status, country: offer.country ?? null, checkedAt: offer.observedAt ?? '' } } : game)
  const sale = $derived(headline.priceObservation?.status === 'priced' ? headline.priceOverview?.discountPercent ?? 0 : 0)
  const adminTools = $derived(session.canAdmin && appId ? import('#lib/ui/JobRunner.svelte') : null)

  function displayName(id: string) {
    const user = index.get(id)
    return user?.nickname || user?.username || `User ${id.slice(0, 8)}`
  }
  function ownerPlatforms(id: string) {
    if (game.ownerPlatforms?.[id]) return [...new Set(game.ownerPlatforms[id].map(name =>
      findPlatform($registry.entries, name, 'source')?.name ?? findPlatform($registry.entries, name, 'platform')?.name ?? name))]
    if (!game.ownedBy?.steamId?.includes(id)) return []
    const source = findPlatform($registry.entries, game.librarySource, 'source')?.name || nativeStore?.name || platformLabel
    return source ? [source] : []
  }
  function returnToList(event: MouseEvent) {
    if (!origin || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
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
  <ul class="owner-list">
    {#each entries as owner}
      <li>
        {#if owner.steamId}
          <a href={`/games?owner=${encodeURIComponent(owner.steamId)}`}>{owner.name}</a>
          {#if ownerPlatforms(owner.steamId).length} · {ownerPlatforms(owner.steamId).join(', ')}{/if}
        {:else}
          {owner.name}
        {/if}
        {#if owner.minutes != null} · {formatPlaytime(owner.minutes)}{/if}
      </li>
    {/each}
  </ul>
{/snippet}

{#snippet extraDetails()}
  {#if game.portraitImage && game.portraitImage !== failedPortrait}
    <img class="portrait-cover" src={getProxyImageUrl(game.portraitImage)} alt={(edition?.name || game.name) + ' cover'}
      width="180" height="270" loading="lazy" onerror={() => { failedPortrait = game.portraitImage ?? undefined }}>
  {/if}
  {#if game.detailedDescription?.trim()}<div class="description">{@html DOMPurify.sanitize(game.detailedDescription)}</div>{/if}
  {#if game.aboutTheGame?.trim() && game.aboutTheGame.trim() !== game.detailedDescription?.trim()}
    <details>
      <summary>About the Game</summary>
      <div class="description">{@html DOMPurify.sanitize(game.aboutTheGame)}</div>
    </details>
  {/if}
  {#if game.categories?.length}
    <div class="tag-list">{#each game.categories as category}<span>{category.description}</span>{/each}</div>
  {/if}
  {#if requirements.length}
    <h3>System Requirements</h3>
    {#each requirements as item}
      <div class="requirements">
        <strong>{item.name}</strong>
        {#if item.values?.minimum}<div>{@html cleanRequirements(item.values.minimum)}</div>{/if}
        {#if item.values?.recommended}
          <div>{#if !item.values.recommended.toLowerCase().includes('recommended')}<span>Recommended</span>{/if}
            {@html cleanRequirements(item.values.recommended)}
          </div>
        {/if}
      </div>
    {/each}
  {/if}
{/snippet}

{#snippet credits()}
  {#if game.developers?.length}<dt>Developers</dt><dd>{game.developers.join(', ')}</dd>{/if}
  {#if game.publishers?.length}<dt>Publishers</dt><dd>{game.publishers.join(', ')}</dd>{/if}
  {#if game.controllerSupport}<dt>Controller</dt><dd>{game.controllerSupport}</dd>{/if}
  {#if game.supportedLanguages}<dt>Languages</dt><dd>{@html DOMPurify.sanitize(game.supportedLanguages, { ALLOWED_TAGS: ['br', 'strong', 'i'] })}</dd>{/if}
  {#if website}<dt>Website</dt><dd><a href={website} target="_blank" rel="noreferrer">{new URL(website).hostname}</a></dd>{/if}
{/snippet}

{#snippet dbRecord()}
  <section class="panel">
    <h2>DB Record</h2>
    <dl class="specs">
      {#if appId}<dt>Steam ID</dt><dd><a href={`https://store.steampowered.com/app/${appId}`} target="_blank" rel="noreferrer">[{appId}]</a></dd>{/if}
      {#each igdbIds as id (id)}
        <dt>{id === game.igdbId ? 'IGDB ID' : 'Other edition IGDB ID'}</dt><dd>[{id}]</dd>
      {/each}
      {#if game.itadId}<dt>ITAD ID</dt><dd><a href={itadUrl(game.itadId)} target="_blank" rel="noreferrer">{game.itadId}</a></dd>{/if}
      <dt>Last Modified</dt><dd>{game.lastModifiedTime ? formatDateTime(game.lastModifiedTime) : 'Not available'}</dd>
    </dl>
    {#if steamId && game.igdbId}
      <p class="muted">Game details from Steam. Platforms and store links from <a href="https://www.igdb.com/" target="_blank" rel="noreferrer">IGDB</a>.</p>
    {/if}
  </section>
{/snippet}

<svelte:head><title>{game.name} · NerdHub</title></svelte:head>
<a class="return slide-link" href={origin?.href ?? '/games'} onclick={returnToList}>← Back to {origin?.label ?? 'Catalog'}</a>
{#await data.ownerError then failed}
  {#if failed}<p role="alert">Owner names are unavailable. <button onclick={() => invalidate('nerdhub:game-details')}>Retry</button></p>{/if}
{/await}
<section class="detail-hero">
  {#if game.headerImage && game.headerImage !== failedArt}<img onload={event => fitHeader(event.currentTarget)} onerror={() => { failedArt = game.headerImage ?? undefined }} src={getProxyImageUrl(game.headerImage)} alt={game.name} width="460" height="215" fetchpriority="high">{/if}
  <div>
    <div class="tag-list">{#each game.genres ?? [] as genre}<span>{genre.description}</span>{/each}</div>
    <div class="section-heading">
      <h1>{game.name}</h1>
      {#if session.canAdmin && game.id}
        <button type="button" disabled={editingParty || editor?.isBusy()} aria-expanded={editing}
          onclick={() => { if (editing) closeEditor(); else editing = true }}>Edit Game</button>
      {/if}
    </div>
    <p class="muted">{game.ownerCount} {game.ownerCount === 1 ? 'Owner' : 'Owners'}</p>
    {#each [game.headerCredit, game.portraitCredit] as credit, index}
      {#if credit?.source === 'SteamGridDB' && credit.imageId}
        <small class="art-credit">{index === 0 ? 'Header' : 'Portrait'} by {credit.author} on
          <a href={steamGridLink(credit.imageId, credit.steamGridType)} target="_blank" rel="noreferrer">SteamGridDB</a>
        </small>
      {/if}
    {/each}
    <Availability {game} />
    {#if game.editions?.length}
      <p class="muted">
        Showing {edition ? edition.name || 'selected edition' : 'the main edition'}{steamId ? ' · App ' + steamId : ''}.
        Owners are combined for this title.
        <a href="#merged-entries" data-sveltekit-replacestate>Compare platforms and stores by edition</a>
      </p>
    {/if}
    {#if steamId || game.bestOffer}
    {#if steamId && game.shortDescription}<p class="manual-description">{game.shortDescription}</p>{/if}
    <div class="pricing">
      {#if sale > 0}<span class="sale">−{sale}%</span>{#if headline.priceOverview?.initialFormatted}<s>{headline.priceOverview.initialFormatted}</s>{/if}{/if}
      <strong>{priceText(headline)}</strong> <small>{offer?.store ?? nativeStore?.name}</small>
      {#if offer?.observedAt}<small class="muted">Observed {formatDateTime(offer.observedAt)}</small>{/if}
      {#if offer?.expiry}<small>Ends {formatDateTime(offer.expiry)}</small>{/if}
    </div>
    {/if}
    {#if steamId || game.itadId}
    <nav aria-label="Game Links" class="detail-links">
      {#if steamId}
      {#if achievements}<a href="#achievements" data-sveltekit-replacestate>Achievements</a>{/if}
      {#if nativeStore}<a href={nativeStore.url} target="_blank" rel="noreferrer">{nativeStore.name}</a>{/if}
      <a href={`https://steamdb.info/app/${steamId}`} target="_blank" rel="noreferrer">SteamDB</a>
      <a href={`https://www.protondb.com/app/${steamId}`} target="_blank" rel="noreferrer">ProtonDB</a>
      {/if}
      {#if game.itadId}<a href={itadUrl(game.itadId)} target="_blank" rel="noreferrer">IsThereAnyDeal</a>{/if}
    </nav>
    {/if}
  </div>
</section>
{#if session.canAdmin && game.id && editing}
  {#key game.matchedEditionId ?? game.id}
    {#await import('./GameEditor.svelte')}
      <p role="status">Loading editor…</p>
    {:then { default: GameEditor }}
      <GameEditor bind:this={editor} {game} {owners} {reviewMatch} onParty={openParty} onClose={closeEditor} />
    {:catch}<p role="alert">Could not load the editor. Close it and try again.</p>{/await}
  {/key}
{/if}
<Storefronts {game} />
{#if game.id && (session.hasMemberAccess || game.partyPlay || game.editions?.some(edition => edition.partyPlay))}
  {#key game.id}
    <PartyInfo {game} initialEdition={partyEdition} member={session.hasMemberAccess} admin={session.canAdmin && !editing} bind:editing={editingParty} />
  {/key}
{/if}
{#if game.notes?.trim()}
  <section class="panel game-notes">
    <h2>Game Notes</h2>
    <p class="manual-description">{game.notes}</p>
  </section>
{/if}
{#if game.editions?.length}
  <section class="panel" id="merged-entries" aria-labelledby="merged-heading" tabindex="-1">
    <h2 id="merged-heading">Merged Entries</h2>
    <ul class="editions">
      {#each game.editions as edition (edition.id)}
        {@const selected = edition.id === (game.matchedEditionId ?? game.id)}
        {@const label = cardLabel($registry.entries, edition.platformName)}
        <li aria-current={selected ? 'page' : undefined}>
          {#if selected}
            <strong>{edition.name || game.name}</strong> <small class="muted">· Current edition</small>
          {:else}
            <a href={`/games/${edition.appid || edition.id}`} aria-describedby={'edition-' + edition.id}>{edition.name || game.name}</a>
          {/if}
          {#if label && edition.availability && !edition.availability.platforms.includes(label)} · {label}{/if}
          {#if edition.appid}
            {@const store = steamStore($registry.entries, edition.appid)}
            {#if store} · <a href={store.url} target="_blank" rel="noreferrer">{store.name}</a>{/if}
          {/if}
          {#if edition.itadId} · <a href={itadUrl(edition.itadId)} target="_blank" rel="noreferrer">IsThereAnyDeal</a>{/if}
          <div id={'edition-' + edition.id}><Availability game={edition} variant="edition" /></div>
        </li>
      {/each}
    </ul>
  </section>
{/if}
{#if !steamId}
  <div class="detail-panels">
    {#if game.shortDescription || game.igdbId || hasExtra || hasSpecs}
      <section class="panel">
        <h2>Game Details</h2>
        {#if game.shortDescription}<p class="manual-description">{game.shortDescription}</p>{/if}
        {@render extraDetails()}
        {#if hasSpecs}
          <dl class="specs">
            {#if platforms.length}<dt>{systemsLabel}</dt><dd>{platforms.join(' / ')}</dd>{/if}
            {#if game.releaseDate?.date || game.releaseDate?.comingSoon}
              <dt>First Release</dt><dd>{game.releaseDate?.date || 'Unknown'}{game.releaseDate?.comingSoon ? ' (Soon)' : ''}</dd>
            {/if}
            {@render credits()}
          </dl>
        {/if}
        {#if game.igdbId}<p class="muted">Metadata from <a href="https://www.igdb.com/" target="_blank" rel="noreferrer">IGDB</a></p>{/if}
      </section>
    {/if}
    {#if session.canReadOwners && gameOwners.length}
      <section class="panel">
        <h2>Owners</h2>
        {#if gameOwners.some(owner => owner.minutes != null)}
          <p>Total Playtime: {formatPlaytime(calculateTotalPlaytime(game))}</p>
        {/if}
        {@render ownerList(gameOwners)}
      </section>
    {/if}
    {#if igdbIds.length || game.itadId}{@render dbRecord()}{/if}
  </div>
{:else}
<div class="detail-panels">
  {#if hasExtra}
  <section class="panel">
    <h2>Game Details</h2>
    {@render extraDetails()}
  </section>
  {/if}
  <div class="details-side">
    {#if adminTools}
      {#await adminTools then { default: JobRunner }}
        {#key steamId}
          <section class="panel"><h2>Refresh Game Data</h2>
            <JobRunner title={`metadata for App ${steamId}`} label={`Start Metadata for App ${steamId}`} start={() => gameService.startGameInfoUpdate(steamId ?? undefined)} />
          </section>
        {/key}
      {/await}
    {/if}
    <section class="panel">
      <h2>Specs</h2>
      <dl class="specs">
        <dt>Acquisition Cost</dt><dd>{priceText(headline)}</dd>
        <dt>Launched</dt><dd>{game.releaseDate?.date || 'Unknown'}{game.releaseDate?.comingSoon ? ' (Soon)' : ''}</dd>
        {#if game.metacritic?.score}<dt>Rating</dt><dd>{game.metacritic.score}</dd>{/if}
        {#if platforms.length}<dt>{systemsLabel}</dt><dd>{platforms.join(' / ')}</dd>{/if}
        {@render credits()}
      </dl>
    </section>

    {#if session.canReadOwners && playtime.length}
      <section class="panel">
        <h2>Playtime Statistics</h2>
        <dl class="playtime-summary">
          <div><dt>Total Playtime</dt><dd>{formatPlaytime(calculateTotalPlaytime(game))}</dd></div>
          {#if lastPlayed}
            <div><dt>Last Played</dt><dd>{formatDate(lastPlayed)}</dd></div>
          {/if}
        </dl>
        <div class="section-heading">
          <h3>Players ({playtime.length})</h3>
          <label>Sort: <select bind:value={sort}><option value="playtime">Playtime</option><option value="name">Name</option></select></label>
        </div>
        {#each playtime as [id, time] (id)}
          {@const open = expanded.includes(id)}
          <div class="playtime-player">
            <div class="section-heading">
              <button class="player-toggle" aria-expanded={open} onclick={() => {
                expanded = open ? expanded.filter(value => value !== id) : [...expanded, id]
              }}>
                <span class="player-chevron" aria-hidden="true"></span>
                <span>
                  <strong>{displayName(id)}</strong> · {formatPlaytime(time.playtime_forever)}
                  {#if time.rtime_last_played > 0}
                    <span class="muted player-date">Last Played {formatDate(time.rtime_last_played * 1000)}</span>
                  {/if}
                </span>
              </button>
              <OwnerActions steamId={id} user={index.get(id)} name={displayName(id)} />
            </div>
            {#if open}
              {@const stores = ownerPlatforms(id)}
              <div class="platform-breakdown">
                <h4>Platform Breakdown</h4>
                {#if stores.length}
                  <div class="tag-list">{#each stores as store}<span>{store}</span>{/each}</div>
                {:else}<p class="muted">No ownership platform recorded.</p>{/if}
              </div>
            {/if}
          </div>
        {/each}
      </section>
    {/if}
    {#if session.canReadOwners && otherOwners.length}
      <section class="panel">
        <h2>{playtime.length ? 'Other Owners' : 'Owners'}</h2>
        {@render ownerList(otherOwners)}
      </section>
    {/if}
    {@render dbRecord()}
  </div>
</div>
{/if}
{#if steamId && achievements}
  <!-- A refreshed game can have different Steam owners for the same app.
       Reset player progress and its observer while keeping the cached schema. -->
  {#key game}
    <achievements.panel appId={steamId} achievements={achievements.list} />
  {/key}
{/if}

<style>
  #merged-entries { scroll-margin-top: 1rem; }
  .editions { list-style: none; margin: 0; padding: 0; }
  .editions li + li { border-top: 1px solid var(--line); margin-top: .75rem; padding-top: .75rem; }
  .art-credit { display: block; overflow-wrap: anywhere; color: var(--muted); }
  .portrait-cover { display: block; max-width: 100%; object-fit: contain; margin: 0 auto 1rem; }
  .playtime-summary {
    display: flex; flex-wrap: wrap; gap: .75rem 2rem;
    margin: 0 0 1rem; padding: .75rem 1rem;
    border-inline-start: 3px solid var(--gold); border-radius: .5rem; background: var(--hover);
  }
  .playtime-summary dt { color: var(--muted); font-size: var(--text-small); }
  .playtime-summary dd { margin: .15rem 0 0; font-size: var(--text-subtitle); font-weight: 700; }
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
  .platform-breakdown h4, .platform-breakdown p { margin: 0 0 .35rem; }
  .owner-list, .platform-breakdown .tag-list span { overflow-wrap: anywhere; }
  .manual-description { white-space: pre-wrap; overflow-wrap: anywhere; }
  .game-notes { margin-block: 1.1rem; }
</style>
