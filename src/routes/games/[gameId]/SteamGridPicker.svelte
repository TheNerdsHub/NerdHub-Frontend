<script lang="ts">
  import { onDestroy, untrack } from 'svelte'
  import { HttpError } from '#lib/api'
  import { gridOptions, gridPreview, searchGrid, type Choice, type Editor, type GridImage, type GridMatch } from '#lib/game-editor'
  import { fitHeader, getProxyImageUrl } from '#lib/get-proxy-image'
  import { steamGridLink } from '#lib/game-service'

  type Slot = 'header' | 'portrait'
  type Kind = Slot | 'hero'
  let { game, pick, uploading }: {
    game: Editor['edition']; pick: (slot: Slot, next: Choice) => void; uploading: boolean
  } = $props()
  let title = $state(untrack(() => game.name ?? ''))
  let matches = $state<GridMatch[]>()
  let images = $state<GridImage[]>()
  let selected = $state<GridMatch>()
  let kind = $state<Kind>('header')
  let browsing = $state(false)
  const slot = $derived<Slot>(kind === 'hero' ? 'header' : kind)
  let fallback = $state('')
  let filterInfo = $state('')
  let error = $state('')
  let busy = $state(false)
  let visible = $state(6)
  let nextPage = $state<number>()
  let status = $state<Record<string, string | false>>({})
  const controller = new AbortController()
  onDestroy(() => controller.abort())

  async function load(request: () => Promise<void>, append = false) {
    if (busy) return
    busy = true
    error = ''
    if (!append) {
      images = nextPage = undefined
      fallback = filterInfo = ''
      visible = 6
      status = {}
    }
    try {
      await request()
    } catch (failure) {
      if (!controller.signal.aborted) {
        error = failure instanceof HttpError && !failure.message.startsWith('GET /')
          ? failure.message : 'Could not load SteamGridDB. Please try again.'
      }
    } finally {
      busy = false
    }
  }
  function search() {
    if (!title.trim()) return
    void load(async () => {
      browsing = false
      matches = undefined
      matches = await searchGrid(game.id, title.trim(), controller.signal)
    })
  }
  function browse(next: Kind, match?: GridMatch, page = 0, tryHeroes = false) {
    void load(async () => {
      browsing = true
      selected = match
      kind = next
      let result = await gridOptions(game.id, next, controller.signal, match, page)
      if (tryHeroes && !result.items.length && !result.hasMore) {
        fallback = result.filterInfo ? 'Header grids excluded by the artwork checks — ' + result.filterInfo + '.'
          : 'SteamGridDB returned no horizontal grids.'
        kind = 'hero'
        result = await gridOptions(game.id, kind, controller.signal, match)
      }
      filterInfo = result.filterInfo ?? ''
      const previous = images ?? []
      const seen = new Set(previous.map(item => item.id))
      images = [...previous, ...result.items.filter(item => !seen.has(item.id))]
      visible = previous.length + 6
      nextPage = result.hasMore ? page + 1 : undefined
    }, page > 0)
  }
  function showMore() {
    if (images && visible < images.length) visible += 6
    else if (nextPage !== undefined) browse(kind, selected, nextPage)
  }
  function use(item: GridImage) {
    if (!status[item.previewToken]) return
    pick(slot, { edit: { action: 'steamgriddb', imageId: item.previewToken },
      label: 'SteamGridDB · ' + item.author, url: gridPreview(game.id, item) })
  }
</script>

{#snippet buttons(match?: GridMatch)}
  <div class="actions">
    <button type="button" disabled={busy} onclick={() => browse('header', match, 0, true)}>Find Headers</button>
    <button type="button" disabled={busy} onclick={() => browse('portrait', match)}>Find Portraits</button>
  </div>
{/snippet}

<details>
  <summary>Find Artwork on SteamGridDB</summary>
  <p>Headers can use horizontal grids or wider Heroes. Portraits are vertical covers for Game Details.
    Picking artwork leaves your linked store and metadata unchanged.</p>
  {#if game.appid}
    <div class="row">
      <strong>Steam App {game.appid}</strong>
      {@render buttons()}
    </div>
  {/if}
  <div class="actions search">
    <label>SteamGridDB Title
      <input type="search" maxlength="200" bind:value={title} disabled={busy}
        oninput={event => {
          event.stopPropagation()
          matches = images = undefined
          browsing = false
          error = ''
        }}
        onkeydown={event => {
          if (event.key === 'Enter') {
            event.preventDefault()
            search()
          }
        }}>
    </label>
    <button type="button" disabled={busy || !title.trim()} onclick={search}>Search SteamGridDB</button>
  </div>
  {#if matches}
    {#each matches as match (match.game.id)}
      <div class="row">
        <div>
          <strong>{match.game.name}</strong>
          {#if match.game.release_date} ({new Date(match.game.release_date * 1000).getUTCFullYear()}){/if}
          <small> · #{match.game.id}{match.game.verified ? ' · Verified' : ''}</small>
        </div>
        {@render buttons(match)}
      </div>
    {:else}
      <p>No matching games. Try another title or upload an image.</p>
    {/each}
  {/if}
  {#if busy}<p role="status">Loading SteamGridDB…</p>{/if}
  {#if error}<p role="alert" class="error">{error} You can still upload an image.</p>{/if}
  {#if browsing}
    <h4>{slot === 'header' ? 'Headers' : 'Portraits'} for {selected?.game.name ?? 'Steam App ' + game.appid}</h4>
    {#if slot === 'header'}
      <div class="actions" role="group" aria-label="Header artwork">
        <button type="button" disabled={busy} aria-pressed={kind === 'header'} onclick={() => browse('header', selected)}>Horizontal Grids</button>
        <button type="button" disabled={busy} aria-pressed={kind === 'hero'} onclick={() => browse('hero', selected)}>Heroes</button>
      </div>
      {#if fallback}<p>{fallback} Switched to Heroes.</p>{/if}
      {#if kind === 'hero'}<small>Extra-wide Heroes can leave space above and below the image on cards.</small>{/if}
    {/if}
  {/if}
  {#if images}
    {#if filterInfo}<p role="status">Excluded by the artwork checks — {filterInfo}.</p>{/if}
    {#if images.length}<small>Save within 20 minutes to keep your selection.</small>{/if}
    <div class="grid">
      {#each images.slice(0, visible) as item (item.previewToken)}
        <div class="result control-stack">
          {#if status[item.previewToken] !== false}
            <img class:portrait={slot === 'portrait'} src={getProxyImageUrl(gridPreview(game.id, item))}
              alt={'SteamGridDB ' + slot + ' by ' + item.author}
              onload={event => {
                const image = event.currentTarget as HTMLImageElement
                if (slot === 'header') fitHeader(image)
                status[item.previewToken] = image.naturalWidth + ' × ' + image.naturalHeight
              }} onerror={() => { status[item.previewToken] = false }}>
          {/if}
          <small>
            <a href={steamGridLink(item.id, kind)} target="_blank" rel="noreferrer">{item.author}</a>
            · {status[item.previewToken] === false ? 'Preview unavailable' : status[item.previewToken] || 'Checking image…'}
          </small>
          {#if status[item.previewToken] === false}
            <button type="button" onclick={() => { delete status[item.previewToken] }}>Retry Preview</button>
          {/if}
          <button type="button" disabled={!status[item.previewToken] || uploading} onclick={() => use(item)}>
            {slot === 'header' ? 'Use as Header' : 'Use as Portrait'}
          </button>
        </div>
      {:else}
        <p>{nextPage !== undefined ? 'No usable artwork on this page. More results are available.'
          : kind === 'header' ? 'No usable horizontal grids. Try Heroes.'
          : 'No usable artwork found. Try another game or upload an image.'}</p>
      {/each}
    </div>
    {#if images.length > visible || nextPage !== undefined}
      <button type="button" disabled={busy} onclick={showMore}>Show More Artwork</button>
    {/if}
  {/if}
</details>

<style>
  details { border: 1px solid var(--line); padding: .85rem; border-radius: .5rem; margin-block: .75rem; overflow-wrap: anywhere; }
  summary { cursor: pointer; font-weight: 600; }
  button[aria-pressed="true"] { color: var(--accent); border-color: currentColor; }
  .row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .75rem; padding-block: .7rem; border-top: 1px solid var(--line); }
  .search { align-items: end; margin-block: .75rem; }
  .search label { flex: 1 1 14rem; min-width: 0; }
  .search input { width: 100%; }
  .grid { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr)); margin-block: .75rem; }
  .result { align-content: end; min-width: 0; }
  img { width: 100%; aspect-ratio: 460 / 215; object-fit: contain; border-radius: .4rem; }
  img:global(.wide-art) { object-fit: cover; }
  img.portrait { max-width: 144px; margin: auto; aspect-ratio: 2 / 3; }
</style>
