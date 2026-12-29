<script lang="ts" generics="T">
  import { beforeNavigate, snapshot } from '$app/navigation'
  import { onDestroy, untrack, type Snippet } from 'svelte'
  import type { PageResult } from '#lib/api'

  // Key this component by the first result so a new query owns a new request lifetime.
  let { first, start, label, identify, load, goFirst, autoLoad, kanban = false, children }: {
    first: PageResult<T>
    start: number
    label: 'games' | 'quotes'
    identify: (item: T) => string | number | undefined
    load: (page: number, signal: AbortSignal) => Promise<PageResult<T>>
    goFirst: () => void
    autoLoad?: (items: T[]) => boolean
    kanban?: boolean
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
  let board = $state<HTMLDivElement>()
  let lastEdge: Element | null = null
  type Position = { depth: number; y: number; x?: number; columns?: number[]; target?: string }
  let returning = $state<Position | null>(null)
  let target: string | undefined

  const scrollPort = (group: Element) => group.querySelector<HTMLElement>('[data-column]')

  onDestroy(() => controller.abort())
  beforeNavigate(({ to }) => {
    target = label === 'games' && to?.route.id === '/games/[gameId]' ? to.url.pathname : undefined
  })
  // Keep only the position in history. Refetch quotes with the current permissions on Back.
  snapshot({
    id: untrack(() => label + '-grid'),
    capture: (): Position => ({
      depth, y: window.scrollY, target, x: board?.scrollLeft,
      columns: board && Array.from(board.children, group => scrollPort(group)?.scrollTop ?? 0),
    }),
    restore: position => {
      // Forward captures this grid before beforeNavigate fires. Preserve the
      // opened card for another Back traversal through the same history entry.
      target = position.target
      returning = position
    },
  })

  async function append() {
    if (loading || !hasMore || controller.signal.aborted) return
    lastEdge = board?.lastElementChild ?? null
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

  function watchBoard(root: HTMLElement) {
    const edge = root.lastElementChild
    const column = edge && scrollPort(edge)
    if (!edge || !column) return

    // A long final column can span many batches without moving the right edge.
    // Fetch once for that edge. Further batches require scrolling down the column.
    let active = true
    const across = new IntersectionObserver(entries => {
      if (active && root.scrollWidth > root.clientWidth && entries.some(entry => entry.intersectionRatio >= .5)) {
        void append()
      }
    }, { root, threshold: .5 })
    if (edge !== lastEdge) across.observe(edge)
    // The viewport also clips against the board, so offscreen columns stay idle.
    const down = new IntersectionObserver(entries => {
      if (active && entries.some(entry => entry.isIntersecting)) void append()
    }, { rootMargin: '0px 0px 400px' })
    if (column.dataset.column === 'partial' && column.lastElementChild) down.observe(column.lastElementChild)
    return () => {
      active = false
      across.disconnect()
      down.disconnect()
    }
  }

  $effect(() => {
    if (loading || failed) return
    if (returning) {
      const { y, x, columns, target } = returning
      if (depth < returning.depth && hasMore) {
        void append()
        return
      }
      const frame = requestAnimationFrame(() => {
        if (board && columns) {
          board.scrollLeft = x ?? 0
          lastEdge = board.lastElementChild
          Array.from(board.children).forEach((group, index) => {
            const column = scrollPort(group)
            if (column && columns[index]) column.scrollTop = columns[index]
          })
        }
        window.scrollTo({ left: 0, top: y, behavior: 'instant' })
        if (target && label === 'games') {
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
    if (!zone || !hasMore || autoLoad?.(items) === false || typeof IntersectionObserver === 'undefined') return
    if (kanban) return board && watchBoard(board)
    lastEdge = null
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
{#if kanban}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (Arrow keys scroll the board horizontally.) -->
  <div class="kanban" bind:this={board} role="region" aria-label="Quote Columns" tabindex="0">
    {@render children(items)}
  </div>
{:else}
  {@render children(items)}
{/if}
{#if hasMore || depth > 1}
  <div class="load-zone" bind:this={zone}>
    <span role="status" class="muted">
      {#if loading}Loading more {label}…
      {:else}{items.length} {label === 'games' ? 'games' : 'quote cards'} loaded{/if}
    </span>
    {#if failed}
      <span role="alert" class="error">Couldn’t load more {label}.</span>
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
