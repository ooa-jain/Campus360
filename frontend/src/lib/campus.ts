import { Factory, Hammer, HeartHandshake, Mic, Music, PartyPopper, Trophy, Users, Volleyball, type LucideIcon } from 'lucide-react'
import type { Audience, CampusEvent } from './api'
import { fmtRange } from './utils'

/** The portal's own colours, for forums and their events. */
export const tones: Record<string, { background: string; color: string }> = {
  coral: { background: '#f58f76', color: '#121212' },
  sky: { background: '#9fd0ef', color: '#121c3b' },
  green: { background: '#2f6b45', color: '#ffffff' },
  sun: { background: '#f5bd1f', color: '#121212' },
  blue: { background: '#1e4e8a', color: '#ffffff' },
  navy: { background: '#121c3b', color: '#ffffff' },
}
export const tone = (color?: string | null) => tones[color ?? ''] ?? tones.navy

/** The same colours, light enough for small print in the calendar. */
export const pale: Record<string, string> = { coral: 'bg-[#ffe3dc]', sky: 'bg-[#dcefff]', green: 'bg-[#dff0e3]', sun: 'bg-[#ffeeb8]', blue: 'bg-[#d9e5f4]', navy: 'bg-[#e3e6ef]' }

const icons: Record<string, LucideIcon> = {
  Fest: PartyPopper, Competition: Trophy, Cultural: Music, Sports: Volleyball, Workshop: Hammer, 'Guest talk': Mic, 'Industry visit': Factory, 'Community service': HeartHandshake, Meeting: Users,
}
export const kindIcon = (kind: string) => icons[kind] ?? PartyPopper

/** 10:00 becomes 10 am, and 16:30 becomes 4:30 pm. */
export const clock = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`
}
export const hoursOf = (e: Pick<CampusEvent, 'time_from' | 'time_to'>) => e.time_from ? clock(e.time_from) + (e.time_to ? ` to ${clock(e.time_to)}` : '') : ''
export const whenOf = (e: Pick<CampusEvent, 'date_from' | 'date_to' | 'time_from' | 'time_to'>) => [fmtRange(e.date_from, e.date_to), hoursOf(e)].filter(Boolean).join(' · ')

export const everyone = 'everyone in BBA'
/** Who an event is for, in words that follow "For". */
export const audienceText = (a: Audience) => {
  if (a.members_only) return 'members of the forum'
  return [a.semesters.length > 0 && `semester ${a.semesters.join(', ')}`, a.specializations.join(', ')].filter(Boolean).join(' · ') || everyone
}

export const isGoing = (e: CampusEvent) => !!e.mine && e.mine.kind !== 'no'
export const placesLeft = (e: CampusEvent) => e.jobs.reduce((n, j) => n + Math.max(0, j.need - j.taken), 0)

/** Other events this student signed up for at the same time. */
export const clashes = (e: CampusEvent, all: CampusEvent[]) => all.filter(x => {
  if (x.id === e.id || x.status !== 'open' || !isGoing(x) || x.date_from > e.date_to || e.date_from > x.date_to) return false
  const sameDay = x.date_from === x.date_to && e.date_from === e.date_to
  // Without times on both, or over several days, it may clash, so the student is told.
  return !(sameDay && x.time_from && x.time_to && e.time_from && e.time_to) || (x.time_from < e.time_to && e.time_from < x.time_to)
})

/** An address that adds the event to the calendar of a phone or computer. */
export function calendarFile(e: CampusEvent) {
  const plain = (s: string) => s.replace(/[\\;,]/g, c => `\\${c}`).replace(/\n/g, '\\n'), day = (d: string) => d.replace(/-/g, '')
  const next = new Date(`${e.date_to}T12:00`)
  next.setDate(next.getDate() + 1)   // an all-day entry ends on the day after
  const after = `${next.getFullYear()}${String(next.getMonth() + 1).padStart(2, '0')}${String(next.getDate()).padStart(2, '0')}`
  const time = e.time_from && e.time_to
    ? [`DTSTART;TZID=Asia/Kolkata:${day(e.date_from)}T${e.time_from.replace(':', '')}00`, `DTEND;TZID=Asia/Kolkata:${day(e.date_to)}T${e.time_to.replace(':', '')}00`]
    : [`DTSTART;VALUE=DATE:${day(e.date_from)}`, `DTEND;VALUE=DATE:${after}`]
  return 'data:text/calendar;charset=utf-8,' + encodeURIComponent([
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Campus360//Events//EN', 'BEGIN:VEVENT', `UID:${e.id}@campus360`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`,
    ...time, `SUMMARY:${plain(e.title)}`, `LOCATION:${plain(e.venue)}`, `DESCRIPTION:${plain(`${location.origin}/events/${e.id}`)}`, 'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n'))
}

/** Saves a file that came from the server as base64. */
export function saveFile(base64: string, name: string) {
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0))
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), download: name })
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}

/** Reads a chosen file as base64. */
export const readFile = (f: File) => new Promise<string>((done, fail) => {
  const reader = new FileReader()
  reader.onload = () => done(String(reader.result).split(',')[1] ?? '')
  reader.onerror = () => fail(new Error('This file could not be opened. Close it in Excel and try again.'))
  reader.readAsDataURL(f)
})
