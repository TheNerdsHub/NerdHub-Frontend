import { createContext } from 'svelte'
import { api } from '#lib/services'
import { clearCatalog } from '#lib/catalog'
import { forgetOwners } from '#lib/catalog-preferences'

interface User {
  username: string
  email: string | null
  firstName: string | null
  lastName: string | null
  avatar: string | null
  profileSettingsUrl?: string | null
  isAdmin: boolean
}

type CommunityLinks = Partial<Record<'calendar' | 'fileShare' | 'knowledgeBase' | 'bracketMaker', string | null>>
interface SessionData {
  csrfToken: string | null
  sessionId?: string
  loginEnabled: boolean
  communityLinks?: CommunityLinks
  user: User | null
}

// Client-only. Route loads may start before the layout mounts.
let initial: Promise<SessionData> | undefined
function readSession() {
  return initial ??= api.getSession<SessionData>()
}
export async function ownerAccess() {
  const data = await readSession().catch(() => null)
  return data?.loginEnabled === false || !!data?.user
}

const logoutKey = 'nerdhub-logout'

export class BrowserSession {
  current = $state<SessionData | null>(null)
  loading = $state(true)
  logoutError = $state('')

  get user() { return this.current?.user ?? null }
  get canViewQuotes() { return this.current?.loginEnabled === false || !!this.user }
  get canReadOwners() { return this.current?.loginEnabled === false || !!this.user }
  get canAdmin() { return this.current?.loginEnabled === false || this.user?.isAdmin === true }
  get loginEnabled() { return this.current?.loginEnabled === true }
  private readonly positions = new Map<string, unknown>()
  remember(key: string, value: unknown) {
    if (this.positions.size >= 40) this.positions.delete(this.positions.keys().next().value!)
    this.positions.set(key, value)
  }
  recall(key: string) { return this.positions.get(key) }

  private reset() {
    this.positions.clear()
    this.current = null
    initial = undefined
    clearCatalog()
    forgetOwners()
  }

  watch(signal: AbortSignal) {
    let checking = false
    const refresh = async () => {
      if (this.loading || checking || signal.aborted || !this.current?.loginEnabled) return
      checking = true
      try {
        const data = await api.getSession<SessionData>(signal)
        if (signal.aborted) return
        if (this.current?.sessionId !== data.sessionId || this.user?.username !== data.user?.username ||
          this.user?.isAdmin !== data.user?.isAdmin) {
          this.reset()
          window.location.reload()
        }
      } catch { /* A temporary outage is not a change of identity. */ }
      finally { checking = false }
    }
    void readSession().then(data => {
      if (signal.aborted) return
      this.current = data
      if (data.loginEnabled && !data.user) forgetOwners()
    }).catch(() => { /* The public library remains available. */ })
      .finally(() => { if (!signal.aborted) this.loading = false })

    window.addEventListener('nerdhub:unauthorized', refresh, { signal })
    window.addEventListener('focus', refresh, { signal })
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh() }, { signal })
    window.addEventListener('storage', event => { if (event.key === logoutKey) void refresh() }, { signal })
    // Never restore a private document from the browser's back/forward cache.
    window.addEventListener('pagehide', event => {
      if (event.persisted && this.user) document.documentElement.hidden = true
    }, { signal })
    window.addEventListener('pageshow', event => {
      if (event.persisted) window.location.reload()
    }, { signal })
    const timer = setInterval(() => { if (!document.hidden && this.user) void refresh() }, 60_000)
    signal.addEventListener('abort', () => clearInterval(timer), { once: true })
  }
  login = () => { window.location.assign('/api/session/login?returnUrl=' + encodeURIComponent(location.pathname + location.search + location.hash)) }
  logout = async () => {
    this.logoutError = ''
    try {
      await api.postEmpty('/api/session/logout')
      this.reset()
      try { localStorage.setItem(logoutKey, String(Date.now())) } catch { /* Focus still revalidates. */ }
      window.location.replace('/')
    } catch (error) {
      this.logoutError = error instanceof Error ? error.message : 'Sign-out failed.'
    }
  }
}

export const [useSession, provideSession] = createContext<BrowserSession>()
