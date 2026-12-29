<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import { targetAmount, type PriceSettings, type SaveSettings } from '#lib/wishlist'

  let { settings, appId, name, saving, save, close, reload }: {
    settings: PriceSettings
    appId: number
    name?: string | null
    saving: boolean
    save: SaveSettings
    close: () => void
    reload: () => void
  } = $props()
  const initial = untrack(() => settings.targets.find(item => item.appId === appId))
  let error = $state('')
  let input: HTMLInputElement
  onMount(() => { input.focus() })

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    if (saving) return
    error = ''
    const amount = targetAmount(input.value)
    if (amount === null) {
      input.setCustomValidity('Enter a price between 0 and 1,000,000 with up to two decimal places.')
      input.reportValidity()
      return
    }
    const targets = initial
      ? settings.targets.map(item => item.appId === appId ? { ...item, amount } : item)
      : [...settings.targets, { appId, amount, name: name?.slice(0, 200) }]
    if (await save({ ...settings, targets }, message => error = message)) close()
  }
</script>

<form class="control-stack" onsubmit={submit}>
  <label>Target Price ({settings.currency})
    <input type="number" inputmode="decimal" required min="0" max="1000000" step="0.01"
      bind:this={input} value={initial ? initial.amount / 100 : undefined} disabled={saving}
      oninput={() => input.setCustomValidity('')}>
  </label>
  <small>Alerts require a current price observed within 48 hours from Steam or a confirmed compatible store in your region.</small>
  {#if error}
    <p role="alert" class="error">{error} <button type="button" disabled={saving} onclick={reload}>Reload Alerts</button></p>
  {/if}
  <div class="actions">
    <button class="primary" disabled={saving}>Save Target</button>
    <button type="button" disabled={saving} onclick={close}>Cancel</button>
  </div>
</form>

<style>
  form, input { min-width: 0; max-width: 100%; }
</style>
