<script lang="ts">
  import { untrack } from 'svelte'
  import { editionLabel, type GameDetails, type UserMapping } from '#lib/game-service'
  import { loadEditor } from '#lib/game-editor'
  import { platforms } from '#lib/platforms'
  import EditionForm from './EditionForm.svelte'
  import ConfirmDialog from '#lib/ui/ConfirmDialog.svelte'

  let confirmDialog: ConfirmDialog

  let { game: current, owners, reviewMatch, onClose, onParty }: {
    game: GameDetails; owners: UserMapping[]; reviewMatch: boolean; onClose: () => void; onParty: (id: string) => void
  } = $props()
  // Keep the draft attached to one record even when another tab updates the public detail.
  const title = untrack(() => current)
  let selected = $state(title.matchedEditionId ?? title.editions?.find(item => title.matchedAppId &&
    item.appid === title.matchedAppId)?.id ?? title.id!)
  let panel: HTMLElement
  function setSections(open: boolean) {
    // Keep the controls mounted so unsaved drafts and file previews survive the toggle.
    for (const section of panel.querySelectorAll('details')) section.open = open
  }
  let dirty = $state(false)
  let busy = $state(false)
  export function isBusy() { return busy }
  export async function confirmDiscard() {
    return !dirty || confirmDialog.ask('Discard the unsaved changes to this edition?')
  }
  let attempt = $state(0)
  let focus = $state<'provider' | 'stores' | undefined>(untrack(() => reviewMatch ? 'provider' : undefined))
  function refresh(section: 'provider' | 'stores') {
    if (dirty || busy) return
    focus = section
    attempt++
  }
  const draft = $derived.by(() => {
    void attempt
    return loadEditor(selected)
  })
  async function switchEdition(event: Event & { currentTarget: HTMLSelectElement }) {
    const next = event.currentTarget.value
    event.currentTarget.value = selected
    if (!await confirmDiscard()) return
    dirty = false
    focus = undefined
    selected = next
  }
</script>

<ConfirmDialog bind:this={confirmDialog} />

<section bind:this={panel} class="panel editor control-stack" aria-label="Edit Game Details">
  <div class="section-heading">
    <h2>Edit Game Details</h2>
    <div class="actions">
      <button type="button" onclick={() => setSections(false)}>Collapse All</button>
      <button type="button" onclick={() => setSections(true)}>Expand All</button>
    </div>
  </div>
  {#if title.editions?.length}
    <label>Edition to Edit
      <select disabled={busy} value={selected} onchange={switchEdition}>
        {#each title.editions as option (option.id)}
          <option value={option.id}>{editionLabel(option, $platforms.entries, true)} · {option.id.slice(-6)}
            {option.id === title.id ? ' · Main title' : ''}</option>
        {/each}
      </select>
    </label>
    <small>The title and artwork on the combined card come from the main entry. Each edition keeps its own values.</small>
  {/if}
  {#await draft}
    <p role="status">Loading this edition…</p>
  {:then editor}
    {#if editor.rootId === title.id}
      {#key editor}
        <EditionForm {editor} {owners} {onClose} {onParty} {focus} {refresh} bind:dirty bind:busy />
      {/key}
    {:else}
      <p role="alert">This edition moved to another title. <a href={'/games/' + editor.rootId}>Open its current title</a></p>
    {/if}
  {:catch}
    <p role="alert">This edition could not be loaded. <button onclick={() => attempt++}>Retry</button></p>
  {/await}
</section>

<style>
  .editor { overflow: visible; }
  .section-heading { flex-wrap: wrap; }
  h2 { margin: 0; }
</style>
