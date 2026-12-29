import { beforeNavigate, snapshot } from '$app/navigation'
import { onDestroy, tick } from 'svelte'
import { useSession } from '#lib/session.svelte'

// History stores only a random key. Filter choices, player IDs and unpublished
// picks stay in memory for this tab and are discarded when the session ends.
export function rememberGameList<T>(
  id: 'game-night' | 'manage-games' | 'wishlist', capture: () => T, restore: (state: T) => void,
) {
  const session = useSession()
  const allowed = () => (id === 'manage-games' ? session.canAdmin : session.canReadOwners) &&
    (!session.loginEnabled || !!session.current?.sessionId)
  type Position = { y: number; target: string; source?: string }
  let destination = ''
  let source: string | undefined
  let returning: Position | undefined
  let active = true
  onDestroy(() => { active = false })
  beforeNavigate(navigation => {
    const { to } = navigation
    destination = to?.route.id === '/games/[gameId]' ? to.url.pathname : ''
    // The same title can be in both search results and the group shortlist.
    if (navigation.type === 'link' && navigation.event.target instanceof Element) {
      source = navigation.event.target.closest('a')?.dataset.returnSource
    }
  })
  snapshot({
    id,
    capture: () => {
      if (!destination || !allowed()) return null
      const key = id + '-' + crypto.getRandomValues(new Uint32Array(4)).join('-')
      session.remember(key, { state: capture(), y: window.scrollY, target: destination, source })
      return key
    },
    restore: key => {
      // The layout verifies the login before any history navigation mounts
      // the page. A fresh document has no private entries to recall.
      if (!key || !allowed()) return
      const saved = session.recall(key) as (Position & { state: T }) | undefined
      if (!saved) return
      returning = saved
      // SvelteKit captures a Forward traversal before its navigation hook.
      // Keep the origin so a second Back retains this draft and link.
      destination = saved.target
      source = saved.source
      restore(saved.state)
    },
  })

  // Call after fetching results again with the current permissions.
  return async (fallback?: HTMLElement) => {
    if (!returning) return
    const { y, target, source } = returning
    returning = undefined
    await tick()
    requestAnimationFrame(() => {
      if (!active) return
      const matchSource = source ? `[data-return-source="${CSS.escape(source)}"]` : ''
      const link = document.querySelector<HTMLAnchorElement>(`main a[href="${CSS.escape(target)}"]${matchSource}`)
      const focus = link ?? fallback
      focus?.focus({ preventScroll: true })
      window.scrollTo({ top: y, behavior: 'instant' })
      // A changed result may have moved in the page or its own scroll panel.
      focus?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
    })
  }
}
