export function isMenuNavigation(key: string) {
  return ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)
}

export function moveMenuFocus(event: KeyboardEvent, id: string) {
  const items = [...(document.getElementById(id)?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])]
  if (!items.length) return
  const current = items.indexOf(document.activeElement as HTMLElement)
  let index
  switch (event.key) {
    case 'Home': index = 0; break
    case 'End': index = items.length - 1; break
    case 'ArrowDown': index = (current + 1) % items.length; break
    case 'ArrowUp': index = current < 0 ? items.length - 1 : (current + items.length - 1) % items.length; break
    default: return
  }
  items[index].focus()
}
