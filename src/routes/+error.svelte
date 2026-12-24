<script lang="ts">
  import { page } from '$app/state'
  const gameRoute = $derived(/^\/games\/[^/]+\/?$/.test(page.url.pathname))
</script>
<svelte:head><title>{page.status} · NerdHub</title></svelte:head>
<section class="panel centered" class:missing={page.status === 404 && !gameRoute}>
  {#if gameRoute}
    <h1>{page.status === 404 ? 'Game Not Found' : 'Could Not Load This Game'}</h1>
    <p>{page.error?.message}</p><a class="button" href="/games">Back to Games</a>
  {:else if page.status === 404}
    <div class="sliced-logo" aria-hidden="true">
      <img class="lower" src="/TheNerdsWordmark.webp" alt="" width="512" height="481">
      <img class="upper" src="/TheNerdsWordmark.webp" alt="" width="512" height="481">
    </div>
    <h1>Page Not Found</h1>
    <p>This page may have moved or the address may be incorrect.</p>
    <a class="button primary" href="/">Return Home</a>
  {:else}
    <h1>Page Unavailable</h1>
    <p>{page.error?.message}</p><a class="button" href="/">Return Home</a>
  {/if}
</section>

<style>
  .missing { padding: clamp(1.5rem, 6vw, 4rem) 1rem; }
  .sliced-logo { position: relative; width: min(10rem, 70%); margin: 0 auto 1.5rem; }
  .sliced-logo img { display: block; width: 100%; height: auto; }
  .sliced-logo .upper { display: none; }
  @media (prefers-reduced-motion: no-preference) {
    .sliced-logo .lower { clip-path: polygon(100% 0, 100% 100%, 0 100%); }
    .sliced-logo .upper {
      display: block;
      position: absolute;
      inset: 0;
      clip-path: polygon(0 0, 100% 0, 0 100%);
      animation: split-logo .55s .45s ease-out forwards;
    }
    .sliced-logo::after {
      content: '';
      position: absolute;
      inset: 50% -17.5% auto;
      height: 2px;
      background: var(--gold);
      transform: rotate(-43deg) scaleX(0);
      transform-origin: right center;
      animation: slash .45s .25s ease-out;
    }
    @keyframes split-logo { to { transform: translate(-9%, -9%) rotate(-5deg); } }
    @keyframes slash {
      45% { transform: rotate(-43deg) scaleX(1); opacity: 1; }
      100% { transform: rotate(-43deg) scaleX(1); opacity: 0; }
    }
  }
</style>
