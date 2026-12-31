import * as Popover from '@radix-ui/react-popover'
import { Bell, LogOut } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api, useAct, useMe, useMeta, useNotes, useSwitchPerson, type Role } from '../lib/api'
import { phase } from '../lib/phase'
import { fmtDate } from '../lib/utils'
import { Avatar } from './Avatar'
import { useDock } from './Dock'
import { FlyingLogo, Logo, useOpening } from './Opening'
import { SideMenu } from './SideMenu'
import { ThemeToggle } from './ThemeToggle'

/** An address and its name. `also` is a second address under the same name, such as the other kind of events. */
export type Tab = [to: string, label: string, also?: string]
export const isOn = (pathname: string, [to, , also]: Tab) => [to, also].some(a => a && (pathname === a || (a !== '/' && pathname.startsWith(`${a}/`))))

export const tabs: Record<Role | 'guest', Tab[]> = {
  guest: [['/', 'Home'], ['/how-it-works', 'How it works'], ['/room', 'Student portal'], ['/faculty', 'Faculty desk'], ['/verify', 'Verify a letter']],
  student: [['/room', 'My room'], ['/calendar', 'BBA calendar', '/events'], ['/plans', 'My plans', '/absence'], ['/library', 'My library'], ['/forums', 'Forums'], ['/passport', 'My passport']],
  faculty: [['/room', 'My room'], ['/calendar', 'BBA calendar', '/events'], ['/classes', 'My classes', '/committees'], ['/plans', 'Plans'], ['/forums', 'Forums'], ['/faculty', 'Faculty desk'], ['/register', 'AoL register'], ['/insights', 'Insights']],
  forum: [['/room', 'My room'], ['/calendar', 'BBA calendar'], ['/events', 'Our events'], ['/forms', 'Forms'], ['/team', 'Our team'], ['/plans', 'Plans'], ['/forums', 'Forums']],
  admin: [['/room', 'My room'], ['/calendar', 'Calendar', '/events'], ['/classes', 'Classes', '/committees'], ['/plans', 'Plans'], ['/forums', 'Forums'], ['/faculty', 'Requests'], ['/register', 'Register'], ['/forms', 'Forms'], ['/insights', 'Insights'], ['/admin', 'Admin']],
}

/** A row of links. A blue pill slides to the page you are on, or to the address in `on` when several of them share one page. */
export function Tabs({ items, on: shown }: { items: Tab[]; on?: string }) {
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
  }, [pathname, items, shown])
  return <div ref={box} className="tabs w-fit">{items.map(item => { const on = shown ? shown === item[0] : isOn(pathname, item); return <Link key={item[0]} to={item[0]} className={on ? 'active' : ''} aria-current={on ? 'page' : undefined}>{item[1]}</Link> })}</div>
}

export function Bellbox() {
  const { data = [] } = useNotes()
  const act = useAct()
  const navigate = useNavigate()
  const unread = data.filter(n => !n.read).length
  return (
    <Popover.Root onOpenChange={open => !open && unread > 0 && act.mutate({ path: '/notifications/read' })}>
      <Popover.Trigger className="relative rounded-full bg-surface p-2.5" aria-label={`Notifications, ${unread} unread`}>
        <Bell size={19} />
        {unread > 0 && <span className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full bg-coral text-[11px] font-bold">{unread}</span>}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} className="z-30 max-h-96 w-80 max-w-[calc(100vw-24px)] overflow-y-auto rounded-2xl bg-surface p-2 shadow-2xl">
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
  const switchPerson = useSwitchPerson()
  const navigate = useNavigate()
  return async () => {
    await api('/auth/logout', 'POST').catch(() => {})
    navigate('/')
    switchPerson(null)
  }
}

export default function Layout({ children }: { children: ReactNode }) {
  const { data: me } = useMe()
  const { data: meta } = useMeta()
  const signOut = useSignOut()
  const opening = useOpening(), dock = useDock()
  const late = `transition-opacity duration-500 ${opening.shown ? '' : 'invisible opacity-0'}`
  const items = tabs[me?.role ?? 'guest'], many = items.length > 5   // a long menu needs the space of the small print beside it
  return (
    <>
      <div className="bg-navy py-2 text-[13px] text-[#dfe5f5]">
        <div className="wrap flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>Center for Management Studies · BBA<span className="max-sm:hidden"> · Academic Year 2026–27</span></span>
          <span className="rounded-full bg-sun px-2.5 text-xs leading-5 font-semibold text-[#121c3b]">{phase.name}: {phase.about.toLowerCase()}</span>
          {meta?.demo && <span className="sm:ml-auto">Sample account with made-up data. Do not enter real details</span>}
        </div>
      </div>
      <nav className="z-20 bg-paper/95 py-3 backdrop-blur max-md:sticky max-md:top-0 xl:sticky xl:top-0" aria-label="Main">
        <div className="wrap flex flex-wrap items-center justify-between gap-3.5">
          <Link to="/" className="flex items-center gap-3">
            {opening.over ? <Logo /> : <FlyingLogo show={opening.show} end={opening.end} />}
            <small className={`${late} hidden border-l-2 border-line pl-3 text-[10px] font-semibold tracking-[.14em] text-muted sm:block ${many ? 'xl:hidden' : ''}`}>CENTER FOR<br />MANAGEMENT STUDIES</small>
          </Link>
          <div className={`${late} order-3 w-full max-md:hidden xl:order-none xl:w-auto ${items.length > 7 ? 'tight' : ''}`}>
            <Tabs items={items} />
          </div>
          <div className={`${late} flex items-center gap-2`}>
            {me ? (
              <>
                {!me.must_change_password && <Bellbox />}
                <ThemeToggle />
                <Link to="/account" className="max-md:hidden flex items-center gap-2 rounded-full bg-surface px-3.5 py-2 text-sm font-semibold"><Avatar user={me} size={22} /><span className={many ? 'xl:sr-only' : ''}>{me.name}</span></Link>
                <button onClick={signOut} className="max-md:hidden rounded-full bg-surface p-2.5" aria-label="Sign out"><LogOut size={18} /></button>
              </>
            ) : <><ThemeToggle /><Link to="/login" className="btn sm max-[350px]:hidden">Sign in</Link></>}
            {!dock && <SideMenu />}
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
