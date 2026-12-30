import { Moon, Sun } from 'lucide-react'
import { changeTheme, useDark } from '../lib/theme'

/** Light or dark mode, with the new colours spreading from the button. */
export function ThemeToggle({ className = 'rounded-full bg-surface p-2.5' }: { className?: string }) {
  const dark = useDark()
  const Icon = dark ? Sun : Moon
  return <button type="button" className={className} onClick={e => changeTheme(e.currentTarget)} aria-label={dark ? 'Use light mode' : 'Use dark mode'} title={dark ? 'Light mode' : 'Dark mode'}><Icon size={19} aria-hidden /></button>
}
