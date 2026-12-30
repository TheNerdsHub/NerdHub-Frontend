import { createContext } from 'svelte'
import { api } from '#lib/services'
import { clearCatalog } from '#lib/catalog'
import { forgetOwners, guestCatalogHref } from '#lib/catalog-preferences'
import { expiredQuoteHref, QuotePreferences } from '#lib/quote-preferences'
import { QuoteLibraryCache } from '#lib/quote-service'

interface User {
  username: string
  email: string | null
  firstName: string | null
  lastName: string | null
  avatar: string | null
  profileSettingsUrl?: string | null
  isAdmin: boolean
}

type CommunityLinks = Partial<Record<'calendar' | 'fileShare' | 'knowledgeBase', string | null>>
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
function memberAccess(data: SessionData | null) {
  return data?.loginEnabled === false || !!data?.user
}
export async function ownerAccess() {
  return memberAccess(await readSession().catch(() => null))
}

const logoutKey = 'nerdhub-logout'

export class BrowserSession {
  current = $state<SessionData | null>(null)
  loading = $state(true)
  logoutError = $state('')
  readonly quotePreferences = new QuotePreferences()
  readonly quoteLibrary = new QuoteLibraryCache()

  get user() { return this.current?.user ?? null }
  get hasMemberAccess() { return memberAccess(this.current) }
  get canViewQuotes() { return this.hasMemberAccess }
  get canReadOwners() { return this.hasMemberAccess }
  get canReadAchievementProgress() { return this.hasMemberAccess }
  get canAdmin() { return this.current?.loginEnabled === false || this.user?.isAdmin === true }
  get loginEnabled() { return this.current?.loginEnabled === true }
  private readonly positions = new Map<string, unknown>()
  private ended = $state(false)
  get restarting() { return this.ended }
  // Only an opaque key goes into SvelteKit's persistent history snapshots.
  remember(id: string, value: unknown) {
    if (!this.hasMemberAccess || (this.loginEnabled && !this.current?.sessionId)) return null
    const key = id + '-' + crypto.getRandomValues(new Uint32Array(4)).join('-')
    if (this.positions.size >= 40) this.positions.delete(this.positions.keys().next().value!)
    this.positions.set(key, value)
    return key
  }
  recall<T>(key: string | null) {
    return key ? this.positions.get(key) as T | undefined : undefined
  }

  private reset() {
    this.ended = true
    this.loading = true
    this.positions.clear()
    this.current = null
    initial = undefined
    clearCatalog()
    forgetOwners()
    this.quotePreferences.clear()
    this.quoteLibrary.clear()
  }

  private invalidate() {
    if (this.ended) return
    const clearQuotes = this.loading || !!this.user
    this.reset()
    const url = new URL(window.location.href)
    const target = guestCatalogHref(url) ?? (clearQuotes ? expiredQuoteHref(url) : undefined)
    if (target) window.location.replace(target)
    else window.location.reload()
  }

  private async sameSession(signal = AbortSignal.timeout(5_000)) {
    if (this.loading || this.ended || signal.aborted || !this.current) return
    try {
      const data = await api.getSession<SessionData>(signal)
      if (signal.aborted || this.ended) return
      return this.current.loginEnabled === data.loginEnabled && this.current.sessionId === data.sessionId &&
        this.user?.username === data.user?.username && this.user?.isAdmin === data.user?.isAdmin
    } catch { return undefined } // An outage cannot verify identity or prove a sign-out.
  }

  // Run alongside route loading, never on hover. A cancelled or superseded
  // navigation must not authorize a later visit, even to the same URL.
  private readonly checks = new WeakMap<Promise<void>, Promise<boolean | undefined>>()
  prepareNavigation(complete: Promise<void>) {
    if (this.user && !this.ended) this.checks.set(complete, this.sameSession())
  }

  async checkNavigation(complete: Promise<void>) {
    if (!this.user || this.ended) return
    // Links and filters can reuse private preloads just like history can
    // restore drafts. Redirects can reach this hook without beforeNavigate.
    // History now points at the destination, so a reset keeps that URL.
    if (!await (this.checks.get(complete) ?? this.sameSession())) this.invalidate()
  }

  watch(signal: AbortSignal) {
    let checking = false
    const refresh = async () => {
      if (this.loading || checking || this.ended || signal.aborted || !this.current?.loginEnabled) return
      checking = true
      // Keep the active form during a transient outage on a background poll.
      if (await this.sameSession(signal) === false) this.invalidate()
      checking = false
    }
    void readSession().then(data => {
      if (signal.aborted || this.ended) return
      this.current = data
      this.quotePreferences.start(data)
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
