import { Plus } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useClasses, useEvents, useMeta } from '../lib/api'
import { fmtShort, plural } from '../lib/utils'

type Item = { id: string; to: string; name: string; note: string; dot?: number }

/** One tab for each thing, and a plus at the end that never slides out of sight. */
function TopTabs({ label, items, on, add, addTo, empty }: { label: string; items: Item[]; on?: string; add: string; addTo: string; empty: string }) {
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const tab = row.current?.querySelector<HTMLElement>('[aria-current]')
    if (tab) row.current!.scrollTo({ left: tab.offsetLeft - 40 })
  }, [on, items.length])
  return (
    <nav className="top-tabs" aria-label={label}>
      <div ref={row}>
        {items.map(x => (
          <Link key={x.id} to={x.to} aria-current={x.id === on ? 'page' : undefined}>
            <b>{x.name}{!!x.dot && <i aria-label={`${x.dot} to confirm`}>{x.dot}</i>}</b><small>{x.note}</small>
          </Link>
        ))}
        {!items.length && <p>{empty}</p>}
      </div>
      <Link to={addTo} className="plus" aria-label={add} title={add}><Plus size={22} aria-hidden /></Link>
    </nav>
  )
}

/** The classes a teacher takes. */
export function ClassTabs({ on }: { on?: string }) {
  const list = useClasses().data?.classes.filter(c => c.mine)
  if (!list) return null
  return <TopTabs label="My classes" on={on} add="Add a new class" addTo="/classes?add=1" empty="Press + to add your first class"
    items={list.map(c => ({ id: c.id, to: `/classes/${c.id}`, name: c.name, note: plural(c.students, 'student'), dot: c.change ? c.asked : 0 }))} />
}

/** What a forum has coming up. The plus leads to the calendar, to see what is on before a day is chosen. */
export function ForumEventTabs({ on }: { on?: string }) {
  const events = useEvents().data, { data: meta } = useMeta()
  if (!events || !meta) return null
  const list = events.filter(e => e.manage && e.status !== 'cancelled' && e.date_to >= meta.today)
  return <TopTabs label="Our upcoming events" on={on} add="Add an event from the calendar" addTo="/calendar?add=1" empty="Press + to add your first event"
    items={list.map(e => ({ id: e.id, to: `/events/${e.id}`, name: e.title, note: e.status === 'open' ? fmtShort(e.date_from) : `${fmtShort(e.date_from)} · ${e.review?.state === 'changes' ? 'to change' : 'waiting'}` }))} />
}
