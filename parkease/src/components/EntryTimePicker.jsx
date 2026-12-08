import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { toLocalInput } from '../lib/format'

/**
 * Entry time field that opens a day strip + clock dial (instead of the browser's date-time box).
 * value / onChange use the same "YYYY-MM-DDTHH:mm" string as <input type="datetime-local">.
 */
const DAY_MS = 86400_000
const MAX_DAYS = 30
const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x }
const sameDay = (a, b) => startOfDay(a).getTime() === startOfDay(b).getTime()
const pad = (n) => String(n).padStart(2, '0')

function parts(value) {
  const d = value ? new Date(value) : new Date()
  const h24 = d.getHours()
  return { day: startOfDay(d), hour: h24 % 12 || 12, minute: d.getMinutes(), pm: h24 >= 12 }
}
function compose({ day, hour, minute, pm }) {
  const d = new Date(day)
  d.setHours((hour % 12) + (pm ? 12 : 0), minute, 0, 0)
  return d
}
const longText = (d) =>
  `${d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}, ${d.getHours() % 12 || 12}:${pad(d.getMinutes())} ${d.getHours() >= 12 ? 'pm' : 'am'}`

export default function EntryTimePicker({ value, onChange, error }) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(() => parts(value))
  const [mode, setMode] = useState('hour') // which hand the dial sets
  const box = useRef(null)
  const dateInput = useRef(null)

  const openPicker = () => { setDraft(parts(value)); setMode('hour'); setOpen(true) }
  // close on outside click / Escape
  useEffect(() => {
    if (!open) return
    const onDown = (e) => box.current && !box.current.contains(e.target) && setOpen(false)
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  const today = startOfDay(new Date())
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(today.getTime() + i * DAY_MS)), [today.getTime()]) // eslint-disable-line react-hooks/exhaustive-deps
  const inWeek = week.some((d) => sameDay(d, draft.day))
  const chosen = compose(draft)
  const past = chosen.getTime() < Date.now() - 60_000
  const tooFar = chosen.getTime() > Date.now() + MAX_DAYS * DAY_MS

  const apply = () => { onChange(toLocalInput(chosen)); setOpen(false) }
  const shown = value ? new Date(value) : null

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => (open ? setOpen(false) : openPicker())} aria-haspopup="dialog" aria-expanded={open}
        className={`input flex items-center justify-between gap-3 text-left ${open ? '!border-brand-400 shadow-[0_0_0_3px_rgba(34,211,238,0.15)]' : ''} ${error ? 'input-error' : ''}`}>
        <span className={shown ? 'text-white' : 'text-slate-500'}>{shown ? longText(shown) : 'Pick a date and time'}</span>
        <CalendarIcon className="h-5 w-5 shrink-0 text-brand-300" />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div role="dialog" aria-label="Pick entry date and time"
            initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.98 }} transition={{ duration: 0.18 }}
            className="absolute left-0 right-0 top-full z-30 mt-2 overflow-hidden rounded-[24px] border border-brand-400/25 bg-ink-900 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9),0_0_40px_-18px_rgba(34,211,238,0.5)] sm:-left-6 sm:-right-6">
            <div className="p-5 sm:p-6">
              {/* ---- day strip ---- */}
              <div className="mb-3 flex items-center justify-between text-xs">
                <span className="font-semibold uppercase tracking-[0.2em] text-slate-400">Pick a day</span>
                <span className="text-slate-400">{draft.day.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</span>
              </div>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                {week.map((d, i) => {
                  const on = sameDay(d, draft.day)
                  return (
                    <button key={i} type="button" onClick={() => setDraft((p) => ({ ...p, day: d }))} aria-pressed={on}
                      className={`rounded-2xl border py-2.5 text-center transition ${on ? 'border-brand-400 bg-brand-400 text-ink-950 shadow-[0_0_24px_-6px] shadow-brand-400' : 'border-white/10 bg-white/[0.03] text-white hover:border-white/25'}`}>
                      <span className={`block text-[10px] font-semibold uppercase tracking-[0.14em] ${on ? 'text-ink-950/80' : 'text-slate-400'}`}>
                        {i === 0 ? 'Today' : d.toLocaleDateString('en-GB', { weekday: 'short' })}
                      </span>
                      <span className="block font-display text-2xl font-bold leading-tight">{d.getDate()}</span>
                    </button>
                  )
                })}
                {/* any other day up to 30 days ahead */}
                <label className={`relative grid cursor-pointer place-items-center rounded-2xl border border-dashed py-2.5 text-center transition
                  ${!inWeek ? 'border-brand-400 bg-brand-400/15 text-brand-200' : 'border-brand-400/40 text-brand-300 hover:bg-brand-400/[0.06]'}`}
                  onClick={() => { try { dateInput.current?.showPicker() } catch { /* older browsers open on focus */ } }}>
                  <span>
                    <CalendarIcon className="mx-auto h-5 w-5" />
                    <span className="mt-1 block text-[10px] font-bold uppercase tracking-[0.14em]">
                      {inWeek ? 'More' : draft.day.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                    </span>
                  </span>
                  <input ref={dateInput} type="date" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" aria-label="Pick another day"
                    min={toLocalInput(today).slice(0, 10)} max={toLocalInput(new Date(today.getTime() + MAX_DAYS * DAY_MS)).slice(0, 10)}
                    value={toLocalInput(draft.day).slice(0, 10)}
                    onChange={(e) => { if (e.target.value) setDraft((p) => ({ ...p, day: startOfDay(new Date(`${e.target.value}T00:00`)) })) }} />
                </label>
              </div>

              {/* ---- dial + time ---- */}
              <div className="mt-6 grid items-center gap-6 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
                <Dial mode={mode} hour={draft.hour} minute={draft.minute}
                  onHour={(h, done) => { setDraft((p) => ({ ...p, hour: h })); if (done) setMode('minute') }}
                  onMinute={(m) => setDraft((p) => ({ ...p, minute: m }))} />

                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">Set time</p>
                  <p className="mt-2 flex items-baseline font-display text-7xl font-bold leading-none tracking-tight">
                    <button type="button" onClick={() => setMode('hour')} className={mode === 'hour' ? 'text-brand-400' : 'text-slate-500 hover:text-slate-300'}>{draft.hour}</button>
                    <span className="mx-1.5 text-4xl text-slate-500">:</span>
                    <button type="button" onClick={() => setMode('minute')} className={mode === 'minute' ? 'text-brand-400' : 'text-slate-500 hover:text-slate-300'}>{pad(draft.minute)}</button>
                  </p>
                  <div className="mt-5 flex gap-2.5">
                    {[['AM', false], ['PM', true]].map(([t, isPm]) => {
                      const on = draft.pm === isPm
                      return (
                        <button key={t} type="button" onClick={() => setDraft((p) => ({ ...p, pm: isPm }))} aria-pressed={on}
                          className={`rounded-xl px-5 py-2.5 text-base font-semibold transition ${on ? 'bg-brand-400 text-ink-950' : 'border border-white/10 bg-white/[0.04] text-slate-400 hover:text-white'}`}>{t}</button>
                      )
                    })}
                  </div>
                  <p className="mt-5 text-sm leading-relaxed text-slate-400">
                    {mode === 'hour' ? <>Tap an hour on the dial,<br />then the minutes.</> : <>Tap the minutes on the dial,<br />or tap the hour to change it.</>}
                  </p>
                </div>
              </div>
            </div>

            {/* ---- footer ---- */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 py-4 sm:px-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">Entry</p>
                <p className="font-display text-lg font-bold text-white">
                  {chosen.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' }).replace(',', ',')}
                  <span className="text-brand-300"> · {draft.hour}:{pad(draft.minute)} {draft.pm ? 'pm' : 'am'}</span>
                </p>
                {(past || tooFar) && <p className="text-xs text-rose-300">{past ? 'That time has already passed.' : `You can book up to ${MAX_DAYS} days ahead.`}</p>}
              </div>
              <div className="flex gap-2.5">
                <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-white/10 bg-white/[0.04] px-5 py-2.5 font-semibold text-slate-200 hover:bg-white/[0.08]">Cancel</button>
                <button type="button" onClick={apply} disabled={past || tooFar} className="btn-primary !rounded-xl px-6 py-2.5 disabled:opacity-40">Apply</button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Clock face: hours 1–12, or minutes in 5-minute steps. Tap or drag; letting go on an hour moves on to minutes. */
function Dial({ mode, hour, minute, onHour, onMinute }) {
  const svg = useRef(null)
  const dragging = useRef(false)
  const S = 240
  const C = S / 2
  const R = 88 // where the numbers sit

  const items = mode === 'hour'
    ? Array.from({ length: 12 }, (_, i) => ({ v: i + 1, label: String(i + 1) }))
    : Array.from({ length: 12 }, (_, i) => ({ v: i * 5, label: pad(i * 5) }))
  const at = (v) => {
    const step = mode === 'hour' ? v % 12 : v / 5
    const a = (step / 12) * 2 * Math.PI - Math.PI / 2
    return { x: C + R * Math.cos(a), y: C + R * Math.sin(a) }
  }
  const current = mode === 'hour' ? hour : Math.round(minute / 5) * 5 % 60
  const hand = mode === 'hour' ? at(hour) : at(current)

  function pick(e, done) {
    const r = svg.current.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * S - C
    const y = ((e.clientY - r.top) / r.height) * S - C
    let a = Math.atan2(y, x) + Math.PI / 2
    if (a < 0) a += 2 * Math.PI
    const step = Math.round((a / (2 * Math.PI)) * 12) % 12
    if (mode === 'hour') onHour(step === 0 ? 12 : step, done)
    else onMinute(step * 5)
  }

  return (
    <svg ref={svg} viewBox={`0 0 ${S} ${S}`} className="mx-auto w-full max-w-[17rem] touch-none select-none" role="img"
      aria-label={mode === 'hour' ? `Hour dial, ${hour} selected` : `Minute dial, ${pad(minute)} selected`}
      onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); pick(e, false) }}
      onPointerMove={(e) => { if (dragging.current) pick(e, false) }}
      onPointerUp={(e) => { if (dragging.current) { dragging.current = false; pick(e, true) } }}>
      <circle cx={C} cy={C} r={C - 2} fill="rgba(255,255,255,0.015)" stroke="rgba(255,255,255,0.12)" strokeWidth="2" />
      <circle cx={C} cy={C} r={C - 14} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1.5" />
      <line x1={C} y1={C} x2={hand.x} y2={hand.y} stroke="#22d3ee" strokeWidth="3" strokeLinecap="round" />
      <circle cx={C} cy={C} r="6" fill="#22d3ee" />
      <circle cx={hand.x} cy={hand.y} r="19" fill="#22d3ee" style={{ filter: 'drop-shadow(0 0 10px rgba(34,211,238,0.55))' }} />
      {items.map(({ v, label }) => {
        const p = at(v)
        const on = v === current
        return (
          <text key={v} x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central"
            className="cursor-pointer font-display" fontSize={mode === 'hour' ? 15 : 13} fontWeight="700"
            fill={on ? '#05161b' : '#e2e8f0'} style={{ pointerEvents: 'none' }}>{label}</text>
        )
      })}
    </svg>
  )
}

function CalendarIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="5" width="16" height="15" rx="3" /><path d="M8 3v4M16 3v4M4 10h16" />
    </svg>
  )
}
