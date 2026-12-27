import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

export type Role = 'student' | 'faculty' | 'admin'
export type User = {
  id: string; role: Role; name: string; email: string; usn: string | null; section: string | null
  semester: string | null; department: string | null; active: boolean; must_change_password: boolean
}
export type Step = { who: string; title: string; text: string; output: string }
export type Meta = {
  steps: Step[]; tracks: string[]; outcomes: Record<string, string>; pillars: Record<string, string>
  statuses: Record<string, string>; recognitions: Record<string, string>; demo: boolean; in_memory: boolean; today: string
}
export type Course = { code: string; name: string; concept: string; assessment: string; hours: number; faculty_id: string; faculty_name: string }
export type Missed = Course & { days: string[] }
export type Work = { id: string; date: string; hours: number; note: string; link: string; activity?: number | null }
export type Status = 'requested' | 'planned' | 'submitted' | 'approved' | 'declined' | 'withdrawn'
export type Req = {
  id: string; student_id: string; student_name: string; usn: string; section: string; event: string; track: string
  trip: string; event_id: string; host: string; link: string; short_notice: boolean; approve_by: string; submit_by: string
  activities: string[]; submitted_on: string | null; on_time: boolean | null
  date_from: string; date_to: string; late: boolean; courses: Missed[]; hours_required: number; hours_logged: number
  sdl: string; status: Status; status_label: string; plan: string; plan_by: string; plan_due: string | null; work: Work[]
  returned: string; feedback: string; reviewed_by: string; outcomes: string[]; reflection: string
  timeline: { at: string; by: string; role: string; action: string; note: string }[]
}
export type RegisterRow = {
  student_id: string; name: string; usn: string; section: string; weeks: Record<string, Record<string, boolean>>
  score: number; has_approved: boolean; on_track: boolean; eligible: boolean; recognitions: { code: string; type: string; label: string }[]
}
export type Register = { month: string; latest_month: string; weeks: string[]; pillars: Record<string, string>; rows: RegisterRow[] }
export type LetterData = {
  code: string; type: string; label: string; name: string; month: string; events: string[]; issued_by: string; issued_at: string; sample: boolean
}
export type Point = { label: string; value: number | null }
export type Analytics = {
  students: number; needs_action: number; recognitions: number; latest_week: string
  status: Point[]; tracks: Point[]; hours: Point[]; outcomes: Point[]; compliance: Point[]; pillars: Point[]
}
export type Note = { id: string; text: string; link: string; read: boolean; at: string }

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message) }
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch('/api' + path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError('Cannot reach the server. Is the backend running?', 0)
  }
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const d = data?.detail
    const text = Array.isArray(d) ? String(d[0]?.msg ?? '').replace('Value error, ', '') : d
    throw new ApiError(text || 'Cannot reach the server. Is the backend running?', res.status)
  }
  return data as T
}

const get = <T,>(key: string[], path: string, enabled = true) =>
  useQuery({ queryKey: key, queryFn: () => api<T>(path), enabled })

export const useMe = () =>
  useQuery({
    queryKey: ['me'],
    queryFn: () => api<User>('/auth/me').catch((e: ApiError) => {
      if (e.status === 401) return null
      throw e
    }),
  })
export const useMeta = () => useQuery({ queryKey: ['meta'], queryFn: () => api<Meta>('/meta'), staleTime: 3_600_000 })
export const useRequests = () => get<Req[]>(['requests'], '/requests')
export const useCourses = () => get<Course[]>(['courses'], '/courses')
export const useRegister = (month = '') => get<Register>(['register', month], '/register' + (month && `?month=${month}`))
export const useLetters = () => get<LetterData[]>(['letters'], '/recognitions')
export const useAnalytics = () => get<Analytics>(['analytics'], '/analytics')
export const useNotes = () =>
  useQuery({ queryKey: ['notes'], queryFn: () => api<Note[]>('/notifications'), refetchInterval: 60_000 })

type Act = { path: string; method?: string; body?: unknown; done?: string }

/** Runs a change on the server, then refreshes everything on screen. */
export function useAct<T = unknown>() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (a: Act) => api<T>(a.path, a.method ?? 'POST', a.body),
    onSuccess: async (_, a) => {
      if (a.done) toast.success(a.done)
      await qc.invalidateQueries({ predicate: q => q.queryKey[0] !== 'meta' })
    },
    onError: (e: Error) => {
      toast.error(e.message)
      // Someone else may have moved this item on, so show its latest state.
      if (e instanceof ApiError && [401, 409].includes(e.status)) qc.invalidateQueries()
    },
  })
}
