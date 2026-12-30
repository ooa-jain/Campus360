import { CalendarDays, ClipboardList, DoorOpen, FileText, Inbox, LayoutGrid, Library, PartyPopper, School, Settings2, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useMe, type Role } from '../lib/api'
import { useDark } from '../lib/theme'
import { isOn, tabs } from './Layout'
import MeniscusTabBar from './MeniscusTabBar'
import { SideMenu } from './SideMenu'

/** The four pages each person opens most. Everything else is under More. */
const pages: Record<Role, [to: string, label: string, icon: LucideIcon][]> = {
  student: [['/room', 'Room', DoorOpen], ['/calendar', 'Calendar', CalendarDays], ['/plans', 'Plans', ClipboardList], ['/library', 'Library', Library]],
  faculty: [['/room', 'Room', DoorOpen], ['/calendar', 'Calendar', CalendarDays], ['/classes', 'Classes', School], ['/faculty', 'Requests', Inbox]],
  forum: [['/room', 'Room', DoorOpen], ['/calendar', 'Calendar', CalendarDays], ['/events', 'Events', PartyPopper], ['/forms', 'Forms', FileText]],
  admin: [['/room', 'Room', DoorOpen], ['/calendar', 'Calendar', CalendarDays], ['/classes', 'Classes', School], ['/admin', 'Admin', Settings2]],
}
const accents = ['#f5bd1f', '#9fd0ef', '#f58f76', '#8fd0a4', '#c9b8f2']

/** The liquid bar at the bottom of a phone. Pages that fill the whole screen go without it. */
export function useDock() {
  const { data: me } = useMe()
  const { pathname } = useLocation()
  return !!me && !me.must_change_password && !pathname.endsWith('/door') && !/^\/(login|plan|f|welcome)(\/|$)/.test(pathname)
}

export function Dock() {
  const { data: me } = useMe()
  const { pathname } = useLocation()
  const navigate = useNavigate(), dark = useDark(), shown = useDock()
  const [more, setMore] = useState(false)
  if (!shown || !me) return null
  const mine = pages[me.role]
  const at = mine.findIndex(([to]) => isOn(pathname, tabs[me.role].find(t => t[0] === to) ?? [to, '']))
  return (
    <>
      <nav className="dock no-print md:hidden" aria-label="Main pages">
        <MeniscusTabBar
          theme={dark ? 'dark' : 'light'} ariaLabel="Main pages" value={more || at < 0 ? mine.length : at}
          items={[...mine.map(([, label, Icon], i) => ({ label, icon: <Icon size={24} strokeWidth={1.8} />, accent: accents[i] })), { label: 'More', icon: <LayoutGrid size={24} strokeWidth={1.8} />, accent: accents[4] }]}
          onChange={i => { if (i === mine.length) setMore(true); else if (pathname !== mine[i][0]) navigate(mine[i][0]) }}
        />
      </nav>
      <SideMenu open={more} onOpen={setMore} />
    </>
  )
}
