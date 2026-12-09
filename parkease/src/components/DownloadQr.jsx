import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { QRCodeSVG } from 'qrcode.react'
import { APPS, AndroidLogo, OPEN_DOWNLOAD, apkLink, hasPublicApk } from '../lib/app'

/** "Scan to download" popup. Opens when a download button is clicked on a computer
 *  (see onDownloadClick): scan the QR with an Android phone to get the APK there. */
export default function DownloadQr() {
  const [open, setOpen] = useState(false)
  const [which, setWhich] = useState('customer') // 'customer' | 'admin' | 'gate'
  const [copied, setCopied] = useState(false)
  const [isPublic, setIsPublic] = useState(null) // null = still checking
  const APP = APPS[which] ?? APPS.customer
  const admin = which === 'admin'
  const gate = which === 'gate'
  const title = admin ? 'Get the admin app' : gate ? 'Get the gate app' : 'Scan to download'
  const blurb = admin ? 'Scan with a staff phone to download ParkFlow Admin. Signing in still needs an admin account.'
    : gate ? 'Scan with the phone at the gate to download the ParkFlow Gate scanner. Gate staff sign in with an admin account.'
    : "Point your Android phone's camera at the code to download the APK."
  const glow = admin ? 'shadow-amber-400/60' : gate ? 'shadow-emerald-400/60' : 'shadow-brand-400/60'

  useEffect(() => {
    const show = (e) => { setWhich(APPS[e.detail] ? e.detail : 'customer'); setIsPublic(null); setCopied(false); setOpen(true) }
    window.addEventListener(OPEN_DOWNLOAD, show)
    return () => window.removeEventListener(OPEN_DOWNLOAD, show)
  }, [])

  // prefer the public copy (works on any network) once we know it's uploaded
  useEffect(() => {
    if (open && isPublic === null) hasPublicApk(APP).then(setIsPublic)
  }, [open, isPublic, APP])

  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const link = open ? apkLink(!!isPublic, APP) : null

  async function copy() {
    try {
      await navigator.clipboard.writeText(link.href)
      setCopied(true)
    } catch { /* clipboard blocked: the link is still shown on screen */ }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onClick={() => setOpen(false)}
        >
          <motion.div
            role="dialog" aria-modal="true" aria-labelledby="dl-title"
            initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-sm rounded-3xl border border-brand-400/25 bg-gradient-to-b from-ink-800 to-ink-900 p-7 text-center shadow-2xl shadow-black/60"
          >
            <button onClick={() => setOpen(false)} aria-label="Close"
              className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full text-slate-400 transition hover:bg-white/10 hover:text-white">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>

            <div className="mx-auto flex w-fit items-center gap-2 rounded-full border border-white/10 bg-white/5 py-1 pl-1.5 pr-3 text-xs font-medium text-slate-300">
              <AndroidLogo className="h-5 w-5" /> {APP.name} for Android
            </div>
            <h2 id="dl-title" className="mt-4 font-display text-2xl font-semibold text-white">{title}</h2>
            <p className="mt-1 text-sm text-slate-400">{blurb}</p>

            <div className={`mx-auto mt-6 w-fit rounded-2xl bg-white p-4 shadow-[0_0_50px_-12px] ${glow}`}>
              {isPublic === null ? (
                <div className="grid h-[200px] w-[200px] place-items-center text-xs text-slate-500">Loading…</div>
              ) : (
                <QRCodeSVG value={link.href} size={200} level="M" marginSize={0} fgColor="#000000" bgColor="#ffffff"
                  title={`QR code to download the ${APP.name} APK`} />
              )}
            </div>
            <p className="mt-3 font-mono text-[11px] text-slate-500">v{APP.version} · {APP.size} · Android {APP.android}</p>

            {link.public && (
              <p className="mt-4 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                Works on <b>mobile data or any Wi-Fi</b>.
              </p>
            )}
            {link.lan && (
              <p className="mt-4 rounded-xl border border-brand-400/20 bg-brand-400/5 px-3 py-2 text-xs text-brand-200">
                Your phone must be on the <b>same Wi-Fi</b> as this computer.
              </p>
            )}
            {link.local && !link.lan && (
              <p className="mt-4 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                This page is running only on this computer, so a phone can't reach it yet.
              </p>
            )}

            <div className="mt-5 flex items-center gap-2 rounded-full border border-white/10 bg-black/30 py-1 pl-4 pr-1 text-left">
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-400" title={link.href}>{link.href}</span>
              <button onClick={copy} className="shrink-0 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20">
                {copied ? 'Copied ✓' : 'Copy link'}
              </button>
            </div>

            <a href={APP.url} download onClick={() => setOpen(false)}
              className="mt-4 inline-block text-sm font-medium text-brand-300 hover:text-brand-200">
              Or download to this computer ↓
            </a>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
