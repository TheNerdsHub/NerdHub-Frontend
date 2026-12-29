<script lang="ts">
  import { aliases, choices, loadPlatforms, platforms, spelling, type PickerRole } from '#lib/platforms'

  let { label, value = $bindable(''), role = 'copy', name, required = false, placeholder = 'Search names or aliases',
    multiple = false, disabled = false, maxlength, validationMessage = '' }: {
    label: string; value?: string; role?: PickerRole; name?: string; required?: boolean
    placeholder?: string; multiple?: boolean; disabled?: boolean; maxlength?: number; validationMessage?: string
  } = $props()
  const id = $props.id()
  let input: HTMLInputElement
  $effect(() => input.setCustomValidity(validationMessage))
  const options = $derived(choices($platforms.entries, role))
  const prefix = $derived(multiple && value.includes(',') ? value.slice(0, value.lastIndexOf(',') + 1).trim() + ' ' : '')
  const query = $derived(spelling(multiple ? value.split(',').at(-1) ?? '' : value))
  const matches = $derived(options.filter(entry =>
    [entry.name, ...aliases(entry, role)].some(term => spelling(term).includes(query))))
</script>

<label>{label}
  <input {name} {required} {disabled} maxlength={maxlength ?? (multiple ? 2624 : 80)} {placeholder}
    autocomplete="off" list={id} bind:this={input} bind:value>
</label>
<datalist {id}>
  {#each matches as entry (entry.id)}
    <option value={prefix + entry.name} label={aliases(entry, role).join(' · ') || entry.name}></option>
  {/each}
</datalist>
{#if $platforms.error}
  <small class="error" role="alert">{$platforms.error} <button type="button" onclick={loadPlatforms}>Retry</button></small>
{:else if !$platforms.loading && !options.length}
  <small class="muted">No choices configured for this field.</small>
{/if}

<style>
  label { display: grid; gap: .35rem; min-width: 0; }
  input { width: 100%; min-width: 0; }
</style>
