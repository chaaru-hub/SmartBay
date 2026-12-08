import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Spinner } from '../../components/Page'
import { BoltIcon, WheelchairIcon } from '../../components/BayIcons'
import { releaseHold, setBlockedSlots } from '../../lib/api'
import { LEVEL_NAMES, levelSlots, slotLabel, slotType } from '../../lib/slots'
import { formatINR } from '../../lib/format'
import { AdminHeader, btn, Card, clock, poster } from './AdminUI'

/**
 * What each bay is doing at a moment in time:
 *   occupied  approved booking covering that moment (or a car still in the bay after its exit time)
 *   held      pending payment (hold not expired) or payment waiting for verification
 *   blocked   closed for maintenance by the admin (no new bookings)
 *   free      nothing
 */
export function bayStates(bookings, settings, at = new Date()) {
  const t = at.getTime()
  const now = Date.now()
  const blocked = new Set(settings?.blocked_slots ?? [])
  const map = new Map()
  for (const b of bookings ?? []) {
    const start = new Date(b.entry_time).getTime()
    const end = new Date(b.exit_time).getTime()
    let state = null
    if (b.status === 'approved' && ((start <= t && t < end) || (b.actual_entry_at && t <= now))) state = 'occupied'
    else if (b.status === 'verification_pending' && start <= t && t < end) state = 'held'
    else if (b.status === 'pending_payment' && new Date(b.hold_expires_at).getTime() > now && start <= t && t < end) state = 'held'
    if (!state) continue
    const prev = map.get(b.slot)
    if (!prev || (prev.state === 'held' && state === 'occupied')) map.set(b.slot, { state, booking: b })
  }
  const total = settings?.total_slots ?? 0
  const result = []
  for (let n = 1; n <= total; n++) {
    const busy = map.get(n)
    result.push({ n, type: slotType(n, settings), label: slotLabel(n, settings), blocked: blocked.has(n),
      ...(busy ?? { state: blocked.has(n) ? 'blocked' : 'free' }) })
  }
  return result
}

export function freeCount(bookings, settings, at = new Date()) {
  return bayStates(bookings, settings, at).filter((b) => b.state === 'free').length
}

const TYPE_NAME = { standard: 'Standard', accessible: 'Accessible', ev: 'EV charging' }
const STATE_PILL = {
  free: ['Free', 'bg-white/[0.07] text-slate-200'],
  held: ['On hold', 'bg-amber-400/15 text-amber-300'],
  occupied: ['Occupied', 'bg-brand-400/15 text-brand-300'],
  blocked: ['Blocked', 'bg-rose-500/15 text-rose-300'],
}

/** Slots: block bays, see who is in them, release unpaid holds. */
export default function SlotsTab({ bookings, settings, signOut, setTab }) {
  const [levelIdx, setLevelIdx] = useState(0)
  const [selected, setSelected] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const bays = useMemo(() => bayStates(bookings, settings), [bookings, settings])
  if (!settings) return <div className="grid h-64 place-items-center"><Spinner className="h-7 w-7 text-brand-400" /></div>

  const level = levelSlots(levelIdx, settings).map((n) => bays[n - 1])
  const freeOn = (li) => levelSlots(li, settings).filter((n) => bays[n - 1]?.state === 'free').length
  const sel = bays[(selected ?? levelSlots(levelIdx, settings)[0]) - 1]
  const acc = settings.accessible_per_level
  const ev = settings.ev_per_level
  const L = LEVEL_NAMES[levelIdx]
  const pad = (p) => `${L}-${String(p).padStart(2, '0')}`

  const act = (kind, fn) => async () => {
    setBusy(kind); setError('')
    try { await fn() } catch (e) { setError(e.message) } finally { setBusy('') }
  }
  const toggleBlock = act('block', () => setBlockedSlots(sel.blocked
    ? settings.blocked_slots.filter((n) => n !== sel.n)
    : [...settings.blocked_slots, sel.n]))

  // next booking for this bay that has not started yet
  const next = bookings
    .filter((b) => b.slot === sel.n && ['approved', 'verification_pending', 'pending_payment'].includes(b.status) && new Date(b.entry_time) > new Date())
    .sort((a, b) => new Date(a.entry_time) - new Date(b.entry_time))[0]
  const isToday = (d) => new Date(d).toDateString() === new Date().toDateString()
  const rate = sel.type === 'ev'
    ? `${formatINR(settings.hourly_rate)} / hr + ${formatINR(settings.ac_rate_per_unit)}–${formatINR(settings.dc_rate_per_unit)}/unit`
    : `${formatINR(settings.hourly_rate)} / hr`

  return (
    <>
      <AdminHeader title="Slots" subtitle="Block bays, release holds, and see which are in use.">
        <Link to="/admin/scan" className={btn.primary}><span className="lg:hidden">Scanner</span><span className="max-lg:hidden">Gate scanner</span></Link>
        <button className={`${btn.ghost} max-lg:hidden`} onClick={signOut}>Sign out</button>
      </AdminHeader>

      <div className="grid items-start gap-7 xl:grid-cols-[minmax(0,1fr)_25rem]">
        <Card className="p-6 sm:p-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <h2 className="font-display text-2xl font-bold text-white">Manage bays</h2>
            <div className="flex flex-wrap gap-4 text-[14px] text-slate-300">
              <Legend cls="border border-white/30" label="Free" />
              <Legend cls="border border-brand-400 bg-brand-400/25" label="Occupied" />
              <Legend cls="border border-amber-300/70 bg-amber-300/15" label="On hold" />
              <Legend cls="border border-white/15 bg-[repeating-linear-gradient(135deg,rgba(255,255,255,0.18)_0_2px,transparent_2px_5px)]" label="Blocked" />
            </div>
          </div>

          <div className="mb-6 grid gap-3" style={{ gridTemplateColumns: `repeat(${settings.levels}, minmax(0, 1fr))` }} role="tablist">
            {Array.from({ length: settings.levels }, (_, i) => {
              const on = i === levelIdx
              return (
                <button key={i} role="tab" aria-selected={on} onClick={() => { setLevelIdx(i); setSelected(null) }}
                  className={`flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-2xl border py-2.5 transition sm:flex-row sm:gap-3 sm:py-4 ${on ? 'border-brand-400/70 bg-brand-400/10 shadow-[0_0_26px_-12px] shadow-brand-400' : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'}`}>
                  <span className="flex items-baseline gap-1.5 sm:gap-3">
                    <span className="text-[10px] uppercase tracking-[0.2em] text-slate-400 sm:text-[13px] sm:tracking-[0.26em]">Level</span>
                    <span className="font-display text-xl font-bold text-white sm:text-2xl">{LEVEL_NAMES[i]}</span>
                  </span>
                  <span className="text-[11px] text-slate-400 sm:text-[14px]">{freeOn(i)} free</span>
                </button>
              )
            })}
          </div>

          <div className="grid grid-cols-5 gap-3 sm:grid-cols-10">
            {level.map((bay) => <BayTile key={bay.n} bay={bay} on={sel.n === bay.n} onClick={() => setSelected(bay.n)} />)}
          </div>

          <p className="mt-6 text-[14px] text-slate-400">
            {acc > 0 && <>Bays {pad(1)}{acc > 1 ? ` and ${pad(acc)}` : ''} are accessible. </>}
            {ev > 0 && <>{pad(settings.slots_per_level - ev + 1)} to {pad(settings.slots_per_level)} are EV charging. </>}
            Tap a bay to edit it.
          </p>
        </Card>

        {/* ---------- selected bay ---------- */}
        <Card className="p-7">
          <p className="text-[13px] font-semibold uppercase tracking-[0.22em] text-slate-400">Selected bay</p>
          <div className="mt-2 flex items-start justify-between gap-3">
            <span className="text-[5.2rem] leading-[0.9] text-brand-400" style={poster}>{sel.label}</span>
            <span className={`mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[14px] font-semibold ${STATE_PILL[sel.state][1]}`}>
              <span className="h-1.5 w-1.5 rounded-full bg-current" />{STATE_PILL[sel.state][0]}{sel.blocked && sel.state !== 'blocked' ? ' · blocked' : ''}
            </span>
          </div>
          <dl className="mt-5 divide-y divide-white/[0.07] border-t border-white/[0.07] text-[16px]">
            <Row k="Level" v={LEVEL_NAMES[Math.floor((sel.n - 1) / settings.slots_per_level)]} />
            <Row k="Type" v={TYPE_NAME[sel.type]} />
            <Row k="Rate" v={rate} />
            {sel.booking && (
              <Row k={sel.state === 'occupied' ? 'In use by' : 'Held for'} v={<>{sel.booking.full_name} <span className="font-mono text-sm text-slate-400">{sel.booking.plate}</span><span className="block text-sm text-slate-400">until {clock(sel.booking.exit_time)}</span></>} />
            )}
            <Row k="Next booking" v={next ? `${isToday(next.entry_time) ? '' : new Date(next.entry_time).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ', '}${clock(next.entry_time)}` : 'None today'} />
          </dl>

          <div className="mt-6 space-y-3">
            <button className={btn.ghost + ' w-full'} onClick={toggleBlock} disabled={!!busy}>
              {busy === 'block' ? <Spinner /> : sel.blocked ? 'Unblock bay' : 'Block for maintenance'}
            </button>
            <button className={btn.ghost + ' w-full'} onClick={() => setTab('settings')}>Change bay type</button>
            {sel.state === 'held' && sel.booking?.status === 'verification_pending' ? (
              <button className={btn.primary + ' w-full'} onClick={() => setTab('payments')}>Check payment</button>
            ) : (
              <button className={btn.primary + ' w-full'} disabled={!!busy || !(sel.state === 'held' && sel.booking?.status === 'pending_payment')}
                onClick={act('release', () => releaseHold(sel.booking.id))}>
                {busy === 'release' ? <Spinner /> : 'Release hold'}
              </button>
            )}
          </div>
          <AnimatePresence>{error && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-3 text-sm text-rose-300">{error}</motion.p>}</AnimatePresence>
          <p className="mt-4 text-[13px] leading-relaxed text-slate-500">
            {sel.blocked ? 'Blocked bays cannot be booked. Cars already booked keep their bay.' : 'Bay types follow the layout in Settings (accessible bays first, EV bays last on each level).'}
            {sel.state === 'held' && sel.booking?.status === 'pending_payment' && ' Releasing the hold frees the bay; the customer has not paid yet.'}
          </p>
        </Card>
      </div>
    </>
  )
}

function BayTile({ bay, on, onClick }) {
  const tone = bay.state === 'occupied' ? 'border-brand-400/80 bg-brand-400/20'
    : bay.state === 'held' ? 'border-amber-300/60 bg-amber-300/10'
      : bay.state === 'blocked' ? 'border-white/10 bg-[repeating-linear-gradient(135deg,rgba(255,255,255,0.09)_0_3px,transparent_3px_9px)]'
        : bay.type === 'ev' ? 'border-emerald-500/40' : bay.type === 'accessible' ? 'border-sky-500/40' : 'border-white/15'
  return (
    <button onClick={onClick} aria-pressed={on} aria-label={`Bay ${bay.label}, ${bay.state}`}
      className={`relative flex h-[6.6rem] min-w-0 flex-col items-center justify-between rounded-2xl border pb-3 pt-3 transition hover:border-white/40
        ${tone} ${on ? '!border-white shadow-[0_0_0_2px_rgba(255,255,255,0.15),0_0_30px_-6px_rgba(34,211,238,0.7)]' : ''}`}>
      <span className="font-mono text-[12px] font-semibold text-slate-200">{bay.label}</span>
      {bay.type === 'ev' ? <BoltIcon className="h-4 w-4 text-amber-300" />
        : bay.type === 'accessible' ? <span className="grid h-5 w-5 place-items-center rounded bg-sky-500 text-white"><WheelchairIcon className="h-3.5 w-3.5" /></span>
          : <span className="h-4" />}
    </button>
  )
}

function Row({ k, v }) {
  return <div className="flex items-start justify-between gap-4 py-3.5"><dt className="text-slate-400">{k}</dt><dd className="text-right font-semibold text-white">{v}</dd></div>
}
function Legend({ cls, label }) {
  return <span className="flex items-center gap-2"><span className={`inline-block h-4 w-4 rounded ${cls}`} />{label}</span>
}
