import * as Dialog from '@radix-ui/react-dialog'
import { LogIn, LogOut, Menu, UserRound, X } from 'lucide-react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useMe } from '../lib/api'
import { Avatar } from './Avatar'
import { DownloadApp } from './DownloadApp'
import { isOn, tabs, useSignOut } from './Layout'
import { Logo } from './Opening'

/** The menu on phones, a panel from the right. Three lines open it, or whoever passes `open`, such as the bar at the bottom. */
export function SideMenu({ className = '', open, onOpen }: { className?: string; open?: boolean; onOpen?: (open: boolean) => void }) {
  const { data: me } = useMe()
  const signOut = useSignOut()
  const { pathname } = useLocation()
  const items = me?.must_change_password ? [] : tabs[me?.role ?? 'guest']
  return (
    <Dialog.Root open={open} onOpenChange={onOpen}>
      {!onOpen && <Dialog.Trigger className={`grid size-10 place-items-center rounded-full bg-surface md:hidden! ${className}`} aria-label="Open menu"><Menu size={20} /></Dialog.Trigger>}
      <Dialog.Portal>
        <Dialog.Overlay className="side-shade md:hidden" />
        <Dialog.Content className="side md:hidden" aria-describedby={undefined}>
          <div className="flex items-center justify-between">
            <Dialog.Title className="sr-only">Menu</Dialog.Title>
            <Logo height={38} />
            <Dialog.Close className="grid size-10 place-items-center rounded-full bg-paper" aria-label="Close menu"><X size={20} /></Dialog.Close>
          </div>
          {me && <div className="mt-6 flex items-center gap-3"><Avatar user={me} size={44} /><p className="text-sm text-muted">Signed in as <b className="block text-base text-ink">{me.name}</b></p></div>}
          <nav className="mt-6 grid gap-1" aria-label="Pages">
            {items.map(item => <Dialog.Close asChild key={item[0]}><Link to={item[0]} className={isOn(pathname, item) ? 'active' : ''} aria-current={isOn(pathname, item) ? 'page' : undefined}>{item[1]}</Link></Dialog.Close>)}
            {me && <Dialog.Close asChild><NavLink to="/account"><UserRound size={18} aria-hidden />My account</NavLink></Dialog.Close>}
          </nav>
          <div className="mt-auto grid gap-3 pt-8">
            <DownloadApp className="btn sun" />
            {me
              ? <Dialog.Close className="btn ghost" onClick={signOut}><LogOut size={18} aria-hidden /> Sign out</Dialog.Close>
              : <Dialog.Close asChild><NavLink className="btn" to="/"><LogIn size={18} aria-hidden /> Student sign-in</NavLink></Dialog.Close>}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
