<script lang="ts">
  import { gameService } from '#lib/game-service'
  import { matchSteamLabel, steamIgdbQueue } from '#lib/jobs'
  import JobRunner from '#lib/ui/JobRunner.svelte'

  let { igdbEnabled, busy = false, inQueue = false, onChanged }: {
    igdbEnabled?: boolean; busy?: boolean; inQueue?: boolean; onChanged?: () => void
  } = $props()
</script>

<section aria-label="Steam games on IGDB">
  {#if !inQueue}<h3>Steam Games on IGDB</h3>{/if}
  <p class="muted">Find missing IGDB matches by Steam App ID. IGDB adds platforms and store links. Steam still supplies game details, artwork and prices. Manual edits stay in place.</p>
  {#if igdbEnabled}
    <JobRunner title="Steam games on IGDB" label={matchSteamLabel} disabled={busy}
      start={gameService.matchSteamIgdb} onComplete={onChanged} />
    {#if !inQueue}
      <a href={steamIgdbQueue}>Review Steam Games for IGDB</a>
    {/if}
    <small>Check uncertain matches and duplicates before linking. Games never merge automatically.</small>
  {:else if igdbEnabled === false}
    <small>Configure IGDB before matching Steam games.</small>
  {/if}
</section>

<style>
  section { min-inline-size: 0; max-inline-size: 42rem; overflow-wrap: anywhere; }
  small { display: block; margin-top: .5rem; }
</style>
