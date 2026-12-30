<script lang="ts">
  import { useTheme } from '#lib/theme'
  let { showReset = false }: { showReset?: boolean } = $props()
  const theme = useTheme()
  let control: HTMLButtonElement
  const label = $derived($theme.light ? 'Use Dark Theme' : 'Use Light Theme')
</script>

<div class="theme">
  <button type="button" bind:this={control} aria-label={label} title={label} onclick={theme.toggle}>
    <span class="sky" aria-hidden="true">
      <svg viewBox="0 0 80 32" width="80" height="32" fill="currentColor">
        <g class="stars">
          <path d="M16 7q0 5 5 5-5 0-5 5 0-5-5-5 5 0 5-5M36 17q0 4 4 4-4 0-4 4 0-4-4-4 4 0 4-4Z" />
          <circle cx="11" cy="22" r="1.1" /><circle cx="28" cy="15" r="1.4" />
          <circle cx="43" cy="8" r="1.2" /><circle cx="23" cy="6" r=".9" />
        </g>
        <g class="clouds">
          <path opacity=".45" d="M0 30Q8 19 18 24Q30 12 40 21Q48 11 59 17Q63 5 80 8V32H0Z" />
          <path d="M0 32Q11 25 20 29Q27 21 37 25Q44 19 51 23Q57 14 68 20Q74 15 80 15V32Z" />
        </g>
      </svg>
      <span class="orb"></span>
    </span>
  </button>
  {#if showReset && $theme.manual}
    <button class="reset" type="button" title="Follow your device’s color scheme" onclick={() => {
      theme.useSystem(true)
      control.focus({ preventScroll: true })
    }}>Use System</button>
  {/if}
</div>

<style>
  .theme { display: flex; gap: .3rem; align-items: center; }
  .reset { font-size: var(--text-small); color: var(--accent); text-decoration: underline; }
  button {
    display: grid; place-items: center; min-height: 2.75rem; padding: .25rem;
    background: transparent; border: 0; border-radius: 2rem;
  }
  .sky {
    position: relative; isolation: isolate; overflow: hidden; display: block; width: 5rem;
    height: 2rem; border-radius: 2rem; color: #fff; background: #162249;
    box-shadow: inset 0 2px 4px #0005, 0 0 0 1px var(--line);
  }
  button:hover .sky { box-shadow: inset 0 2px 4px #0005, 0 0 0 1px var(--accent); }
  svg { display: block; width: 100%; height: 100%; }
  .orb {
    position: absolute; top: .25rem; left: .25rem; width: 1.5rem; height: 1.5rem;
    border-radius: 50%; transform: translateX(3rem); background: #dce5f2;
    box-shadow: inset 0 -2px 3px #0003, 0 2px 4px #0004, 0 0 0 .65rem #ffffff16, 0 0 0 1.3rem #ffffff12, 0 0 0 2rem #ffffff0e;
  }
  .orb::after {
    content: ''; position: absolute; inset: 0; border-radius: inherit;
    background: radial-gradient(circle at 32% 56%, #a6b5cb 17%, transparent 19%),
      radial-gradient(circle at 69% 25%, #a6b5cb 9%, transparent 11%),
      radial-gradient(circle at 68% 73%, #a6b5cb 11%, transparent 13%);
  }
  .clouds { transform: translateY(100%); }
  :global(html.light) .sky { background: #4886d9; }
  :global(html.light) .clouds { transform: none; }
  :global(html.light) .stars { transform: translateY(-100%); opacity: 0; }
  :global(html.light) .orb { background: #ffcf36; transform: translateX(0); }
  :global(html.light) .orb::after { opacity: 0; }
  @media (prefers-reduced-motion: no-preference) {
    .sky, .orb, .orb::after, .stars, .clouds {
      transition: transform .45s cubic-bezier(.45, 0, .2, 1), background-color .4s, opacity .3s;
    }
  }
</style>
