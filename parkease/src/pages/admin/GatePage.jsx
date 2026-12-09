import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Html5Qrcode } from 'html5-qrcode'
import { Spinner } from '../../components/Page'
import { gateScan } from '../../lib/api'
import { bayLabel, LEVEL_NAMES, levelIndex } from '../../lib/slots'
import { useNow } from '../../hooks/useNow'
import { useSettings } from '../../hooks/useSettings'
import { APPS, AndroidLogo, onDownloadClick } from '../../lib/app'
import { computeOverstay, simulateUnits } from '../../lib/pricing'
import { formatINR } from '../../lib/format'
import { AdminHeader, Bay, btn, Card, clock, poster } from './AdminUI'
import CheckoutModal from './CheckoutModal'

const READER_ID = 'admin-gate-reader'

/** "Get the gate app": on a computer it opens a QR (scan it with the gate phone), on a phone it downloads the APK. */
function GetGateApp() {
  const a = APPS.gate
  return (
    <a href={a.url} download onClick={(e) => onDownloadClick(e, 'gate')}
      className="flex items-center gap-3 rounded-2xl border border-emerald-400/25 bg-emerald-400/[0.05] p-4 text-left transition hover:border-emerald-400/50 hover:bg-emerald-400/10">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-black/40"><AndroidLogo className="h-6 w-6" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-white">Get the gate app</span>
        <span className="block text-xs text-slate-400">{a.name} scanner for Android · v{a.version} · {a.size}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-400 px-3 py-1.5 text-xs font-semibold text-ink-950">
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2" /></svg>
        <span className="max-sm:hidden">Show QR</span><span className="sm:hidden">Download</span>
      </span>
    </a>
  )
}
const today = (d) => d && new Date(d).toDateString() === new Date().toDateString()

/** Gate: scan passes on the left; last result, today's numbers and the cars inside on the right. */
export default function GatePage({ bookings, logs, signOut, reload }) {
  const settings = useSettings()
  const now = useNow(30_000)
  const [result, setResult] = useState(null)
  const [checkout, setCheckout] = useState(null)

  const inside = bookings.filter((b) => b.status === 'approved' && b.actual_entry_at).sort((a, b) => new Date(b.actual_entry_at) - new Date(a.actual_entry_at))
  const entered = bookings.filter((b) => today(b.actual_entry_at)).length
  const exited = bookings.filter((b) => b.status === 'checked_out' && today(b.checked_out_at)).length
  const rejected = logs.filter((l) => l.kind === 'denied').length // from the shared gate log (website + phone app)

  return (
    <>
      <AdminHeader title="Gate" subtitle="Scan passes at the entrance and exit.">
        <Link to="/admin/scan" className={btn.primary}>Gate scanner</Link>
        <button className={`${btn.ghost} max-lg:hidden`} onClick={signOut}>Sign out</button>
      </AdminHeader>

      <div className="grid items-start gap-7 xl:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)]">
        {/* phones: scanning happens on the full-screen Gate scanner (button above), so this page is the numbers + logs */}
        <div className="max-lg:hidden">
        <ScanPanel onResult={(r) => { setResult(r); reload?.() }} resolve={(t) => {
          // "PFXXXX CODE" typed by hand: if CODE is that booking's exit code, treat it as an exit pass
          const [id, code] = t.split(/[\s|,]+/)
          const b = bookings.find((x) => x.id === id)
          return b && code && b.exit_code && b.exit_code.toUpperCase() === code ? `EXIT ${id} ${code}` : t
        }} />
        </div>

        <div className="space-y-5 lg:space-y-6">
          <div className="max-lg:hidden">
            <p className="mb-3 text-[13px] font-semibold uppercase tracking-[0.22em] text-slate-400">
              Last scan{result ? ` · ${clock(result.at)}` : ''}
            </p>
            <LastScan r={result} settings={settings} onConfirm={(text, u) => result?.retry?.(text, u)} />
          </div>

          <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
            <Stat k="Entered today" v={entered} tone="text-brand-400" />
            <Stat k="Exited today" v={exited} tone="text-white" />
            <Stat k="Rejected" v={rejected} tone="text-rose-400" />
          </div>

          <GetGateApp />

          <Card className="p-6">
            <div className="mb-4 flex items-baseline justify-between">
              <h2 className="font-display text-xl font-bold text-white">Cars inside</h2>
              <span className="text-sm text-slate-400">{inside.length} now</span>
            </div>
            {!inside.length ? (
              <p className="py-8 text-center text-slate-400">No cars inside. Scanned entries appear here.</p>
            ) : (
              <ul className="space-y-3">
                {inside.map((b) => {
                  const o = computeOverstay(b, now)
                  const left = new Date(b.exit_time) - now
                  const mins = Math.max(0, Math.round(left / 60000))
                  return (
                    <li key={b.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-white/10 bg-white/[0.02] px-5 py-4">
                      <Bay label={bayLabel(b)} className="w-20 text-[2.6rem]" />
                      <div className="min-w-0 flex-1">
                        <p className="font-mono text-lg font-bold tracking-wide text-white">{b.plate}</p>
                        <p className="text-[14px] text-slate-400">In {clock(b.actual_entry_at)} · exit by {clock(b.exit_time)}</p>
                      </div>
                      <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[13px] font-semibold ${o.chargeableHours > 0 ? 'bg-rose-500/15 text-rose-300' : o.inGrace ? 'bg-amber-400/15 text-amber-300' : 'bg-emerald-500/15 text-emerald-300'}`}>
                        <span className="h-1.5 w-1.5 rounded-full bg-current" />
                        {o.chargeableHours > 0 ? `Overstay ${formatINR(o.charge)}` : o.inGrace ? 'In grace' : `${Math.floor(mins / 60) ? `${Math.floor(mins / 60)}h ` : ''}${mins % 60}m left`}
                      </span>
                      <button className={btn.ghost + ' !py-2.5'} onClick={() => setCheckout(b)}>Check out</button>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {createPortal(<AnimatePresence>{checkout && <CheckoutModal b={checkout} onClose={() => setCheckout(null)} />}</AnimatePresence>, document.body)}
    </>
  )
}

function Stat({ k, v, tone }) {
  return (
    <Card className="px-3.5 py-3 sm:px-6 sm:py-5">
      <p className="text-[12px] leading-tight text-slate-400 sm:text-[15px]">{k}</p>
      <p className={`mt-1 font-display text-3xl font-bold sm:text-4xl ${tone}`}>{v}</p>
    </Card>
  )
}

/* ---------------- the scanner (camera + typed code) ---------------- */
function ScanPanel({ onResult, resolve }) {
  const [cam, setCam] = useState('idle') // idle | starting | on | error
  const [camErr, setCamErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [manual, setManual] = useState('')
  const scanner = useRef(null)
  const last = useRef({ text: '', at: 0 })
  const working = useRef(false)

  const handle = useCallback(async (text, units = null) => {
    const t = Date.now()
    if (working.current || (units === null && text === last.current.text && t - last.current.at < 4000)) return
    last.current = { text, at: t }
    working.current = true
    setBusy(true)
    const at = new Date().toISOString()
    try {
      const r = await gateScan(text, units)
      if (r.action === 'units_required') onResult({ ok: true, ...r, at, text, units: String(simulateUnits(r.booking)), retry: (tx, u) => handle(tx, u) })
      else onResult({ ok: true, ...r, at })
      navigator.vibrate?.(120)
    } catch (e) {
      onResult({ ok: false, message: e.message, at })
      navigator.vibrate?.([200, 80, 200])
    } finally {
      working.current = false
      setBusy(false)
    }
  }, [onResult])

  const stop = useCallback(async () => {
    const s = scanner.current
    scanner.current = null
    if (s) { try { await s.stop() } catch { /* stopped */ } try { s.clear() } catch { /* ignore */ } }
    setCam('idle')
  }, [])

  async function start() {
    setCamErr('')
    if (!window.isSecureContext) { setCam('error'); setCamErr('The camera needs a secure page (https:// or localhost).'); return }
    setCam('starting')
    try {
      const s = new Html5Qrcode(READER_ID, { verbose: false })
      scanner.current = s
      await s.start({ facingMode: 'environment' },
        { fps: 10, qrbox: (w, h) => { const m = Math.floor(Math.min(w, h) * 0.8); return { width: m, height: m } } },
        (text) => handle(text), () => {})
      setCam('on')
    } catch (e) {
      scanner.current = null
      setCam('error')
      setCamErr(/permission|notallowed/i.test(String(e)) ? 'Camera permission was blocked. Allow camera access for this site and try again.' : `Could not start the camera: ${e?.message || e}`)
    }
  }
  useEffect(() => () => { stop() }, [stop])

  // typed: "PFXXXXXX CODE" — try as entry, then as exit (the code tells them apart on the server)
  async function verify(e) {
    e.preventDefault()
    const t = manual.trim().toUpperCase()
    if (!t) return
    last.current = { text: '', at: 0 }
    await handle(resolve ? resolve(t) : t)
  }

  return (
    <Card className="p-6 sm:p-7">
      <div className="mb-5 flex items-center justify-between">
        <h2 className="font-display text-xl font-bold text-white">Scan entry pass</h2>
        <span className={`flex items-center gap-2 text-[15px] ${cam === 'on' ? 'text-emerald-400' : cam === 'error' ? 'text-rose-300' : 'text-emerald-400'}`}>
          <span className="h-1.5 w-1.5 rounded-full bg-current" />{cam === 'on' ? 'Scanning' : cam === 'error' ? 'Camera blocked' : 'Camera ready'}
        </span>
      </div>

      <div className="relative mx-auto aspect-square w-full max-w-[30rem] overflow-hidden rounded-[22px] bg-gradient-to-b from-[#121821] to-[#0b0f14]">
        <div id={READER_ID} className="absolute inset-0 [&_video]:h-full [&_video]:w-full [&_video]:object-cover [&_#qr-shaded-region]:!border-transparent" />
        {/* cyan corners + scan line */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-[7%]">
          {['left-0 top-0 border-l-[5px] border-t-[5px] rounded-tl-2xl', 'right-0 top-0 border-r-[5px] border-t-[5px] rounded-tr-2xl',
            'bottom-0 left-0 border-b-[5px] border-l-[5px] rounded-bl-2xl', 'bottom-0 right-0 border-b-[5px] border-r-[5px] rounded-br-2xl'].map((c) => (
            <span key={c} className={`absolute h-14 w-14 border-brand-400 ${c}`} />
          ))}
          <motion.span className="absolute inset-x-[3%] h-[3px] rounded-full bg-brand-400 shadow-[0_0_18px_4px_rgba(34,211,238,0.45)]"
            animate={{ top: cam === 'on' ? ['12%', '88%', '12%'] : '50%' }} transition={cam === 'on' ? { duration: 2.6, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.3 }} />
        </div>
        {cam !== 'on' && (
          <div className="absolute inset-x-0 bottom-[16%] grid place-items-center">
            {cam === 'starting' ? <Spinner className="h-6 w-6 text-brand-300" /> : (
              <button className={btn.primary + ' !rounded-full !py-2.5'} onClick={start}>Start camera</button>
            )}
          </div>
        )}
        {busy && <div className="absolute inset-x-0 top-0 h-1 animate-pulse bg-brand-400" />}
      </div>

      <p className="mt-5 text-center text-[15px] text-slate-400">{camErr || 'Hold the QR inside the frame'}</p>
      {cam === 'on' && <p className="mt-1 text-center"><button className="text-sm text-slate-400 underline hover:text-white" onClick={stop}>Stop camera</button></p>}

      <div className="my-6 flex items-center gap-4 text-[13px] uppercase tracking-[0.16em] text-slate-500">
        <span className="h-px flex-1 bg-white/10" /> Or type the ID <span className="h-px flex-1 bg-white/10" />
      </div>
      <form className="flex gap-3" onSubmit={verify}>
        <input className="input flex-1 font-mono uppercase" placeholder="PF… CODE" value={manual}
          onChange={(e) => setManual(e.target.value.toUpperCase())} aria-label="Booking ID and code" />
        <button className={btn.primary + ' !rounded-xl !px-6'} disabled={!manual.trim() || busy}>{busy ? <Spinner /> : 'Verify'}</button>
      </form>
      <p className="mt-2 text-xs text-slate-500">Booking ID and the code under the QR, e.g. PF8K2M4Q ABCD-1234. Exit passes: EXIT PF… CODE</p>
    </Card>
  )
}

/* ---------------- result of the last scan ---------------- */
function LastScan({ r, settings, onConfirm }) {
  if (!r)
    return (
      <Card className="grid min-h-[10rem] place-items-center border-dashed p-8 text-center text-slate-400">
        Scan a pass to see the result here.
      </Card>
    )
  if (!r.ok)
    return (
      <Result tone="rose" icon={<Cross />} title="Not allowed" lines={[r.message, 'Do not open the gate.']} />
    )
  const b = r.booking
  const level = settings ? `Level ${LEVEL_NAMES[levelIndex(b.slot, settings)]}` : ''
  const booked = `Booked ${clock(b.entry_time).replace(/ (am|pm)$/, '')} to ${clock(b.exit_time)}`
  if (r.action === 'units_required') return <UnitsPrompt r={r} onConfirm={onConfirm} />
  if (r.action === 'exited')
    return (
      <Result tone="amber" icon={<Check />} title="Exit complete" bay={bayLabel(b)}
        lines={[<>{b.full_name.toUpperCase()} · <span className="font-mono font-semibold">{b.plate}</span></>,
          b.collect_at_exit > 0 ? `Collect ${formatINR(b.collect_at_exit)} before opening` : `Nothing to collect${b.wallet_deducted ? ' · paid from wallet' : ''}`]} />
    )
  return (
    <Result tone={r.action === 'entered' ? 'green' : 'cyan'} icon={<Check />} title={r.action === 'entered' ? 'Entry allowed' : 'Already inside'} bay={bayLabel(b)}
      lines={[<>{b.full_name.toUpperCase()} · <span className="font-mono font-semibold">{b.plate}</span></>,
        r.action === 'entered' ? `${booked} · ${level}` : 'To let it out, scan the amber EXIT pass.']} />
  )
}

const TONE = {
  green: ['border-emerald-400/40 bg-[#0c1d16]', 'text-emerald-400', 'border-emerald-400/70 text-emerald-400'],
  cyan: ['border-brand-400/40 bg-[#0a1b20]', 'text-brand-300', 'border-brand-400/70 text-brand-300'],
  amber: ['border-amber-400/40 bg-[#1d1709]', 'text-amber-300', 'border-amber-400/70 text-amber-300'],
  rose: ['border-rose-400/40 bg-[#1d0d10]', 'text-rose-300', 'border-rose-400/70 text-rose-300'],
}
function Result({ tone, icon, title, lines, bay }) {
  const [box, txt, ring] = TONE[tone]
  return (
    <motion.div key={title + (bay || '')} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      className={`flex items-center gap-6 rounded-[26px] border p-6 sm:px-8 ${box}`}>
      <span className={`grid h-[4.5rem] w-[4.5rem] shrink-0 place-items-center rounded-full border-[3px] ${ring}`}>{icon}</span>
      <div className="min-w-0 flex-1">
        <p className={`font-display text-3xl font-bold ${txt}`}>{title}</p>
        {lines.map((l, i) => <p key={i} className={`text-[15px] ${i === 0 ? 'text-slate-200' : 'text-slate-400'}`}>{l}</p>)}
      </div>
      {bay && <span className="text-[4.5rem] leading-none text-white" style={poster}>{bay}</span>}
    </motion.div>
  )
}

function UnitsPrompt({ r, onConfirm }) {
  const b = r.booking
  const [units, setUnits] = useState(r.units)
  const n = Number(units)
  const ok = units !== '' && n >= 0 && n <= 500
  return (
    <div className={`rounded-[26px] border p-6 sm:px-8 ${TONE.amber[0]}`}>
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="font-display text-3xl font-bold text-amber-300">⚡ Charger reading</p>
          <p className="text-[15px] text-slate-300">{b.full_name.toUpperCase()} · <span className="font-mono">{b.plate}</span> · {formatINR(b.charge_rate_per_unit)}/unit</p>
        </div>
        <span className="text-[4.5rem] leading-none text-white" style={poster}>{bayLabel(b)}</span>
      </div>
      <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (ok) onConfirm(r.text, n) }}>
        <label className="flex-1">
          <span className="mb-1.5 block text-xs uppercase tracking-wider text-slate-400">Units (kWh) on the charger</span>
          <input className="input font-mono text-lg" inputMode="decimal" value={units} onChange={(e) => setUnits(e.target.value.replace(/[^\d.]/g, ''))} />
        </label>
        <button className={btn.primary + ' !rounded-xl'} disabled={!ok}>Confirm exit · {ok ? formatINR(Math.round(n * b.charge_rate_per_unit * 100) / 100) : '—'}</button>
      </form>
    </div>
  )
}

function Check() {
  return <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
}
function Cross() {
  return <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
}
