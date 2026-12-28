import { Check, Copy, Download } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import type { Login } from '../lib/api'
import { saveFile } from '../lib/campus'
import { plural } from '../lib/utils'
import { Modal } from './common'

/** One Excel file of logins. A long upload gives several: one for each class. */
export type LoginFile = { name: string; file: string; count: number }
const fileName = (f: LoginFile, n: number) => `campus360-logins-${f.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'class'}${n ? `-${n + 1}` : ''}.xlsx`

/** Sign-in details of new accounts. They are only ever shown here, once. */
export function Logins({ list, files = [], door, onClose }: { list: Login[]; files?: LoginFile[]; door: 'student' | 'faculty' | 'forum'; onClose: () => void }) {
  const [saved, setSaved] = useState<number[]>([])
  const page = `${location.origin}/login/${door}`
  const message = (l: Login) => `Hello ${l.name}, your Campus360 account is ready. Open ${page} and sign in with ${l.username ? `username ${l.username}` : l.email} and password ${l.temporary_password}. You will choose your own password the first time.`
  const copy = async (l: Login) => {
    try {
      await navigator.clipboard.writeText(message(l))
      toast.success(`Message for ${l.name} copied`)
    } catch {
      toast.error('Copying is blocked in this browser. Use the Excel file.')
    }
  }
  const download = (i: number) => {
    const same = files.slice(0, i).filter(f => f.name === files[i].name).length   // a big class comes in parts
    saveFile(files[i].file, fileName(files[i], same))
    setSaved(s => [...new Set([...s, i])])
  }
  const left = files.length - saved.length
  const close = () => (!left || confirm(`You have not downloaded ${files.length > 1 ? `${left} of the Excel files` : 'the Excel'} yet, and these passwords are not shown again. Close anyway?`)) && onClose()
  return (
    <Modal title={`${plural(list.length, 'login')} ready`} onClose={close} wide={files.length > 0}>
      <p className="note mb-4">{files.length ? 'Download the Excel now. These passwords are shown only once.' : 'Copy this now. The password is shown only once.'} Everyone chooses their own password the first time they sign in.</p>
      {files.length > 0 && (
        <div className="mb-4 grid gap-4 rounded-[18px] bg-sun p-5">
          <div className="flex flex-wrap gap-2.5">
            {files.map((f, i) => (
              <button key={i} className="btn navy" onClick={() => download(i)}>
                {saved.includes(i) ? <Check size={17} aria-label="Downloaded:" /> : <Download size={17} aria-hidden />} {files.length > 1 ? `${f.name} (${f.count})` : 'Download the Excel'}
              </button>
            ))}
          </div>
          <p className="text-sm">{files.length > 1 && 'One file for each class. '}The last column has a message ready for each student. Send every student only their own, and don't post the whole file in a class group.</p>
        </div>
      )}
      <div className="table-wrap max-h-[42dvh] overflow-y-auto"><table className="data min-w-[520px]">
        <thead><tr><th>Name</th><th>Signs in with</th><th>First password</th><th><span className="sr-only">Copy</span></th></tr></thead>
        <tbody>{list.map(l => (
          <tr key={l.id}>
            <td><b>{l.name}</b>{l.usn && <span className="block text-[13px] text-muted">{l.usn}</span>}</td><td className="break-all">{l.username || l.email}</td><td className="font-mono whitespace-nowrap">{l.temporary_password}</td>
            <td><button className="btn sm ghost whitespace-nowrap" onClick={() => copy(l)} aria-label={`Copy the message for ${l.name}`}><Copy size={14} aria-hidden /> Message</button></td>
          </tr>
        ))}</tbody>
      </table></div>
    </Modal>
  )
}
