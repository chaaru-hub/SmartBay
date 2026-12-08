import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Alert, Spinner } from '../../components/Page'
import { adminLogout, listBookings, listGateLogs, listPendingTopups, subscribe } from '../../lib/api'
import { useSettings } from '../../hooks/useSettings'
import { bayLabel } from '../../lib/slots'
import { formatINR } from '../../lib/format'
import { clock } from './AdminUI'
import PaymentsPage from './PaymentsPage'
import GatePage from './GatePage'
import SlotsTab from './SlotsTab'
import BookingsPage from './BookingsPage'
import SettingsPage from './SettingsPage'

const NAV = [
  { id: 'payments', label: 'Payments', short: 'Payments', icon: 'M3 7h18v10H3zM3 11h18M7 15h3' },
  { id: 'gate', label: 'Gate', short: 'Gate', icon: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 12h8' },
  { id: 'slots', label: 'Slots', short: 'Slots', icon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' },
  { id: 'bookings', label: 'All bookings', short: 'Bookings', icon: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01' },
  { id: 'settings', label: 'Settings', short: 'Settings', icon: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4' },
]

/** Short two-note chime for a new payment (browsers allow it once the admin has clicked the page). */
function chime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)()
    ;[880, 1320].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.frequency.value = f
      o.connect(g); g.connect(ctx.destination)
      const t = ctx.currentTime + i * 0.16
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3)
      o.start(t); o.stop(t + 0.32)
    })
    setTimeout(() => ctx.close(), 1000)
  } catch { /* no audio: the pop-up still shows */ }
}

/** Admin portal: sidebar on the left, one page at a time on the right (?tab=payments|gate|slots|bookings|settings). */
export default function AdminDashboard() {
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const tab = NAV.some((n) => n.id === params.get('tab')) ? params.get('tab') : 'payments'
  const setTab = (id) => setParams(id === 'payments' ? {} : { tab: id }, { replace: false })

  const settings = useSettings()
  const [bookings, setBookings] = useState(null)
  const [topupsRaw, setTopups] = useState(null) // null until first load, so old ones don't pop up as new
  const topups = useMemo(() => topupsRaw ?? [], [topupsRaw])
  const [logs, setLogs] = useState([])
  const [error, setError] = useState('')
  const load = useCallback(() => {
    listBookings().then(setBookings).catch((e) => setError(e.message))
    listPendingTopups().then(setTopups).catch(() => setTopups([]))
    listGateLogs().then(setLogs).catch(() => setLogs([]))
  }, [])
  useEffect(() => { load(); return subscribe(load) }, [load])

  const list = bookings ?? []
  const pendingCount = list.filter((b) => b.status === 'verification_pending').length + topups.length
  const insideCount = list.filter((b) => b.status === 'approved' && b.actual_entry_at).length
  const lastScan = useMemo(() => {
    const times = [...logs.map((l) => l.at), ...list.flatMap((b) => [b.actual_entry_at, b.status === 'checked_out' ? b.checked_out_at : null])].filter(Boolean)
    return times.length ? new Date(Math.max(...times.map((t) => new Date(t).getTime()))) : null
  }, [logs, list])

  // live pop-ups (from any device): a payment or wallet top-up waiting for verification,
  // and a car scanned in or out at the gate
  const [toasts, setToasts] = useState([])
  const seen = useRef(null)
  useEffect(() => {
    if (!bookings || !topupsRaw) return
    const now = {
      pay: new Set(bookings.filter((b) => b.status === 'verification_pending').map((b) => b.id)),
      topup: new Set(topups.map((t) => t.id)),
      entered: new Set(bookings.filter((b) => b.actual_entry_at).map((b) => b.id)),
      left: new Set(bookings.filter((b) => b.status === 'checked_out').map((b) => b.id)),
    }
    if (seen.current) {
      const s = seen.current
      const fresh = [
        ...bookings.filter((b) => now.pay.has(b.id) && !s.pay.has(b.id)).map((b) => ({ ...b, event: 'pay' })),
        ...topups.filter((t) => !s.topup.has(t.id)).map((t) => ({ ...t, event: 'topup' })),
        ...bookings.filter((b) => now.left.has(b.id) && !s.left.has(b.id)).map((b) => ({ ...b, event: 'out' })),
        ...bookings.filter((b) => b.actual_entry_at && b.status !== 'checked_out' && !s.entered.has(b.id)).map((b) => ({ ...b, event: 'in' })),
      ].map((b) => ({ ...b, key: `${b.id}-${b.event}-${Date.now()}` }))
      if (fresh.length) {
        setToasts((t) => [...fresh, ...t].slice(0, 4))
        // payments stay up longer: they need the admin to act
        fresh.forEach((b) => setTimeout(() => setToasts((t) => t.filter((x) => x.key !== b.key)), b.event === 'pay' || b.event === 'topup' ? 20000 : 9000))
        if (fresh.some((b) => b.event === 'pay' || b.event === 'topup')) chime()
      }
    }
    seen.current = now
  }, [bookings, topups, topupsRaw])

  // payments waiting → count in the browser tab title, so it shows even from another tab
  useEffect(() => {
    const base = 'ParkFlow Admin'
    document.title = pendingCount > 0 ? `(${pendingCount}) Payment${pendingCount > 1 ? 's' : ''} to verify · ${base}` : base
    return () => { document.title = 'ParkFlow' }
  }, [pendingCount])

  async function signOut() {
    await adminLogout()
    nav('/admin/login', { replace: true })
  }

  const page = { bookings: list, topups, logs, settings, setTab, signOut, reload: load }

  return (
    <div className="mx-auto grid w-full max-w-[100rem] flex-1 lg:grid-cols-[17.5rem_minmax(0,1fr)]">
      {/* ---------- sidebar ---------- */}
      <aside className="hidden border-white/10 lg:sticky lg:top-[61px] lg:flex lg:h-[calc(100vh-61px)] lg:flex-col lg:border-r">
        <div className="px-4 pt-5 lg:px-5 lg:pt-8">
          <p className="mb-4 hidden px-2 text-[12px] font-semibold uppercase tracking-[0.24em] text-slate-400 lg:block">Manage</p>
          <nav className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 lg:mx-0 lg:flex-col lg:gap-1.5 lg:overflow-visible lg:px-0" aria-label="Admin sections">
            {NAV.map((n) => {
              const on = tab === n.id
              const badge = n.id === 'payments' ? pendingCount : n.id === 'gate' ? insideCount : 0
              return (
                <button key={n.id} onClick={() => setTab(n.id)} aria-current={on ? 'page' : undefined}
                  className={`flex shrink-0 items-center gap-3.5 rounded-2xl border px-4 py-3 text-left text-[16px] font-medium transition lg:w-full
                    ${on ? 'border-brand-400/60 bg-brand-400/10 text-brand-300 shadow-[0_0_24px_-12px] shadow-brand-400' : 'border-transparent text-slate-200 hover:bg-white/[0.04]'}`}>
                  <span className={`h-2 w-2 rounded-[3px] ${on ? 'bg-brand-400' : 'bg-slate-500'}`} />
                  <span className="flex-1 whitespace-nowrap">{n.label}</span>
                  {badge > 0 && <span className="ml-2 grid h-6 min-w-6 place-items-center rounded-full bg-white/[0.08] px-1.5 text-[12px] font-semibold text-slate-200">{badge}</span>}
                </button>
              )
            })}
          </nav>
        </div>
        <div className="mt-auto hidden p-5 lg:block">
          <div className="rounded-2xl border border-white/10 bg-[#0d1116] px-4 py-3.5 text-[14px]">
            <p className="flex items-center gap-2 font-medium text-emerald-400"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Gate online</p>
            <p className="mt-0.5 text-slate-400">{lastScan ? `Last scan ${clock(lastScan)}` : 'No scans yet today'}</p>
          </div>
        </div>
      </aside>

      {/* ---------- page ---------- */}
      <main className="min-w-0 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-5 sm:px-8 lg:px-12 lg:pb-16 lg:pt-12">
        {error && <div className="mb-4"><Alert>{error}</Alert></div>}
        {!bookings && tab !== 'settings' ? (
          <div className="grid h-64 place-items-center"><Spinner className="h-7 w-7 text-brand-400" /></div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
              {tab === 'payments' && <PaymentsPage {...page} />}
              {tab === 'gate' && <GatePage {...page} />}
              {tab === 'slots' && <SlotsTab {...page} />}
              {tab === 'bookings' && <BookingsPage {...page} />}
              {tab === 'settings' && <SettingsPage {...page} />}
            </motion.div>
          </AnimatePresence>
        )}
      </main>

      {/* ---------- phones: app-style tab bar at the bottom ---------- */}
      <nav aria-label="Admin sections"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-ink-950/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur-md [transform:translateZ(0)] lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5 gap-1">
          {NAV.map((n) => {
            const on = tab === n.id
            const badge = n.id === 'payments' ? pendingCount : 0
            return (
              <button key={n.id} onClick={() => setTab(n.id)} aria-current={on ? 'page' : undefined}
                className={`relative flex flex-col items-center gap-1 rounded-2xl py-2 text-[11px] font-medium transition
                  ${on ? 'bg-brand-400/15 text-brand-300' : 'text-slate-400 active:bg-white/5'}`}>
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={n.icon} /></svg>
                {n.short}
                {badge > 0 && <span className="absolute right-[18%] top-1 grid h-4 min-w-4 place-items-center rounded-full bg-brand-400 px-1 text-[10px] font-bold text-ink-950">{badge}</span>}
              </button>
            )
          })}
        </div>
      </nav>

      {createPortal(
        <div className="pointer-events-none fixed right-4 top-20 z-50 flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2">
          <AnimatePresence>
            {toasts.map((b) => b.event === 'pay' || b.event === 'topup' ? (
              <motion.button key={b.key} layout initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 40 }}
                onClick={() => { setTab('payments'); setToasts((t) => t.filter((x) => x.key !== b.key)) }}
                className="pointer-events-auto rounded-2xl border border-brand-400/50 bg-ink-900/95 p-4 text-left shadow-2xl shadow-brand-400/10 backdrop-blur">
                <p className="text-xs font-semibold uppercase tracking-wider text-brand-300">
                  ● {b.event === 'pay' ? 'Payment to verify' : 'Wallet top-up to verify'} · {clock(new Date())}
                </p>
                <p className="mt-1 font-semibold text-white">
                  {b.event === 'pay' ? <>{bayLabel(b)} · {b.full_name} <span className="font-mono text-sm text-slate-400">{b.id}</span></> : (b.customer?.full_name || 'Customer')}
                </p>
                <p className="text-sm text-slate-300">
                  {formatINR(b.amount)}{b.payment_ref ? ` · UPI ref ${b.payment_ref}` : ''} · <span className="text-brand-300">Review →</span>
                </p>
              </motion.button>
            ) : (
              <motion.button key={b.key} layout initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 40 }}
                onClick={() => { setTab('gate'); setToasts((t) => t.filter((x) => x.key !== b.key)) }}
                className={`pointer-events-auto rounded-2xl border bg-ink-900/95 p-4 text-left shadow-2xl backdrop-blur ${b.event === 'out' ? 'border-amber-400/40' : 'border-emerald-400/40'}`}>
                <p className={`text-xs font-semibold uppercase tracking-wider ${b.event === 'out' ? 'text-amber-300' : 'text-emerald-300'}`}>
                  ● Car {b.event === 'out' ? 'exited' : 'entered'} · {clock(b.event === 'out' ? b.checked_out_at : b.actual_entry_at)}
                </p>
                <p className="mt-1 font-semibold text-white">{bayLabel(b)} · {b.full_name} <span className="font-mono text-sm text-slate-400">{b.plate}</span></p>
                <p className="text-sm text-slate-300">
                  {b.event === 'out' ? (b.collect_at_exit > 0 ? `Collect ${formatINR(b.collect_at_exit)} at exit` : 'Nothing due · bay is free') : `Exit by ${clock(b.exit_time)}`}
                </p>
              </motion.button>
            ))}
          </AnimatePresence>
        </div>,
        document.body,
      )}
    </div>
  )
}
