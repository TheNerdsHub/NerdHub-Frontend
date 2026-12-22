<script lang="ts">
  import { formatDateTime } from '#lib/date-utils'
  import { gameService, type SteamAchievement, type SteamAchievementProgress } from '#lib/game-service'
  import { useSession } from '#lib/session.svelte'

  let { appId }: { appId: number } = $props()
  const session = useSession()
  let achievements = $state<SteamAchievement[] | null>(null)
  let players = $state<SteamAchievementProgress[] | null>(null)
  let listError = $state('')
  let progressError = $state(false)
  let selected = $state('')
  let listRetry = $state(0)
  let progressRetry = $state(0)

  const ids = $derived(new Set(achievements?.map(item => item.id)))
  const player = $derived(players?.find(item => item.steamId === selected))
  const unlocks = $derived(new Map(player?.unlocks.map(unlock => [unlock.id, unlock])))

  $effect(() => {
    void listRetry
    const controller = new AbortController()
    achievements = null
    listError = ''
    void gameService.getAchievements(appId, controller.signal).then(result => {
      if (!controller.signal.aborted) achievements = result
    }).catch(error => {
      if (!controller.signal.aborted) listError = error instanceof Error ? error.message : 'Could not load Steam achievements.'
    })
    return () => controller.abort()
  })

  $effect(() => {
    void progressRetry
    if (!session.canViewQuotes || !achievements?.length) {
      players = null
      return
    }
    const controller = new AbortController()
    players = null
    progressError = false
    void gameService.getAchievementProgress(appId, controller.signal).then(result => {
      if (!controller.signal.aborted) players = result
    }).catch(() => {
      if (!controller.signal.aborted) progressError = true
    })
    return () => controller.abort()
  })
</script>

<section id="achievements" class="panel achievement-panel" aria-labelledby="game-achievement-title">
  <div class="section-heading">
    <h2 id="game-achievement-title">Steam Achievements</h2>
    {#if achievements?.length}<strong>{achievements.length} total</strong>{/if}
  </div>
  {#if listError}
    <p class="error" role="alert">{listError}</p>
    <button type="button" onclick={() => { listRetry++ }}>Retry</button>
  {:else if !achievements}
    <p role="status">Loading achievements…</p>
  {:else if achievements.length === 0}
    <p class="muted">This game has no Steam achievements.</p>
  {:else}
    {#if session.canViewQuotes}
      {#if progressError}
        <p class="error" role="alert">Could not load linked player progress.</p>
        <button type="button" onclick={() => { progressRetry++ }}>Retry progress</button>
      {:else if !players}
        <p class="muted" role="status">Loading linked player progress…</p>
      {:else if players.length}
        <ul class="player-progress" aria-label="Linked player progress">
          {#each players as entry (entry.steamId)}
            <li>
              <button type="button" aria-pressed={selected === entry.steamId}
                onclick={() => { selected = selected === entry.steamId ? '' : entry.steamId }}>
                <strong>{entry.name}</strong>
                <span>
                  {#if entry.status === 'synced'}
                    {entry.unlocks.filter(unlock => ids.has(unlock.id)).length}/{achievements.length} unlocked
                  {:else if entry.status === 'failed'}Sync failed
                  {:else}Progress unavailable{/if}
                </span>
              </button>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="muted">No Steam accounts are linked.</p>
      {/if}
    {:else if !session.loading}
      <p class="muted">Sign in to see linked player progress.</p>
    {/if}

    <ul class="achievement-list" aria-label={player ? `Achievements for ${player.name}` : 'Game achievements'}>
      {#each achievements as achievement (achievement.id)}
        {@const unlock = unlocks.get(achievement.id)}
        {@const icon = player?.status === 'synced' && !unlock ? achievement.iconGray || achievement.icon : achievement.icon || achievement.iconGray}
        <li>
          {#if icon}<img src={icon} alt="" width="48" height="48" loading="lazy">{/if}
          <div>
            <strong>{achievement.name}</strong>
            {#if achievement.description}<p>{achievement.description}</p>
            {:else if achievement.hidden}<p class="muted">Hidden achievement</p>{/if}
          </div>
          {#if player?.status === 'synced'}
            <span class="achievement-state">
              {#if unlock?.unlockedAt}Unlocked {formatDateTime(unlock.unlockedAt)}
              {:else if unlock}Unlocked
              {:else}Locked{/if}
            </span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .achievement-panel { margin-block-start: 1rem; }
  h2 { margin: 0; }
  ul { list-style: none; padding: 0; }
  .player-progress { display: flex; flex-wrap: wrap; gap: .5rem; }
  .player-progress button { display: grid; text-align: left; gap: .2rem; }
  .player-progress button[aria-pressed="true"] { outline: 2px solid currentColor; outline-offset: 2px; }
  .achievement-list li {
    display: flex; align-items: center; flex-wrap: wrap; gap: .75rem;
    padding-block: .75rem; border-bottom: 1px solid var(--line);
  }
  .achievement-list li:last-child { border-bottom: 0; }
  .achievement-list li div { flex: 1 1 14rem; }
  .achievement-list p { margin: .15rem 0 0; }
  .achievement-state { font-size: .875rem; }
</style>
