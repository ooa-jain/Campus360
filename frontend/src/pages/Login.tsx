import { Navigate, useLocation, useParams } from 'react-router-dom'
import { SignIn } from '../components/SignIn'
import { useMe } from '../lib/api'

/** The page of the faculty, of the forums and of the admin: /login/faculty, /login/forum and /login/admin. Students sign in on the home page. */
export default function Login() {
  const me = useMe()
  const { who } = useParams()
  const { state } = useLocation() as { state: { to?: string } | null }
  if (me.data) return <Navigate to={state?.to ?? (me.data.role === 'admin' ? '/admin' : '/room')} replace />
  if (who !== 'faculty' && who !== 'forum' && who !== 'admin') return <Navigate to="/" replace state={state} />
  return <section className="pt-12 pb-20"><div className="wrap max-w-xl!"><SignIn key={who} who={who} /></div></section>
}
