import { Plus } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useEvents, useMe, useMeta, useRequests } from '../lib/api'
import { useChosenClass } from '../lib/chosen'
import { fmtShort, plural } from '../lib/utils'

/** A tab opens a page, or only switches what is on this one. */
type Item = { id: string; to?: string; pick?: () => void; name: string; note: string; dot?: number }

/** One tab for each thing, and a plus at the end that never slides out of sight. */
function TopTabs({ label, items, on, add, addTo, empty }: { label: string; items: Item[]; on?: string; add: string; addTo: string; empty: string }) {
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const tab = row.current?.querySelector<HTMLElement>('[aria-current], [aria-pressed=true]')
    if (tab) row.current!.scrollTo({ left: tab.offsetLeft - 40 })
  }, [on, items.length])
  return (
    <nav className="top-tabs" aria-label={label}>
      <div ref={row}>
        {items.map(x => {
          const inside = <><b>{x.name}{!!x.dot && <i aria-label={`${x.dot} waiting for you`}>{x.dot}</i>}</b><small>{x.note}</small></>
          return x.to
            ? <Link key={x.id} to={x.to} onClick={x.pick} aria-current={x.id === on ? 'page' : undefined}>{inside}</Link>
            : <button key={x.id} type="button" onClick={x.pick} aria-pressed={x.id === on}>{inside}</button>
        })}
        {!items.length && <p>{empty}</p>}
      </div>
      {add && <Link to={addTo} className="plus" aria-label={add} title={add}><Plus size={22} aria-hidden /></Link>}
    </nav>
  )
}

/** The classes a teacher takes, on the page of the classes: the open one is shown below. */
export function ClassTabs({ on }: { on?: string }) {
  const { list, choose } = useChosenClass()
  if (!list) return null
  return <TopTabs label="My classes" on={on} add="Add a new class" addTo="/classes?add=1" empty="Press + to add your first class"
    items={list.map(c => ({ id: c.id, to: `/classes/${c.id}`, pick: () => choose(c.id), name: c.name, note: plural(c.students, 'student'), dot: c.change ? c.asked : 0 }))} />
}

/** Switches everything below to one class. `each` leaves out "All", for pages that show one class at a time. The academic office has many classes, so it gets a list. */
export function ClassSwitch({ each, add }: { each?: boolean; add?: boolean }) {
  const { data: me } = useMe()
  const { list, id, choose } = useChosenClass()
  const requests = useRequests().data ?? []
  if (!list || !me || (!list.length && !add)) return null
  if (me.role === 'admin') return (
    <select className="input mb-6 w-auto! max-w-full bg-surface!" aria-label="Class" value={id} onChange={e => choose(e.target.value)}>
      <option value="">All classes</option>{list.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  )
  const todo = (of?: string) => requests.filter(r => ['requested', 'submitted'].includes(r.status) && (!of || r.class_id === of)).length
  const items: Item[] = list.map(c => ({ id: c.id, pick: () => choose(c.id), name: c.name, note: plural(c.students, 'student'), dot: todo(c.id) + (c.change ? c.asked : 0) }))
  if (!each && list.length) items.unshift({ id: '', pick: () => choose(''), name: 'All', note: 'every class', dot: todo() + list.reduce((n, c) => n + (c.change ? c.asked : 0), 0) })
  return <div className={add ? '' : 'mb-7'}><TopTabs label="Show one class" on={each ? id || list[0]?.id : id} add={add ? 'Add a new class' : ''} addTo="/classes?add=1" empty="Press + to add your first class" items={items} /></div>
}

/** What a forum has coming up. The plus leads to the calendar, to see what is on before a day is chosen. */
export function ForumEventTabs({ on }: { on?: string }) {
  const events = useEvents().data, { data: meta } = useMeta()
  if (!events || !meta) return null
  const list = events.filter(e => e.manage && e.status !== 'cancelled' && e.date_to >= meta.today)
  return <TopTabs label="Our upcoming events" on={on} add="Add an event from the calendar" addTo="/calendar?add=1" empty="Press + to add your first event"
    items={list.map(e => ({ id: e.id, to: `/events/${e.id}`, name: e.title, note: e.status === 'open' ? fmtShort(e.date_from) : `${fmtShort(e.date_from)} · ${e.review?.state === 'changes' ? 'to change' : 'waiting'}` }))} />
}
