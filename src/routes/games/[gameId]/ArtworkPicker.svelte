<script lang="ts">
  import { onDestroy } from 'svelte'
  import { loadArt, type Candidate, type Choice, type Editor } from '#lib/game-editor'
  import { fitHeader, getProxyImageUrl } from '#lib/get-proxy-image'
  import { steamGridLink } from '#lib/game-service'
  import SteamGridPicker from './SteamGridPicker.svelte'

  let { editor, header = $bindable(), portrait = $bindable(), uploading = $bindable(false), onchange }: {
    editor: Editor; header?: Choice; portrait?: Choice; uploading: boolean; onchange: () => void
  } = $props()
  const game = $derived(editor.edition)
  const slots = ['header', 'portrait'] as const
  type Slot = (typeof slots)[number]
  const title = { header: 'Header', portrait: 'Portrait' }
  const controller = new AbortController()
  onDestroy(() => controller.abort())
  let options = $state<Candidate[]>()
  let loading = $state(false)
  let filter = $state('')
  let error = $state('')
  let uploadError = $state('')
  const visible = $derived(options?.filter(item => [item.source, item.imageId, item.width + '×' + item.height]
    .join(' ').toLowerCase().includes(filter.trim().toLowerCase())))
  function pick(slot: Slot, next?: Choice) {
    if (slot === 'header') header = next
    else portrait = next
    uploadError = ''
    onchange()
  }

  async function upload(slot: Slot, file?: File) {
    if (!file) return
    uploadError = ''
    if (file.size > 8 * 1024 * 1024 || !file.size) {
      uploadError = 'Choose a nonempty image up to 8 MB.'
      return
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      uploadError = 'Choose a still JPEG, PNG or WebP image.'
      return
    }
    uploading = true
    try {
      const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = reject
        reader.readAsDataURL(file)
      })
      const image = new Image()
      image.src = url
      await image.decode()
      if (Math.max(image.naturalWidth, image.naturalHeight) > 8192 || image.naturalWidth * image.naturalHeight > 24000000) {
        uploadError = 'Choose an image of at most 24 megapixels and 8,192 pixels per side.'
        return
      }
      pick(slot, { url, label: 'Upload · ' + file.name, edit: { action: 'upload', upload: url.split(',')[1] } })
    } catch {
      uploadError = 'This file could not be decoded. Choose a different image. Your saved artwork is unchanged.'
    } finally {
      uploading = false
    }
  }

  async function search() {
    loading = true
    error = ''
    try {
      const { items } = await loadArt(game.id, controller.signal)
      options = items[0]?.candidates ?? []
    } catch (failure) {
      if (!controller.signal.aborted) error = failure instanceof Error ? failure.message : 'Could not load IGDB images.'
    } finally {
      loading = false
    }
  }
  function select(slot: Slot, item: Candidate) {
    pick(slot, { url: item.url, label: item.source + ' · ' + item.imageId,
      edit: { action: 'select', igdbId: game.igdbId!, imageId: item.imageId } })
  }
</script>

{#snippet image(url: string, slot: Slot, caption: string)}
  <figure>
    <img class:portrait={slot === 'portrait'} alt={caption} src={getProxyImageUrl(url)} onload={event => {
      const img = event.currentTarget as HTMLImageElement
      img.hidden = false
      if (slot === 'header') fitHeader(img)
      if (img.nextElementSibling) img.nextElementSibling.textContent = img.naturalWidth + ' × ' + img.naturalHeight
    }} onerror={event => {
      const img = event.currentTarget as HTMLImageElement
      img.hidden = true
      if (event.currentTarget.nextElementSibling) event.currentTarget.nextElementSibling.textContent = 'Preview unavailable'
    }}>
    <figcaption></figcaption>
  </figure>
{/snippet}

<p>Still JPEG, PNG or WebP, up to 8 MB per image.</p>
<div class="slots">
  {#each slots as slot}
    {@const name = title[slot]}
    {@const primary = slot === 'header'}
    {@const field = primary ? 'headerImage' : 'portraitImage'}
    {@const saved = game[field]}
    {@const credit = saved ? (primary ? editor.headerArt : editor.portraitArt) : null}
    {@const manual = editor.manualFields.includes(field)}
    {@const provider = manual ? undefined : editor.sources[field]}
    {@const source = credit?.source ?? (!saved ? 'Empty' : saved.startsWith('/api/') ? 'Local artwork' : provider ?? 'Existing artwork')}
    {@const choice = primary ? header : portrait}
    {@const url = choice ? choice.url : saved}
    <div class="slot control-stack">
      <h3>{primary ? 'Wide Header' : 'Portrait Cover'}</h3>
      <small>{primary ? 'Shown on catalog cards and at the top of the game page.'
        : 'Optional vertical box art in Game Details. Discord uses it when there’s no header.'}</small>
      <small>
        {choice?.label ?? source}
        {#if !choice && credit?.source === 'SteamGridDB' && credit.imageId}
          · <a href={steamGridLink(credit.imageId, credit.steamGridType)} target="_blank" rel="noreferrer">{credit.author}</a>
        {:else if !choice && credit?.imageId} · {credit.imageId}{/if}
        {#if !choice && source.startsWith('IGDB')}
          {#if credit?.igdbId}
            · From IGDB game {credit.igdbId}
            {#if game.igdbId && game.igdbId !== credit.igdbId}
              · <strong>Edition now linked to IGDB {game.igdbId}</strong>
            {/if}
          {:else}
            · Original game ID unknown
          {/if}
        {/if}
        {#if !choice && credit?.width} · {credit.width} × {credit.height} {credit.source === 'Upload' || credit.source === 'SteamGridDB' ? 'stored' : 'original'}{/if}
        {#if choice} · Pending save{:else if manual} · Manual{/if}
      </small>
      {#key url}
        {#if url}{@render image(url, slot, name + ' preview')}
        {:else}<div class="empty">No {slot} selected</div>{/if}
      {/key}
      {#if choice && saved}
        <details><summary>Saved {name}</summary>{@render image(saved, slot, 'Saved ' + slot)}</details>
      {/if}
      <label>Upload {name}
        <input type="file" disabled={uploading} accept="image/jpeg,image/png,image/webp" onchange={event => {
          const input = event.currentTarget
          void upload(slot, input.files?.[0])
          input.value = ''
        }}>
      </label>
      <div class="actions">
        {#if url}
          <button type="button" disabled={uploading} onclick={() => pick(slot, { edit: { action: 'remove' }, label: 'Remove' })}>Remove {name}</button>
        {/if}
        {#if Object.hasOwn(editor.defaults, field)}
          <button type="button" disabled={uploading} onclick={() => pick(slot, {
            edit: 'restore', label: 'Restore ' + (editor.sources[field] || 'previous value'), url: editor.defaults[field] ?? undefined,
          })}>Restore {name}</button>
        {/if}
        {#if choice}<button type="button" disabled={uploading} onclick={() => pick(slot)}>Undo {name} Change</button>{/if}
      </div>
    </div>
  {/each}
</div>
{#if uploadError}<p class="error" role="alert">{uploadError}</p>{/if}
{#if editor.steamGridDbEnabled}
  {#key game.id}
    <SteamGridPicker {game} {pick} {uploading} />
  {/key}
{/if}
{#if editor.igdbEnabled && game.igdbId}
  <button type="button" disabled={loading} onclick={search}>
    {loading ? 'Loading artwork…' : 'Find Artwork for IGDB ' + game.igdbId}
  </button>
  {#if error}<p class="error" role="alert">{error} You can still upload an image.</p>{/if}
  {#if options}
    <label>Search Artwork <input type="search" bind:value={filter} placeholder="Source, image ID or resolution"
      oninput={event => event.stopPropagation()} onkeydown={event => { if (event.key === 'Enter') event.preventDefault() }}></label>
    <div class="alternatives">
      {#each visible ?? [] as item (item.imageId)}
        <div class="slot">
          {@render image(item.url, item.source === 'IGDB cover' ? 'portrait' : 'header', item.source + ' ' + item.imageId)}
          <p>{item.source} · {item.imageId}</p>
          <small>{item.width} × {item.height}{item.suitable ? ' · Fits header' : ''}</small>
          <div class="actions">
            <button type="button" disabled={uploading} onclick={() => select('header', item)}>Use as Header</button>
            {#if item.source === 'IGDB cover' || item.width < item.height}
              <button type="button" disabled={uploading} onclick={() => select('portrait', item)}>Use as Portrait</button>
            {/if}
          </div>
        </div>
      {:else}
        <p>No matching images. Try a different filter or upload an image.</p>
      {/each}
    </div>
  {/if}
{:else}
  <small>{editor.igdbEnabled ? 'Link an IGDB game to see its artwork.' : 'IGDB is not configured. Uploads are available.'}</small>
{/if}

<style>
  .slots, .alternatives { display: grid; gap: 1rem; margin-block: .75rem; }
  .slots { grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr)); align-items: start; }
  .alternatives { grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr)); }
  .slot { border: 1px solid var(--line); padding: .75rem; border-radius: .5rem; min-width: 0; overflow-wrap: anywhere; }
  figure, h3 { margin: 0; }
  figcaption { color: var(--muted); font-size: var(--text-small); }
  input { max-width: 100%; }
  img, .empty { width: 100%; max-width: 460px; background: var(--hover); aspect-ratio: 460 / 215; object-fit: contain; border-radius: .4rem; }
  figure img:global(.wide-art) { object-fit: cover; }
  .empty { display: grid; place-items: center; color: var(--muted); }
  .portrait { max-width: 144px; aspect-ratio: 2/3; }
</style>
