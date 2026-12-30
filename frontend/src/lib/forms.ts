import { useQuery } from '@tanstack/react-query'
import { AlignLeft, Calendar, CheckSquare, CircleDot, Hash, Mail, Phone, Star, Type, type LucideIcon } from 'lucide-react'
import { api, type Point } from './api'

export type Kind = 'short' | 'long' | 'email' | 'phone' | 'number' | 'date' | 'choice' | 'many' | 'rating'
export type FormField = { id: string; label: string; kind: Kind; help: string; placeholder: string; required: boolean; options: string[] }
export type FormEvent = { title: string; when: string; venue: string }
export type FormBody = {
  title: string; about: string; thanks: string; color: string; status: 'draft' | 'open' | 'closed'; closes_on: string | null; limit: number | null; event_id: string; fields: FormField[]
}
export type CampusForm = FormBody & { id: string; code: string; by: string; views: number; answers: number; shut: string; event: FormEvent | null; created_at: string }
export type Answers = Record<string, string | string[]>
export type FormDetail = CampusForm & {
  people: { id: string; at: string; answers: Answers }[]; days: Point[]
  summary: { id: string; label: string; kind: Kind; answered: number; counts: Point[]; average: number | null; texts: string[] }[]
}
export type OpenForm = Pick<CampusForm, 'title' | 'about' | 'color' | 'by' | 'fields' | 'shut' | 'event'>

export const kinds: Record<Kind, { name: string; icon: LucideIcon; label: string; placeholder: string }> = {
  short: { name: 'Short text', icon: Type, label: 'First name', placeholder: 'Type your answer' },
  long: { name: 'Long text', icon: AlignLeft, label: 'Tell us more', placeholder: 'Type your answer' },
  email: { name: 'Email', icon: Mail, label: 'Email ID', placeholder: 'name@example.com' },
  phone: { name: 'Phone', icon: Phone, label: 'Phone number', placeholder: '98765 43210' },
  number: { name: 'Number', icon: Hash, label: 'How many?', placeholder: '0' },
  date: { name: 'Date', icon: Calendar, label: 'Date', placeholder: '' },
  choice: { name: 'Pick one', icon: CircleDot, label: 'Pick one', placeholder: '' },
  many: { name: 'Pick several', icon: CheckSquare, label: 'Pick all that fit', placeholder: '' },
  rating: { name: 'Rating', icon: Star, label: 'How would you rate it?', placeholder: '' },
}
export const newId = () => 'f' + Math.random().toString(36).slice(2, 10).padEnd(6, '0')
export const field = (kind: Kind, change: Partial<FormField> = {}): FormField => ({
  id: newId(), kind, label: kinds[kind].label, help: '', placeholder: kinds[kind].placeholder, required: true, options: ['choice', 'many'].includes(kind) ? ['Choice 1', 'Choice 2'] : [], ...change,
})
const who = () => [field('short', { label: 'Full name', placeholder: 'As on your ID card' }), field('email'), field('phone')]
const blank: FormBody = { title: 'Untitled form', about: '', thanks: 'Thank you. We have your answer.', color: 'blue', status: 'draft', closes_on: null, limit: null, event_id: '', fields: [] }
/** What a new form can start from. */
export const starters: { key: string; name: string; about: string; make: () => FormBody }[] = [
  { key: 'register', name: 'Registration', about: 'Name, contact and college', make: () => ({ ...blank, title: 'Registration', thanks: 'You are registered. See you there!', fields: [...who(), field('short', { label: 'College', placeholder: 'Name of your college' }), field('choice', { label: 'Taking part as', options: ['Solo', 'Team'] })] }) },
  { key: 'feedback', name: 'Feedback', about: 'A rating and two questions', make: () => ({ ...blank, title: 'Feedback', color: 'sun', fields: [field('rating', { label: 'How was the event?' }), field('many', { label: 'What did you like?', options: ['The speakers', 'The venue', 'The timing', 'The people'], required: false }), field('long', { label: 'What should we do better?', required: false })] }) },
  { key: 'volunteer', name: 'Volunteers', about: 'Who can help, and when', make: () => ({ ...blank, title: 'Volunteer with us', color: 'green', fields: [...who(), field('many', { label: 'Where can you help?', options: ['Registration desk', 'Stage', 'Hospitality', 'Photography'] })] }) },
  { key: 'blank', name: 'Empty form', about: 'Start from nothing', make: () => ({ ...blank, fields: [field('short')] }) },
]
export const bodyOf = (f: FormBody): FormBody => ({ title: f.title, about: f.about, thanks: f.thanks, color: f.color, status: f.status, closes_on: f.closes_on, limit: f.limit, event_id: f.event_id, fields: f.fields })
export const linkOf = (f: { code: string }) => `${location.origin}/f/${f.code}`
export const useForms = () => useQuery({ queryKey: ['forms'], queryFn: () => api<CampusForm[]>('/forms') })
export const useForm = (id: string, live: boolean) => useQuery({ queryKey: ['forms', id], queryFn: () => api<FormDetail>(`/forms/${id}`), refetchInterval: live ? 15_000 : false })
