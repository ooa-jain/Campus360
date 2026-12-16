import * as Dialog from '@radix-ui/react-dialog'
import { LogIn, LogOut, Menu, UserRound, X } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useMe } from '../lib/api'
import { DownloadApp } from './DownloadApp'
import { tabs, useSignOut } from './Layout'
import { Logo } from './Opening'

/** The menu on phones: three lines that open a panel from the right. */
export function SideMenu({ className = '' }: { className?: string }) {
  const { data: me } = useMe()
  const signOut = useSignOut()
  const items = me?.must_change_password ? [] : tabs[me?.role ?? 'guest']
  return (
    <Dialog.Root>
      <Dialog.Trigger className={`grid size-10 place-items-center rounded-full bg-white md:hidden! ${className}`} aria-label="Open menu"><Menu size={20} /></Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="side-shade md:hidden" />
        <Dialog.Content className="side md:hidden" aria-describedby={undefined}>
          <div className="flex items-center justify-between">
            <Dialog.Title className="sr-only">Menu</Dialog.Title>
            <Logo height={38} />
            <Dialog.Close className="grid size-10 place-items-center rounded-full bg-paper" aria-label="Close menu"><X size={20} /></Dialog.Close>
          </div>
          {me && <p className="mt-6 text-sm text-muted">Signed in as <b className="block text-base text-ink">{me.name}</b></p>}
          <nav className="mt-6 grid gap-1" aria-label="Pages">
            {items.map(([to, label]) => <Dialog.Close asChild key={to}><NavLink to={to} end={to === '/'}>{label}</NavLink></Dialog.Close>)}
            {me && <Dialog.Close asChild><NavLink to="/account"><UserRound size={18} aria-hidden />My account</NavLink></Dialog.Close>}
          </nav>
          <div className="mt-auto grid gap-3 pt-8">
            <DownloadApp className="btn sun" />
            {me
              ? <Dialog.Close className="btn ghost" onClick={signOut}><LogOut size={18} aria-hidden /> Sign out</Dialog.Close>
              : <Dialog.Close asChild><NavLink className="btn" to="/login"><LogIn size={18} aria-hidden /> Sign in</NavLink></Dialog.Close>}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
