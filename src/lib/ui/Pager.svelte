<script lang="ts">
  let { page, total, hasMore, change }: {
    page: number; total: number | null; hasMore: boolean; change: (value: number) => void
  } = $props()
  const last = $derived(total === null ? null : Math.max(1, Math.ceil(total / 48)))
</script>
{#if page > 1 || hasMore}
  <nav class="pagination" aria-label="Results Pages">
    {#if page > 1}<button onclick={() => change(1)}>First Page</button>{/if}
    <button disabled={page <= 1} onclick={() => change(Math.min(page - 1, last ?? page - 1))}>Previous</button>
    <span aria-live="polite">{last && page > last ? 'Page unavailable' : `Page ${page}${last !== null ? ' of ' + last : ''}`}</span>
    <button disabled={!hasMore} onclick={() => change(page + 1)}>Next</button>
    {#if last && page !== last && last > 1}
      <button onclick={() => change(last ?? 1)}>Last Page</button>
    {/if}
  </nav>
{/if}
