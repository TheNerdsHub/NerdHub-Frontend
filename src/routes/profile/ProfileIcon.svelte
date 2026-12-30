<script lang="ts">
  import PlatformIcon from '#lib/ui/PlatformIcon.svelte'
  import { profilePaths } from './profile-icons'

  let { id, icon }: { id: string; icon?: string | null } = $props()
  const path = $derived(profilePaths.get(id))
</script>

{#if path}
  <svg aria-hidden="true" data-icon={id} width="1em" height="1em" viewBox="0 0 24 24" fill="currentColor">
    <path d={path} />
  </svg>
{:else}
  <PlatformIcon {icon} />
{/if}

<style>
  svg { flex: none; vertical-align: -.12em; }
</style>
