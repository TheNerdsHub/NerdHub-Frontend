import { createContext } from 'svelte'
import { api } from '#lib/services'

interface User {
  username: string
  email: string | null
  firstName: string | null
  lastName: string | null
  avatar: string | null
  isAdmin: boolean
}

type CommunityLinks = Partial<Record<'calendar' | 'fileShare' | 'knowledgeBase' | 'bracketMaker', string | null>>
interface SessionData {
  csrfToken: string | null
  loginEnabled: boolean
  communityLinks?: CommunityLinks
  user: User | null
}

export class BrowserSession {
  current = $state<SessionData | null>(null)
  loading = $state(true)
  logoutError = $state('')

  get user() { return this.current?.user ?? null }
  get canViewQuotes() { return this.current?.loginEnabled === false || !!this.user }
  get canAdmin() { return this.current?.loginEnabled === false || this.user?.isAdmin === true }
  get loginEnabled() { return this.current?.loginEnabled === true }
  async load(signal: AbortSignal) {
    try { this.current = await api.getSession<SessionData>(signal) }
    catch { /* The public library is available when sign-in is down. */ }
    finally { if (!signal.aborted) this.loading = false }
  }
  login = () => { window.location.assign('/api/session/login') }
  logout = async () => {
    this.logoutError = ''
    try {
      await api.postEmpty('/api/session/logout')
      window.location.replace('/')
    } catch (error) {
      this.logoutError = error instanceof Error ? error.message : 'Sign-out failed.'
    }
  }
}

export const [useSession, provideSession] = createContext<BrowserSession>()
