<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import type { PriceSettings } from '#lib/wishlist'

  let { settings, appId, name, saving, save, close }: {
    settings: PriceSettings
    appId: number
    name?: string | null
    saving: boolean
    save: (settings: PriceSettings) => Promise<boolean>
    close: () => void
  } = $props()
  const initial = untrack(() => settings.targets.find(item => item.appId === appId))
  let price = $state(initial ? initial.amount / 100 : undefined)
  let input: HTMLInputElement
  onMount(() => { input.focus() })

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    if (saving || price == null || !input.reportValidity()) return
    const amount = Math.round(price * 100)
    const targets = initial
      ? settings.targets.map(item => item.appId === appId ? { ...item, amount } : item)
      : [...settings.targets, { appId, amount, name: name?.slice(0, 200) }]
    if (await save({ ...settings, targets })) close()
  }
</script>

<form class="control-stack" onsubmit={submit}>
  <label>Target Price ({settings.currency})
    <input type="number" inputmode="decimal" required min="0" max="1000000" step="0.01"
      bind:this={input} bind:value={price} disabled={saving}>
  </label>
  <small>Alerts require a current price observed within 48 hours from Steam or a confirmed compatible store in your region.</small>
  <div class="actions">
    <button class="primary" disabled={saving}>Save Target</button>
    <button type="button" disabled={saving} onclick={close}>Cancel</button>
  </div>
</form>
