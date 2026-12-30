import type { ReactNode } from 'react'
import type { Course, Meta, Req, User } from './api'

export type Look = { cover: string; spine: string; end: string; ink: string }
export type Book = {
  id: string; title: string; by: string; note: string
  facts: [value: string | number, label: string][]; to: string; action: string; look: Look; art: ReactNode
}

// Covers use the portal's own colours: cover, spine, inside of the cover, lettering.
export const looks: Record<string, Look> = {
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
  flag: <><path d="M4 22Q50 48 96 14" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M16 29l9 19 11-13Z" fill="#f58f76" /><path d="M42 36l8 20 12-19Z" fill="#1e4e8a" /><path d="M70 30l11 18 7-23Z" fill="#9fd0ef" /></>,
  steps: <g fill="currentColor"><rect x="12" y="56" width="20" height="20" /><rect x="35" y="40" width="20" height="36" /><rect x="58" y="24" width="20" height="52" /><circle cx="84" cy="13" r="9" fill="#e8772e" /></g>,
  shelf: <g fill="currentColor"><rect x="6" y="76" width="88" height="5" /><rect x="12" y="22" width="14" height="52" fill="#f5bd1f" /><rect x="29" y="32" width="12" height="42" /><rect x="44" y="16" width="16" height="58" fill="#f58f76" /><rect x="69" y="24" width="13" height="52" transform="rotate(-14 76 76)" fill="#9fd0ef" /></g>,
  month: <g fill="currentColor">{[0, 1, 2, 3, 4].flatMap(x => [0, 1, 2].map(y => <rect key={`${x}${y}`} x={8 + x * 17.5} y={18 + y * 19} width="14" height="15" rx="3" opacity={x === 3 && y === 1 ? 1 : 0.28} />))}</g>,
  ticks: <g fill="none" stroke="currentColor" strokeWidth="5">{[0, 1, 2, 3].map(i => <g key={i} transform={`translate(${29 + (i % 2) * 42} ${22 + (i >> 1) * 41})`}><circle r="16" fill={i === 3 ? 'none' : '#f5bd1f'} stroke={i === 3 ? 'currentColor' : 'none'} strokeWidth="2.5" strokeDasharray="5 4" />{i < 3 && <path d="M-7 0l5 6 9-11" stroke="#121212" />}</g>)}</g>,
  person: <g fill="currentColor"><circle cx="50" cy="24" r="17" /><path d="M14 82Q16 47 50 47T86 82Z" /></g>,
  bars: <g fill="currentColor">{[26, 44, 34, 62].map((h, i) => <rect key={i} x={10 + i * 21} y={80 - h} width="17" height={h} rx="2" />)}</g>,
  cap: <><path d="M50 14l44 18-44 18L6 32Z" fill="currentColor" /><path d="M25 45v17q25 16 50 0V45L50 55Z" fill="currentColor" opacity=".55" /><path d="M87 36v24" stroke="#e8772e" strokeWidth="4" /></>,
  arch: <g fill="none" stroke="currentColor" strokeWidth="9"><path d="M12 84V50a38 38 0 0 1 76 0v34" /><path d="M32 84V52a18 18 0 0 1 36 0v32" /></g>,
  split: <><path d="M46 8a34 34 0 0 0 0 68Z" fill="currentColor" /><path d="M54 8a34 34 0 0 1 0 68Z" fill="currentColor" opacity=".5" /></>,
  heads: <g fill="currentColor"><circle cx="50" cy="26" r="13" /><path d="M26 82Q28 46 50 46T74 82Z" /><g opacity=".5"><circle cx="19" cy="34" r="9" /><path d="M2 82Q3 50 19 50 25 50 28 54 20 66 20 82Z" /><circle cx="81" cy="34" r="9" /><path d="M98 82Q97 50 81 50 75 50 72 54 80 66 80 82Z" /></g></g>,
  ticket: <><path d="M6 16h88v17a9 9 0 0 0 0 18v17H6V51a9 9 0 0 0 0-18Z" fill="currentColor" /><path d="M68 21v42" stroke="#e8772e" strokeWidth="3.5" strokeDasharray="5 5" /><path d="M37 25l5 11 12 1-9 8 3 12-11-7-11 7 3-12-9-8 12-1Z" fill="#f5bd1f" /></>,
  stamp: <><circle cx="50" cy="42" r="36" fill="none" stroke="currentColor" strokeWidth="5" /><circle cx="50" cy="42" r="28" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="4 4" /><path d="M50 23l6 13 14 1-11 9 4 14-13-8-13 8 4-14-11-9 14-1Z" fill="#f5bd1f" /></>,
  horn: <><path d="M14 32h18l42-22v62L32 50H14a9 9 0 0 1 0-18Z" fill="currentColor" /><path d="M24 53h14l6 23H31Z" fill="currentColor" opacity=".55" /><path d="M84 28q11 13 0 26" fill="none" stroke="#f5bd1f" strokeWidth="5" /></>,
  wave: <g fill="none" stroke="currentColor" strokeWidth="8">{[18, 42, 66].map(y => <path key={y} d={`M6 ${y}q11-18 22 0t22 0 22 0 22 0`} />)}</g>,
}
const courseArt = ['arch', 'split', 'wave', 'cap']
const draw = (name: string) => <svg viewBox="0 0 100 84" aria-hidden="true">{art[name]}</svg>

/** The few books each person needs. With `one`, a teacher has chosen a class, and its name is on every book that shows this class only. `asked` counts the students who still have to be confirmed as members of a forum. */
export function makeBooks(me: User, meta: Meta, requests: Req[], courses: Course[], asked: number, one?: { id: string; name: string }): Book[] {
  const count = (...s: string[]) => requests.filter(r => s.includes(r.status)).length
  const book = (id: string, title: string, by: string, look: string, pic: string, to: string, action: string, note: string, facts: Book['facts'] = []): Book =>
    ({ id, title, by, look: looks[look], art: draw(pic), to, action, note, facts })

  if (me.role === 'student') {
    const trips = new Set(requests.filter(r => !['declined', 'withdrawn'].includes(r.status) && r.date_to >= meta.today).map(r => r.trip)).size
    return [
      book('events', 'BBA Event Calendar', 'And plan my absence', 'sun', 'flag', '/calendar', 'See the events', 'Every sport, fest and event that is coming up. Going to one? Plan your absence from here.'),
      book('plans', 'My Plans', 'Where each request stands', 'navy', 'steps', '/plans', 'Open my plans', 'Every event you are going to, and whether each teacher has approved.', [[trips, trips === 1 ? 'event coming up' : 'events coming up'], [count('requested'), 'waiting for a teacher'], [count('planned', 'submitted', 'approved'), 'approved']]),
      book('library', 'My Library', 'One book for each subject', 'green', 'shelf', '/library', 'Open my library', 'Every subject is a book. Open one to see the days you miss and the activities to finish before you go.', [[count('planned'), 'to submit'], [count('submitted'), 'with your teachers'], [count('approved'), 'completed']]),
      book('forums', 'Campus Forums', 'Who runs what', 'coral', 'horn', '/forums', 'Meet the forums', 'See who runs each forum and what it has planned, and tell your class teacher which ones you are in.'),
      book('passport', 'My Passport', 'Stamps and certificates', 'blue', 'stamp', '/passport', 'Open my passport', 'A stamp for every event you were at, your certificates and your volunteer hours.'),
    ]
  }
  if (me.role === 'forum') {
    return [
      book('calendar', 'BBA Event Calendar', 'The whole semester', 'cream', 'month', '/calendar', 'Open the calendar', 'Every event of the college and of all forums. See what is on before you pick a day for yours.'),
      book('team', 'Our Team', 'President to volunteers', 'navy', 'heads', '/team', 'Open our team', 'Add your president, vice president and every other role. Department and semester come from the student record.'),
      book('post', 'Post an Event', 'Told in one go', 'sun', 'horn', '/events/new', 'Post an event', 'Say what, when and who it is for. The right students are told at once, and asked if they want to take part or volunteer.'),
      book('events', 'Our Events', 'Who is coming', 'coral', 'ticket', '/events', 'Open our events', 'Your own events and everything else on campus: who takes part, who volunteers and who came.'),
      book('forms', 'Forms', 'Build, share, read', 'green', 'ticks', '/forms', 'Open our forms', 'Make a form, share its link with anyone, and see the answers as they arrive.'),
      book('plans', 'Plans', 'Are their classes settled?', 'sky', 'steps', '/plans', 'See the plans', 'The students who will miss classes for your events, and whether their teachers have agreed.'),
      book('forums', 'Campus Forums', 'Who runs what', 'green', 'arch', '/forums', 'Meet the forums', 'Every forum on campus and the students who run it.'),
      book('profile', 'Our Profile', me.name, 'blue', 'person', '/account', 'Open our profile', 'Your logo, your colour, what you do, and your password.'),
    ]
  }
  const admin = me.role === 'admin', of = (by: string) => one?.name ?? by
  return [
    book('events', 'BBA Event Calendar', 'The whole semester', 'sun', 'month', '/calendar', 'Open the calendar', 'Every fest, workshop, assessment and club event this semester, and who is leading it.'),
    book('desk', admin ? 'All Requests' : 'The Faculty Desk', of('Approve and check work'), 'navy', 'steps', '/faculty', 'Open the desk', 'Approve each request, give the activities, then check the work the student submits.', [[count('requested'), 'to approve'], [count('submitted'), 'to check'], [count('approved'), 'completed']]),
    book('classes', admin ? 'Classes' : 'My Classes', of('Students and their forums'), 'coral', 'heads', one ? `/classes/${one.id}` : '/classes', admin ? 'Open the classes' : 'Open my classes', 'Add a class from its Excel list and give every student a login. See who works in which forum, and who took part.', [[asked, 'waiting to be confirmed']]),
    book('plans', 'Plans', of('By faculty, student and forum'), 'cream', 'flag', '/plans', 'See the plans', 'Who is away for which event: teacher by teacher, student by student and forum by forum.'),
    book('forums', 'Campus Forums', 'Who runs what', 'navy', 'horn', '/forums', 'Meet the forums', 'Every forum, the students who run it and what it has planned.'),
    book('register', 'AoL Register', of('Checked every Friday'), 'green', 'ticks', '/register', 'Open the register', 'Tick the four pillars every Friday, and recognise students at the end of the month.'),
    book('committees', 'Festing Teams', of('Who takes part'), 'blue', 'person', '/committees', 'Open the lists', 'Who takes part in what is coming up, who is on a festing team and may go to other colleges, and the committee lists of the college.'),
    book('insights', 'Insights', of(admin ? 'Programme view' : 'Class by class'), 'sky', 'bars', '/insights', 'Open insights', 'Where requests stand, whether the weekly checks are met, and which outcomes students are building.'),
    ...(admin ? [book('people', 'People & Courses', 'Academic office', 'coral', 'cap', '/admin', 'Open admin', 'Add people and forums, name each course in-charge and keep the current unit up to date.', [[courses.length, 'courses']])] : []),
  ]
}

export type Subject = { code: string; name: string; teacher: string; concept: string; assessment: string; mine: boolean; requests: Req[]; look: Look; art: ReactNode }

/** One book for each course, with every plan the student has for it. Declined and cancelled plans are left out. */
export function subjects(requests: Req[], courses: Course[]): Subject[] {
  const found = new Map<string, Subject>()
  const add = (c: Course) => found.get(c.code) ?? found.set(c.code, { code: c.code, name: c.name, teacher: c.faculty_name, concept: c.concept, assessment: c.assessment, mine: c.mine !== false, requests: [], look: looks.navy, art: null }).get(c.code)!
  courses.forEach(add)
  // A course that was taken off the list later keeps its book for as long as there is work in it.
  for (const r of requests) if (!['declined', 'withdrawn'].includes(r.status)) for (const c of r.courses) add(c).requests.push(r)
  return [...found.values()].sort((a, b) => a.code.localeCompare(b.code)).map((s, i) => ({ ...s, look: looks[order[i % 7]], art: draw(courseArt[i % 4]) }))
}
