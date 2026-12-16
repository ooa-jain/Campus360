import { Download } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Modal } from './common'

// Android browsers offer to install the site as an app. Keep that offer until someone presses our button.
type Offer = Event & { prompt: () => Promise<{ outcome: string }> }
let offer: Offer | null = null
addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e as Offer })

const isApp = () => matchMedia('(display-mode: standalone)').matches || 'standalone' in navigator && navigator.standalone === true
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1)

/** Phones only. Hidden once the app is installed and open. */
export function DownloadApp({ className }: { className: string }) {
  const [help, setHelp] = useState(false)
  const [done, setDone] = useState(isApp)
  useEffect(() => {
    const installed = () => setDone(true)
    addEventListener('appinstalled', installed)
    return () => removeEventListener('appinstalled', installed)
  }, [])
  if (done) return null

  const download = async () => {
    if (!offer) return setHelp(true)
    const now = offer
    offer = null   // a browser lets each offer be used once
    await now.prompt().catch(() => setHelp(true))
  }
  return (
    <>
      <button type="button" className={`${className} md:hidden!`} onClick={download}><Download size={18} aria-hidden /> Download app</button>
      {help && (
        <Modal title="Download the app" onClose={() => setHelp(false)}>
          <ol className="mt-4 grid list-decimal gap-3 pl-5">
            {isApple()
              ? <><li>Open this site in <b>Safari</b>.</li><li>Tap <b>Share</b>, the square with an arrow pointing up.</li><li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li></>
              : <><li>Open this site in <b>Chrome</b>.</li><li>Tap the menu, the <b>three dots</b> at the top right.</li><li>Tap <b>Add to Home screen</b> or <b>Install app</b>.</li></>}
          </ol>
          <p className="note mt-5">Campus360 then opens from your home screen like any other app.</p>
        </Modal>
      )}
    </>
  )
}
