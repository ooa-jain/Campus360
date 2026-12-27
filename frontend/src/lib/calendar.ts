import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'
import { api, ApiError } from './api'

export type CalEvent = {
  id: string; title: string; category: string; description: string; start: string | null; end: string | null; semester: string
  led_by: string; coordinator: string; team: string; date_status: string; status: string; remarks?: string; mine: boolean
}
export type Held = { group: string; team: string; role: string }
export type Membership = Held & { id: string; name: string; usn: string; section: string }
export type Person = { name: string; usn: string; section: string; account: boolean }
export type Member = Membership & { match: Person | null; maybe: Person[]; check_name: boolean }
export type ListedStudent = { id: string; name: string; usn: string; section: string; semester: string; added_by: string; roles: Held[] }

export const eventStatuses = ['Planned', 'In Progress', 'Done', 'Postponed', 'Cancelled']
export const off = (e: { status: string }) => ['Postponed', 'Cancelled'].includes(e.status)
export const useCalendar = () => useQuery({ queryKey: ['calendar'], queryFn: () => api<CalEvent[]>('/calendar') })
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
