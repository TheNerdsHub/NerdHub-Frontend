<script lang="ts" generics="T">
  import { beforeNavigate, snapshot } from '$app/navigation'
  import { onDestroy, untrack, type Snippet } from 'svelte'
  import type { PageResult } from '#lib/api'

  // Key this component by the first result so a new query owns a new request lifetime.
  let { first, start, identify, load, goFirst, children }: {
    first: PageResult<T>
    start: number
    identify: (item: T) => string | number | undefined
    load: (page: number, signal: AbortSignal) => Promise<PageResult<T>>
    goFirst: () => void
    children: Snippet<[T[]]>
  } = $props()

  const initial = untrack(() => first)
  const seen = new Set(untrack(() => initial.items.map(identify)))
  const controller = new AbortController()
  let items = $state.raw(initial.items)
  let depth = $state(1)
  let hasMore = $state(initial.hasMore)
  let loading = $state(false)
  let failed = $state(false)
  let zone = $state<HTMLDivElement>()
  type Position = { depth: number; y: number; target?: string }
  let returning = $state<Position | null>(null)
  let target: string | undefined

  onDestroy(() => controller.abort())
  beforeNavigate(({ to }) => {
    target = to?.route.id === '/games/[gameId]' ? to.url.pathname : undefined
  })
  snapshot({
    id: 'games-grid',
    capture: (): Position => ({ depth, y: window.scrollY, target }),
    restore: position => {
      // Forward captures this grid before beforeNavigate fires. Preserve the
      // opened card for another Back traversal through the same history entry.
      target = position.target
      returning = position
    },
  })

  async function append() {
    if (loading || !hasMore || controller.signal.aborted) return
    loading = true
    failed = false
    try {
      const result = await load(start + depth, controller.signal)
      if (controller.signal.aborted) return
      const next = result.items.filter(item => {
        const id = identify(item)
        if (id === undefined) return true
        if (seen.has(id)) return false
        seen.add(id)
        return true
      })
      items = [...items, ...next]
      depth++
      hasMore = result.hasMore && result.items.length > 0
    } catch {
      if (!controller.signal.aborted) failed = true
    } finally {
      loading = false
    }
  }

  $effect(() => {
    if (loading || failed) return
    if (returning) {
      const { y, target } = returning
      if (depth < returning.depth && hasMore) {
        void append()
        return
      }
      const frame = requestAnimationFrame(() => {
        window.scrollTo({ left: 0, top: y, behavior: 'instant' })
        if (target) {
          const link = document.querySelector<HTMLAnchorElement>(`.games-grid a[href="${CSS.escape(target)}"]`)
          if (link) {
            link.focus({ preventScroll: true })
            // A detail edit can move the card into another batch. Keep the
            // original scroll offset whenever the focused card is still there.
            const bounds = link.getBoundingClientRect()
            if (bounds.bottom <= 0 || bounds.top >= window.innerHeight) {
              link.scrollIntoView({ block: 'center', behavior: 'instant' })
            }
          }
        }
        returning = null
      })
      return () => cancelAnimationFrame(frame)
    }
    if (!zone || !hasMore || typeof IntersectionObserver === 'undefined') return
    let active = true
    const observer = new IntersectionObserver(entries => {
      if (active && entries.some(entry => entry.isIntersecting)) void append()
    }, { rootMargin: '0px 0px 600px' })
    observer.observe(zone)
    return () => { active = false; observer.disconnect() }
  })
</script>

{#if start > 1}
  <div class="actions earlier"><button onclick={goFirst}>First Page</button><span class="muted">Showing results from page {start}</span></div>
{/if}
{@render children(items)}
{#if hasMore || depth > 1}
  <div class="load-zone" bind:this={zone}>
    <span role="status" class="muted">
      {#if loading}Loading more games…
      {:else}{items.length} games loaded{/if}
    </span>
    {#if failed}
      <span role="alert" class="error">Couldn’t load more games.</span>
      <button type="button" onclick={append}>Retry</button>
    {:else if hasMore && !loading}
      <button type="button" onclick={append}>Load More</button>
    {/if}
  </div>
{/if}

<style>
  .earlier { margin-bottom: .85rem; }
  .load-zone {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: .75rem;
    flex-wrap: wrap;
    min-height: 4.5rem;
    margin-top: 1rem;
    border-top: 1px solid var(--line);
  }
  .load-zone span { font-variant-numeric: tabular-nums; }
</style>
