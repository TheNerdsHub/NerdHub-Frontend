<script lang="ts">
  import { untrack } from 'svelte'
  import { availabilityPeers, list, roles, roleLabels, stableId, withEntry, type Entry } from '#lib/platform-admin'
  import { availabilityIcon, availabilityLabel, platformIcons } from '#lib/platforms'
  import PlatformIcon from '#lib/ui/PlatformIcon.svelte'

  let { original, entries, busy, preview, cancel }: {
    original: Entry; entries: Entry[]; busy: boolean
    preview: (entries: Entry[], title: string) => Promise<void>; cancel: () => void
  } = $props()

  const draft = $state(untrack(() => structuredClone($state.snapshot(original))))
  const creating = !draft.id
  const proposedId = $derived(draft.id.trim() || stableId(draft.name))
  const idInUse = $derived(creating && entries.some(entry => entry.id === proposedId))
  let aliases = $state(draft.aliases.join('\n'))
  let domains = $state(draft.domains.join('\n'))
  let suffixes = $state(draft.mergeSuffixes.join('\n'))
  let pricePlatforms = $state(draft.pricePlatforms.join('\n'))
  const blank = (value?: string | null) => value?.trim() || null
  const groupOptions = $derived([...new Set(entries.filter(entry => !entry.retired)
    .map(availabilityLabel).filter(Boolean))].sort((a, b) => a.localeCompare(b)))
  const label = $derived(availabilityLabel(draft))
  const peers = $derived(availabilityPeers(entries, draft))
  const originalLabel = $derived(availabilityLabel(original))
  const previousPeers = $derived(availabilityPeers(entries, original))
  const canMove = $derived(!draft.retired && previousPeers.length && draft.availabilityGroup?.trim() && label !== originalLabel)
  let moveTo = $state('')
  const moveGroup = $derived(!!canMove && moveTo === label)
  // Joining an existing group inherits its icon. Only an explicit selection
  // in that group should change the icon for its other entries.
  let choice = $state<{ group: string; icon: string | null }>()
  const icon = $derived(choice && (!peers.length || choice.group === label.toLowerCase()) ? choice.icon :
    peers.length ? availabilityIcon(entries, label) : draft.icon ?? availabilityIcon(entries, originalLabel))

  function submit(event: SubmitEvent) {
    event.preventDefault()
    if (busy || idInUse) return
    const entry: Entry = {
      ...draft, id: proposedId, name: draft.name.trim(), aliases: list(aliases),
      availabilityGroup: blank(draft.availabilityGroup), icon: label ? icon : null,
      cardLabel: blank(draft.cardLabel), systemLabel: blank(draft.systemLabel),
      storeLabel: blank(draft.storeLabel), profileLabel: blank(draft.profileLabel),
      hint: blank(draft.hint), group: blank(draft.group), domains: draft.store ? list(domains) : [],
      priceLookup: draft.store && draft.priceLookup, priceOffers: draft.store && draft.priceOffers,
      mergeSuffixes: list(suffixes), pricePlatforms: list(pricePlatforms),
      rules: draft.rules.filter(rule => draft[rule.role]).map(rule => ({
        role: rule.role, alias: rule.alias.trim(), platformId: ['source', 'store'].includes(rule.role) ? rule.platformId : null,
      })),
    }
    const changed = peers.filter(peer => (peer.icon ?? null) !== entry.icon).length
    const title = moveGroup
      ? 'Move ' + (previousPeers.length + 1) + ' entries from ' + originalLabel + ' to ' + label
      : (creating ? 'Add ' : 'Update ') + entry.name
    void preview(withEntry(entries, entry, moveGroup), changed
      ? title + ' and the ' + label + ' icon on ' + changed + (changed === 1 ? ' other entry' : ' other entries')
      : title)
  }
</script>

<form onsubmit={submit} class="panel control-stack">
  <div class="section-heading">
    <h3>{creating ? 'New Entry' : 'Edit ' + original.name}</h3>
    <button type="button" disabled={busy} onclick={cancel}>Cancel</button>
  </div>
  <fieldset disabled={busy} class="control-stack">
    <legend>Identity</legend>
    <div class="fields">
      <label>Display Name <input required maxlength="80" bind:value={draft.name}></label>
      {#if creating}
        <label>Stable ID
          <input bind:value={draft.id} placeholder={proposedId || 'lowercase-id'} maxlength="48"
            required={!proposedId} pattern="[a-z][a-z0-9\-]*" aria-invalid={idInUse}>
        </label>
      {:else}
        <div><small>Stable ID</small><div><code>{draft.id}</code></div></div>
      {/if}
      <label>Order <input type="number" required min="-2147483648" max="2147483647" step="1" bind:value={draft.order}></label>
    </div>
    {#if idInUse}<p class="error" role="alert">This ID is in use. Choose a different ID.</p>{/if}
    <small>Lower numbers appear first. The ID stays fixed when the name changes. Previous names become editable aliases.</small>
    <div class="actions">
      {#each roles as role}
        <label><input type="checkbox" bind:checked={draft[role]}> {roleLabels[role]}</label>
      {/each}
      <label><input type="checkbox" bind:checked={draft.showOnProfile}> Show on Profile</label>
    </div>
    <div class="fields">
      {#if draft.store || draft.otherRetailers}
        <label>Storefront Group <input required maxlength="80" bind:value={draft.group}></label>
      {/if}
      {#if draft.platform}
        <label>Card Label <input maxlength="80" placeholder={draft.name} bind:value={draft.cardLabel}></label>
      {/if}
      {#if draft.platform || draft.system}
        <label>System Label <input maxlength="80" placeholder={draft.name} bind:value={draft.systemLabel}></label>
      {/if}
      {#if draft.store}
        <label>Storefront Label <input maxlength="80" placeholder={draft.name} bind:value={draft.storeLabel}></label>
      {/if}
      {#if draft.showOnProfile}
        <label>Profile Label <input maxlength="80" placeholder={draft.name} bind:value={draft.profileLabel}></label>
        <label>Profile Field Hint <input maxlength="160" bind:value={draft.hint}></label>
      {/if}
    </div>
    {#if draft.store || draft.otherRetailers}
      <small>The storefront group is the heading above store links on a game’s page.</small>
    {/if}
    <div class="actions">
      <label><input type="checkbox" bind:checked={draft.hidden}> Hide from Pickers</label>
      <label><input type="checkbox" bind:checked={draft.retired}> Retire Entry</label>
    </div>
    <small>Retirement removes this entry from pickers and Profile while preserving existing references and handles.</small>
  </fieldset>
  {#if roles.some(role => draft[role])}
    <fieldset disabled={busy} class="control-stack">
      <legend>Platform Availability</legend>
      <div class="fields">
        <label>Availability Group
          <input list="availability-groups" maxlength="80" bind:value={draft.availabilityGroup}
            placeholder={draft.platform || draft.system ? draft.cardLabel || draft.name : 'No platform assigned'}>
        </label>
        <datalist id="availability-groups">
          {#each groupOptions as group}<option value={group}></option>{/each}
        </datalist>
        <label>Platform Icon
          <select disabled={!label} value={icon ?? ''} onchange={event => {
            choice = { group: label.toLowerCase(), icon: event.currentTarget.value || null }
          }}>
            <option value="">Text only</option>
            {#each Object.entries(platformIcons) as [key, name]}
              <option value={key}>{name}</option>
            {/each}
          </select>
        </label>
        <div>
          <small>Card preview</small>
          <div class="preview">
            {#if label}<PlatformIcon {icon} />{label}{:else}<small>No platform shown</small>{/if}
          </div>
        </div>
      </div>
      <small>Choose a group or enter a new name. Each group appears once on cards and in the Available on filter.
        {#if draft.platform || draft.system}Leave blank to use the card label or display name.
        {:else}Leave blank if a link here doesn’t tell you where the game runs.{/if}
        Crossplay still requires a Party Play review.</small>
      {#if canMove}
        <label><input type="checkbox" checked={moveGroup} onchange={event => moveTo = event.currentTarget.checked ? label : ''}>
          Move all {previousPeers.length + 1} entries from {originalLabel} to {label}
        </label>
      {/if}
      {#if peers.length}
        <small>Changing this icon also updates {peers.slice(0, 4).map(peer => peer.name).join(', ')}{peers.length > 4
          ? ' and ' + (peers.length - 4) + ' more' : ''}.</small>
      {/if}
    </fieldset>
  {/if}
  <fieldset disabled={busy} class="control-stack">
    <legend>Names and Aliases</legend>
    <label>Aliases, one per line <textarea rows="4" bind:value={aliases}></textarea></label>
    <small>Shared aliases apply to all enabled roles. Add a scoped mapping for a particular role or platform.</small>
    {#each draft.rules as rule, i (rule)}
      <div class="rule">
        <label>Spelling {i + 1} <input maxlength="250" required bind:value={rule.alias}></label>
        <label>Role {i + 1}
          <select bind:value={rule.role}>
            {#each roles.filter(role => draft[role] || rule.role === role) as role}
              <option value={role}>{roleLabels[role]}</option>
            {/each}
          </select>
        </label>
        {#if rule.role === 'source' || rule.role === 'store'}
          <label>Only on Platform {i + 1}
            <select bind:value={rule.platformId}>
              <option value={null}>Any Platform</option>
              {#each entries.filter(entry => entry.platform) as platform}
                <option value={platform.id}>{platform.name}</option>
              {/each}
            </select>
          </label>
        {/if}
        <button type="button" onclick={() => draft.rules.splice(i, 1)}>Remove Mapping {i + 1}</button>
      </div>
      {#if !draft[rule.role]}<small>This mapping will be removed when its role is disabled.</small>{/if}
    {/each}
    <div><button type="button" disabled={!roles.some(role => draft[role])}
      onclick={() => draft.rules.push({ alias: '', role: roles.find(role => draft[role])!, platformId: null })}>Add Mapping</button></div>
  </fieldset>
  <details>
    <summary>Provider and Merge Rules</summary>
    <fieldset class="control-stack" disabled={busy}>
      <legend>Provider Settings</legend>
      {#if draft.store}
        <label>Store Domains, one per line <textarea rows="3" placeholder="shop.example.com" bind:value={domains}></textarea></label>
        <label><input type="checkbox" bind:checked={draft.priceLookup}> Match product IDs with the price provider</label>
        <label><input type="checkbox" bind:checked={draft.priceOffers}> Accept offers from this store</label>
      {/if}
      <label><input type="checkbox" bind:checked={draft.otherRetailers}> Use this group and order for unlisted retailers</label>
      <div class="fields">
        <label>Accepted Price Platforms, one per line <textarea rows="4" bind:value={pricePlatforms}></textarea></label>
        <label>Merge Suggestion Suffixes, one per line <textarea rows="4" bind:value={suffixes}></textarea></label>
      </div>
      <small>Use the provider’s exact platform names. These settings affect future price checks and merge suggestions.</small>
    </fieldset>
  </details>
  <div class="actions">
    <button type="submit" class="primary" disabled={busy || idInUse}>Preview Changes</button>
    {#if !creating}
      <button type="button" class="danger" disabled={busy} onclick={() =>
        preview(entries.filter(item => item.id !== original.id), 'Remove ' + original.name)}>Remove Unused Entry</button>
    {/if}
    <button type="button" disabled={busy} onclick={cancel}>Cancel</button>
  </div>
</form>

<style>
  fieldset { padding: 1rem; }
  .fields, .rule { display: grid; gap: .7rem; grid-template-columns: repeat(auto-fit, minmax(min(13rem, 100%), 1fr)); }
  .preview { display: flex; align-items: center; gap: .55rem; min-block-size: 2.75rem; margin-top: .35rem; overflow-wrap: anywhere; }
  .preview :global(svg) { font-size: 1.35rem; color: var(--accent); }
  .rule { align-items: end; border-top: 1px solid var(--line); padding-top: .8rem; }
  input:not([type="checkbox"]), textarea, select { width: 100%; min-width: 0; }
  details > summary { padding-block: .75rem; font-weight: 650; }
  code { overflow-wrap: anywhere; }
  form .section-heading { flex-wrap: wrap; }
</style>
