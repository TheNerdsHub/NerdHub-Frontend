<script lang="ts">
  let { value }: { value: string } = $props()
</script>
{#if value.includes(':\n') || value.includes(': "')}
  {#each value.split('\n') as line}<div>{line}</div>{/each}
{:else}"{value}"{/if}
