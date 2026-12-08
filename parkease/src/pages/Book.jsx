import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import Page, { Alert, Spinner } from '../components/Page'
import { levelStats } from '../components/ParkingFloor'
import { BoltIcon, WheelchairIcon } from '../components/BayIcons'
import EntryTimePicker from '../components/EntryTimePicker'
import { LEVEL_NAMES, levelIndex, levelSlots, slotLabel, slotType } from '../lib/slots'
import { createBooking, getCustomer, getOccupiedSlots, HOLD_MINUTES, subscribe } from '../lib/api'
import { useSettings } from '../hooks/useSettings'
import { addHours, formatDateTime, formatINR, formatTime, toLocalInput } from '../lib/format'
import { normalizePlate, validateBooking } from '../lib/validation'
import { CHARGING, chargingRate, DEFAULT_CHARGING, quote } from '../lib/pricing'

export const LAST_BOOKING_KEY = 'parkease_last_booking'

function defaultEntry() {
  const d = new Date(Date.now() + 30 * 60_000)
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0)
  return toLocalInput(d)
}

const ease = [0.22, 1, 0.36, 1]
const poster = { fontFamily: 'var(--font-poster)' }
const DURATIONS = [1, 2, 3, 4]

/** Booking in two steps: 1 · vehicle & time (with a live estimate), 2 · pick a bay (with a live ticket). Step 3 is the payment page. */
export default function Book() {
  const settings = useSettings()
  const navigate = useNavigate()
  const me = getCustomer()
  const [step, setStep] = useState(1)
  const [form, setForm] = useState({
    // prefilled from the logged-in account
    full_name: me?.full_name ?? '', phone: me?.phone ?? '', plate: me?.plate ?? '',
    entry_time: defaultEntry(), duration_hours: 2, slot: null, charging: DEFAULT_CHARGING,
  })
  const [errors, setErrors] = useState({})
  const [tried, setTried] = useState(false)
  const [occupied, setOccupied] = useState(new Set())
  const [loadingSlots, setLoadingSlots] = useState(false)
  const [busy, setBusy] = useState(false)
  const [serverError, setServerError] = useState('')

  // everything except the bay, so step 1 can be checked on its own
  const detailErrors = useMemo(() => {
    const e = validateBooking({ ...form, slot: 1 })
    delete e.slot
    return e
  }, [form])
  const timeValid = !detailErrors.entry_time && !detailErrors.duration_hours
  useEffect(() => { if (tried) setErrors(detailErrors) }, [detailErrors, tried])

  // occupied bays for the chosen time window, refreshed in realtime
  useEffect(() => {
    if (!timeValid) return
    let alive = true
    const load = async () => {
      setLoadingSlots(true)
      const list = await getOccupiedSlots(new Date(form.entry_time).toISOString(), form.duration_hours)
      if (!alive) return
      const taken = new Set(list)
      setOccupied(taken)
      setLoadingSlots(false)
      setForm((f) => (f.slot && taken.has(f.slot) ? { ...f, slot: null } : f))
    }
    load()
    const off = subscribe(load)
    return () => { alive = false; off() }
  }, [form.entry_time, form.duration_hours, timeValid])

  const stats = useMemo(
    () => (settings ? Array.from({ length: settings.levels }, (_, i) => levelStats(i, settings, occupied)) : []),
    [settings, occupied],
  )
  const exit = timeValid ? addHours(form.entry_time, Number(form.duration_hours)) : null
  const selType = form.slot && settings ? slotType(form.slot, settings) : null
  const price = quote(form.duration_hours, settings, selType, form.charging)

  function next() {
    setTried(true)
    setErrors(detailErrors)
    if (Object.keys(detailErrors).length) return
    setForm((f) => ({ ...f, plate: normalizePlate(f.plate), full_name: f.full_name.trim() }))
    setStep(2)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function pay() {
    setServerError('')
    const v = validateBooking(form)
    if (Object.keys(v).length) {
      setErrors(v)
      if (Object.keys(v).some((k) => k !== 'slot')) setStep(1)
      return
    }
    setBusy(true)
    try {
      const b = await createBooking({ ...form, entry_time: new Date(form.entry_time).toISOString() })
      sessionStorage.setItem(LAST_BOOKING_KEY, JSON.stringify({ id: b.id, phone: b.phone }))
      navigate(`/pay/${b.id}`, { state: { phone: b.phone } })
    } catch (err) {
      setServerError(err.message)
      if (err.fields) setErrors(err.fields)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page className="max-w-6xl !py-6">
      <Stepper step={step} />
      <p className="mb-6 mt-3 text-center text-sm text-slate-400">
        {step === 1 ? 'Tell us who and when. The map comes next.' : 'Tap a free bay on the map.'}
      </p>

      <AnimatePresence mode="wait">
        {step === 1 ? (
          <motion.div key="s1" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.35, ease }}
            className="mx-auto grid max-w-[52rem] items-start gap-6 md:grid-cols-[minmax(0,1fr)_18.75rem]">
            <Details form={form} setForm={setForm} errors={errors} onNext={next} />
            <aside className="space-y-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">Live estimate</p>
              <div className="rounded-2xl border border-white/10 bg-ink-900/80 p-5">
                <Line k="Entry" v={timeValid ? formatDateTime(form.entry_time) : '—'} />
                <Line k="Exit" v={exit ? formatDateTime(exit) : '—'} />
                <div className="my-3 border-t border-dashed border-white/15" />
                <div className="flex items-end justify-between">
                  <span className="text-sm text-slate-400">{form.duration_hours} hr × {settings ? formatINR(settings.hourly_rate) : '…'}</span>
                  <span className="font-display text-4xl font-bold text-brand-300">{settings ? formatINR(price.parking) : '…'}</span>
                </div>
              </div>
              <div className="rounded-2xl border border-white/10 bg-ink-900/80 p-5 text-sm">
                <p className="font-semibold text-white">Free bays {timeValid ? 'for this time' : 'now'}</p>
                <p className="mt-1 text-slate-400">
                  {settings && timeValid ? stats.map((s, i) => `Level ${LEVEL_NAMES[i]} ${s.free}`).join(' · ') : '—'}
                </p>
                {settings && <p className="mt-3 flex items-center gap-1.5 text-emerald-400"><BoltIcon className="h-3.5 w-3.5" /> EV from {formatINR(Math.min(settings.ac_rate_per_unit, settings.dc_rate_per_unit))}/unit</p>}
              </div>
            </aside>
          </motion.div>
        ) : (
          <motion.div key="s2" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.35, ease }}>
            {/* summary of step 1 */}
            <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-ink-900/70 px-4 py-3">
              <Pill>{form.full_name}</Pill>
              <Pill mono>{form.plate}</Pill>
              <Pill>{timeValid ? `${windowText(form.entry_time, exit)} · ${form.duration_hours} hr${form.duration_hours > 1 ? 's' : ''}` : '—'}</Pill>
              <button type="button" onClick={() => setStep(1)} className="ml-auto text-sm font-semibold text-brand-300 hover:text-brand-200">Edit details</button>
            </div>

            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20.5rem]">
              {settings ? (
                <BayMap settings={settings} stats={stats} occupied={occupied} loading={loadingSlots}
                  selected={form.slot} onSelect={(n) => setForm((f) => ({ ...f, slot: n }))} />
              ) : <div className="glass grid h-80 place-items-center"><Spinner className="h-6 w-6" /></div>}

              <aside className="lg:sticky lg:top-20">
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">Your ticket</p>
                <AnimatePresence mode="wait">
                  {form.slot && settings ? (
                    <Ticket key={form.slot} form={form} settings={settings} type={selType} exit={exit} price={price} />
                  ) : (
                    <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                      className="mx-auto flex aspect-[4/6] max-w-[14.5rem] flex-col items-center justify-center rounded-[26px] border-2 border-dashed border-white/15 text-center">
                      <p className="text-7xl leading-[0.85] text-slate-700" style={poster}>A-<br />--</p>
                      <p className="mt-8 max-w-[11rem] text-sm text-slate-500">Pick a bay on the map to see your ticket</p>
                    </motion.div>
                  )}
                </AnimatePresence>

                {selType === 'ev' && settings && (
                  <div className="mt-4" role="radiogroup" aria-label="Charging option">
                    <p className="mb-1.5 flex items-center gap-1.5 text-xs text-slate-400"><BoltIcon className="h-3.5 w-3.5 text-emerald-400" /> Charging at this bay</p>
                    <div className="grid grid-cols-3 gap-2">
                      {Object.entries(CHARGING).map(([k, c]) => {
                        const on = form.charging === k
                        return (
                          <button key={k} type="button" role="radio" aria-checked={on} onClick={() => setForm((f) => ({ ...f, charging: k }))}
                            className={`rounded-xl border px-2.5 py-2 text-left text-xs leading-tight transition ${on ? 'border-emerald-400 bg-emerald-400/10 text-white' : 'border-white/10 text-slate-300 hover:border-white/25'}`}>
                            <span className="block font-semibold">{c.short}</span>
                            <span className={on ? 'text-emerald-300' : 'text-slate-500'}>{k === 'none' ? 'no charging' : `${formatINR(chargingRate(settings, k))}/unit`}</span>
                          </button>
                        )
                      })}
                    </div>
                    {price.charging !== 'none' && <p className="mt-1.5 text-[11px] text-slate-500">Units used are billed from your Park Wallet when you leave.</p>}
                  </div>
                )}

                {form.slot && (
                  <div className="mt-4 flex items-center justify-between rounded-2xl border border-white/10 bg-ink-900/80 px-4 py-3 text-sm">
                    <span className="text-slate-300">We hold this bay while you pay</span>
                    <span className="font-mono text-lg font-semibold text-brand-300">{String(HOLD_MINUTES).padStart(2, '0')}:00</span>
                  </div>
                )}
                {serverError && <div className="mt-4"><Alert>{serverError}</Alert></div>}
                <button type="button" onClick={pay} disabled={!form.slot || busy}
                  className="btn-primary mt-4 w-full py-3 text-base disabled:!bg-white/[0.06] disabled:!text-slate-500 disabled:!shadow-none">
                  {busy ? <><Spinner /> Holding your bay…</> : 'Continue to payment'}
                </button>
              </aside>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Page>
  )
}

const windowText = (from, to) => {
  const a = new Date(from)
  const day = a.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
  return `${day}, ${formatTime(a).replace(/ (am|pm)$/i, '')} to ${formatTime(to)}`
}

/* ---------------- stepper: 1 Vehicle & time — 2 Pick a bay — 3 Pay ---------------- */
function Stepper({ step }) {
  const steps = ['Vehicle & time', 'Pick a bay', 'Pay']
  return (
    <ol className="flex items-center justify-center gap-3 text-sm" aria-label="Booking steps">
      {steps.map((s, i) => {
        const n = i + 1
        const done = n < step
        const current = n === step
        return (
          <li key={s} className="flex items-center gap-3">
            <span className={`grid h-7 w-7 place-items-center rounded-full text-xs font-bold
              ${current ? 'bg-brand-400 text-ink-950' : done ? 'border-2 border-brand-400 text-brand-300' : 'border border-white/15 bg-white/[0.04] text-slate-400'}`}>
              {done ? <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg> : n}
            </span>
            <span className={current ? 'font-semibold text-white' : done ? 'text-slate-200' : 'text-slate-400'}>{s}</span>
            {n < steps.length && <span className={`hidden h-0.5 w-14 rounded sm:block ${n < step || current ? 'bg-brand-400' : 'bg-white/10'}`} />}
          </li>
        )
      })}
    </ol>
  )
}

/* ---------------- step 1 ---------------- */
function Details({ form, setForm, errors, onNext }) {
  const [custom, setCustom] = useState(!DURATIONS.includes(Number(form.duration_hours)))
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); onNext() }}
      className="rounded-[26px] border border-white/10 bg-ink-900/80 p-6 shadow-2xl shadow-black/40 sm:p-7">
      <h1 className="mb-5 font-display text-2xl font-bold text-white sm:text-[26px]">When are you parking?</h1>

      <Field label="Full name" error={errors.full_name}>
        <input className={`input ${errors.full_name ? 'input-error' : ''}`} value={form.full_name} onChange={set('full_name')}
          placeholder="Priya Kumar" autoComplete="name" maxLength={60} />
      </Field>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Phone" error={errors.phone}>
          <div className={`input flex items-center gap-2 ${errors.phone ? 'input-error' : ''}`}>
            <span className="text-slate-300">+91</span>
            <input className="w-full min-w-0 bg-transparent outline-none" value={form.phone} inputMode="numeric"
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value.replace(/\D/g, '').slice(0, 10) }))}
              placeholder="9876543210" autoComplete="tel-national" />
          </div>
        </Field>
        <Field label="Plate number" error={errors.plate}>
          <input className={`input font-mono uppercase tracking-wider ${errors.plate ? 'input-error' : ''}`} value={form.plate}
            onChange={(e) => setForm((f) => ({ ...f, plate: e.target.value.toUpperCase().slice(0, 13) }))}
            onBlur={() => setForm((f) => ({ ...f, plate: normalizePlate(f.plate) }))}
            placeholder="TN09AB1234" autoCapitalize="characters" />
        </Field>
      </div>

      <div className="mt-4">
        <span className="label">Entry time</span>
        <EntryTimePicker value={form.entry_time} error={errors.entry_time}
          onChange={(v) => setForm((f) => ({ ...f, entry_time: v }))} />
        {errors.entry_time && <p className="field-error">{errors.entry_time}</p>}
      </div>

      <div className="mt-4">
        <span className="label">Duration</span>
        <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Duration">
          {DURATIONS.map((h) => {
            const on = !custom && Number(form.duration_hours) === h
            return (
              <button key={h} type="button" role="radio" aria-checked={on}
                onClick={() => { setCustom(false); setForm((f) => ({ ...f, duration_hours: h })) }}
                className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${on ? 'bg-brand-400 text-ink-950' : 'bg-white/[0.06] text-slate-200 hover:bg-white/10'}`}>
                {h} hr{h > 1 ? 's' : ''}
              </button>
            )
          })}
          <button type="button" role="radio" aria-checked={custom} onClick={() => setCustom(true)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${custom ? 'bg-brand-400 text-ink-950' : 'bg-white/[0.06] text-slate-200 hover:bg-white/10'}`}>
            Custom
          </button>
          {custom && (
            <span className="flex items-center gap-2 text-sm text-slate-300">
              <input type="number" min="1" max="24" className="input !w-20 !py-1.5 text-center" value={form.duration_hours}
                onChange={(e) => setForm((f) => ({ ...f, duration_hours: Math.max(1, Math.min(24, Math.round(Number(e.target.value) || 1))) }))} />
              hours (1–24)
            </span>
          )}
        </div>
        {errors.duration_hours && <p className="field-error">{errors.duration_hours}</p>}
      </div>

      <button type="submit" className="btn-primary mt-6 w-full py-3 text-base">Next: pick a bay →</button>
    </form>
  )
}

/* ---------------- step 2: the bay map ---------------- */
const FILTERS = [['all', 'All bays'], ['accessible', 'Accessible'], ['standard', 'Standard'], ['ev', 'EV']]

function BayMap({ settings, stats, occupied, loading, selected, onSelect }) {
  const [levelIdx, setLevelIdx] = useState(() => (selected ? levelIndex(selected, settings) : 0))
  const [filter, setFilter] = useState('all')
  const bays = levelSlots(levelIdx, settings)
  const byType = { accessible: [], standard: [], ev: [] }
  for (const n of bays) byType[slotType(n, settings)].push(n)
  const st = stats[levelIdx] ?? { free: 0, accessible: 0, standard: 0, ev: 0 }
  const show = (t) => filter === 'all' || filter === t

  // "nearest" = lowest number on this level (closest to the entrance / lift), else the next level
  function nearest(type) {
    for (let k = 0; k < settings.levels; k++) {
      const li = (levelIdx + k) % settings.levels
      const n = levelSlots(li, settings).find((x) => !occupied.has(x) && (!type || slotType(x, settings) === type))
      if (n) { setLevelIdx(li); onSelect(n); return }
    }
  }

  const section = (type, title, compact) => {
    const list = byType[type]
    if (!list.length || !show(type)) return null
    const free = list.filter((n) => !occupied.has(n)).length
    return (
      <div className="min-w-0">
        <p className="mb-2 text-sm"><span className="font-semibold text-white">{title}</span><span className="text-slate-400"> · {free} of {list.length} free</span></p>
        <div className={compact ? 'flex flex-wrap gap-2' : 'grid gap-2.5'} style={compact ? undefined : { gridTemplateColumns: 'repeat(auto-fill, minmax(5.25rem, 1fr))' }}>
          {list.map((n) => <Bay key={n} n={n} settings={settings} type={type} taken={occupied.has(n)} on={selected === n} compact={compact} onSelect={onSelect} />)}
        </div>
      </div>
    )
  }

  return (
    <section className="rounded-[26px] border border-white/10 bg-ink-900/80 p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-display text-2xl font-bold text-white">Choose a bay</h2>
        <span className="flex items-center gap-1.5 text-sm text-emerald-400">
          {loading ? <Spinner className="h-3 w-3" /> : <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />} Live
        </span>
      </div>

      {/* levels */}
      <div className="mb-4 grid gap-3" style={{ gridTemplateColumns: `repeat(${settings.levels}, minmax(0, 1fr))` }} role="tablist" aria-label="Levels">
        {stats.map((s, i) => {
          const active = i === levelIdx
          const hasSel = selected && levelIndex(selected, settings) === i
          return (
            <button key={i} type="button" role="tab" aria-selected={active} onClick={() => setLevelIdx(i)}
              className={`relative flex items-center justify-center gap-2.5 rounded-xl border py-2.5 transition
                ${active ? 'border-brand-400 bg-brand-400/10 shadow-[0_0_26px_-10px] shadow-brand-400' : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'}`}>
              {hasSel && !active && <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-brand-400" />}
              <span className="text-[11px] uppercase tracking-[0.22em] text-slate-400">Level</span>
              <span className="font-display text-lg font-bold text-white">{LEVEL_NAMES[i]}</span>
              <span className="text-xs text-slate-400">{s.free} free</span>
            </button>
          )
        })}
      </div>

      {/* filters + legend */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map(([id, label]) => (
            <button key={id} type="button" onClick={() => setFilter(id)}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${filter === id ? 'bg-brand-400 text-ink-950' : 'bg-white/[0.06] text-slate-200 hover:bg-white/10'}`}>
              {label} {id === 'all' ? st.free : st[id]}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-400">
          <Legend cls="border border-white/25" label="Free" />
          <Legend cls="border border-white/10 bg-white/10" label="Booked" />
          <Legend cls="border border-brand-400 bg-brand-400/20" label="Your pick" />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => nearest('ev')} className="flex items-center gap-1.5 rounded-full bg-white/[0.06] px-3.5 py-1.5 text-sm text-slate-200 hover:bg-white/10">
          <BoltIcon className="h-3.5 w-3.5 text-amber-300" /> Nearest EV bay
        </button>
        <button type="button" onClick={() => nearest(null)} className="rounded-full bg-white/[0.06] px-3.5 py-1.5 text-sm text-slate-200 hover:bg-white/10">Nearest free bay</button>
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={`${levelIdx}-${filter}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}
          className="mt-6 space-y-6">
          {(show('accessible') || show('ev')) && (
            <div className="flex flex-wrap items-start justify-between gap-6">
              {section('accessible', 'Accessible', true)}
              {section('ev', 'EV charging', true)}
            </div>
          )}
          {section('standard', 'Standard', false)}
        </motion.div>
      </AnimatePresence>
    </section>
  )
}

function Bay({ n, settings, type, taken, on, compact, onSelect }) {
  const label = slotLabel(n, settings)
  const base = `relative flex flex-col items-center justify-between rounded-xl border pb-2 pt-1.5 transition ${compact ? 'h-[4.1rem] w-[3.15rem]' : 'h-[4.1rem]'}`
  if (taken)
    return (
      <div className={`${base} cursor-not-allowed border-white/[0.06] bg-white/[0.07]`} aria-label={`${label} booked`}>
        <span className="font-mono text-[10px] text-slate-500">{label}</span>
        <CarIcon className="h-4 w-4 text-slate-500" />
      </div>
    )
  const tone = on ? 'border-brand-400 bg-brand-400/15 shadow-[0_0_22px_-8px] shadow-brand-400'
    : type === 'ev' ? 'border-emerald-500/50 hover:border-emerald-400 hover:bg-emerald-400/[0.06]'
      : type === 'accessible' ? 'border-sky-500/50 hover:border-sky-400 hover:bg-sky-400/[0.06]'
        : 'border-white/15 hover:border-white/35 hover:bg-white/[0.04]'
  return (
    <button type="button" onClick={() => onSelect(n)} aria-pressed={on} aria-label={`Bay ${label}`} className={`${base} ${tone}`}>
      <span className={`font-mono text-[10px] ${on ? 'text-brand-200' : 'text-slate-300'}`}>{label}</span>
      {on ? (
        <svg viewBox="0 0 24 24" className="h-4 w-4 text-brand-300" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
      ) : type === 'ev' ? <BoltIcon className="h-3.5 w-3.5 text-emerald-400" />
        : type === 'accessible' ? <WheelchairIcon className="h-4 w-4 text-sky-400" />
          : <span className="text-sm font-semibold text-slate-500">P</span>}
    </button>
  )
}

/* ---------------- the live ticket ---------------- */
const TICKET = {
  standard: 'from-brand-400 via-cyan-400 to-cyan-300 shadow-brand-400/50',
  accessible: 'from-sky-300 via-blue-400 to-violet-400 shadow-blue-500/50',
  ev: 'from-emerald-400 via-lime-300 to-emerald-300 shadow-emerald-400/50',
}
function Ticket({ form, settings, type, exit, price }) {
  const label = slotLabel(form.slot, settings)
  const [lvl, num] = label.split('-')
  const date = new Date(form.entry_time).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase()
  const kind = type === 'ev' ? 'EV charging' : type === 'accessible' ? 'Accessible' : 'Standard'
  return (
    <motion.div initial={{ opacity: 0, rotateY: -25, scale: 0.96 }} animate={{ opacity: 1, rotateY: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.4, ease }} style={{ perspective: 900 }}
      className={`mx-auto flex aspect-[4/6] max-w-[14.5rem] flex-col rounded-[26px] bg-gradient-to-br p-5 text-ink-950 shadow-[0_24px_60px_-20px] ${TICKET[type]}`}>
      <div className="flex items-start gap-2.5">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-ink-950 text-base leading-none" style={poster}>P</span>
        <span className="text-[12px] leading-[1.05] tracking-wide" style={poster}>ParkFlow<br />Booking ticket<br />{date}</span>
      </div>
      <p className="mt-4 text-xl leading-none tracking-wide" style={poster}>Your bay</p>
      <p className="mt-1 truncate text-[1.7rem] uppercase leading-none" style={poster}>{form.full_name}</p>
      <p className="mt-1 flex-1 text-[6.4rem] leading-[0.82]" style={poster} aria-label={`Bay ${label}`}>{lvl}-<br />{num}</p>
      <div className="mt-2 flex items-end justify-between gap-2 border-t-2 border-dashed border-ink-950/30 pt-2.5">
        <div className="min-w-0 text-[11px] font-semibold leading-snug">
          <p>{formatTime(form.entry_time)} to {formatTime(exit)}</p>
          <p className="opacity-75">Level {lvl} · {kind}</p>
        </div>
        <p className="font-display text-2xl font-bold">{formatINR(price.parking)}</p>
      </div>
    </motion.div>
  )
}

/* ---------------- bits ---------------- */
function CarIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 16v-4l2-5h10l2 5v4M3.5 12h17M5 16h14v2H5z" />
    </svg>
  )
}
function Pill({ children, mono }) {
  return <span className={`rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-sm text-slate-200 ${mono ? 'font-mono tracking-wide' : ''}`}>{children}</span>
}
function Legend({ cls, label }) {
  return <span className="flex items-center gap-1.5"><span className={`inline-block h-3.5 w-3.5 rounded ${cls}`} />{label}</span>
}
function Line({ k, v }) {
  return (
    <div className="flex items-center justify-between py-1 text-sm">
      <span className="text-slate-400">{k}</span>
      <span className="font-semibold text-white">{v}</span>
    </div>
  )
}
function Field({ label, error, children }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {error && <p className="field-error">{error}</p>}
    </label>
  )
}
