<script lang="ts">
  import { platformIcons } from '#lib/platforms'

  let { icon }: { icon?: string | null } = $props()
</script>

{#if icon && Object.hasOwn(platformIcons, icon)}
  <svg data-icon={icon} aria-hidden="true" width="1em" height="1em" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
    {#if icon === 'pc'}
      <rect x="1.5" y="3" width="21" height="14" rx="2" />
      <path d="M12 17v4m-4 0h8" />
    {:else if icon === 'windows'}
      <path fill="currentColor" stroke="none" d="M2 4.5l8-1.1v8H2zm9.5-1.3L22 1.7v9.7H11.5zM2 13h8v7.6l-8-1.1zm9.5 0H22v9.3l-10.5-1.5z" />
    {:else if icon === 'mac'}
      <rect x="2" y="2" width="20" height="20" rx="4" />
      <path d="M14 2c-2 3-3 7-3 10h3c0 4 .4 7 1.5 10M7 7v2m10-2v2M6 15c3.5 3 8.5 3 12 0" />
    {:else if icon === 'linux'}
      <path stroke="none" fill="currentColor" fill-rule="evenodd"
        d="M12 1c5 0 5 5 5.4 8.2 1 3 4.2 5 4.3 9.1l-1.9-1 .4 1.5 2.2 2c-1 1.3-4.9 2.5-7 1.5l-.5-1.1a16 16 0 0 1-5.8 0l-.5 1.1c-2.1 1-6-.2-7-1.5l2.2-2 .4-1.5-1.9 1C2.4 14.2 5.6 12.2 6.6 9.2 7 6 7 1 12 1ZM7 16c0-2.2 1.2-5 2.6-6.7l2.4 1.4 2.4-1.4C16 11 17 13.8 17 16l-2.3 3.3H9.3zM9.6 8.1l2.4 1.3 2.4-1.3L12 7zm0-1.2c-2-.3-.9-3.7.5-2.8.8.5 1 2.1-.5 2.8zm4.8 0c2-.3.9-3.7-.5-2.8-.8.5-1 2.1.5 2.8z" />
    {:else if icon === 'playstation'}
      <path fill="currentColor" stroke="none"
        d="M8.5 1.5c7.2 1.7 11.3 3 11.3 8.3 0 3.4-1.8 4.7-5 3.6V7.2c0-1.6-.4-2.2-1.1-2.2-.6 0-.9.5-.9 1.3v16l-4.3-1.4zM7.3 12.6l-5 1.8c-2.7 1-2 2.7.7 3.3l4.3 1v-1.9l-1.7-.5c-.7-.2-.8-.6.2-.9l1.5-.6zm6.7 3c2.9-.9 5.7-1 8 .1 2 .9 1.5 2.1-.7 3L14 21.4v-2.3l4.9-1.8c1.2-.5.6-1-1.4-.6l-3.5 1z" />
    {:else if icon === 'xbox'}
      <path fill="currentColor" stroke="none"
        d="M5.6 3.3a10.8 10.8 0 0 1 12.8 0C16.7 3 14.5 3.7 12 5 9.5 3.7 7.3 3 5.6 3.3ZM4 4.8c.9-.6 3.4.9 5.7 3.4-4.1 4.7-6.2 8-5.9 10.9A10.9 10.9 0 0 1 4 4.8zm16 0c-.9-.6-3.4.9-5.7 3.4 4.1 4.7 6.2 8 5.9 10.9A10.9 10.9 0 0 0 20 4.8ZM12 10.4c4.8 4.1 7.5 8.1 6.7 10a10.9 10.9 0 0 1-13.4 0c-.8-1.9 1.9-5.9 6.7-10z" />
    {:else if icon === 'nintendo'}
      <path d="M10.5 2.5H8A5.5 5.5 0 0 0 2.5 8v8A5.5 5.5 0 0 0 8 21.5h2.5z" />
      <circle cx="6.5" cy="8" r="1.65" fill="currentColor" stroke="none" />
      <path fill="currentColor" stroke="none" fill-rule="evenodd"
        d="M13.5 1.5H16A6.5 6.5 0 0 1 22.5 8v8a6.5 6.5 0 0 1-6.5 6.5h-2.5zM18 12a2 2 0 1 0 0 4 2 2 0 1 0 0-4z" />
    {:else if icon === 'android'}
      <path d="M7 8 4.8 4.4M17 8l2.2-3.6" />
      <path fill="currentColor" stroke="none" fill-rule="evenodd"
        d="M1 17.8a11 11 0 0 1 22 0zM7 11.9a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 1 0 0-2.4zm10 0a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 1 0 0-2.4z" />
    {:else if icon === 'ios'}
      <path fill="currentColor" stroke="none"
        d="M12 6.1A5.8 5.8 0 0 1 17.3.9C17.1 3.9 15 6.1 12 6.1Zm.1 1.3c1.6 0 5.3-3.4 8.5 1.3-3.9 2.3-3.4 6.7.5 8.2-1.4 3.6-3.3 6-5.3 6-1.1 0-2.1-1-3.8-1s-2.6 1-3.8 1C5.4 22.9 2 16.3 3 11c.9-4.1 4.4-5.6 7.3-4.2.7.3 1.3.6 1.8.6Z" />
    {:else if icon === 'vr'}
      <path d="M2 9a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v7a2 2 0 0 1-2 2h-4l-3-3h-2l-3 3H4a2 2 0 0 1-2-2z" />
      <circle cx="7" cy="11.5" r="1.5" /><circle cx="17" cy="11.5" r="1.5" />
    {:else if icon === 'mobile'}
      <rect x="5.5" y="1.5" width="13" height="21" rx="2.5" />
      <path d="M10.5 19h3" />
    {:else if icon === 'handheld'}
      <rect x="1.5" y="5" width="21" height="14" rx="4" />
      <path d="M8.5 9h7v6h-7zM5 10v2m-1-1h2m13.5.5h.1M18 14h.1" />
    {:else if icon === 'console'}
      <rect x="6" y="2" width="12" height="18" rx="1.5" />
      <path d="M4 22h16m-10-16v7m4 3h.1" />
    {:else if icon === 'browser'}
      <circle cx="12" cy="12" r="10" />
      <ellipse cx="12" cy="12" rx="4.5" ry="10" />
      <path d="M2.8 8h18.4M2.8 16h18.4" />
    {:else if icon === 'cloud'}
      <path d="M6.5 19a5 5 0 0 1-1-9.9A7 7 0 0 1 19 10a4.5 4.5 0 0 1-.5 9z" />
    {:else if icon === 'arcade'}
      <path d="M4 15h16l2 3v3H2v-3zm8 0V9m4 3h2M3 18h18" />
      <circle cx="12" cy="5.5" r="3.5" />
    {:else if icon === 'gamepad'}
      <path d="M2 16.5 3.5 9a4 4 0 0 1 4-3h9a4 4 0 0 1 4 3l1.5 7.5c.5 3-2.3 4-4.4 1.8L15 15.5H9l-2.6 2.8c-2.1 2.2-4.9 1.2-4.4-1.8ZM7.5 9v4m-2-2h4m5.5 1h.1m2.4-2.5h.1" />
    {/if}
  </svg>
{/if}

<style>
  svg { flex: none; vertical-align: -.12em; }
</style>
