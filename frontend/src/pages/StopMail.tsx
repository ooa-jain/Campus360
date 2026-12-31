import { Link, useParams } from 'react-router-dom'
import { Head } from '../components/common'
import { useAct } from '../lib/api'

/** Opened from the link at the end of an event email. Nobody has to sign in for this. */
export default function StopMail() {
  const { id = '', code = '' } = useParams()
  const act = useAct()
  return (
    <section className="pt-9 pb-16"><div className="wrap max-w-[720px]!">
      <Head kicker="Event emails" title={act.isSuccess ? 'You will not get them any more' : 'Stop emails about events?'} sub={act.isSuccess ? 'Events are still in the portal, under the bell and in the calendar. You can switch the emails on again under My account.' : 'Your login and your sign-in codes will still come by email.'} />
      <div className="mt-6" aria-live="polite">
        {act.isError && <p className="note r mb-4">{act.error.message}</p>}
        {act.isSuccess ? <Link className="btn" to="/">Go to Campus360</Link> : <button className="btn" disabled={act.isPending} onClick={() => act.mutate({ path: `/stop/${encodeURIComponent(id)}/${encodeURIComponent(code)}` })}>{act.isPending ? 'Stopping…' : 'Stop event emails'}</button>}
      </div>
    </div></section>
  )
}
