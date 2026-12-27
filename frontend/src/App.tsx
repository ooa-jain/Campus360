import { Component, lazy, Suspense, useEffect } from 'react'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Failed, Loading } from './components/common'
import Layout from './components/Layout'
import { useMe, type Role } from './lib/api'
import Account from './pages/Account'
import Admin from './pages/Admin'
import Committees from './pages/Committees'
import EventsCalendar from './pages/EventsCalendar'
import Faculty from './pages/Faculty'
import Home from './pages/Home'
import HowItWorks from './pages/HowItWorks'
import Login from './pages/Login'
import Library from './pages/Library'
import Plan from './pages/Plan'
import Plans from './pages/Plans'
import RegisterPage from './pages/Register'
import Verify from './pages/Verify'

// The chart library is large, so it loads only when Insights is opened.
const Insights = lazy(() => import('./pages/Insights'))
const Room = lazy(() => import('./pages/Room'))

function Guard({ roles, children }: { roles?: Role[]; children: React.ReactNode }) {
  const me = useMe()
  const { pathname } = useLocation()
  if (me.isPending) return <Loading />
  if (me.isError) return <Failed error={me.error} retry={me.refetch} />
  if (!me.data) return <Navigate to="/login" replace />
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
  const staff: Role[] = ['faculty', 'admin']
  const page = (
    <>
      <ScrollTop />
      <Boundary key={pathname}><Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/how-it-works" element={<HowItWorks />} />
          <Route path="/login" element={<Login />} />
          <Route path="/verify/:code?" element={<Verify />} />
          <Route path="/room" element={<Guard><Room /></Guard>} />
          <Route path="/plan" element={<Guard roles={['student']}><Plan /></Guard>} />
          <Route path="/plans" element={<Guard roles={['student']}><Plans /></Guard>} />
          <Route path="/library" element={<Guard roles={['student']}><Library /></Guard>} />
          <Route path="/student" element={<Navigate to="/room" replace />} />
          <Route path="/faculty" element={<Guard roles={staff}><Faculty /></Guard>} />
          <Route path="/register" element={<Guard><RegisterPage /></Guard>} />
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
  // The book room fills the whole screen and has its own top bar.
  return pathname === '/room' ? page : <Layout>{page}</Layout>
}
