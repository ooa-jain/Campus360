import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

export type Role = 'student' | 'faculty' | 'forum' | 'admin'
export type User = {
  id: string; role: Role; name: string; email: string; usn: string | null; section: string | null
  semester: string | null; department: string | null; active: boolean; must_change_password: boolean; has_password: boolean; duties: string[]; signature?: string | null; oe?: string | null
  class_name: string | null; year: string | null; academic_year: string | null; personal_email: string | null; official_email: string | null
  employee_id: string | null; photo: string | null; id_card: string | null; profile_done: boolean; guide_seen: boolean; event_emails: boolean
  username: string | null; degree: string | null; specialization: string | null; class_teacher_name: string | null; forums_asked: boolean
  // Forum logins only
  tagline?: string | null; about?: string | null; contact?: string | null; link?: string | null; color?: string | null; coordinator_name?: string | null
}
export type Step = { who: string; title: string; text: string; output: string }
export type Meta = {
  steps: Step[]; tracks: string[]; outcomes: Record<string, string>; pillars: Record<string, string>
  statuses: Record<string, string>; recognitions: Record<string, string>; demo: boolean; in_memory: boolean; today: string
  mail: boolean; event_kinds: Record<string, string>; forum_roles: string[]; forum_colors: string[]; semesters: string[]; specializations: string[]
}
export type Course = { code: string; name: string; concept: string; assessment: string; hours: number; faculty_id: string; faculty_name: string; semester?: string; mine?: boolean; elective?: boolean }
export type Missed = Course & { days: string[] }
export type Work = { id: string; date: string; hours: number; note: string; link: string; activity?: number | null }
export type Status = 'requested' | 'planned' | 'submitted' | 'approved' | 'declined' | 'withdrawn'
export type Req = {
  id: string; student_id: string; student_name: string; usn: string; section: string; event: string; track: string
  time_from: string | null; time_to: string | null; invitation: string | null   // the proof of enrollment, for an event the student added
  trip: string; event_id: string; host: string; link: string; short_notice: boolean; approve_by: string; submit_by: string
  activities: string[]; submitted_on: string | null; on_time: boolean | null
  date_from: string; date_to: string; late: boolean; courses: Missed[]; hours_required: number; hours_logged: number
  sdl: string; status: Status; status_label: string; plan: string; plan_by: string; plan_due: string | null; work: Work[]
  returned: string; feedback: string; reviewed_by: string; outcomes: string[]; reflection: string
  timeline: { at: string; by: string; role: string; action: string; note: string }[]
  times: ClassTime[]
  class_times: ClassTime[]   // from the uploaded timetable, for the teacher to confirm
  lessons: string; waiting_for: string[]; checks: { duty: string; title: string; by: string; at: string }[]
  oe_change: { from: string; from_name: string; to: string; to_name: string } | null
  who?: Who | null; class_id?: string   // only for staff
}
export type Department = { specializations: string[]; plan_template: string; area_chair: string[]; program_coordinator: string[]; teaching: number; timetable: number }
/** When a missed class is, from the teacher's timetable. */
export type ClassTime = { day: string; time_from: string; time_to: string }
export type Who = {
  photo: string | null; semester: string; part: string; forums: { name: string; role: string }[]
  // name: the name fits but the list has no number. other: the number is on the list under another name. none: there is no list yet
  team: { state: 'on' | 'name' | 'other' | 'off' | 'none'; teams: { team: string; role: string }[]; listed_as: string }
}
export type FestMember = { id: string; team: string; name: string; usn: string; role: string; class_id: string; class_name: string }
/** A student and something coming up they take part in. */
export type Going = { id: string; student_id: string; name: string; usn: string; class_id: string; class_name: string; event: string; date_from: string; date_to: string; link: string; as: string }
export type RegisterRow = {
  student_id: string; name: string; usn: string; section: string; class_id: string; weeks: Record<string, Record<string, boolean>>
  score: number; has_approved: boolean; on_track: boolean; eligible: boolean; recognitions: { code: string; type: string; label: string }[]
}
export type Register = { month: string; latest_month: string; weeks: string[]; pillars: Record<string, string>; rows: RegisterRow[] }
export type LetterData = {
  code: string; type: string; label: string; name: string; month: string; events: string[]; issued_by: string; issued_at: string; sample: boolean
  event?: { title: string; date_from: string; date_to: string; venue: string; job: string; hours: number }   // certificates only
}
export type Point = { label: string; value: number | null }
export type Analytics = {
  students: number; needs_action: number; recognitions: number; latest_week: string
  status: Point[]; tracks: Point[]; hours: Point[]; outcomes: Point[]; compliance: Point[]; pillars: Point[]
}
export type Note = { id: string; text: string; link: string; read: boolean; at: string }

export type Login = { id: string; name: string; email: string; usn: string; username: string; temporary_password: string }
export type Study = { degree: string; specialization: string; class_name: string; section: string; semester: string; department: string }
export type ClassStudent = Study & {
  id: string; name: string; email: string; username: string | null; usn: string | null; photo: string | null; active: boolean; signed_in: boolean; login_mail: 'waiting' | 'sent' | 'failed' | null
  forums: { id: string; name: string; role: string }[]; events: number
}
/** One class. `mine`: this person handles it, so may open it. `change`: they are its class teacher, so may change it. */
export type ClassCard = Study & {
  id: string; name: string; teacher_id: string; teacher_name: string; mine: boolean; change: boolean
  students: number; signed_in: number; asked: number
}
/** `login` is false for a forum that is only in the lists of the academic office. */
export type ForumBrief = { id: string; name: string; color: string; photo: string | null; login: boolean }
export type ClassDetail = Omit<ClassCard, 'students'> & { students: ClassStudent[]; forums: (ForumBrief & { here: number; coming: number })[] }
export type ForumEvent = { id: string; title: string; date_from: string; date_to: string; venue: string; link: string }
export type Classmate = { id: string; name: string; usn: string; photo: string | null; section: string }
export type ClassForumEvent = ForumEvent & { people: (Classmate & { as: string; came: boolean })[] }
/** One forum, seen from one class. */
export type ClassForum = ForumBrief & { tagline: string; coordinator_name: string; members: (Classmate & { role: string })[]; coming: ClassForumEvent[]; past: ClassForumEvent[] }
export type ForumRequest = {
  id: string; forum: string; forum_id: string; role: string; note: string; asked_at: string
  student: Study & { id: string; name: string; usn: string | null; photo: string | null; class_id: string | null; class_teacher_name: string | null }
}
export type PlanRow = {
  id: string; student_id: string; student_name: string; section: string; event: string; event_id: string; date_from: string; date_to: string
  status: Status; status_label: string; forum_ids: string[]
  // Not for forum logins, which only learn who is coming and whether their classes are settled.
  usn?: string; subjects?: string[]; code?: string; teachers?: { id: string; name: string }[]; hours_required?: number; hours_logged?: number
  submit_by?: string; days?: number; open?: boolean; class_id?: string
}
export type PlanBoard = { plans: PlanRow[]; forums: (ForumBrief & { events: ForumEvent[] })[] }
export type Leader = { name: string; role: string; department: string; semester: string }
export type Member = Leader & { id: string; section: string; email: string; usn: string; student_id: string | null; linked: boolean; class_teacher: string; listed: boolean }
export type Forum = {
  id: string; name: string; tagline: string; about: string; contact: string; link: string; coordinator_name: string; photo: string | null; color: string; login: boolean
  members: number; events: number; leaders: Leader[]; mine: { status: 'active' | 'requested' | 'declined'; role: string; reason: string; listed: boolean } | null
}
export type ForumDetail = Forum & { team: (Member & { status: string })[] | null; coming: ForumEvent[] }
export type Audience = { semesters: string[]; specializations: string[]; members_only: boolean }
/** One question on the form a forum makes for its event. */
export type Question = { id: string; text: string; kind: 'short' | 'long' | 'choice'; options: string[]; required: boolean }
export type CampusEvent = {
  id: string; title: string; about: string; kind: string; date_from: string; date_to: string; time_from: string | null; time_to: string | null
  venue: string; map_link: string; audience: Audience; seats: number | null; register_by: string | null; hours: number; organiser: string; forum_id: string | null
  status: 'open' | 'waiting' | 'cancelled'; review: { state: 'waiting' | 'changes'; note: string; by: string } | null; fix: boolean; cancelled_why: string | null; poster: string | null; color: string; logo: string | null
  jobs: { name: string; need: number; taken: number }[]; questions: Question[]; take_part: number; volunteers: number; came: number
  open: boolean; manage: boolean; for_me: boolean; my_class: number | null
  mine: { kind: 'take_part' | 'volunteer' | 'no'; job: string; attended: boolean; answers: Record<string, string>; certificate: boolean } | null
  updates: { text: string; to: 'everyone' | 'volunteers'; at: string }[]
}
export type Person = {
  student_id: string; kind: 'take_part' | 'volunteer'; job: string; attended: boolean; how: string; name: string; study: string
  class_name: string; section: string; semester: string; usn: string; email: string; answers: Record<string, string>
}
export type EventDetail = CampusEvent & { people: Person[] | null }
export type Stamp = {
  id: string; title: string; kind: string; date_from: string; date_to: string; time_from: string | null; venue: string; organiser: string; color: string
  as: 'take_part' | 'volunteer'; job: string; hours: number
}
export type Passport = {
  id: string; name: string; study: string; semester: string; section: string; photo: string | null; hours: number
  forums: { id: string; name: string; color: string; photo: string | null; role: string }[]
  stamps: (Stamp & { certificate: LetterData | null })[]; coming: Stamp[]
}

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
// The `on` switches are for forum logins, which have no requests, courses or register.
export const useRequests = (on = true) => get<Req[]>(['requests'], '/requests', on)
export const useCourses = (on = true) => get<Course[]>(['courses'], '/courses', on)
export const useRegister = (month = '', on = true) => get<Register>(['register', month], '/register' + (month && `?month=${month}`), on)
export const useLetters = () => get<LetterData[]>(['letters'], '/recognitions')
export const useAnalytics = (of = '', on = true) => get<Analytics>(['analytics', of], '/analytics' + (of && `?class_id=${of}`), on)
export const useGoing = () => get<Going[]>(['going'], '/plans/going')
export const useForums = () => get<Forum[]>(['forums'], '/forums')
export const useForum = (id: string) => get<ForumDetail>(['forums', id], `/forums/${id}`)
export const useEvents = () => get<CampusEvent[]>(['events'], '/events')
export const useEvent = (id: string) => get<EventDetail>(['events', id], `/events/${id}`)
export const usePassport = (id = '') => get<Passport>(['passport', id], '/passport' + (id && `/${id}`))
export const useClasses = (on = true) => get<{ classes: ClassCard[]; earlier: number }>(['classes'], '/classes', on)
export const useClassPage = (id: string) => get<ClassDetail>(['classes', id], `/classes/${id}`)
export const useClassForum = (id: string, forum: string) => get<ClassForum>(['classes', id, forum], `/classes/${id}/forums/${forum}`)
export const useForumRequests = (on = true) => get<ForumRequest[]>(['asked'], '/forum-requests', on)
export const useFestTeams = () => get<FestMember[]>(['fest-teams'], '/fest-teams')
export const usePlans = () => get<PlanBoard>(['plans'], '/plans')
export const useTeachers = (on = true) =>
  useQuery({ queryKey: ['users'], queryFn: () => api<User[]>('/admin/users'), enabled: on, select: all => all.filter(u => u.role === 'faculty' && u.active) })
export const useDepartment = (on = true) => get<Department>(['department'], '/department', on)
export const useNotes = () =>
  useQuery({ queryKey: ['notes'], queryFn: () => api<Note[]>('/notifications'), refetchInterval: 60_000 })

/** Forgets everything on screen when one person leaves and another comes in. */
export function useSwitchPerson() {
  const qc = useQueryClient()
  return (to: User | null) => {
    qc.removeQueries({ predicate: q => !['me', 'meta'].includes(String(q.queryKey[0])) })
    qc.setQueryData(['me'], to)
    qc.invalidateQueries({ queryKey: ['meta'] })   // says what this person may use
  }
}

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
