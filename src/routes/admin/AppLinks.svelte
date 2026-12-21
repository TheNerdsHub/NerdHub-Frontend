<script lang="ts">
  let { id }: { id: number } = $props()
</script>

<span class="actions">
  <a href={`https://store.steampowered.com/app/${id}/`} target="_blank" rel="noreferrer" aria-label={`Steam for App ID ${id}`}>Steam</a>
  <a href={`https://steamdb.info/app/${id}/`} target="_blank" rel="noreferrer" aria-label={`SteamDB for App ID ${id}`}>SteamDB</a>
</span>
