import type { ReactNode } from 'react'
import type { Course, Meta, Req, User } from './api'
import { fmtRange } from './utils'

export type Kind = 'Tools' | 'Requests' | 'Courses' | 'Tracks'
type Look = { cover: string; spine: string; end: string; ink: string }
export type Book = {
  id: string; kind: Kind; title: string; by: string; tag: string; note: string
  facts: [value: string | number, label: string][]; to: string; action: string; look: Look; art: ReactNode
}

// Covers use the portal's own colours: cover, spine, inside of the cover, lettering.
const looks: Record<string, Look> = {
  navy: { cover: '#121c3b', spine: '#0b1228', end: '#f5bd1f', ink: '#f4f2ec' },
  sun: { cover: '#f5bd1f', spine: '#d49f0c', end: '#121c3b', ink: '#121212' },
  green: { cover: '#2f6b45', spine: '#224f33', end: '#f3e9d2', ink: '#f4f2ec' },
  coral: { cover: '#f58f76', spine: '#d9705a', end: '#121c3b', ink: '#121212' },
  blue: { cover: '#1e4e8a', spine: '#153a69', end: '#f5bd1f', ink: '#f4f2ec' },
  sky: { cover: '#9fd0ef', spine: '#76b3d9', end: '#1e4e8a', ink: '#121c3b' },
  cream: { cover: '#e9dcc0', spine: '#cdbd9a', end: '#2f6b45', ink: '#121c3b' },
}
const order = ['coral', 'navy', 'sky', 'green', 'sun', 'blue', 'cream']

// Simple cover drawings, 100 wide by 84 high. currentColor follows the lettering.
const art: Record<string, ReactNode> = {
  flag: <><path d="M4 22Q50 48 96 14" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M16 29l9 19 11-13Z" fill="#f58f76" /><path d="M42 36l8 20 12-19Z" fill="#f5bd1f" /><path d="M70 30l11 18 7-23Z" fill="#9fd0ef" /></>,
  steps: <g fill="currentColor"><rect x="12" y="56" width="20" height="20" /><rect x="35" y="40" width="20" height="36" /><rect x="58" y="24" width="20" height="52" /><circle cx="84" cy="13" r="9" fill="#e8772e" /></g>,
  month: <g fill="currentColor">{[0, 1, 2, 3, 4].flatMap(x => [0, 1, 2].map(y => <rect key={`${x}${y}`} x={8 + x * 17.5} y={18 + y * 19} width="14" height="15" rx="3" opacity={x === 3 && y === 1 ? 1 : 0.28} />))}</g>,
  target: <g fill="none" stroke="currentColor" strokeWidth="8"><circle cx="50" cy="42" r="32" /><circle cx="50" cy="42" r="14" /></g>,
  ticks: <g fill="none" stroke="currentColor" strokeWidth="5">{[0, 1, 2, 3].map(i => <g key={i} transform={`translate(${29 + (i % 2) * 42} ${22 + (i >> 1) * 41})`}><circle r="16" fill={i === 3 ? 'none' : '#f5bd1f'} stroke={i === 3 ? 'currentColor' : 'none'} strokeWidth="2.5" strokeDasharray="5 4" />{i < 3 && <path d="M-7 0l5 6 9-11" stroke="#121212" />}</g>)}</g>,
  play: <><circle cx="50" cy="42" r="34" fill="currentColor" /><path d="M41 26l28 16-28 16Z" fill="#f5bd1f" /></>,
  person: <g fill="currentColor"><circle cx="50" cy="24" r="17" /><path d="M14 82Q16 47 50 47T86 82Z" /></g>,
  bars: <g fill="currentColor">{[26, 44, 34, 62].map((h, i) => <rect key={i} x={10 + i * 21} y={80 - h} width="17" height={h} rx="2" />)}</g>,
  seal: <><path fill="currentColor" d="M50 4 61 18 79 13 79 31 95 42 79 53 79 71 61 66 50 80 39 66 21 71 21 53 5 42 21 31 21 13 39 18Z" /><circle cx="50" cy="42" r="15" fill="#f5bd1f" /></>,
  cap: <><path d="M50 14l44 18-44 18L6 32Z" fill="currentColor" /><path d="M25 45v17q25 16 50 0V45L50 55Z" fill="currentColor" opacity=".55" /><path d="M87 36v24" stroke="#e8772e" strokeWidth="4" /></>,
  arch: <g fill="none" stroke="currentColor" strokeWidth="9"><path d="M12 84V50a38 38 0 0 1 76 0v34" /><path d="M32 84V52a18 18 0 0 1 36 0v32" /></g>,
  split: <><path d="M46 8a34 34 0 0 0 0 68Z" fill="currentColor" /><path d="M54 8a34 34 0 0 1 0 68Z" fill="currentColor" opacity=".5" /></>,
  wave: <g fill="none" stroke="currentColor" strokeWidth="8">{[18, 42, 66].map(y => <path key={y} d={`M6 ${y}q11-18 22 0t22 0 22 0 22 0`} />)}</g>,
}
const courseArt = ['arch', 'split', 'wave', 'cap']
const trackPic: Record<string, string> = { 'College fests': 'fest', 'University sports': 'sport', 'Experiential learning': 'field', 'Earn While You Learn': 'work' }
const draw = (name: string) => <svg viewBox="0 0 100 84" aria-hidden="true">{art[name]}</svg>
const photo = (track: string) => <img src={`/art/${trackPic[track] ?? 'field'}.webp`} alt="" draggable={false} />

export const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
export const matches = (b: Book, q: string) => plain(`${b.title} ${b.by} ${b.tag} ${b.kind}`).includes(plain(q.trim()))

/** Turns the portal's own data into books. Nothing is made up: no data, no book. */
export function makeBooks(me: User, meta: Meta, requests: Req[], courses: Course[], score: number | null): Book[] {
  const staff = me.role !== 'student', page = staff ? '/faculty' : '/student'
  const count = (s: string) => requests.filter(r => r.status === s).length
  const hours = requests.reduce((a, r) => a + r.hours_logged, 0)
  const soon = requests.filter(r => r.date_to >= meta.today && !['declined', 'withdrawn'].includes(r.status)).length
  const tool = (id: string, title: string, by: string, look: string, pic: string, to: string, action: string, note: string, facts: Book['facts']): Book =>
    ({ id, kind: 'Tools', title, by, tag: 'Tool', look: looks[look], art: draw(pic), to, action, note, facts })

  const tools = staff ? [
    tool('desk', me.role === 'admin' ? 'All Requests' : 'The Faculty Desk', 'Steps 4 to 7', 'navy', 'steps', '/faculty', 'Open the desk', 'Write academic plans, review finished work, then approve it or send it back with feedback.', [[count('requested'), 'need a plan'], [count('submitted'), 'to review'], [count('approved'), 'approved']]),
    tool('calendar', 'Who Is Away', 'Month view', 'sky', 'month', '/faculty#calendar', 'Open the calendar', 'See which students are away, and on which days, before you plan a test or a lab.', [[soon, 'now or coming up']]),
    tool('register', 'AoL Register', 'Steps 8 to 11', 'green', 'ticks', '/register', 'Open the register', 'Tick the four pillars every Friday, and recognise students at the end of the month.', [[4, 'pillars'], ['Friday', 'weekly check']]),
    tool('insights', 'Insights', 'Programme view', 'sun', 'bars', '/insights', 'Open insights', 'Where requests stand, whether the weekly checks are met, and which outcomes students are building.', [[requests.length, 'requests'], [hours, 'hours logged']]),
    ...(me.role === 'admin' ? [tool('people', 'People & Courses', 'Academic office', 'coral', 'person', '/admin', 'Open admin', 'Add the class list, name each course in-charge and keep the current unit up to date.', [[courses.length, 'courses']])] : []),
  ] : [
    tool('plan', 'Plan an Absence', 'Steps 1 to 3', 'navy', 'flag', '/student#plan', 'Open the planner', 'Enter your event and dates, tick the classes you will miss and send your request.', [[courses.length, 'courses to pick from'], [meta.tracks.length, 'tracks']]),
    tool('mine', 'My Plans', 'Steps 4 to 8', 'sky', 'steps', '/student#mine', 'Open my plans', 'Read the plan from your course in-charge, log your hours and send the work for review.', [[requests.length, 'requests'], [count('approved'), 'approved'], [hours, 'hours logged']]),
    tool('calendar', 'My Calendar', 'Month view', 'coral', 'month', '/student#calendar', 'Open the calendar', 'Every day you are away, on one page.', [[soon, 'now or coming up']]),
    tool('report', 'Outcome Report', 'Steps 9 to 11', 'sun', 'target', '/student#report', 'Open the report', 'After approval, pick the programme outcomes you built and write a short reflection.', [[requests.filter(r => r.status === 'approved' && !r.reflection).length, 'to write'], [requests.filter(r => r.reflection).length, 'finished']]),
    tool('register', 'My AoL Record', 'Checked every Friday', 'green', 'ticks', '/register', 'Open my record', 'Your four Assurance of Learning pillars, week by week.', [...(score === null ? [] : [[`${score}%`, 'this month']] as Book['facts']), [4, 'pillars']]),
  ]
  tools.unshift(
    tool('events', 'Calendar of Events', 'BBA Lalbagh Campus', 'sun', 'month', '/calendar', 'Open the calendar', 'Every fest, workshop, assessment and club event this semester, and who is leading it.', []),
    ...(staff ? [tool('classes', 'Classes & Committees', 'Matched by USN', 'blue', 'person', '/committees', 'Open the lists', 'Upload a class list and see which committee or forum each student is in, and their role.', [])] : []),
  )
  tools.push(
    tool('guide', 'How It Works', 'Video and films', 'cream', 'play', '/how-it-works', 'Watch the video', 'Follow one request from the first form to the final letter, then watch two short films.', [[meta.steps.length, 'steps']]),
    tool('verify', 'Verify a Letter', 'Open to anyone', 'blue', 'seal', '/verify', 'Check a letter', 'Type the code on a letter to see whether it is real.', []),
    tool('account', 'My Account', me.name, 'cream', 'person', '/account', 'Open my account', 'Your details and your password.', []),
  )

  // Whatever is waiting for this person comes first.
  const rank = staff ? ['submitted', 'requested', 'planned', 'approved'] : ['planned', 'submitted', 'requested', 'approved']
  const reqs = requests.filter(r => rank.includes(r.status)).sort((a, b) => rank.indexOf(a.status) - rank.indexOf(b.status)).slice(0, staff ? 5 : 3).map((r, i): Book => ({
    id: `request:${r.id}`, kind: 'Requests', title: r.event, by: staff ? r.student_name : r.status_label, tag: `${r.track} · ${r.status_label}`,
    look: looks[order[i % 7]], art: photo(r.track), to: `${page}?open=${r.id}`,
    action: staff && r.status === 'requested' ? 'Write the plan' : staff && r.status === 'submitted' ? 'Review the work' : 'Open the request',
    note: r.plan || r.sdl,
    facts: [[`${r.hours_logged} of ${r.hours_required}`, 'hours logged'], [fmtRange(r.date_from, r.date_to), 'away'], [r.courses.map(c => c.code).join(', '), r.courses.length > 1 ? 'courses' : 'course']],
  }))
  const mineFirst = [...courses].sort((a, b) => Number(b.faculty_id === me.id) - Number(a.faculty_id === me.id))
  const units = mineFirst.slice(0, staff ? 4 : 3).map((c, i): Book => ({
    id: `course:${c.code}`, kind: 'Courses', title: c.name, by: c.faculty_name, tag: `Course · ${c.code}`, look: looks[order[(i + 3) % 7]], art: draw(courseArt[i % 4]),
    to: staff ? `/faculty?q=${encodeURIComponent(c.code)}` : `/student?course=${encodeURIComponent(c.code)}#plan`, action: staff ? 'See its requests' : 'Plan around it',
    note: `Current unit: ${c.concept}. Assessment: ${c.assessment}.`, facts: [[`${c.hours} h`, 'to cover if missed'], [c.code, 'course code']],
  }))
  const tracks = meta.tracks.map((t, i): Book => ({
    id: `track:${t}`, kind: 'Tracks', title: t, by: 'A way to be away', tag: 'Track', look: looks[['coral', 'sky', 'green', 'sun'][i % 4]], art: photo(t),
    to: `${page}?track=${encodeURIComponent(t)}${staff ? '' : '#plan'}`, action: staff ? 'See its requests' : 'Plan for this track',
    note: staff ? 'Every request in this track that you can see.' : 'Opens the planner with this track already chosen.', facts: [[requests.filter(r => r.track === t).length, 'requests']],
  }))
  // Staff filter tracks on their desk, so only students get a book for each.
  const rest = [...reqs, ...units, ...(staff ? [] : tracks)]
  // Deal tools and the rest alternately, so one kind is not bunched together.
  const shelf: Book[] = []
  for (let i = 0; i < Math.max(tools.length, rest.length); i++) shelf.push(...tools.slice(i, i + 1), ...rest.slice(i, i + 1))
  return shelf
}
