<script lang="ts">
  import { onMount } from 'svelte'
  import { formatDateTime } from '#lib/date-utils'
  import { gameService, type SteamAchievement, type SteamAchievementProgress } from '#lib/game-service'
  import { useSession } from '#lib/session.svelte'

  let { appId, achievements }: { appId: number; achievements: SteamAchievement[] } = $props()
  const session = useSession()
  let section: HTMLElement
  let visible = $state(false)
  let players = $state<SteamAchievementProgress[] | null>(null)
  let progressError = $state(false)
  let selected = $state('')
  let progressRetry = $state(0)

  const ids = $derived(new Set(achievements?.map(item => item.id)))
  const availablePlayers = $derived(players?.filter(entry => entry.status === 'synced') ?? [])
  const unavailablePlayers = $derived(players?.filter(entry => entry.status !== 'synced') ?? [])
  const player = $derived(availablePlayers.find(entry => entry.steamId === selected))
  const unlocks = $derived(new Map(player?.unlocks.map(unlock => [unlock.id, unlock])))

  onMount(() => {
    if (location.hash === '#achievements') {
      visible = true
      section.scrollIntoView({ block: 'start' })
      return
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        visible = true
        observer.disconnect()
      }
    }, { rootMargin: '180px' })
    observer.observe(section)
    return () => observer.disconnect()
  })

  $effect(() => {
    void progressRetry
    if (!visible || !session.canReadAchievementProgress || !achievements.length) {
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

<section bind:this={section} id="achievements" class="panel achievement-panel" aria-labelledby="game-achievement-title">
  <div class="section-heading">
    <h2 id="game-achievement-title">Steam Achievements</h2>
    {#if achievements?.length}<strong>{achievements.length} total</strong>{/if}
  </div>
    {#if session.canReadAchievementProgress && visible}
      {#if progressError}
        <p class="error" role="alert">Could not load linked player progress.</p>
        <button type="button" onclick={() => { progressRetry++ }}>Retry Progress</button>
      {:else if !players}
        <p class="muted" role="status">Loading linked player progress…</p>
      {:else if players.length}
        {#if availablePlayers.length}
          <ul class="player-progress" aria-label="Linked Player Progress">
            {#each availablePlayers as entry (entry.steamId)}
              <li>
                <button type="button" aria-pressed={selected === entry.steamId}
                  onclick={() => { selected = selected === entry.steamId ? '' : entry.steamId }}>
                  <strong>{entry.name}</strong>
                  <span>{entry.unlocks.filter(unlock => ids.has(unlock.id)).length}/{achievements.length} unlocked</span>
                </button>
              </li>
            {/each}
          </ul>
        {/if}
        {#if unavailablePlayers.length}
          <details>
            <summary>Players with Unavailable Progress ({unavailablePlayers.length})</summary>
            <ul class="unavailable-players">
              {#each unavailablePlayers as entry (entry.steamId)}
                <li>
                  <strong>{entry.name}</strong>
                  <span class="muted">{entry.status === 'failed' ? 'Sync failed' : 'Progress unavailable'}</span>
                </li>
              {/each}
            </ul>
          </details>
        {/if}
      {:else}
        <p class="muted">No linked accounts own this game on Steam.</p>
      {/if}
    {:else if !session.canReadAchievementProgress && !session.loading}
      <p class="muted">Sign in to see linked player progress.</p>
    {/if}

    <ul class="achievement-list" aria-label={player ? `Achievements for ${player.name}` : 'Game Achievements'}>
      {#each achievements as achievement (achievement.id)}
        {@const unlock = unlocks.get(achievement.id)}
        {@const icon = player && !unlock ? achievement.iconGray || achievement.icon : achievement.icon || achievement.iconGray}
        <li>
          {#if icon}<img src={icon} alt="" width="48" height="48" loading="lazy">{/if}
          <div>
            <strong>{achievement.name}</strong>
            {#if achievement.description}<p>{achievement.description}</p>
            {:else if achievement.hidden}<p class="muted">Hidden achievement</p>{/if}
          </div>
          {#if player}
            <span class="achievement-state">
              {#if unlock?.unlockedAt}Unlocked {formatDateTime(unlock.unlockedAt)}
              {:else if unlock}Unlocked
              {:else}Locked{/if}
            </span>
          {/if}
        </li>
      {/each}
    </ul>
</section>

<style>
  .achievement-panel { margin-block-start: 1rem; }
  h2 { margin: 0; }
  ul { list-style: none; padding: 0; }
  .player-progress { display: flex; flex-wrap: wrap; gap: .5rem; }
  .player-progress button { display: grid; text-align: left; gap: .2rem; }
  .player-progress button[aria-pressed="true"] { outline: 2px solid currentColor; outline-offset: 2px; }
  .unavailable-players { display: grid; gap: .5rem; margin-block: .25rem .75rem; }
  .unavailable-players li { display: flex; flex-wrap: wrap; gap: .25rem .75rem; }
  .achievement-list li {
    display: flex; align-items: center; flex-wrap: wrap; gap: .75rem;
    padding-block: .75rem; border-bottom: 1px solid var(--line);
  }
  .achievement-list li:last-child { border-bottom: 0; }
  .achievement-list li div { flex: 1 1 14rem; }
  .achievement-list p { margin: .15rem 0 0; }
  .achievement-state { font-size: var(--text-small); }
</style>
