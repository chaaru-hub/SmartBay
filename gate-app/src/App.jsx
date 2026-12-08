import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode'
import { CONFIGURED, currentAdmin, insideNow, login, logout, onChange, scan, simulateUnits, todayLogs } from './api'
import { APP_VERSION, MODES, exportCsv, feedback, frameBrightness, keepAwake, loadPrefs, logsToCsv, savePrefs } from './device'

const time = (d) => new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
function span(ms) {
  const m = Math.max(0, Math.floor(ms / 60000))
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`
}

/* ======================================================================= */
export default function App() {
  const [admin, setAdmin] = useState(undefined) // undefined = checking
  const [prefs, setPrefsState] = useState(loadPrefs)
  const setPrefs = (patch) => setPrefsState((p) => { const n = { ...p, ...patch }; savePrefs(n); return n })
  useEffect(() => { currentAdmin().then(setAdmin).catch(() => setAdmin(null)) }, [])

  // keep the screen on while the gate app is open (setting)
  useEffect(() => {
    if (!admin) return
    keepAwake(prefs.awake)
    const again = () => keepAwake(prefs.awake)
    document.addEventListener('visibilitychange', again)
    return () => { document.removeEventListener('visibilitychange', again); keepAwake(false) }
  }, [admin, prefs.awake])

  const out = async () => { await logout(); setAdmin(null) }

  if (!CONFIGURED) return <Center><p className="text-rose-300">Database settings are missing. Add the Supabase URL and key to <b>.env</b> and rebuild.</p></Center>
  if (admin === undefined) return <Center><Spinner /></Center>
  if (!admin) return <Login onIn={setAdmin} />
  if (!prefs.mode) return <ModePicker email={admin} initial="both" onOut={out} onPick={(mode) => setPrefs({ mode })} />
  return <Gate email={admin} prefs={prefs} setPrefs={setPrefs} onOut={out} />
}

/* ---------------- 1 · log in ---------------- */
function Login({ onIn }) {
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    setErr(''); setBusy(true)
    try { onIn(await login(email, pw)) } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <div className="relative flex min-h-full flex-col justify-center overflow-hidden px-6 py-12">
      {/* the two faint rings from the design */}
      <div aria-hidden="true" className="pointer-events-none absolute -left-24 -top-28 h-[300px] w-[300px] rounded-full border border-white/[0.06]" />
      <div aria-hidden="true" className="pointer-events-none absolute -left-40 -top-44 h-[420px] w-[420px] rounded-full border border-white/[0.06]" />

      <div className="relative">
        <Brand big subtitle={`Entry & exit scanner · v${APP_VERSION}`} />
        <form onSubmit={submit} className="mt-10 space-y-5">
          <div>
            <h1 className="font-display text-[26px] font-bold text-white">Gate staff login</h1>
            <p className="mt-1 text-[16px] text-mute">Use the ParkFlow admin account.</p>
          </div>
          <label className="block">
            <span className="mb-2 block text-[15px] font-medium text-slate-200">Admin email</span>
            <input className="field" type="email" autoComplete="username" placeholder="admin@parkflow.test" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-2 block text-[15px] font-medium text-slate-200">Password</span>
            <input className="field" type="password" autoComplete="current-password" placeholder="••••••••" value={pw} onChange={(e) => setPw(e.target.value)} />
          </label>
          {err && <p className="rounded-2xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{err}</p>}
          <button className="btn-primary w-full" disabled={!email || !pw || busy}>{busy ? <Spinner small /> : 'Log in'}</button>
        </form>
      </div>
    </div>
  )
}

/* ---------------- 2 · choose mode ---------------- */
const MODE_ICONS = { entry: ArrowRight, exit: ArrowLeft, both: Swap }

function ModePicker({ email, initial, onPick, onOut, onBack }) {
  const [mode, setMode] = useState(initial)
  return (
    <div className="flex min-h-full flex-col px-5 pb-6 pt-5">
      <header className="flex items-center justify-between gap-3">
        {onBack
          ? <button onClick={onBack} className="-ml-2 grid h-11 w-11 place-items-center rounded-full text-slate-200" aria-label="Back"><Chevron dir="left" /></button>
          : <Brand subtitle={`Signed in as ${email.split('@')[0]}`} />}
        {onOut && <button className="text-[16px] text-mute" onClick={onOut}>Log out</button>}
      </header>

      <h1 className="mt-9 font-display text-[32px] font-bold leading-tight text-white">What will this device do?</h1>
      <p className="mt-2 text-[16px] text-mute">Pick a mode for this gate.</p>

      <div className="mt-6 space-y-3" role="radiogroup">
        {Object.entries(MODES).map(([id, m]) => {
          const on = mode === id
          const Icon = MODE_ICONS[id]
          return (
            <button key={id} role="radio" aria-checked={on} onClick={() => setMode(id)}
              className={`flex w-full items-center gap-4 rounded-[26px] border-2 p-5 text-left transition ${on ? 'border-brand-400 bg-[#0d1f26]' : 'border-line bg-panel'}`}>
              <span className={`grid h-14 w-14 shrink-0 place-items-center rounded-2xl ${on ? 'bg-brand-400 text-[#06222a]' : 'bg-panel-2 text-slate-300'}`}><Icon /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[18px] font-semibold text-white">{m.label}</span>
                <span className="mt-0.5 block text-[15px] leading-snug text-mute">{m.desc}</span>
              </span>
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-brand-400 bg-brand-400 text-[#06222a]' : 'border-line'}`}>
                {on && <Check className="h-4 w-4" />}
              </span>
            </button>
          )
        })}
      </div>

      <div className="mt-auto pt-8">
        <button className="btn-primary w-full" onClick={() => onPick(mode)}>{onBack ? 'Save' : 'Continue to scanner'}</button>
      </div>
    </div>
  )
}

/* ---------------- main shell: header + tabs ---------------- */
function Gate({ email, prefs, setPrefs, onOut }) {
  const [tab, setTab] = useState('scan')
  const [screen, setScreen] = useState(null) // null | 'settings' | 'mode'
  const [inside, setInside] = useState(null)
  const [logs, setLogs] = useState(null)
  const [logQuery, setLogQuery] = useState('')
  const load = useCallback(() => {
    insideNow().then(setInside).catch(() => setInside((v) => v ?? []))
    todayLogs().then(setLogs).catch(() => setLogs((v) => v ?? []))
  }, [])
  useEffect(() => {
    load()
    const off = onChange(load)
    const t = setInterval(load, 60_000) // keeps "Parked" times fresh
    return () => { off(); clearInterval(t) }
  }, [load])

  if (screen === 'mode')
    return <ModePicker email={email} initial={prefs.mode} onBack={() => setScreen('settings')} onPick={(mode) => { setPrefs({ mode }); setScreen('settings') }} />
  if (screen === 'settings')
    return <Settings email={email} prefs={prefs} setPrefs={setPrefs} logs={logs ?? []} onBack={() => setScreen(null)} onMode={() => setScreen('mode')} onOut={onOut} />

  return (
    <div className="flex min-h-full flex-col">
      <header className="flex items-center justify-between gap-3 px-5 pb-4 pt-5">
        <Brand subtitle={`${MODES[prefs.mode]?.short ?? 'Scanner'} · v${APP_VERSION}`} />
        <button onClick={() => setScreen('settings')} aria-label="Settings"
          className="grid h-12 w-12 place-items-center rounded-2xl border border-line bg-panel text-slate-200"><Sliders /></button>
      </header>

      <main className="flex-1 px-5 pb-28">
        {tab === 'scan' && <Scanner prefs={prefs} onDone={load} onViewLogs={(q) => { setLogQuery(q); setTab('logs') }} />}
        {tab === 'inside' && <Inside list={inside} />}
        {tab === 'logs' && <Logs logs={logs} query={logQuery} setQuery={setLogQuery} />}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-3 border-t border-line bg-bg/95 px-3 pb-3 pt-2 backdrop-blur">
        {[
          ['scan', 'Scan', ScanIcon, 0],
          ['inside', 'Inside now', CarIcon, inside?.length ?? 0],
          ['logs', 'Logs', ListIcon, 0],
        ].map(([id, label, Icon, badge]) => {
          const on = tab === id
          return (
            <button key={id} onClick={() => setTab(id)} className="flex flex-col items-center gap-1 py-1" aria-current={on ? 'page' : undefined}>
              <span className={`relative grid h-9 w-[72px] place-items-center rounded-full transition ${on ? 'bg-[#0f2a30] text-brand-400' : 'text-slate-400'}`}>
                <Icon />
                {badge > 0 && <span className="absolute -right-1 -top-1.5 grid h-6 min-w-6 place-items-center rounded-full bg-brand-400 px-1.5 text-[13px] font-bold text-[#06222a]">{badge}</span>}
              </span>
              <span className={`text-[14px] font-medium ${on ? 'text-brand-400' : 'text-slate-400'}`}>{label}</span>
            </button>
          )
        })}
      </nav>
    </div>
  )
}

/* ---------------- 3 · scan / 4 · results ---------------- */
function Scanner({ prefs, onDone, onViewLogs }) {
  const [cam, setCam] = useState('idle') // idle | starting | on | error
  const [camErr, setCamErr] = useState('')
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [manual, setManual] = useState('')
  const qr = useRef(null)
  const box = useRef(null)
  const last = useRef({ text: '', at: 0 })
  const working = useRef(false)
  const wantCamera = useRef(false) // "Scan next vehicle" reopens the camera if it was in use
  const prefsRef = useRef(prefs)
  prefsRef.current = prefs

  const stop = useCallback(async () => {
    const s = qr.current
    qr.current = null
    if (s) { try { await s.stop() } catch { /* not running */ } try { s.clear() } catch { /* ignore */ } }
    setCam('idle')
  }, [])

  const handle = useCallback(async (text, units = null) => {
    const now = Date.now()
    // the camera reads the same code many times a second: ignore repeats for 4 s
    if (working.current || (units === null && text === last.current.text && now - last.current.at < 4000)) return
    last.current = { text, at: now }
    working.current = true
    setBusy(true)
    try {
      const r = await scan(text, units, prefsRef.current.mode)
      if (r.action === 'units_required') {
        setResult({ ok: true, ...r, text, units: String(simulateUnits(r.booking)), at: new Date().toISOString() })
        feedback(prefsRef.current, 'ok')
      } else {
        setResult({ ok: true, ...r, at: new Date().toISOString() })
        feedback(prefsRef.current, r.action === 'exit_ready' ? 'deny' : 'ok')
        onDone?.()
      }
    } catch (e) {
      setResult({ ok: false, message: e.message, at: new Date().toISOString() })
      feedback(prefsRef.current, 'deny')
      onDone?.()
    } finally {
      working.current = false
      setBusy(false)
      stop() // the result takes the camera's place
    }
  }, [onDone, stop])

  async function start() {
    setCamErr('')
    setResult(null)
    setCam('starting')
    wantCamera.current = true
    try {
      const s = new Html5Qrcode('reader', { verbose: false, formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE] })
      qr.current = s
      await s.start(
        { facingMode: 'environment' },
        { fps: 12, qrbox: (w, h) => { const m = Math.floor(Math.min(w, h) * 0.72); return { width: m, height: m } } },
        (text) => handle(text),
        () => {},
      )
      setCam('on')
    } catch (e) {
      qr.current = null
      setCam('error')
      setCamErr(/permission|notallowed/i.test(String(e))
        ? 'Camera permission is off. Allow it in Settings → Apps → ParkFlow Gate → Permissions.'
        : `Camera could not start: ${e?.message || e}`)
    }
  }

  // auto flashlight: when the picture is dark, switch the torch on (if the phone has one)
  useEffect(() => {
    if (cam !== 'on' || !prefs.torch) return
    let lit = false
    const t = setInterval(() => {
      const s = qr.current
      if (!s || lit) return
      const light = frameBrightness(box.current)
      if (light === null || light > 55) return
      try {
        const torch = s.getRunningTrackCameraCapabilities?.().torchFeature?.()
        if (torch?.isSupported()) { torch.apply(true); lit = true }
      } catch { /* no torch on this phone */ }
    }, 1500)
    return () => clearInterval(t)
  }, [cam, prefs.torch])

  useEffect(() => () => { stop() }, [stop])

  // "Scan next vehicle": bring the camera box back, then reopen the camera once it is on screen
  const [restart, setRestart] = useState(false)
  const next = () => { setResult(null); setManual(''); last.current = { text: '', at: 0 }; if (wantCamera.current) setRestart(true) }
  useEffect(() => {
    if (restart && !result) { setRestart(false); start() }
  }, [restart, result]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-5">
      {result ? (
        <>
          {result.ok && result.action === 'units_required'
            ? <UnitsPrompt key={result.booking.id} r={result} busy={busy} onConfirm={(u) => handle(result.text, u)} />
            : <ResultCard r={result} />}
          {!(result.ok && result.action === 'units_required') && (
            <div className="space-y-3">
              <button className="btn-primary w-full" onClick={next}>Scan next vehicle</button>
              <button className="btn-outline w-full" onClick={() => onViewLogs(result.ok ? result.booking.plate : '')}>View in logs</button>
            </div>
          )}
        </>
      ) : (
        <>
          <section className="panel overflow-hidden">
            <div ref={box} className="relative aspect-[4/3.6] bg-panel">
              <div id="reader" className="absolute inset-0" />
              <Brackets />
              {cam !== 'on' && (
                <div className="absolute inset-0 grid place-items-center px-8 text-center">
                  <div>
                    {cam === 'starting' ? <Spinner /> : (
                      <>
                        <p className="font-display text-[26px] font-bold text-white">Ready to scan</p>
                        <p className="mx-auto mt-2 max-w-[17rem] text-[16px] leading-snug text-mute">
                          {prefs.mode === 'exit' ? 'Point the camera at the amber exit pass.' : prefs.mode === 'entry' ? 'Point the camera at the booking QR.' : 'Point the camera at the booking QR or exit pass.'}
                        </p>
                        <button className="btn-primary mt-6 !rounded-full px-12" onClick={start}>Start scanning</button>
                        {camErr && <p className="mx-auto mt-4 max-w-xs text-sm text-rose-300">{camErr}</p>}
                      </>
                    )}
                  </div>
                </div>
              )}
              {busy && <div className="absolute inset-x-0 top-0 h-1 animate-pulse bg-brand-400" />}
            </div>
            <div className="flex items-center justify-between border-t border-line px-6 py-4 text-[16px] text-mute">
              <span className="flex items-center gap-3">
                <span className={`h-3 w-3 rounded-full ${cam === 'on' ? 'animate-pulse bg-go' : 'bg-slate-500'}`} />
                {cam === 'on' ? 'Scanning…' : 'Camera off'}
              </span>
              {cam === 'on' && <button className="rounded-xl border border-line px-4 py-1.5 text-[15px] text-slate-200" onClick={() => { wantCamera.current = false; stop() }}>Stop</button>}
            </div>
          </section>

          <form onSubmit={(e) => { e.preventDefault(); if (manual.trim()) { last.current = { text: '', at: 0 }; handle(manual) } }}>
            <p className="mb-2.5 text-[15px] font-medium text-slate-200">No QR? Enter a code manually</p>
            <div className="flex gap-3">
              <input className="field font-mono uppercase" placeholder="PF… CODE" value={manual}
                onChange={(e) => setManual(e.target.value.toUpperCase())} autoCapitalize="characters" />
              <button className="shrink-0 rounded-2xl border border-line bg-panel-2 px-6 text-[17px] font-semibold text-white disabled:opacity-50" disabled={!manual.trim() || busy}>
                {busy ? <Spinner small /> : 'Check'}
              </button>
            </div>
            <p className="mt-2 text-[13px] text-slate-500">Type the booking ID and the code under the QR, e.g. PF8K2M4Q ABCD-1234</p>
          </form>
        </>
      )}
    </div>
  )
}

/** The cyan corner brackets around the scan area. */
function Brackets() {
  const c = 'absolute h-12 w-12 border-brand-400'
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-[30px]">
      <span className={`${c} left-0 top-0 rounded-tl-xl border-l-[5px] border-t-[5px]`} />
      <span className={`${c} right-0 top-0 rounded-tr-xl border-r-[5px] border-t-[5px]`} />
      <span className={`${c} bottom-0 left-0 rounded-bl-xl border-b-[5px] border-l-[5px]`} />
      <span className={`${c} bottom-0 right-0 rounded-br-xl border-b-[5px] border-r-[5px]`} />
    </div>
  )
}

function Row({ k, v, mono, tone }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="text-[16px] text-mute">{k}</span>
      <span className={`text-right text-[18px] font-semibold ${mono ? 'font-mono tracking-wider' : ''} ${tone ?? 'text-white'}`}>{v}</span>
    </div>
  )
}

function ResultCard({ r }) {
  if (!r.ok) {
    return (
      <section className="rounded-[28px] border border-warn/40 bg-[#1d1609] p-6">
        <Head icon={<Cross />} iconBg="bg-warn" title="Not allowed" titleTone="text-warn" sub={`Do not open the gate · scanned ${time(r.at)}`} />
        <p className="mt-5 text-[17px] leading-snug text-amber-50/90">{r.message}</p>
      </section>
    )
  }
  const b = r.booking
  if (r.action === 'exited') {
    const extra = b.overstay + b.ev_charge
    return (
      <section className="rounded-[28px] border border-brand-400/30 bg-[#0b1a1f] p-6">
        <Head icon={<ArrowLeft />} iconBg="bg-brand-400" title="Exit complete" titleTone="text-brand-300"
          sub={b.collect > 0 ? `Collect payment · scanned ${time(r.at)}` : `Open the gate · scanned ${time(r.at)}`} />
        <Slot label="Leaving slot" bay={b.bay} />
        <div className="space-y-3.5 border-t border-brand-400/20 pt-5">
          <Row k="Driver" v={b.full_name.toUpperCase()} />
          <Row k="Vehicle" v={b.plate} mono />
          <Row k="Parked" v={b.entered_at ? `${time(b.entered_at)} – ${time(b.exited_at)}` : time(b.exited_at)} />
          {b.overstay > 0 && <Row k={`Overstay (${b.overstay_hours} h)`} v={inr(b.overstay)} />}
          {b.units_used != null && <Row k={`Charging (${b.units_used} units)`} v={inr(b.ev_charge)} />}
          {b.wallet > 0 && <Row k="Paid from wallet" v={inr(b.wallet)} tone="text-go" />}
          {extra === 0 && <Row k="Extra charges" v="None" />}
        </div>
        <p className={`mt-5 rounded-2xl px-4 py-3.5 text-center text-[18px] font-bold ${b.collect > 0 ? 'bg-rose-500/20 text-rose-100' : 'bg-go/15 text-go'}`}>
          {b.collect > 0 ? `Collect ${inr(b.collect)} before opening` : 'Nothing to collect'}
        </p>
      </section>
    )
  }
  const entered = r.action === 'entered'
  return (
    <section className={`rounded-[28px] border p-6 ${entered ? 'border-go/30 bg-[#0d1a14]' : 'border-brand-400/30 bg-[#0b1a1f]'}`}>
      <Head icon={entered ? <Check /> : <CarIcon />} iconBg={entered ? 'bg-go' : 'bg-brand-400'}
        title={entered ? 'Entry allowed' : 'Already inside'} titleTone={entered ? 'text-go' : 'text-brand-300'}
        sub={entered ? `Open the gate · scanned ${time(r.at)}` : 'To let it out, scan the amber EXIT pass'} />
      <Slot label={entered ? 'Go to slot' : 'Parked in slot'} bay={b.bay} />
      <div className={`space-y-3.5 border-t pt-5 ${entered ? 'border-go/20' : 'border-brand-400/20'}`}>
        <Row k="Driver" v={b.full_name.toUpperCase()} />
        <Row k="Vehicle" v={b.plate} mono />
        {!entered && b.entered_at && <Row k="Entered" v={time(b.entered_at)} />}
        <Row k="Booked until" v={time(b.exit_time)} />
        {b.slot_type === 'ev' && <Row k="Bay" v="⚡ EV charging" />}
        {b.slot_type === 'accessible' && <Row k="Bay" v="♿ Accessible" />}
      </div>
    </section>
  )
}

function Head({ icon, iconBg, title, titleTone, sub }) {
  return (
    <div className="flex items-center gap-4">
      <span className={`grid h-14 w-14 shrink-0 place-items-center rounded-full text-[#08140e] ${iconBg}`}>{icon}</span>
      <div className="min-w-0">
        <p className={`font-display text-[26px] font-bold leading-tight ${titleTone}`}>{title}</p>
        <p className="text-[15px] text-mute">{sub}</p>
      </div>
    </div>
  )
}
function Slot({ label, bay }) {
  return (
    <div className="my-5">
      <p className="text-[14px] font-semibold uppercase tracking-[0.18em] text-mute">{label}</p>
      <p className="mt-1 font-display text-[84px] font-bold leading-none tracking-tight text-white">{bay}</p>
    </div>
  )
}

/** EV car at the exit: confirm the charger reading, then check out. */
function UnitsPrompt({ r, busy, onConfirm }) {
  const b = r.booking
  const [units, setUnits] = useState(r.units)
  const n = Number(units)
  const ok = units !== '' && n >= 0 && n <= 500
  return (
    <section className="rounded-[28px] border border-warn/40 bg-[#1d1609] p-6">
      <Head icon={<Bolt />} iconBg="bg-warn" title="Charger reading" titleTone="text-warn"
        sub={`${b.charging === 'fast' ? 'DC fast' : 'AC'} · ${inr(b.charge_rate)} per unit`} />
      <Slot label="Leaving slot" bay={b.bay} />
      <form className="space-y-4 border-t border-warn/20 pt-5" onSubmit={(e) => { e.preventDefault(); if (ok) onConfirm(n) }}>
        <Row k="Vehicle" v={b.plate} mono />
        <label className="block">
          <span className="mb-2 block text-[15px] font-medium text-slate-200">Units (kWh) shown on the charger</span>
          <input className="field font-mono text-[22px]" inputMode="decimal" value={units} onChange={(e) => setUnits(e.target.value.replace(/[^\d.]/g, ''))} />
        </label>
        <Row k="Charging cost" v={ok ? inr(Math.round(n * b.charge_rate * 100) / 100) : '—'} />
        <button className="btn-primary w-full" disabled={!ok || busy}>{busy ? <Spinner small /> : 'Confirm exit'}</button>
      </form>
    </section>
  )
}

/* ---------------- 5 · inside now ---------------- */
function Inside({ list }) {
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 30_000); return () => clearInterval(t) }, [])
  if (!list) return <Center><Spinner /></Center>
  return (
    <div>
      <div className="mb-5 flex items-baseline justify-between">
        <h1 className="font-display text-[32px] font-bold text-white">Inside now</h1>
        <span className="text-[16px] text-mute">{list.length} vehicle{list.length === 1 ? '' : 's'}</span>
      </div>
      {!list.length ? (
        <p className="panel px-6 py-12 text-center text-[16px] text-mute">No vehicles inside right now.</p>
      ) : (
        <div className="space-y-3">
          {list.map((b) => {
            const late = new Date(b.end_time) < Date.now()
            return (
              <article key={b.booking_code} className="panel p-5">
                <div className="flex items-center gap-4">
                  <span className="grid h-[72px] min-w-[84px] shrink-0 place-items-center rounded-2xl bg-[#0a2a30] px-3 font-display text-[30px] font-bold text-brand-400">
                    {b.slot_label || `#${b.slot_number}`}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[18px] font-semibold text-white">{b.full_name.toUpperCase()}</p>
                    <span className="mt-1.5 inline-block rounded-lg border border-line bg-panel-2 px-3 py-1 font-mono text-[15px] font-bold tracking-widest text-white">{b.plate}</span>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-3 border-t border-line pt-4">
                  <Stat k="In" v={time(b.actual_entry_at)} tone="text-go" />
                  <Stat k="Exit by" v={time(b.end_time)} tone={late ? 'text-rose-300' : 'text-white'} />
                  <Stat k="Parked" v={span(Date.now() - new Date(b.actual_entry_at))} />
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
function Stat({ k, v, tone = 'text-white' }) {
  return (
    <div>
      <p className="text-[14px] text-mute">{k}</p>
      <p className={`mt-0.5 text-[17px] font-semibold ${tone}`}>{v}</p>
    </div>
  )
}

/* ---------------- 6 · logs ---------------- */
const LOG_STYLE = {
  entry: { label: 'Entry', tone: 'text-go', tile: 'bg-[#10291c] text-go', Icon: ArrowRight },
  exit: { label: 'Exit', tone: 'text-brand-400', tile: 'bg-[#0a2a30] text-brand-400', Icon: ArrowLeft },
  denied: { label: 'Denied', tone: 'text-warn', tile: 'bg-[#2c210b] text-warn', Icon: Cross },
}
function Logs({ logs, query, setQuery }) {
  const [filter, setFilter] = useState('all')
  const counts = useMemo(() => {
    const c = { all: 0, entry: 0, exit: 0, denied: 0 }
    for (const l of logs ?? []) { c.all++; c[l.kind]++ }
    return c
  }, [logs])
  const rows = useMemo(() => {
    const q = query.trim().toUpperCase()
    return (logs ?? [])
      .filter((l) => filter === 'all' || l.kind === filter)
      .filter((l) => !q || [l.plate, l.full_name, l.slot_label, l.booking_code].some((x) => (x || '').toUpperCase().includes(q)))
  }, [logs, filter, query])
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')

  return (
    <div>
      <div className="mb-5 flex items-baseline justify-between">
        <h1 className="font-display text-[32px] font-bold text-white">Logs</h1>
        <span className="text-[16px] text-mute">Today · {today}</span>
      </div>
      <label className="flex items-center gap-3 rounded-2xl border border-line bg-panel px-5 py-4">
        <SearchIcon />
        <input className="w-full bg-transparent text-[17px] text-white placeholder:text-slate-500 outline-none" placeholder="Search plate, name or slot" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <div className="-mx-5 mt-4 flex gap-2 overflow-x-auto px-5 pb-1">
        {[['all', 'All'], ['entry', 'Entry'], ['exit', 'Exit'], ['denied', 'Denied']].map(([id, label]) => (
          <button key={id} onClick={() => setFilter(id)} className={`chip ${filter === id ? '!border-brand-400 bg-brand-400 !text-[#06222a]' : ''}`}>{label} · {counts[id]}</button>
        ))}
      </div>

      <div className="panel mt-4 overflow-hidden">
        {logs === null ? (
          <div className="grid h-40 place-items-center"><Spinner /></div>
        ) : !rows.length ? (
          <p className="px-6 py-12 text-center text-[16px] text-mute">{logs.length ? 'Nothing matches.' : 'No scans yet today.'}</p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((l) => {
              const s = LOG_STYLE[l.kind]
              const sub = l.kind === 'denied'
                ? [l.note, l.full_name ? `${l.full_name.toUpperCase()}` : null].filter(Boolean).join(' · ')
                : [l.full_name?.toUpperCase(), l.slot_label && `Slot ${l.slot_label}`, l.note].filter(Boolean).join(' · ')
              return (
                <li key={l.id} className="flex items-center gap-4 px-5 py-4">
                  <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${s.tile}`}><s.Icon /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-mono text-[17px] font-bold tracking-wider text-white">{l.plate || l.booking_code || 'Unknown pass'}</p>
                    <p className="truncate text-[15px] text-mute">{sub}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[16px] font-semibold text-white">{time(l.at)}</p>
                    <p className={`text-[15px] font-semibold ${s.tone}`}>{s.label}</p>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}

/* ---------------- 7 · settings ---------------- */
function Settings({ email, prefs, setPrefs, logs, onBack, onMode, onOut }) {
  const [msg, setMsg] = useState('')
  async function exportLogs() {
    setMsg('')
    if (!logs.length) return setMsg('No scans yet today.')
    const d = new Date()
    const name = `parkflow-gate-logs-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.csv`
    try { await exportCsv(name, logsToCsv([...logs].reverse())); setMsg(`Exported ${logs.length} scans.`) } catch (e) {
      if (!/cancel/i.test(String(e?.message))) setMsg(`Could not export: ${e?.message || e}`)
    }
  }
  const name = email.split('@')[0]
  return (
    <div className="min-h-full px-5 pb-10 pt-5">
      <header className="flex items-center gap-3">
        <button onClick={onBack} className="-ml-2 grid h-11 w-11 place-items-center rounded-full text-slate-200" aria-label="Back"><Chevron dir="left" /></button>
        <h1 className="font-display text-[30px] font-bold text-white">Settings</h1>
      </header>

      <section className="panel mt-6 flex items-center gap-4 p-5">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-[#0a2a30] font-display text-[24px] font-bold text-brand-400">{name[0]?.toUpperCase()}</span>
        <div className="min-w-0">
          <p className="text-[19px] font-semibold capitalize text-white">{name}</p>
          <p className="truncate text-[15px] text-mute">{email}</p>
        </div>
      </section>

      <Group title="Gate">
        <button onClick={onMode} className="flex w-full items-center justify-between gap-3 px-5 py-5 text-left">
          <span className="text-[17px] font-medium text-white">Gate mode</span>
          <span className="flex items-center gap-2 text-[17px] font-semibold text-brand-400">{MODES[prefs.mode]?.label}<Chevron /></span>
        </button>
      </Group>

      <Group title="Scanning">
        <Toggle title="Beep on scan" sub="Sound when a code is read" on={prefs.beep} set={(v) => setPrefs({ beep: v })} />
        <Toggle title="Vibrate on scan" sub="Short buzz on success or denial" on={prefs.vibrate} set={(v) => setPrefs({ vibrate: v })} />
        <Toggle title="Auto flashlight" sub="Turn on in low light" on={prefs.torch} set={(v) => setPrefs({ torch: v })} />
        <Toggle title="Keep screen awake" sub="Stops the screen dimming at the gate" on={prefs.awake} set={(v) => setPrefs({ awake: v })} />
      </Group>

      <Group title="Logs">
        <button onClick={exportLogs} className="flex w-full items-center justify-between gap-3 px-5 py-5 text-left">
          <span className="text-[17px] font-medium text-white">Export today&apos;s logs</span>
          <Chevron />
        </button>
      </Group>
      {msg && <p className="mt-2 px-1 text-[14px] text-mute">{msg}</p>}

      <button onClick={onOut} className="btn mt-8 w-full border border-rose-400/40 bg-[#1c1012] text-rose-300">Log out</button>
      <p className="mt-5 text-center text-[13px] text-slate-500">ParkFlow Gate · v{APP_VERSION}</p>
    </div>
  )
}
function Group({ title, children }) {
  return (
    <section className="mt-7">
      <h2 className="mb-3 px-1 text-[14px] font-semibold uppercase tracking-[0.16em] text-mute">{title}</h2>
      <div className="panel divide-y divide-line overflow-hidden">{children}</div>
    </section>
  )
}
function Toggle({ title, sub, on, set }) {
  return (
    <button role="switch" aria-checked={on} onClick={() => set(!on)} className="flex w-full items-center justify-between gap-4 px-5 py-5 text-left">
      <span className="min-w-0">
        <span className="block text-[17px] font-medium text-white">{title}</span>
        <span className="block text-[15px] text-mute">{sub}</span>
      </span>
      <span className={`relative h-9 w-[62px] shrink-0 rounded-full transition ${on ? 'bg-brand-400' : 'bg-panel-2 border border-line'}`}>
        <span className={`absolute top-1/2 h-7 w-7 -translate-y-1/2 rounded-full transition-all ${on ? 'left-[30px] bg-[#06222a]' : 'left-1 bg-slate-300'}`} />
      </span>
    </button>
  )
}

/* ---------------- bits ---------------- */
function Brand({ big, subtitle }) {
  return (
    <div className="flex min-w-0 items-center gap-4">
      <span className={`grid shrink-0 place-items-center rounded-2xl bg-brand-400 font-display font-bold text-[#06222a] ${big ? 'h-[72px] w-[72px] text-[36px]' : 'h-14 w-14 text-[28px]'}`}>P</span>
      <span className="min-w-0">
        <span className={`block font-display font-bold leading-tight text-white ${big ? 'text-[34px]' : 'text-[22px]'}`}>ParkFlow Gate</span>
        <span className={`block truncate text-mute ${big ? 'text-[17px]' : 'text-[15px]'}`}>{subtitle}</span>
      </span>
    </div>
  )
}
function Center({ children }) {
  return <div className="grid min-h-[50vh] place-items-center p-8 text-center">{children}</div>
}
function Spinner({ small }) {
  return <span className={`inline-block animate-spin rounded-full border-2 border-current border-t-transparent ${small ? 'h-5 w-5' : 'h-8 w-8 text-brand-400'}`} />
}

/* icons (stroke icons drawn to match the design) */
const svg = (d, cls = 'h-6 w-6', sw = 2.2) => (
  <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
)
function ArrowRight() { return svg(<path d="M5 12h14M13 6l6 6-6 6" />) }
function ArrowLeft() { return svg(<path d="M19 12H5M11 6l-6 6 6 6" />) }
function Swap() { return svg(<path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4" />) }
function Check({ className = 'h-7 w-7' }) { return svg(<path d="M5 12.5l4.5 4.5L19 7.5" />, className, 3) }
function Cross() { return svg(<path d="M6 6l12 12M18 6L6 18" />, 'h-6 w-6', 2.6) }
function Bolt() { return <svg viewBox="0 0 24 24" className="h-7 w-7" fill="currentColor" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" /></svg> }
function Chevron({ dir = 'right' }) { return svg(<path d={dir === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />, dir === 'left' ? 'h-7 w-7' : 'h-5 w-5', 2.4) }
function Sliders() { return svg(<><path d="M4 8h16M4 16h16" /><circle cx="15" cy="8" r="2.2" fill="#11151a" /><circle cx="9" cy="16" r="2.2" fill="#11151a" /></>, 'h-6 w-6', 2) }
function ScanIcon() { return svg(<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M4 12h16" />) }
function CarIcon() { return svg(<><path d="M5 17v-5l2-5h10l2 5v5" /><path d="M3 12h18M5 17h14v2H5z" /><circle cx="8" cy="14.5" r=".6" fill="currentColor" /><circle cx="16" cy="14.5" r=".6" fill="currentColor" /></>) }
function ListIcon() { return svg(<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />) }
function SearchIcon() { return svg(<><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></>, 'h-6 w-6 text-mute') }
