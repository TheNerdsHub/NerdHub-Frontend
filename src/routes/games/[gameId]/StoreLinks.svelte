<script lang="ts">
  import { tick } from 'svelte'
  import type { Editor, Link, StoreDraft, storePreview } from '#lib/game-editor'
  import { findPlatform, platforms, steamStore } from '#lib/platforms'
  import PlatformField from '#lib/ui/PlatformField.svelte'
  import StoreSuggestions from './StoreSuggestions.svelte'

  let { editor, stores = $bindable(), preview, resetting, busy, onchange, onrestore }: {
    editor: Editor; stores: StoreDraft; preview: ReturnType<typeof storePreview>
    resetting: boolean; busy: boolean; onchange: () => void; onrestore: () => void
  } = $props()
  const game = $derived(editor.edition)
  const native = $derived(steamStore($platforms.entries, game.appid ?? 0))
  const automaticLinks = $derived(preview.visible.filter(row => !native || row.storeId !== native.storeId))
  const existing = $derived([...stores.manual, ...preview.visible.filter(row => row.url?.startsWith('https://'))])
  const atLimit = $derived(stores.manual.length >= 40)
  const storeId = (row: Link) => findPlatform($platforms.entries, row.name, 'store')?.id
  const saved = (id: string) => game.storefronts?.find(row => row.source === 'Manual' && row.storeId === id)
  function label(id: string) {
    const entry = $platforms.entries.find(row => row.id === id)
    return entry?.storeLabel || entry?.name || id
  }
  let rows: HTMLDivElement
  async function addManual(link: Link) {
    if (atLimit) return
    stores.manual.push({ name: link.name, url: link.url })
    onchange()
    await tick()
    const last = rows?.lastElementChild
    last?.querySelector<HTMLInputElement>(link.name ? 'input[type="url"]' : 'input')?.focus()
  }
  function hide(id: string) {
    if (!stores.excludedStoreIds.includes(id)) stores.excludedStoreIds.push(id)
    onchange()
  }
  function allow(id: string) {
    stores.excludedStoreIds = stores.excludedStoreIds.filter(item => item !== id)
    onchange()
  }
  function undoHidden(id: string) {
    const original = saved(id)
    if (original?.url) void addManual({ name: original.name, url: original.url })
    allow(id)
  }
  function remove(index: number, useAutomatic: boolean) {
    const id = storeId(stores.manual[index])
    stores.manual.splice(index, 1)
    if (id && useAutomatic) allow(id)
    else if (id && saved(id)) hide(id)
    else onchange()
  }
</script>

<p>IGDB links refresh automatically. A manual link replaces only that store’s result. Hidden stores stay hidden on refresh.</p>
{#if editor.storeLinksCleared}
  <p>All automatic links were previously cleared. Restore Store Links to use all results, or edit these links to resume discovery with individual exclusions.</p>
{/if}
<fieldset class="control-stack" disabled={resetting}>
  {#if native}
    <p><a href={native.url} target="_blank" rel="noreferrer">{native.name} ↗</a> uses Steam App {game.appid}. Its link is fixed to this edition.</p>
  {/if}
  {#if automaticLinks.length}
    <h3>From IGDB</h3>
    {#each automaticLinks as row}
      <div class="automatic">
        <div>
          <strong>{row.name}</strong>
          {#if row.url?.startsWith('https://')}
            <a href={row.url} target="_blank" rel="noreferrer">{row.url} ↗</a>
          {:else}<small>Product {row.productId || 'identified'} · No direct link</small>{/if}
        </div>
        {#if row.storeId}
          {@const id = row.storeId}
          <div class="actions">
            <button type="button" disabled={atLimit || $platforms.entries.some(entry => entry.id === id && entry.retired)} aria-label={'Edit Link for ' + row.name}
              onclick={() => addManual({ name: row.name, url: row.url ?? '' })}>Edit Link</button>
            <button type="button" aria-label={'Hide ' + row.name} onclick={() => hide(id)}>Hide</button>
          </div>
        {/if}
      </div>
    {/each}
  {/if}

  <h3>Manual Links</h3>
  <small>Use the HTTPS product page for this edition. Steam app links and price offers are managed separately.</small>
  <div bind:this={rows}>
    {#each stores.manual as row, i (row)}
      {@const entry = findPlatform($platforms.entries, row.name, 'store')}
      {@const id = entry?.id}
      {@const fixed = !!native && id === native.storeId}
      {@const locked = !!id && saved(id)?.url === row.url && (fixed || !!entry?.retired)}
      {@const message = locked ? '' : fixed ? 'Choose another store. Steam is already linked.' : entry?.retired ? 'Choose an active store.' : ''}
      {@const automatic = id && preview.automatic.find(item => item.storeId === id)}
      {@const action = id && saved(id) ? 'Remove' : 'Discard'}
      <div class="manual">
        <PlatformField role="store" label={'Store ' + (i + 1)} bind:value={row.name} required disabled={locked} validationMessage={message} />
        <label>Product Link {i + 1}<input required type="url" disabled={locked} bind:value={row.url} maxlength="2048" placeholder="https://"></label>
        <div class="actions">
          {#if automatic && !fixed}
            <button type="button" aria-label={'Use IGDB for ' + automatic.name} onclick={() => remove(i, true)}>Use IGDB</button>
          {/if}
          <button type="button" class="danger" aria-label={action + ' Store ' + (i + 1)}
            onclick={() => remove(i, false)}>{action}</button>
        </div>
        {#if fixed}
          <small>{locked ? 'This saved link is unused. The Steam app takes priority.' : 'Choose a different store. Steam is linked automatically.'}</small>
        {:else if entry?.retired}
          <small>This store is retired. Restore it in Platforms &amp; Stores to change the link.</small>
        {:else if automatic}
          <small>Replaces IGDB · {automatic.url || automatic.productId || automatic.name}</small>
        {/if}
      </div>
    {/each}
  </div>
  <div><button type="button" disabled={atLimit} onclick={() => addManual({ name: '', url: '' })}>Add Store Link</button></div>

  {#if preview.excludedStoreIds.length}
    <h3>Hidden Stores</h3>
    <div class="actions">
      {#each preview.excludedStoreIds as id (id)}
        <button type="button" disabled={!!saved(id) && atLimit} onclick={() => undoHidden(id)}>Restore {label(id)}</button>
      {/each}
    </div>
  {/if}
  {#if editor.igdbEnabled && game.igdbId && !resetting}
    <StoreSuggestions {game} busy={busy || atLimit} {existing} excludedStoreIds={preview.excludedStoreIds} onadd={addManual} />
  {/if}
</fieldset>
{#if editor.manualFields.includes('storefronts')}
  <div class="actions reset">
    <button type="button" aria-pressed={resetting} onclick={onrestore}>{resetting ? 'Keep edited Store Links' : 'Restore Store Links'}</button>
    <small>{resetting ? 'Saving will clear all manual links and hidden stores.' : 'Restore all stores to automatic updates.'}</small>
  </div>
{/if}

<style>
  fieldset { border: 0; margin: 0; padding: 0; min-inline-size: 0; max-height: none; overflow: visible; }
  h3, p { margin: 0; }
  h3 { font-size: var(--text-subtitle); margin-top: .45rem; }
  p { color: var(--muted); margin-block: .55rem; }
  .automatic, .manual { display: grid; align-items: center; grid-template-columns: minmax(0, 1fr); gap: .55rem .9rem; }
  .automatic > div, .manual > * { min-inline-size: 0; overflow-wrap: anywhere; }
  .automatic a, .automatic small { display: block; font-size: var(--text-small); }
  .manual { align-items: end; }
  .manual input { width: 100%; }
  .manual small { grid-column: 1 / -1; }
  .automatic + .automatic, .manual + .manual, .reset { border-top: 1px solid var(--line); padding-block-start: .65rem; }
  .manual + .manual, .reset { margin-block-start: .65rem; }
  .reset button[aria-pressed=true] { color: var(--accent); }
  @media (min-width: 48rem) {
    .automatic { grid-template-columns: minmax(0, 1fr) auto; }
    .manual { grid-template-columns: minmax(0, 1fr) minmax(0, 1.6fr) auto; }
  }
</style>
