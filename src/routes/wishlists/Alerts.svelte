<script lang="ts">
  import TargetForm from './TargetForm.svelte'
  import { untrack } from 'svelte'
  import { clock, minutes, money, type PriceWatch, type SaveSettings } from '#lib/wishlist'
  import { formatDateTime } from '#lib/services'
  import ConfirmDialog from '#lib/ui/ConfirmDialog.svelte'

  let confirmDialog: ConfirmDialog

  let { watch, save, saving, regionChanged, reload }: {
    watch: PriceWatch
    save: SaveSettings
    reload: () => void
    saving: boolean
    regionChanged: boolean
  } = $props()
  let editing = $state<number>()
  const original = untrack(() => watch.settings)
  let enabled = $state(original.enabled)
  // Target edits can refresh the linked account without remounting this form.
  // Only carry a pending checkbox choice over for the same connection.
  let choice = $state({ revision: original.discordLinkRevision, checked: original.discordDm })
  const linked = $derived(watch.settings.discordLinkRevision != null)
  const discordDm = $derived(enabled && linked && choice.revision === watch.settings.discordLinkRevision && choice.checked)
  let quiet = $state(original.quietFrom !== null)
  let start = $state(clock(original.quietFrom ?? 1320))
  let end = $state(clock(original.quietUntil ?? 480))
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  let timeZone = $state(original.revision ? original.timeZoneId : zone)
  const pending = $derived(enabled !== watch.settings.enabled || discordDm !== watch.settings.discordDm ||
    quiet !== (watch.settings.quietFrom !== null) || (quiet && (timeZone !== watch.settings.timeZoneId ||
      minutes(start) !== watch.settings.quietFrom || minutes(end) !== watch.settings.quietUntil)))

  function preferences(event: SubmitEvent) {
    event.preventDefault()
    void save({ ...watch.settings, enabled, discordDm, timeZoneId: timeZone,
      quietFrom: quiet ? minutes(start) : null, quietUntil: quiet ? minutes(end) : null })
  }
</script>

<ConfirmDialog bind:this={confirmDialog} />

<div class="alerts">
  <div class="control-stack">
    <form class="panel control-stack" onsubmit={preferences}>
      <h2>Delivery</h2>
      <label><input type="checkbox" disabled={regionChanged || saving} bind:checked={enabled}
        onchange={event => { if (!event.currentTarget.checked) choice.checked = false }}> Enable Price Alerts</label>
      <small>New matches appear in My Price Alerts on this page. NerdHub checks for compatible offers at or below your target every 10 minutes and when you save.</small>
      <label><input type="checkbox" disabled={regionChanged || saving || !enabled || !linked}
        checked={discordDm} onchange={event => {
          choice = { revision: watch.settings.discordLinkRevision, checked: event.currentTarget.checked }
        }}> Send Discord DMs</label>
      {#if watch.discord.status === 'unavailable'}
        <small>Discord delivery is unavailable on this site.</small>
      {:else if !linked}
        <small><a href="/profile">Link your Discord account in Profile</a> to receive private messages from the NerdHub bot.</small>
      {:else}
        <small>The NerdHub bot can send new matches to your linked Discord account{watch.discord.accountSuffix ? ' ending in ' + watch.discord.accountSuffix : ''}.
          Matches found together arrive in one message. Turn this off and save to stop DMs.</small>
        {#if watch.discord.status === 'blocked'}
          <small role="status">Discord couldn’t deliver a message, so DMs are off. Check your Discord privacy settings before opting back in.</small>
        {:else if watch.discord.status === 'changed'}
          <small role="status">Your Discord link changed. Check the account before opting back in.</small>
        {:else if watch.discord.status === 'retrying'}
          <small role="status">Discord delivery failed. The bot will try again shortly.</small>
        {:else if watch.discord.status === 'failed'}
          <small role="status">The bot couldn’t deliver the last DM. Your alerts are still available here.</small>
        {:else if watch.discord.status === 'queued'}
          <small role="status">A Discord message is waiting for delivery.</small>
        {:else if watch.discord.lastSentAt}
          <small>Last DM sent <time datetime={watch.discord.lastSentAt}>{formatDateTime(watch.discord.lastSentAt)}</time></small>
        {/if}
      {/if}
      <label><input type="checkbox" disabled={regionChanged || saving} bind:checked={quiet}> Set Quiet Hours</label>
      {#if quiet}
        <div class="actions">
          <label>From <input type="time" disabled={regionChanged || saving} required bind:value={start}></label>
          <label>Until <input type="time" disabled={regionChanged || saving} required bind:value={end}></label>
        </div>
        <label>Time Zone
          <select disabled={regionChanged || saving} bind:value={timeZone}>
            {#each [...new Set([original.timeZoneId, zone, 'UTC'])] as option}
              <option value={option}>{option}</option>
            {/each}
          </select>
        </label>
        <small>During quiet hours, both web alerts and DMs pause. NerdHub checks prices again afterward.</small>
      {/if}
      <button class="primary" disabled={saving || regionChanged}>Save Preferences</button>
    </form>
    <section class="panel control-stack">
      <h2>Targets ({watch.settings.targets.length}/50)</h2>
      {#each watch.settings.targets as target (target.appId)}
        <div class="section-heading target">
          <div>{target.name || `Steam App ${target.appId}`}
            <strong>{money(target.amount, watch.settings.currency)}</strong>
          </div>
          {#if editing === target.appId && !regionChanged}
            <TargetForm settings={watch.settings} appId={target.appId} name={target.name} {saving} {save} {reload}
              close={() => editing = undefined} />
          {:else}
            <div class="actions">
              <button disabled={saving || regionChanged} aria-label={`Edit Target for ${target.name || target.appId}`}
                onclick={() => editing = target.appId}>Edit</button>
              <button disabled={saving || regionChanged} aria-label={`Remove Target for ${target.name || target.appId}`}
                onclick={() => save({ ...watch.settings, targets: watch.settings.targets.filter(t => t.appId !== target.appId) })}>Remove</button>
            </div>
          {/if}
        </div>
      {:else}
        <p class="muted">Open Deals &amp; Overlap to set a target price for a game.</p>
      {/each}
    </section>
  </div>
  <section class="panel control-stack" class:received={watch.inbox.length > 0}>
    <div class="section-heading">
      <h2>My Price Alerts</h2>
      <span class="badge">{watch.settings.enabled && !regionChanged ? 'On' : 'Paused'}</span>
      <button type="button" disabled={saving || !!editing} onclick={async () => {
        if (!pending || await confirmDialog.ask('Discard your unsaved delivery preferences and refresh alerts?')) reload()
      }}>Refresh Alerts</button>
    </div>
    <p class="muted">Your latest 100 matches. Check the current price before buying.</p>
    {#each watch.inbox as alert}
      <article>
        <div class="section-heading">
          <a href={`/games/${alert.appId}`}>{alert.name}</a>
          <strong>{money(alert.amount, alert.currency)} · {alert.store} · {alert.country.toUpperCase()}</strong>
        </div>
        <small class="offer-times">
          <time datetime={alert.createdAt}>Received {formatDateTime(alert.createdAt)}</time>
          <time datetime={alert.observedAt}>Observed {formatDateTime(alert.observedAt)}</time>
          {#if alert.expiry}<time datetime={alert.expiry}>Offer ends {formatDateTime(alert.expiry)}</time>{/if}
        </small>
      </article>
    {:else}
      <p>No price alerts yet.</p>
    {/each}
  </section>
</div>

<style>
  .alerts { display: grid; grid-template-columns: minmax(0, 1fr); align-items: start; gap: 1rem; }
  .target { flex-wrap: wrap; overflow-wrap: anywhere; }
  .target, article { padding-block: .75rem; border-top: 1px solid var(--line); }
  article small { color: var(--muted); }
  .control-stack { align-content: start; }
  @media (max-width: 51.99rem) { .received { order: -1; max-height: 50dvh; overflow-y: auto; } }
  @media (min-width: 52rem) {
    .alerts { grid-template-columns: minmax(18rem, 1fr) minmax(0, 2fr); }
  }
</style>
