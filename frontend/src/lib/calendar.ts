import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'
import { api, ApiError, useEvents, type CampusEvent } from './api'
import { isGoing } from './campus'

export type CalEvent = {
  id: string; title: string; category: string; description: string; start: string | null; end: string | null; semester: string
  led_by: string; coordinator: string; team: string; date_status: string; status: string; remarks?: string; mine: boolean
  change: boolean; added_by?: string   // staff only
  link?: string   // an event a forum posted here has a page of its own
}
export type Held = { group: string; team: string; role: string }
export type Membership = Held & { id: string; name: string; usn: string; section: string }
export type Person = { name: string; usn: string; section: string; account: boolean; class_id: string }
export type Member = Membership & { match: Person | null; maybe: Person[]; check_name: boolean }
export type ListedStudent = { id: string; name: string; usn: string; section: string; semester: string; added_by: string; roles: Held[] }

export const eventStatuses = ['Planned', 'In Progress', 'Done', 'Postponed', 'Cancelled']
export const off = (e: { status: string }) => ['Postponed', 'Cancelled'].includes(e.status)
export const useCalendar = () => useQuery({ queryKey: ['calendar'], queryFn: () => api<CalEvent[]>('/calendar') })
const numbers: Record<string, string> = { I: '1', II: '2', III: '3', IV: '4', V: '5', VI: '6', VII: '7', VIII: '8' }
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const posted = (e: CampusEvent): CalEvent => ({
  id: e.id, title: e.title, category: 'Forum events', description: e.about, start: e.date_from, end: e.date_to, semester: e.audience.semesters.map(s => numbers[s]).join(', '), led_by: e.organiser,
  coordinator: '', team: '', date_status: '', status: e.status === 'open' ? 'Planned' : e.status === 'waiting' ? 'Waiting for approval' : 'Cancelled', mine: e.manage || e.for_me || isGoing(e), change: false, link: `/events/${e.id}`,
})
/** Is this line of the college calendar also posted by its forum? Then the forum's own page is the one to show. */
export const isTwin = (e: { title: string; start: string | null; end: string | null }, all: { title: string; start: string | null; end: string | null }[]) =>
  !!e.start && all.some(x => x !== e && plain(x.title) === plain(e.title) && x.start! <= e.end! && e.start! <= x.end!)
/** The BBA event calendar: what the college planned, with what the forums posted here. */
export function useAllEvents() {
  const college = useCalendar(), campus = useEvents()
  const failed = college.isError ? college : campus.isError ? campus : null
  const own = campus.data?.filter(e => !e.audience.members_only).map(posted) ?? []
  const data = college.data && campus.data && [...college.data.filter(e => !isTwin(e, own)), ...own].sort((a, b) => (a.start ?? '9').localeCompare(b.start ?? '9'))
  return { data, isError: !!failed, error: failed?.error ?? null, refetch: () => { college.refetch(); campus.refetch() } }
}
export const useMyRoles = () => useQuery({ queryKey: ['my-roles'], queryFn: () => api<Membership[]>('/memberships/mine') })
export const useMembers = () => useQuery({ queryKey: ['members'], queryFn: () => api<Member[]>('/memberships') })
export const useClassList = () => useQuery({ queryKey: ['class-list'], queryFn: () => api<ListedStudent[]>('/class-list') })

/** "Nartak · Member", or only the role when the list names no team. */
export const roleLine = (r: Held) => [r.team, r.role].filter(Boolean).join(' · ')

/** Sends an Excel or CSV file as it is; the server reads it. */
export function useUpload<T extends { errors: string[] }>(path: string, done: (r: T) => string) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const send = async (file: File) => {
    setBusy(true)
    setErrors([])
    try {
      const res = await fetch('/api' + path, { method: 'POST', body: file, headers: { 'Content-Type': 'application/octet-stream' } })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new ApiError(data?.detail || 'The file could not be uploaded.', res.status)
      setErrors((data as T).errors)
      toast.success(done(data as T))
      await qc.invalidateQueries({ predicate: q => q.queryKey[0] !== 'meta' })
    } catch (e) {
      setErrors([e instanceof ApiError ? e.message : 'Cannot reach the server.'])
    } finally {
      setBusy(false)
    }
  }
  return { send, busy, errors }
}

/** Adds days to a yyyy-mm-dd date without time zone surprises. */
export const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00Z') + n * 86_400_000).toISOString().slice(0, 10)

/** Opens Google Calendar with this one event filled in. All-day events end on the day after. */
export const googleLink = (e: CalEvent) => 'https://calendar.google.com/calendar/render?' + new URLSearchParams({
  action: 'TEMPLATE', text: e.title, dates: `${e.start}/${addDays(e.end ?? e.start!, 1)}`.replace(/-/g, ''),
  details: [e.description, e.led_by && `Led by: ${e.led_by}`, e.coordinator && `Coordinator: ${e.coordinator}`].filter(Boolean).join('\n').slice(0, 1200),
})
export const useFeed = () => useQuery({ queryKey: ['feed'], queryFn: () => api<{ path: string }>('/calendar/feed-link') })
