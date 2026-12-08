import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Html5Qrcode } from 'html5-qrcode'
import Page, { Spinner } from '../../components/Page'
import { gateScan } from '../../lib/api'
import { bayLabel } from '../../lib/slots'
import { useNow } from '../../hooks/useNow'
import { CHARGING, computeOverstay, simulateUnits } from '../../lib/pricing'
import { formatDuration, formatINR, formatTime } from '../../lib/format'

const READER_ID = 'gate-reader'

/**
 * Gate scanner for the admin's phone: point the camera at a customer's entry card QR.
 * First scan marks the car as entered (shows instantly in the admin portal); a later scan
 * shows it is already inside with its exit time.
 */
export default function GateScanner() {
  const [cam, setCam] = useState('idle') // idle | starting | on | error
  const [camError, setCamError] = useState('')
  const [result, setResult] = useState(null) // {ok, action, booking} | {ok:false, message}
  const [busy, setBusy] = useState(false)
  const [manual, setManual] = useState('')
  const [log, setLog] = useState([])
  const scanner = useRef(null)
  const last = useRef({ text: '', at: 0 })
  const busyRef = useRef(false)

  const handle = useCallback(async (text, units = null) => {
    // the camera sees the same code many times a second: ignore repeats for 4 s
    const t = Date.now()
    if (busyRef.current || (units === null && text === last.current.text && t - last.current.at < 4000)) return
    last.current = { text, at: t }
    busyRef.current = true
    setBusy(true)
    try {
      const r = await gateScan(text, units)
      if (r.action === 'units_required') {
        // EV bay leaving: ask for the charger reading (pre-filled with a simulated one)
        setResult({ ok: true, ...r, text, units: String(simulateUnits(r.booking)) })
        return
      }
      setResult({ ok: true, ...r })
      setLog((l) => [{ ...r, at: new Date().toISOString() }, ...l].slice(0, 8))
      navigator.vibrate?.(r.action === 'entered' || r.action === 'exited' ? 120 : [60, 60, 60])
    } catch (e) {
      setResult({ ok: false, message: e.message })
      navigator.vibrate?.([200, 80, 200])
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }, [])

  const stop = useCallback(async () => {
    const s = scanner.current
    scanner.current = null
    if (s) { try { await s.stop() } catch { /* already stopped */ } try { s.clear() } catch { /* ignore */ } }
    setCam('idle')
  }, [])

  async function start() {
    setCamError('')
    if (!window.isSecureContext) {
      setCam('error')
      setCamError('The camera only works on a secure page (https:// or localhost). Open the phone link that starts with https://.')
      return
    }
    setCam('starting')
    try {
      const s = new Html5Qrcode(READER_ID, { verbose: false })
      scanner.current = s
      await s.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: (w, h) => { const m = Math.floor(Math.min(w, h) * 0.7); return { width: m, height: m } } },
        (text) => handle(text),
        () => {},
      )
      setCam('on')
    } catch (e) {
      scanner.current = null
      setCam('error')
      setCamError(/permission|notallowed/i.test(String(e)) ? 'Camera permission was blocked. Allow camera access for this site and try again.' : `Could not start the camera: ${e?.message || e}`)
    }
  }

  useEffect(() => () => { stop() }, [stop])

  return (
    <Page className="max-w-5xl">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-300">Admin · Gate</p>
          <h1 className="mt-1 font-display text-4xl font-semibold tracking-tight text-white">Gate scanner</h1>
          <p className="mt-1 text-sm text-slate-400">Scan the entry QR when a car arrives and the exit QR when it leaves. Everything shows up live in the admin portal.</p>
        </div>
        <Link to="/admin" className="btn-ghost">← Dashboard</Link>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* ---------- camera ---------- */}
        <section className="glass overflow-hidden !p-0">
          <div className="relative aspect-square bg-black">
            <div id={READER_ID} className="h-full w-full [&_video]:h-full [&_video]:w-full [&_video]:object-cover" />
            {cam !== 'on' && (
              <div className="absolute inset-0 grid place-items-center p-6 text-center">
                <div>
                  <div className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-2xl border border-brand-400/40 text-3xl text-brand-300">⌗</div>
                  {cam === 'starting'
                    ? <p className="flex items-center justify-center gap-2 text-sm text-slate-300"><Spinner className="h-4 w-4 text-brand-300" /> Starting camera…</p>
                    : <button className="btn-primary px-6" onClick={start}>Start camera</button>}
                  {camError && <p className="mx-auto mt-4 max-w-xs text-sm text-rose-300">{camError}</p>}
                </div>
              </div>
            )}
            {busy && <div className="absolute inset-x-0 top-0 h-1 animate-pulse bg-brand-400" />}
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-white/10 px-4 py-3">
            <span className="flex items-center gap-2 text-xs text-slate-400">
              <span className={`h-2 w-2 rounded-full ${cam === 'on' ? 'animate-pulse bg-emerald-400' : 'bg-slate-600'}`} />
              {cam === 'on' ? 'Scanning… hold the card steady' : 'Camera off'}
            </span>
            {cam === 'on' && <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={stop}>Stop</button>}
          </div>
          <form className="flex gap-2 border-t border-white/10 p-4"
            onSubmit={(e) => { e.preventDefault(); if (manual.trim()) { last.current = { text: '', at: 0 }; handle(manual) } }}>
            <input className="input font-mono uppercase" placeholder="Type: PF… CODE  (exit: EXIT PF… CODE)" value={manual}
              onChange={(e) => setManual(e.target.value.toUpperCase())} />
            <button className="btn-primary !rounded-xl px-5" disabled={!manual.trim() || busy}>Check</button>
          </form>
        </section>

        {/* ---------- result ---------- */}
        <div className="space-y-4">
          <AnimatePresence mode="wait">
            {!result ? (
              <motion.div key="none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                className="grid min-h-[220px] place-items-center rounded-3xl border border-dashed border-white/15 p-8 text-center text-sm text-slate-400">
                The scan result appears here.
              </motion.div>
            ) : result.ok && result.action === 'units_required' ? (
              <UnitsPrompt key={`units-${result.booking.id}`} r={result} busy={busy} onConfirm={(u) => handle(result.text, u)} />
            ) : result.ok && result.action === 'exited' ? (
              <ExitResult key={`exit-${result.booking.id}`} b={result.booking} />
            ) : result.ok ? (
              <ScanResult key={`${result.booking.id}-${result.action}-${log.length}`} r={result} />
            ) : (
              <motion.div key={`err-${log.length}-${result.message}`} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
                className="rounded-3xl border border-rose-400/40 bg-rose-500/10 p-6">
                <p className="font-display text-2xl font-semibold text-rose-200">✕ Not allowed</p>
                <p className="mt-2 text-sm text-rose-100/90">{result.message}</p>
              </motion.div>
            )}
          </AnimatePresence>

          {log.length > 0 && (
            <section className="glass !p-0">
              <h2 className="border-b border-white/10 px-5 py-3 text-sm font-semibold text-white">This session</h2>
              <ul className="divide-y divide-white/[0.06] text-sm">
                {log.map((l, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 px-5 py-2.5">
                    <span className="font-mono text-white">{bayLabel(l.booking)} <span className="text-slate-400">{l.booking.plate}</span></span>
                    <span className={`text-xs ${l.action === 'entered' ? 'text-emerald-300' : l.action === 'exited' ? 'text-amber-300' : 'text-brand-300'}`}>
                      {l.action === 'entered' ? 'Entered' : l.action === 'exited' ? 'Exited' : 'Inside'} · {formatTime(l.at)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </Page>
  )
}

function ScanResult({ r }) {
  const now = useNow(1000)
  const b = r.booking
  const entered = r.action === 'entered'
  const o = computeOverstay(b, now)
  const toExit = new Date(b.exit_time) - now
  return (
    <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
      className={`rounded-3xl border p-6 ${entered ? 'border-emerald-400/40 bg-emerald-500/10' : 'border-brand-400/40 bg-brand-400/[0.08]'}`}>
      <p className={`font-display text-2xl font-semibold ${entered ? 'text-emerald-200' : 'text-brand-200'}`}>
        {entered ? '✓ Entry allowed' : 'Already inside'}
      </p>
      <p className="mt-1 text-sm text-slate-300">{entered ? 'Car marked as entered. The admin portal is updated.' : 'This car entered earlier. When it leaves, scan the amber EXIT QR on their card.'}</p>

      <div className="mt-5 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold text-white">{b.full_name}</p>
          <p className="font-mono text-sm text-slate-300">{b.plate} · {b.id}</p>
        </div>
        <p className="font-display text-5xl font-bold leading-none text-white">{bayLabel(b)}</p>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-xl bg-black/20 px-4 py-3">
          <dt className="text-[11px] uppercase tracking-wider text-slate-400">Entered at</dt>
          <dd className="mt-0.5 text-lg font-semibold text-white">{formatTime(b.actual_entry_at)}</dd>
        </div>
        <div className="rounded-xl bg-black/20 px-4 py-3">
          <dt className="text-[11px] uppercase tracking-wider text-slate-400">Exit by</dt>
          <dd className="mt-0.5 text-lg font-semibold text-white">{formatTime(b.exit_time)}</dd>
          <dd className={`text-xs ${o.chargeableHours > 0 ? 'text-rose-300' : 'text-slate-400'}`}>
            {o.chargeableHours > 0 ? `Overstay ${formatINR(o.charge)}` : toExit > 0 ? `${formatDuration(toExit)} left` : 'In grace period'}
          </dd>
        </div>
      </dl>
    </motion.div>
  )
}

/** EV car at the exit: confirm the charger reading before checking out. */
function UnitsPrompt({ r, busy, onConfirm }) {
  const b = r.booking
  const [units, setUnits] = useState(r.units)
  const n = Number(units)
  const ok = units !== '' && n >= 0 && n <= 500
  return (
    <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
      className="rounded-3xl border border-amber-400/40 bg-amber-500/10 p-6">
      <p className="font-display text-2xl font-semibold text-amber-200">⚡ Charger reading</p>
      <p className="mt-1 text-sm text-slate-300">{bayLabel(b)} · {b.full_name} <span className="font-mono">{b.plate}</span> used {CHARGING[b.charging]?.label ?? 'charging'} at {formatINR(b.charge_rate_per_unit)}/unit.</p>
      <form className="mt-4 flex items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (ok) onConfirm(n) }}>
        <label className="flex-1">
          <span className="mb-1.5 block text-xs uppercase tracking-wider text-slate-400">Units (kWh) on the charger</span>
          <input className="input font-mono text-lg" inputMode="decimal" value={units} onChange={(e) => setUnits(e.target.value.replace(/[^\d.]/g, ''))} />
        </label>
        <button className="btn-primary h-[46px] !rounded-xl px-5" disabled={!ok || busy}>{busy ? <Spinner /> : 'Confirm exit'}</button>
      </form>
      <p className="mt-2 text-xs text-slate-400">Charging cost: {ok ? formatINR(Math.round(n * b.charge_rate_per_unit * 100) / 100) : '—'}</p>
    </motion.div>
  )
}

/** Exit done: the bill. Anything the wallet could not cover is collected at the gate. */
function ExitResult({ b }) {
  const extra = (b.overstay_charge || 0) + (b.ev_charge || 0)
  return (
    <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
      className="rounded-3xl border border-amber-400/40 bg-amber-500/10 p-6">
      <p className="font-display text-2xl font-semibold text-amber-200">✓ Exit complete</p>
      <p className="mt-1 text-sm text-slate-300">Car checked out. The admin portal is updated.</p>
      <div className="mt-5 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold text-white">{b.full_name}</p>
          <p className="font-mono text-sm text-slate-300">{b.plate} · {b.id}</p>
        </div>
        <p className="font-display text-5xl font-bold leading-none text-white">{bayLabel(b)}</p>
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-xl bg-black/20 px-4 py-3">
          <dt className="text-[11px] uppercase tracking-wider text-slate-400">Entered</dt>
          <dd className="mt-0.5 text-lg font-semibold text-white">{b.actual_entry_at ? formatTime(b.actual_entry_at) : '—'}</dd>
        </div>
        <div className="rounded-xl bg-black/20 px-4 py-3">
          <dt className="text-[11px] uppercase tracking-wider text-slate-400">Exited</dt>
          <dd className="mt-0.5 text-lg font-semibold text-white">{formatTime(b.checked_out_at)}</dd>
        </div>
      </dl>
      <div className="mt-3 space-y-1.5 rounded-xl bg-black/20 px-4 py-3 text-sm">
        {b.overstay_charge > 0 && <p className="flex justify-between"><span className="text-slate-400">Overstay ({b.overstay_hours} h)</span><span>{formatINR(b.overstay_charge)}</span></p>}
        {b.units_used != null && <p className="flex justify-between"><span className="text-slate-400">Charging ({b.units_used} units)</span><span>{formatINR(b.ev_charge)}</span></p>}
        {extra === 0 && <p className="text-slate-300">No extra charges.</p>}
        {b.wallet_deducted > 0 && <p className="flex justify-between"><span className="text-slate-400">Taken from Park Wallet</span><span className="text-emerald-300">{formatINR(b.wallet_deducted)}</span></p>}
      </div>
      <p className={`mt-3 rounded-xl px-4 py-3 text-center text-lg font-bold ${b.collect_at_exit > 0 ? 'bg-rose-500/20 text-rose-100' : 'bg-emerald-500/15 text-emerald-200'}`}>
        {b.collect_at_exit > 0 ? `Collect ${formatINR(b.collect_at_exit)} at the gate` : 'Nothing to collect · open the gate'}
      </p>
    </motion.div>
  )
}
