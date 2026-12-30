import { useSyncExternalStore } from 'react'

const root = document.documentElement
const isDark = () => root.classList.contains('dark')
const watch = (changed: () => void) => {
  const seen = new MutationObserver(changed)
  seen.observe(root, { attributeFilter: ['class'] })
  return () => seen.disconnect()
}
export const useDark = () => useSyncExternalStore(watch, isDark)

/** Light or dark, kept on this device. The new colours grow out of the button that was pressed. */
export async function changeTheme(from: HTMLElement) {
  const turn = () => { root.classList.toggle('dark'); try { localStorage.setItem('theme', isDark() ? 'dark' : 'light') } catch { /* private window: it lasts until the page closes */ } }
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return turn()
  const { left, top, width, height } = from.getBoundingClientRect(), x = left + width / 2, y = top + height / 2
  const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
  try {
    await document.startViewTransition(turn).ready
    root.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${reach}px at ${x}px ${y}px)`] }, { duration: 480, easing: 'ease-in-out', pseudoElement: '::view-transition-new(root)' })
  } catch { /* the page was hidden or changed meanwhile; the colours are right anyway */ }
}
