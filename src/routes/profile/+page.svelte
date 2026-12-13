<script lang="ts">
  import { useSession } from '#lib/session.svelte'
  import Access from '#lib/ui/Access.svelte'
  const session = useSession()
</script>
<svelte:head><title>Profile · NerdHub</title></svelte:head>
<Access simple>
  {#if session.user}
    <h1>Agent Profile</h1>
    <section class="panel">
      <div class="profile-heading">
        <img src={session.user.avatar || 'https://www.gravatar.com/avatar/?d=identicon'} alt="Avatar" width="96" height="96">
        <div><h2>{session.user.username}</h2><p>{session.user.email || 'NO_EMAIL_RECORDED'}</p><p class="muted">Status active</p></div>
      </div>
      <dl class="specs">
        <dt>First Name</dt><dd>{session.user.firstName || '—'}</dd>
        <dt>Last Name</dt><dd>{session.user.lastName || '—'}</dd>
      </dl>
      <button class="danger" onclick={session.logout}>Disconnect</button>
    </section>
  {:else}
    <p class="panel">Profiles are available when OIDC sign-in is enabled.</p>
  {/if}
</Access>
