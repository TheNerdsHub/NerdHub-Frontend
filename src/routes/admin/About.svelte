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
    if (deployedVersion === latestVersion) return 'Up to Date'
    if (deployedVersion.startsWith('v') && latestVersion.startsWith('v') &&
      deployedVersion.localeCompare(latestVersion, 'en', { numeric: true }) < 0) return 'Update Available'
    return 'Differs from Latest'
  }
</script>
<h2>System Info</h2>

{#snippet component(name: string, image: string, release: Release, waiting = false)}
  {@const state = status(release)}
  <section class="panel" aria-label={name}>
    <div class="section-heading">
      <h3>{name}</h3>
      {#if state}
        <span class="release-status" class:current={state === 'Up to Date'} class:update={state === 'Update Available'}>
          {#if state !== 'Differs from Latest'}
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
              <path d={state === 'Up to Date' ? 'M2.5 8.5 6 12 13.5 4' : 'M3 3 13 13 M3 13 13 3'} />
            </svg>
          {/if}
          {state}
        </span>
      {/if}
    </div>
    <dl>
      <dt>Deployed Version</dt>
      <dd>{release.deployedVersion || (waiting ? 'Checking…' : 'Unavailable')}</dd>
      <dt><a href={packages + image}>Latest on GitHub</a></dt>
      <dd>{release.latestVersion || (waiting ? 'Checking…' : 'Unavailable')}</dd>
    </dl>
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
  h3 { margin: 0; }
  .release-status {
    display: inline-flex; align-items: center; gap: .35rem; border-radius: 2rem;
    color: var(--muted); border: 1px solid currentColor; padding: .25rem .65rem;
    font-size: var(--text-small); font-weight: 700;
  }
  .current { background: #133f32; color: #86efb4; }
  .update { background: #531f30; color: #ffadb6; }
  :global(.light) .current { background: #d6f8df; color: #106234; }
  :global(.light) .update { background: #ffe4e6; color: #a51d38; }
  dl { display: grid; gap: .25rem; }
  dt { color: var(--muted); }
  dd { margin: 0 0 .6rem; overflow-wrap: anywhere; font-family: monospace; }
</style>
