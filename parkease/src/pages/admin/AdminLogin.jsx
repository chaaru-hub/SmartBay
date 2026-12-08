import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import Page, { Alert, Spinner } from '../../components/Page'
import { LogoMark } from '../../components/Logo'
import GoogleButton from '../../components/GoogleButton'
import { CarTop } from '../../components/Cars'
import { useSettings } from '../../hooks/useSettings'
import { adminLogin, DEMO_ADMIN, finishGoogleSignIn, getOccupiedSlots, subscribe } from '../../lib/api'
import { APPS, AndroidLogo, IS_ADMIN_APP, isNativeApp, onDownloadClick } from '../../lib/app'

// phones (and the admin app) open on the intro screen first; big screens go straight to the form
const startOnIntro = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches

export default function AdminLogin() {
  const nav = useNavigate()
  const loc = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [intro, setIntro] = useState(startOnIntro)

  // back from Google → check the account is an admin and open the dashboard
  useEffect(() => {
    let live = true
    setBusy(true)
    finishGoogleSignIn()
      .then((r) => { if (live && r?.as === 'admin') nav(r.next, { replace: true }) })
      .catch((err) => live && setError(err.message))
      .finally(() => live && setBusy(false))
    return () => { live = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await adminLogin(email, password)
      nav(loc.state?.from || '/admin', { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page className="max-w-md">
      <AnimatePresence mode="wait" initial={false}>
      {intro ? (
        <AdminIntro key="intro" onSignIn={() => setIntro(false)} />
      ) : (
      <motion.form key="form" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.25 }}
        onSubmit={submit} className="glass space-y-5 p-7">
        <div className="flex flex-col items-center gap-3 text-center">
          <LogoMark className="h-14 w-14" glow />
          <h1 className="font-display text-2xl font-semibold">Admin sign in</h1>
          <p className="text-sm text-slate-400">Verify payments, manage bookings and settings.</p>
        </div>
        <label className="block">
          <span className="label">Email</span>
          <input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="block">
          <span className="label">Password</span>
          <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <Alert>{error}</Alert>}
        <button className="btn-primary w-full py-3" disabled={busy || !email || !password}>{busy ? <Spinner /> : 'Sign in'}</button>
        <div className="flex items-center gap-3 text-xs text-slate-500"><span className="h-px flex-1 bg-white/10" />or<span className="h-px flex-1 bg-white/10" /></div>
        <GoogleButton className="w-full" as="admin" next={loc.state?.from || '/admin'} onError={setError} />
        {DEMO_ADMIN && (
          <p className="rounded-lg bg-white/5 p-3 text-center text-xs text-slate-400">
            Demo mode — use <span className="font-mono text-slate-200">{DEMO_ADMIN.email}</span> / <span className="font-mono text-slate-200">{DEMO_ADMIN.password}</span>
          </p>
        )}
        {startOnIntro() && (
          <button type="button" onClick={() => setIntro(true)} className="w-full text-center text-sm text-slate-400 hover:text-white">← Back</button>
        )}
      </motion.form>
      )}
      </AnimatePresence>
      {!isNativeApp && <GetAdminApp />}
    </Page>
  )
}

/** Staff can grab the ParkFlow Admin APK here: a QR on a computer, a direct download on a phone. */
function GetAdminApp() {
  const a = APPS.admin
  return (
    <a href={a.url} download onClick={(e) => onDownloadClick(e, 'admin')}
      className="mt-4 flex items-center gap-3 rounded-2xl border border-amber-400/25 bg-amber-400/[0.05] p-4 text-left transition hover:border-amber-400/50 hover:bg-amber-400/10">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-black/40"><AndroidLogo className="h-6 w-6" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-white">Get the admin app</span>
        <span className="block text-xs text-slate-400">{a.name} for Android · v{a.version} · {a.size}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1.5 text-xs font-semibold text-ink-950">
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2" /></svg>
        <span className="max-sm:hidden">Show QR</span><span className="sm:hidden">Download</span>
      </span>
    </a>
  )
}

const FEATURES = ['Verify UPI payments', 'Gate and vehicle logs', 'Block and release bays', 'Bookings and rates']

/** Live bay count for the intro card (public info: how many bays are taken right now). */
function useTakenNow() {
  const [taken, setTaken] = useState(null)
  useEffect(() => {
    let alive = true
    const load = () => getOccupiedSlots(new Date().toISOString(), 1).then((l) => alive && setTaken(l.length)).catch(() => {})
    load()
    const off = subscribe(load)
    return () => { alive = false; off() }
  }, [])
  return taken
}

// little lot drawing: 2 rows of 4 bays (car / empty / accessible / EV)
const MINI = ['car', 'empty', 'car', 'acc', 'empty', 'car', 'empty', 'ev']

function AdminIntro({ onSignIn }) {
  const settings = useSettings()
  const taken = useTakenNow()
  const total = settings?.total_slots
  const perLevel = settings?.slots_per_level
  const free = total != null && taken != null ? Math.max(0, total - taken) : null
  const n = (v) => (v == null ? '…' : v)

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.3 }}>
      {/* ---------- mini car park ---------- */}
      <div className="rounded-3xl border border-white/10 bg-gradient-to-b from-brand-400/[0.08] to-white/[0.02] p-4">
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-slate-300">Level A · {n(perLevel)} bays</span>
          <span className="flex items-center gap-1.5 font-medium text-emerald-400"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />Live</span>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2">
          {MINI.map((k, i) => (
            <div key={i} className={`grid h-16 place-items-center rounded-xl border ${
              k === 'acc' ? 'border-blue-500/40 bg-blue-600/20' : k === 'ev' ? 'border-emerald-500/40 bg-emerald-600/15' : 'border-white/10 bg-white/[0.03]'}`}>
              {k === 'car' && <CarTop color={i === 2 ? '#22d3ee' : '#94a3b8'} className="h-12 w-7" />}
              {k === 'acc' && <svg viewBox="0 0 24 24" className="h-6 w-6 text-blue-300" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="4.5" r="1.8" /><path d="M10 8v6h6l2 5M10 11h5M9 12a5 5 0 1 0 6 6" /></svg>}
              {k === 'ev' && <svg viewBox="0 0 24 24" className="h-6 w-6 text-amber-300" fill="currentColor"><path d="M13 2 4 14h6l-1 8 9-12h-6z" /></svg>}
            </div>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10">
          {[['Free now', free], ['In use', taken], ['Total bays', total]].map(([k, v]) => (
            <div key={k} className="bg-ink-950/90 px-3 py-2.5">
              <p className="text-[11px] text-slate-400">{k}</p>
              <p className="font-display text-2xl font-semibold text-white">{n(v)}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ---------- pitch ---------- */}
      <p className="mt-7 text-[11px] font-semibold uppercase tracking-[0.24em] text-brand-400">Admin portal</p>
      <h1 className="mt-2 font-display text-[34px] font-bold leading-[1.05] tracking-tight text-white">Run the whole car park from one screen.</h1>
      <p className="mt-3 text-[15px] text-slate-400">Approve payments, watch the gate and manage every bay in real time.</p>

      <ul className="mt-5 grid grid-cols-2 gap-2">
        {FEATURES.map((f) => (
          <li key={f} className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-[12px] text-slate-200">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />{f}
          </li>
        ))}
      </ul>

      <button onClick={onSignIn}
        className="mt-6 flex h-14 w-full items-center justify-center gap-2 rounded-full bg-brand-400 font-semibold text-ink-950 shadow-[0_0_40px_-10px] shadow-brand-400 transition hover:bg-brand-300">
        Sign in as admin →
      </button>
      {!IS_ADMIN_APP && (
        <Link to="/" className="mt-3 flex h-12 w-full items-center justify-center rounded-full border border-white/15 text-sm font-medium text-white transition hover:bg-white/5">
          Back to customer app
        </Link>
      )}
      <p className="mt-4 text-center text-xs text-slate-500">Authorised staff only.</p>
    </motion.div>
  )
}
