<script lang="ts">
  import type { PageProps } from './$types'
  import { useSession } from '#lib/session.svelte'
  import { formatDateTime, HttpError, quoteService, type Quote } from '#lib/services'
  import QuoteText from '#lib/ui/QuoteText.svelte'
  import GameCard from '#lib/ui/GameCard.svelte'
  const session = useSession()
  let { data }: PageProps = $props()
  let daily = $state.raw<Promise<Quote | null | undefined>>()
  $effect(() => {
    if (!session.canViewQuotes) return
    const controller = new AbortController()
    let timer: number
    function refresh() {
      if (document.hidden) {
        document.addEventListener('visibilitychange', refresh, { once: true, signal: controller.signal })
        return
      }
      let serverTime = NaN
      daily = quoteService.getQuoteOfTheDay(controller.signal, time => serverTime = time)
        .catch(error => error instanceof HttpError && error.status === 404 ? null : undefined)
        .finally(() => {
          if (controller.signal.aborted) return
          // Use the server's UTC day even if the device clock is wrong.
          const now = Number.isFinite(serverTime) ? serverTime : Date.now()
          timer = window.setTimeout(refresh, new Date(now).setUTCHours(24, 0, 0, 0) - now)
        })
    }
    refresh()
    return () => {
      controller.abort()
      clearTimeout(timer)
      daily = undefined
    }
  })
  const links = $derived([
    [session.user ? 'https://github.com/TheNerdsHub/NerdHub-Docker/wiki/Member-guide' : null, 'Member Guide'],
    [session.current?.communityLinks?.calendar, 'Calendar'],
    [session.current?.communityLinks?.fileShare, 'File Share'],
    [session.current?.communityLinks?.knowledgeBase, 'Knowledge Base'],
    [session.current?.communityLinks?.bracketMaker, 'Bracket Maker'],
  ].filter(([url]) => url))
</script>

<svelte:head><title>Home · NerdHub</title></svelte:head>
<section class="welcome" aria-labelledby="welcome-title">
  <img src="/TheNerdsWordmark.webp" alt="The Nerds" width="512" height="481" fetchpriority="high">
  <div>
    <h1 id="welcome-title">Welcome to <span>NerdHub</span></h1>
    <p>Find games to play together and revisit favorite quotes.</p>
    <div class="actions">
      <a class="button primary" href="/games">Browse Games</a>
      <a class="button" href="/quotes">Browse Quotes</a>
      {#if session.hasMemberAccess}<a class="button" href="/game-night">Schedule Game Night</a>{/if}
    </div>
  </div>
</section>
<div class="dashboard-grid">
  <section class="panel daily">
    <h2>Quote of the Day</h2>
    {#if session.canViewQuotes && daily}
      {#await daily}<p role="status">Loading quote…</p>
      {:then quote}
        {#if quote}
          <blockquote><QuoteText value={quote.quoteText} /></blockquote>
          <p>— {quote.quotedPersons.join(', ') || 'Unknown'}</p><p class="muted">Logged By: {quote.submitter}</p>
          <p class="muted">
            <time datetime={quote.timestamp}>{formatDateTime(quote.timestamp)}</time>{#if quote.channelName} · #{quote.channelName}{/if}
          </p>
          {#if quote.id}<a class="meta" href={`/quotes?quote=${quote.id}`}>View Quote</a>{/if}
        {:else if quote === null}<p>No quotes have been added yet.</p>
        {:else}<p role="alert">Today’s quote could not be loaded.</p>{/if}
      {/await}
    {:else if session.loading || session.canViewQuotes}<p role="status">Loading quote…</p>
    {:else if session.loginEnabled}<button onclick={session.login}>Sign In to See the Quote</button>
    {:else}<p>No quote available.</p>{/if}
  </section>
  {#if links.length}
    <section class="panel"><h2>Community Links</h2>
      <ul>{#each links as [url, label]}<li><a href={url} target="_blank" rel="noreferrer">{label}</a></li>{/each}</ul>
    </section>
  {/if}
</div>
<section class="page-section">
  <div class="section-heading"><h2>Featured Games</h2><a class="slide-link" href="/games">View All →</a></div>
  {#if data.featured}
    {#await data.featured}<p role="status">Loading games…</p>
    {:then games}
      {#if games?.length}
        <div class="grid featured">{#each games as game (game.id ?? game.appid ?? game.name)}<GameCard {game} owners={data.owners} />{/each}</div>
      {:else if games === null}<p role="alert">Featured games could not be loaded.</p>
      {:else}<p>No featured games available.</p>{/if}
    {/await}
  {:else}<p role="status">Loading games…</p>{/if}
</section>

<style>
  @font-face {
    font-family: 'Press Start 2P';
    src: url('/fonts/press-start-2p-latin.woff2') format('woff2');
    font-style: normal;
    font-weight: 400;
    font-display: swap;
  }
  .welcome {
    display: grid;
    justify-items: center;
    align-items: center;
    gap: 1.5rem;
    padding: clamp(1.25rem, 4vw, 3rem);
    margin-bottom: 1.25rem;
    border: 1px solid color-mix(in srgb, var(--gold) 45%, var(--line));
    border-radius: .9rem;
    background: radial-gradient(ellipse at 25% 15%, var(--hover), var(--panel) 75%);
    text-align: center;
  }
  .welcome img { width: clamp(8rem, 26vw, 14rem); height: auto; }
  .welcome h1 {
    font: 400 var(--text-title) / 1.5 'Press Start 2P', monospace;
    letter-spacing: normal;
  }
  .welcome h1 span { display: block; color: var(--gold); }
  .welcome p { color: var(--muted); margin-bottom: 1rem; }
  .welcome .actions { justify-content: center; }
  @media (min-width: 48rem) {
    .welcome { grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); text-align: start; }
    .welcome > div { justify-self: start; }
    .welcome .actions { justify-content: start; }
  }
</style>
