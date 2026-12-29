<script lang="ts" generics="T">
  import { snapshot } from '$app/navigation'
  import { onDestroy, untrack, type Snippet } from 'svelte'
  import type { PageResult } from '#lib/api'

  // Key this component by the first result so a new query owns a new request lifetime.
  let { first, start, label, identify, load, goFirst, autoLoad, children }: {
    first: PageResult<T>
    start: number
    label: 'games' | 'quotes'
    identify: (item: T) => string | number | undefined
    load: (page: number, signal: AbortSignal) => Promise<PageResult<T>>
    goFirst: () => void
    autoLoad?: (items: T[]) => boolean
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
  let returning = $state<{ depth: number; y: number } | null>(null)

  onDestroy(() => controller.abort())
  // Keep only the position in history. Refetch quotes with the current permissions on Back.
  snapshot({
    id: untrack(() => label + '-grid'),
    capture: () => ({ depth, y: window.scrollY }),
    restore: position => { returning = position },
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
      const { y } = returning
      if (depth < returning.depth && hasMore) {
        void append()
        return
      }
      const frame = requestAnimationFrame(() => {
        window.scrollTo(0, y)
        returning = null
      })
      return () => cancelAnimationFrame(frame)
    }
    if (!zone || !hasMore || autoLoad?.(items) === false || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting) && !failed && !returning && autoLoad?.(items) !== false) void append()
    }, { rootMargin: '0px 0px 600px' })
    observer.observe(zone)
    return () => observer.disconnect()
  })
</script>

{#if start > 1}
  <div class="actions earlier"><button onclick={goFirst}>First Page</button><span class="muted">Showing results from page {start}</span></div>
{/if}
{@render children(items)}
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
