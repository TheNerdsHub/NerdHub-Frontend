import { beforeNavigate, snapshot } from '$app/navigation'
import { tick } from 'svelte'
import { useSession } from '#lib/session.svelte'

// History stores only a random key. Filter choices, player IDs and unpublished
// picks stay in memory for this tab and are discarded when the session ends.
export function rememberGameList<T>(id: string, capture: () => T, restore: (state: T) => void) {
  const session = useSession()
  type Position = { y: number; target: string }
  let destination = ''
  let returning: Position | undefined
  beforeNavigate(({ to }) => {
    destination = to?.route.id === '/games/[gameId]' ? to.url.pathname : ''
  })
  snapshot({
    id,
    capture: () => {
      if (!destination || !session.canReadOwners) return null
      const key = id + '-' + crypto.getRandomValues(new Uint32Array(4)).join('-')
      session.remember(key, { state: capture(), y: window.scrollY, target: destination })
      return key
    },
    restore: key => {
      if (!key || !session.canReadOwners) return
      const saved = session.recall(key) as (Position & { state: T }) | undefined
      if (!saved) return
      returning = saved
      restore(saved.state)
    },
  })

  // Call after fetching results again with the current permissions.
  return async (fallback?: HTMLElement) => {
    if (!returning) return
    const { y, target } = returning
    returning = undefined
    await tick()
    requestAnimationFrame(() => {
      const link = document.querySelector<HTMLAnchorElement>(`main a[href="${CSS.escape(target)}"]`)
      const focus = link ?? fallback
      focus?.focus({ preventScroll: true })
      window.scrollTo({ top: y, behavior: 'instant' })
    })
  }
}
