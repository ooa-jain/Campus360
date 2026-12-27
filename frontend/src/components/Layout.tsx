import * as Popover from '@radix-ui/react-popover'
import { useQueryClient } from '@tanstack/react-query'
import { Bell, LogOut, UserRound } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { api, useAct, useMe, useMeta, useNotes, type Role } from '../lib/api'
import { fmtDate } from '../lib/utils'
import { FlyingLogo, Logo, useOpening } from './Opening'

const tabs: Record<Role | 'guest', [string, string][]> = {
  guest: [['/', 'Home'], ['/how-it-works', 'How it works'], ['/student', 'Student portal'], ['/faculty', 'Faculty desk'], ['/verify', 'Verify a letter']],
  student: [['/room', 'My room'], ['/calendar', 'Calendar'], ['/student', 'Student portal'], ['/register', 'My AoL record']],
  faculty: [['/room', 'My room'], ['/calendar', 'Calendar'], ['/committees', 'Classes'], ['/faculty', 'Faculty desk'], ['/register', 'AoL register'], ['/insights', 'Insights']],
  admin: [['/room', 'My room'], ['/calendar', 'Calendar'], ['/committees', 'Classes'], ['/faculty', 'All requests'], ['/register', 'AoL register'], ['/insights', 'Insights'], ['/admin', 'Admin']],
}

/** The menu. A blue pill slides to the page you are on. */
function Tabs({ items }: { items: [string, string][] }) {
  const box = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()
  useEffect(() => {
    const place = () => {
      if (!box.current) return
      const on = box.current.querySelector<HTMLElement>('.active')
      box.current.style.setProperty('--x', `${on?.offsetLeft ?? 0}px`)
      box.current.style.setProperty('--w', `${on?.offsetWidth ?? 0}px`)
    }
    place()
    const on = box.current?.querySelector<HTMLElement>('.active')
    if (on) box.current!.scrollTo({ left: on.offsetLeft - 60 })
    const ro = new ResizeObserver(place)   // the web font changes widths when it arrives
    for (const a of box.current!.children) ro.observe(a)
    return () => ro.disconnect()
  }, [pathname, items])
  return <div ref={box} className="tabs w-fit">{items.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>)}</div>
}

export function Bellbox() {
  const { data = [] } = useNotes()
  const act = useAct()
  const navigate = useNavigate()
  const unread = data.filter(n => !n.read).length
  return (
    <Popover.Root onOpenChange={open => !open && unread > 0 && act.mutate({ path: '/notifications/read' })}>
      <Popover.Trigger className="relative rounded-full bg-white p-2.5" aria-label={`Notifications, ${unread} unread`}>
        <Bell size={19} />
        {unread > 0 && <span className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full bg-coral text-[11px] font-bold">{unread}</span>}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} className="z-30 max-h-96 w-80 max-w-[calc(100vw-24px)] overflow-y-auto rounded-2xl bg-white p-2 shadow-2xl">
          {data.length === 0 && <p className="p-3 text-sm">Nothing new.</p>}
          {data.map(n => (
            <Popover.Close key={n.id} onClick={() => navigate(n.link)} className={`block w-full rounded-xl p-3 text-left text-sm hover:bg-paper ${n.read ? '' : 'font-semibold'}`}>
              {n.text}<span className="block text-xs font-normal text-muted">{fmtDate(n.at)}</span>
            </Popover.Close>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

export function useSignOut() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  return async () => {
    await api('/auth/logout', 'POST').catch(() => {})
    navigate('/')
    // Drop everything cached so the next person on this computer sees none of it.
    qc.removeQueries({ predicate: q => !['me', 'meta'].includes(String(q.queryKey[0])) })
    qc.setQueryData(['me'], null)
    qc.invalidateQueries({ queryKey: ['meta'] })
  }
}

export default function Layout({ children }: { children: ReactNode }) {
  const { data: me } = useMe()
  const { data: meta } = useMeta()
  const signOut = useSignOut()
  const opening = useOpening()
  const late = `transition-opacity duration-500 ${opening.shown ? '' : 'invisible opacity-0'}`
  return (
    <>
      <div className="bg-navy py-2 text-[13px] text-[#dfe5f5]">
        <div className="wrap flex flex-wrap justify-between gap-x-4">
          <span>Center for Management Studies · BBA · Academic Year 2026–27</span>
          {meta?.demo && <span>Sample account with made-up data. Do not enter real details</span>}
        </div>
      </div>
      <nav className="z-20 bg-paper/95 py-3 backdrop-blur xl:sticky xl:top-0" aria-label="Main">
        <div className="wrap flex flex-wrap items-center justify-between gap-3.5">
          <Link to="/" className="flex items-center gap-3">
            {opening.over ? <Logo /> : <FlyingLogo show={opening.show} end={opening.end} />}
            <small className={`${late} hidden border-l-2 border-line pl-3 text-[10px] font-semibold tracking-[.14em] text-muted sm:block ${me && me.role !== 'student' ? 'xl:hidden' : ''}`}>CENTER FOR<br />MANAGEMENT STUDIES</small>
          </Link>
          <div className={`${late} order-3 w-full xl:order-none xl:w-auto`}>
            <Tabs items={tabs[me?.role ?? 'guest']} />
          </div>
          <div className={`${late} flex items-center gap-2`}>
            {me ? (
              <>
                {!me.must_change_password && <Bellbox />}
                <Link to="/account" className="flex items-center gap-2 rounded-full bg-white px-3.5 py-2 text-sm font-semibold"><UserRound size={17} aria-hidden />{me.name}</Link>
                <button onClick={signOut} className="rounded-full bg-white p-2.5" aria-label="Sign out"><LogOut size={18} /></button>
              </>
            ) : <Link to="/login" className="btn sm">Sign in</Link>}
          </div>
        </div>
      </nav>
      {opening.shown && <main>{children}</main>}
      {opening.shown && <footer className="bg-navy py-8 text-[13px] text-[#aab4d2]">
        <div className="wrap flex flex-wrap justify-between gap-3">
          <span>JAIN (Deemed-to-be University) · Center for Management Studies · EAA &amp; AoL</span>
          <span className="flex gap-5"><Link className="underline" to="/how-it-works">How it works</Link><Link className="underline" to="/verify">Verify a letter</Link></span>
        </div>
      </footer>}
    </>
  )
}
