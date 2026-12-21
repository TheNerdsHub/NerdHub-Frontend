<script lang="ts">
  import type { PageProps } from './$types'
  import { useSession } from '#lib/session.svelte'
  import { quoteService } from '#lib/services'
  import QuoteText from '#lib/ui/QuoteText.svelte'
  import GameCard from '#lib/ui/GameCard.svelte'
  const session = useSession()
  let { data }: PageProps = $props()
  const daily = $derived(session.canViewQuotes ? quoteService.getQuoteOfTheDay().catch(() => null) : null)
  const links = $derived([
    [session.current?.communityLinks?.calendar, 'Calendar'],
    [session.current?.communityLinks?.fileShare, 'File Share'],
    [session.current?.communityLinks?.knowledgeBase, 'Knowledge Base'],
    [session.current?.communityLinks?.bracketMaker, 'Bracket Maker'],
  ].filter(([url]) => url))
</script>

<svelte:head><title>Home · NerdHub</title></svelte:head>
<section class="welcome">
  <h1>Welcome to <span>NerdHub</span></h1>
  <p>Your central hub for games, quotes, and community tools.</p>
  <div class="actions"><a class="button primary" href="/games">Browse Games</a><a class="button" href="/about">System Info</a></div>
</section>
<div class="dashboard-grid">
  <section class="panel daily">
    <h2>Quote of the Day</h2>
    {#if daily}
      {#await daily}<p role="status">Loading quote…</p>
      {:then quote}
        {#if quote}
          <blockquote><QuoteText value={quote.quoteText} /></blockquote>
          <p>— {quote.quotedPersons.join(', ')}</p><p class="muted">Submitted by {quote.submitter}</p>
        {:else}<p>No quote available.</p>{/if}
      {/await}
    {:else if session.loading}<p role="status">Loading quote…</p>
    {:else if session.loginEnabled}<button onclick={session.login}>Sign in to see the quote</button>
    {:else}<p>No quote available.</p>{/if}
  </section>
  {#if links.length}
    <section class="panel"><h2>Community links</h2>
      <ul>{#each links as [url, label]}<li><a href={url} target="_blank" rel="noreferrer">{label}</a></li>{/each}</ul>
    </section>
  {/if}
</div>
<section class="page-section">
  <div class="section-heading"><h2>Featured Games</h2><a href="/games">View All →</a></div>
  {#if data.featured}
    {#await data.featured}<p role="status">Loading games…</p>
    {:then games}
      {#if games?.length}
        <div class="grid featured">{#each games as game (game.id ?? game.appid ?? game.name)}<GameCard {game} owners={data.owners} />{/each}</div>
      {:else}<p>No featured games available.</p>{/if}
    {/await}
  {:else}<p role="status">Loading games…</p>{/if}
</section>
