import { CalendarPlus, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { addDays, off, type CalEvent } from '../lib/calendar'
import { fmtDay, fmtShort, plural, shiftMonth } from '../lib/utils'

const letters = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const weekday = (d: string) => (new Date(d + 'T00:00Z').getUTCDay() + 6) % 7   // Monday is 0
const link = 'rounded-full p-1 text-white/80 transition-colors hover:bg-black/20 hover:text-white'

/** A calendar of frosted glass: slide through the days or see the whole month, and pick a day to read what is on. */
export function GlassCalendar({ events, today, onOpen, onAdd, onSubscribe }: {
  events: CalEvent[]; today: string; onOpen: (id: string) => void; onAdd?: (day: string) => void; onSubscribe: () => void
}) {
  const [day, setDay] = useState(today)
  const [month, setMonth] = useState(today.slice(0, 7))
  const [whole, setWhole] = useState(false)
  const row = useRef<HTMLDivElement>(null)
  const count = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate()
  const days = Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
  const on = (d: string) => events.filter(e => e.start && e.start <= d && e.end! >= d).sort((a, b) => Number(a.start! < d) - Number(b.start! < d))
  // A dot marks a day on which something starts. An assessment that runs for weeks would put one under every day.
  const starts = new Set(events.filter(e => !off(e)).map(e => e.start))
  const list = on(day)
  useEffect(() => {
    const box = row.current, at = box?.querySelector<HTMLElement>('[data-at]')
    if (box) box.scrollLeft = at ? at.offsetLeft - box.clientWidth / 2 + at.clientWidth / 2 : 0
  }, [month, whole, day])

  const Day = ({ d }: { d: string }) => (
    <button data-at={d === day ? '' : undefined} aria-pressed={d === day} aria-current={d === today ? 'date' : undefined} aria-label={`${fmtDay(d)}, ${plural(on(d).length, 'event')}`} onClick={() => setDay(d)}
      className={`relative grid size-9 flex-none place-items-center rounded-full text-sm font-semibold transition-colors ${d === day ? 'bg-gradient-to-br from-pink-600 to-orange-600 text-white shadow-lg' : d === today ? 'ring-2 ring-white/70 hover:bg-white/20' : 'hover:bg-white/20'}`}>
      {Number(d.slice(8))}
      {starts.has(d) && d !== day && <i className="absolute bottom-1 size-1 rounded-full bg-sun" />}
    </button>
  )
  return (
    <div className="glass-back relative isolate grid justify-items-center overflow-hidden rounded-[26px] p-4 sm:p-6">
      <section aria-label="Calendar" className="w-full max-w-[380px] min-w-0 overflow-hidden rounded-3xl border border-white/20 bg-black/30 p-5 text-white shadow-2xl backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <div className="flex gap-1 rounded-lg bg-black/25 p-1" role="group" aria-label="How to show the days">
            {([[false, 'Weekly'], [true, 'Monthly']] as const).map(([v, label]) => <button key={label} aria-pressed={whole === v} onClick={() => setWhole(v)} className={`rounded-md px-4 py-1 text-xs font-bold ${whole === v ? 'bg-[#fff] text-black shadow-md' : 'text-white/75 hover:text-white'}`}>{label}</button>)}
          </div>
          <button className="rounded-full p-2 text-white/80 transition-colors hover:bg-black/20 hover:text-white" onClick={onSubscribe} aria-label="Add all events to Google Calendar" title="Add all to Google Calendar"><CalendarPlus size={20} /></button>
        </div>
        <div className="my-5 flex items-end justify-between gap-2">
          <p key={month} className="glass-month text-4xl font-bold tracking-tight" aria-live="polite">{new Date(month + '-01T00:00').toLocaleDateString('en-GB', { month: 'long' })}<span className="ml-2 text-sm font-semibold tracking-normal text-white/70">{month.slice(0, 4)}</span></p>
          <div className="flex items-center gap-1.5">
            {(month !== today.slice(0, 7) || day !== today) && <button className="rounded-full px-2.5 py-1 text-xs font-bold text-white/80 hover:bg-black/20" onClick={() => { setMonth(today.slice(0, 7)); setDay(today) }}>Today</button>}
            <button className={link} aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft size={20} /></button>
            <button className={link} aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight size={20} /></button>
          </div>
        </div>
        {whole ? (
          <div className="grid grid-cols-7 justify-items-center gap-y-1.5">
            {letters.map((l, i) => <span key={i} aria-hidden className="text-xs font-bold text-white/65">{l}</span>)}
            {days.map((d, i) => <div key={d} style={i ? undefined : { gridColumnStart: weekday(d) + 1 }}><Day d={d} /></div>)}
          </div>
        ) : (
          <div ref={row} className="relative -mx-5 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
            <div className="flex gap-2.5">{days.map(d => <div key={d} className="grid flex-none justify-items-center gap-1.5 pt-0.5"><span aria-hidden className="text-xs font-bold text-white/65">{letters[weekday(d)]}</span><Day d={d} /></div>)}</div>
          </div>
        )}
        <div className="mt-5 border-t border-white/20 pt-4">
          <p className="text-sm font-bold">{day === today ? 'Today' : day === addDays(today, 1) ? 'Tomorrow' : fmtDay(day)}<span className="font-normal text-white/75"> · {list.length ? plural(list.length, 'event') : 'nothing on'}</span></p>
          {list.length > 0 && (
            <ul className="mt-2 max-h-44 overflow-y-auto [scrollbar-width:thin]">{list.map(e => (
              <li key={e.id}><button className="w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-white/15" onClick={() => onOpen(e.id)}>
                <b className={`font-semibold ${off(e) ? 'line-through' : ''}`}>{e.title}</b>{e.start !== e.end && <span className="block text-xs text-white/75">{fmtShort(e.start!)} – {fmtShort(e.end!)}</span>}
              </button></li>
            ))}</ul>
          )}
        </div>
        {onAdd && <button className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-black/35 px-3 py-2.5 text-sm font-bold shadow-md transition-colors hover:bg-black/50" onClick={() => onAdd(day)}><Plus size={16} aria-hidden /> New event</button>}
      </section>
    </div>
  )
}
