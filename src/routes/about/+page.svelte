<script lang="ts">
  import { browser } from '$app/env'
  import { readJson } from '#lib/catalog'

  type Release = { deployedVersion: string | null; latestVersion: string | null }
  type Releases = { app: Release; discord: Release }
  const info = browser ? readJson<Releases>(fetch, '/api/Version/releases', 15_000) : null
  const deployedApp = import.meta.env.VITE_VERSION || null
  const packages = 'https://github.com/orgs/TheNerdsHub/packages/container/package/'

  function status({ deployedVersion, latestVersion }: Release) {
    if (!deployedVersion || !latestVersion) return null
    if (deployedVersion === latestVersion) return 'Up to date'
    if (deployedVersion.startsWith('v') && latestVersion.startsWith('v') &&
      deployedVersion.localeCompare(latestVersion, 'en', { numeric: true }) < 0) return 'Update available'
    return 'Differs from latest'
  }
</script>
<svelte:head><title>System Info · NerdHub</title></svelte:head>
<h1>System Info</h1>

{#snippet component(name: string, image: string, release: Release, waiting = false)}
  <section class="panel">
    <h2>{name}</h2>
    <dl>
      <dt>Deployed version</dt>
      <dd>{release.deployedVersion || (waiting ? 'Checking…' : 'Unavailable')}</dd>
      <dt><a href={packages + image}>Latest on GitHub</a></dt>
      <dd>{release.latestVersion || (waiting ? 'Checking…' : 'Unavailable')}</dd>
    </dl>
    {#if release.deployedVersion && release.latestVersion}<p>{status(release)}</p>{/if}
  </section>
{/snippet}

{#snippet releases(app: Release, discord: Release, waiting = false)}
  <div class="deployment-releases">
    {@render component('NerdHub App', 'nerdhub-app', app, waiting)}
    {@render component('Discord Bot', 'nerdhub-discord', discord, waiting)}
  </div>
{/snippet}

{#if info}
  {#await info}
    {@render releases({ deployedVersion: deployedApp, latestVersion: null }, { deployedVersion: null, latestVersion: null }, true)}
  {:then metadata}
    {@render releases({ ...metadata.app, deployedVersion: metadata.app.deployedVersion || deployedApp }, metadata.discord)}
  {:catch}
    {@render releases({ deployedVersion: deployedApp, latestVersion: null }, { deployedVersion: null, latestVersion: null })}
  {/await}
{:else}
  {@render releases({ deployedVersion: deployedApp, latestVersion: null }, { deployedVersion: null, latestVersion: null }, true)}
{/if}

<style>
  .deployment-releases { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr)); gap: 1rem; }
  dl { display: grid; gap: .25rem; }
  dt { color: var(--muted); }
  dd { margin: 0 0 .6rem; overflow-wrap: anywhere; font-family: monospace; }
</style>
