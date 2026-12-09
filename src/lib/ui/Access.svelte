<script lang="ts">
  import type { Snippet } from 'svelte'
  import { useSession } from '#lib/session.svelte'
  let { children, admin = false, simple = false }: { children: Snippet; admin?: boolean; simple?: boolean } = $props()
  const session = useSession()
</script>

{#if session.loading}
  <p role="status" class="panel">Checking access…</p>
{:else if session.user && (!admin || session.user.isAdmin)}
  {@render children()}
{:else}
  <section class="panel centered">
    <h1>{simple ? 'Access Denied' : admin ? 'Administrator access required' : 'Sign in to continue'}</h1>
    {#if !session.user && session.loginEnabled}
      <button type="button" onclick={session.login}>Sign in</button>
    {:else if !session.user}
      <p>Sign-in is unavailable.</p>
    {/if}
  </section>
{/if}
