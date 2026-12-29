import { createContext } from 'svelte'
import { api } from '#lib/services'
import { clearCatalog } from '#lib/catalog'
import { forgetOwners, guestCatalogHref } from '#lib/catalog-preferences'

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
  private ended = $state(false)
  get restarting() { return this.ended }
  remember(key: string, value: unknown) {
    if (this.positions.size >= 40) this.positions.delete(this.positions.keys().next().value!)
    this.positions.set(key, value)
  }
  recall(key: string) { return this.positions.get(key) }

  private reset() {
    this.ended = true
    this.loading = true
    this.positions.clear()
    this.current = null
    initial = undefined
    clearCatalog()
    forgetOwners()
  }

  private invalidate() {
    if (this.ended) return
    this.reset()
    const target = guestCatalogHref(new URL(window.location.href))
    if (target) window.location.replace(target)
    else window.location.reload()
  }

  // A history traversal can follow a silent cookie change without a focus,
  // visibility or storage event. Only replay private state after a fresh check.
  async revalidate(signal: AbortSignal) {
    if (this.loading || this.ended || signal.aborted || !this.current) return false
    try {
      const data = await api.getSession<SessionData>(signal)
      if (signal.aborted || this.ended) return false
      if (this.current.loginEnabled !== data.loginEnabled || this.current.sessionId !== data.sessionId ||
        this.user?.username !== data.user?.username || this.user?.isAdmin !== data.user?.isAdmin) {
        this.invalidate()
        return false
      }
      return true
    } catch { return false } // An outage cannot verify identity or prove a sign-out.
  }

  async checkHistory() {
    if (!this.user || this.ended) return
    // History can restore a draft or reuse a cached page without a single
    // member request. Never replay that state for an unverified session.
    if (!await this.revalidate(AbortSignal.timeout(5_000))) this.invalidate()
  }

  watch(signal: AbortSignal) {
    let checking = false
    const refresh = async () => {
      if (this.loading || checking || this.ended || signal.aborted || !this.current?.loginEnabled) return
      checking = true
      await this.revalidate(signal)
      checking = false
    }
    void readSession().then(data => {
      if (signal.aborted || this.ended) return
      this.current = data
      if (data.loginEnabled && !data.user) forgetOwners()
    }).catch(() => { /* The public library remains available. */ })
      .finally(() => { if (!signal.aborted && !this.ended) this.loading = false })

    window.addEventListener('nerdhub:unauthorized', refresh, { signal })
    window.addEventListener('focus', refresh, { signal })
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh() }, { signal })
    window.addEventListener('storage', event => {
      // Another tab already completed sign-out. Clear private state even if the network is now unavailable.
      if (event.key === logoutKey && event.newValue && (this.loading || this.user)) this.invalidate()
    }, { signal })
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
  login = () => {
    const target = guestCatalogHref(new URL(location.href)) ?? location.pathname + location.search + location.hash
    window.location.assign('/api/session/login?returnUrl=' + encodeURIComponent(target))
  }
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
