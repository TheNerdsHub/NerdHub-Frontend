import { createContext } from 'svelte'
import { get, writable } from 'svelte/store'
import { getPreference, savePreference } from '#lib/preferences'

// Preserve the browser-wide choice read before first paint in app.html.
const lightKey = 'nerdhub-light'

async function navigationKey(username: string) {
  // Keep the opt-in separate for each login without writing usernames to storage.
  try {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(username))
    return 'nerdhub-theme-nav-' + Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
  } catch { return undefined }
}

export function createTheme() {
  const state = writable({ light: false, manual: false, inNavigation: undefined as boolean | undefined })
  let system: MediaQueryList | undefined
  let memberKey: string | undefined

  function apply(light: boolean, manual: boolean) {
    state.update(value => ({ ...value, light, manual }))
    document.documentElement.classList.toggle('light', light)
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (meta) meta.content = light ? '#f8f6f1' : '#0c1120'
  }

  function setManual(light: boolean) {
    apply(light, true)
    savePreference(lightKey, light)
  }

  return {
    subscribe: state.subscribe,
    watch(signal: AbortSignal) {
      system = window.matchMedia?.('(prefers-color-scheme: light)')
      const saved = getPreference<unknown>(lightKey, null)
      if (typeof saved === 'boolean') apply(saved, true)
      else apply(system?.matches === true, false)
      system?.addEventListener?.('change', () => {
        if (!get(state).manual) apply(system?.matches === true, false)
      }, { signal })
    },
    toggle() { setManual(!get(state).light) },
    useSystem(enabled: boolean) {
      if (!enabled) return setManual(get(state).light)
      try { window.localStorage.removeItem(lightKey) } catch { /* Apply for this visit. */ }
      apply(system?.matches === true, false)
    },
    async selectMember(username: string, signal: AbortSignal) {
      const key = await navigationKey(username)
      if (signal.aborted) return
      memberKey = key
      const inNavigation = !!key && getPreference<unknown>(key, false) === true
      state.update(value => ({ ...value, inNavigation }))
      signal.addEventListener('abort', () => {
        memberKey = undefined
        state.update(value => ({ ...value, inNavigation: undefined }))
      }, { once: true })
    },
    showInNavigation(inNavigation: boolean) {
      state.update(value => ({ ...value, inNavigation }))
      if (memberKey) savePreference(memberKey, inNavigation)
    },
  }
}

export const [useTheme, provideTheme] = createContext<ReturnType<typeof createTheme>>()
