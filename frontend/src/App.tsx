import { Component, lazy, Suspense, useEffect, useRef } from 'react'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Failed, Loading } from './components/common'
import { Dock } from './components/Dock'
import Layout from './components/Layout'
import { lastDoor, signInPage } from './components/SignIn'
import { useMe, type Role } from './lib/api'
import Absence from './pages/Absence'
import Account from './pages/Account'
import Admin from './pages/Admin'
import Classes from './pages/Classes'
import Committees from './pages/Committees'
import EventForm from './pages/EventForm'
import EventPage from './pages/EventPage'
import Events from './pages/Events'
import EventsCalendar from './pages/EventsCalendar'
import Faculty from './pages/Faculty'
import FormBuilder from './pages/FormBuilder'
import Forms from './pages/Forms'
import Forums, { ForumPage } from './pages/Forums'
import Home from './pages/Home'
import HowItWorks from './pages/HowItWorks'
import Library from './pages/Library'
import Login from './pages/Login'
import OpenForm from './pages/OpenForm'
import PassportPage from './pages/PassportPage'
import Plans from './pages/Plans'
import RegisterPage from './pages/Register'
import StopMail from './pages/StopMail'
import Team from './pages/Team'
import SharedEvent from './pages/SharedEvent'
import Verify from './pages/Verify'
import Welcome from './pages/Welcome'

// The chart library is large, so it loads only when Insights is opened.
const Insights = lazy(() => import('./pages/Insights'))
const Room = lazy(() => import('./pages/Room'))
const Door = lazy(() => import('./pages/Door'))
const Project = lazy(() => import('./pages/Project'))

function Guard({ roles, children }: { roles?: Role[]; children: React.ReactNode }) {
  const me = useMe()
  const { pathname, search, hash } = useLocation()
  const here = useRef(false)
  if (me.isPending) return <Loading />
  if (me.isError) return <Failed error={me.error} retry={me.refetch} />
  // Whoever opens a link before signing in, such as the code at an event's door, comes back to it afterwards. Signing out starts afresh.
  // Each kind of user signs in on a page of their own. When several may open this one, it is the kind that was here last.
  const last = lastDoor(), door = !roles || roles.includes(last) ? last : roles[0]
  if (!me.data) return <Navigate to={signInPage(door)} replace state={here.current ? null : { to: pathname + search + hash }} />
  here.current = true
  if (me.data.must_change_password && pathname !== '/account') return <Navigate to="/account" replace />
  if (roles && !roles.includes(me.data.role)) return <Navigate to="/room" replace />
  return children
}

function ScrollTop() {
  const { pathname } = useLocation()
  // The braces matter: newer browsers return a promise here, which React would treat as a cleanup function.
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }) }, [pathname])
  return null
}

/** Shows a message instead of a blank page if a screen crashes. */
class Boundary extends Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  render() {
    if (!this.state.error) return this.props.children
    return <Failed error={new Error('Something went wrong on this screen. Reload to try again.')} retry={() => location.reload()} />
  }
}

export default function App() {
  const { pathname } = useLocation()
  const staff: Role[] = ['faculty', 'admin'], organisers: Role[] = ['forum', 'admin']
  const page = (
    <>
      <ScrollTop />
      <Boundary key={pathname}><Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/how-it-works" element={<HowItWorks />} />
          <Route path="/login/:who?" element={<Login />} />
          {(['faculty', 'forum', 'admin'] as const).map(who => <Route key={who} path={`/${who}-login`} element={<Navigate to={`/login/${who}`} replace />} />)}
          <Route path="/verify/:code?" element={<Verify />} />
          <Route path="/stop/:id/:code" element={<StopMail />} />
          <Route path="/room" element={<Guard><Room /></Guard>} />
          <Route path="/welcome" element={<Guard roles={['student']}><Welcome /></Guard>} />
          <Route path="/f/:code" element={<OpenForm />} />
          <Route path="/forms" element={<Guard roles={organisers}><Forms /></Guard>} />
          <Route path="/forms/:id" element={<Guard roles={organisers}><FormBuilder /></Guard>} />
          <Route path="/plan" element={<Project />} />
          <Route path="/plans" element={<Guard><Plans /></Guard>} />
          <Route path="/absence" element={<Guard roles={['student']}><Absence /></Guard>} />
          <Route path="/library" element={<Guard roles={['student']}><Library /></Guard>} />
          <Route path="/student" element={<Navigate to="/room" replace />} />
          <Route path="/faculty" element={<Guard roles={staff}><Faculty /></Guard>} />
          <Route path="/register" element={<Guard roles={['student', ...staff]}><RegisterPage /></Guard>} />
          <Route path="/classes/:id?" element={<Guard roles={staff}><Classes /></Guard>} />
          <Route path="/class" element={<Navigate to="/classes" replace />} />
          <Route path="/team" element={<Guard roles={['forum']}><Team /></Guard>} />
          <Route path="/forums" element={<Guard><Forums /></Guard>} />
          <Route path="/forums/:id" element={<Guard><ForumPage /></Guard>} />
          <Route path="/events" element={<Guard><Events /></Guard>} />
          <Route path="/events/new" element={<Guard roles={organisers}><EventForm /></Guard>} />
          <Route path="/events/:id" element={<SharedEvent><Guard><EventPage /></Guard></SharedEvent>} />
          <Route path="/events/:id/edit" element={<Guard roles={['forum', 'admin', 'faculty']}><EventForm /></Guard>} />
          <Route path="/events/:id/door" element={<Guard roles={organisers}><Door /></Guard>} />
          <Route path="/passport" element={<Guard roles={['student']}><PassportPage /></Guard>} />
          <Route path="/passport/:id" element={<Guard roles={staff}><PassportPage /></Guard>} />
          <Route path="/insights" element={<Guard roles={staff}><Insights /></Guard>} />
          <Route path="/admin" element={<Guard roles={['admin']}><Admin /></Guard>} />
          <Route path="/calendar" element={<Guard><EventsCalendar /></Guard>} />
          <Route path="/committees" element={<Guard roles={staff}><Committees /></Guard>} />
          <Route path="/account" element={<Guard><Account /></Guard>} />
          <Route path="*" element={<section className="sec wrap"><h2>This page does not exist</h2><Link className="btn mt-6" to="/">Go to home</Link></section>} />
        </Routes>
      </Suspense></Boundary>
    </>
  )
  // The book room and the screen at an event's door fill the whole screen.
  return <>{pathname === '/room' || pathname.endsWith('/door') || pathname.startsWith('/f/') ? page : <Layout>{page}</Layout>}<Dock /></>
}
