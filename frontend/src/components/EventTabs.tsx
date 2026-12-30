import { Tabs } from './Layout'

/** Two kinds of events: the college calendar, and what the forums post here for students to join. */
const kinds: [string, string][] = [['/calendar', 'BBA event calendar'], ['/events', 'Forum events']]
export const EventTabs = () => <nav className="mb-7" aria-label="Kinds of events"><Tabs items={kinds} /></nav>
