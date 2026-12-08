import { useState } from 'react'
import { motion } from 'framer-motion'
import { QRCodeSVG } from 'qrcode.react'
import { bayLabel } from '../lib/slots'
import { entryPassText, exitPassText } from '../lib/pass'
import { useNow } from '../hooks/useNow'
import { CHARGING, computeOverstay } from '../lib/pricing'
import { formatDateTime, formatDuration, formatINR, formatTime } from '../lib/format'

const poster = { fontFamily: 'var(--font-poster)' }
const cardDate = (iso) =>
  new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase()

/** Entry pass: cyan FRONT with the bay number; tapping it flips to the dark BACK with the QR for the gate. */
export default function EntryCard({ booking: b }) {
  const checkedOut = b.status === 'checked_out'
  const bay = bayLabel(b) // e.g. "A-05"
  const [lvl, num] = bay.split('-')
  // each bay type has its own colour + pattern: standard = cyan grid, accessible = blue-violet ♿, EV = green ⚡
  const kind = b.slot_type === 'ev' ? 'ev' : b.slot_type === 'accessible' ? 'accessible' : 'standard'
  const ev = kind === 'ev'
  const acc = kind === 'accessible'
  const charger = ev && b.charging && b.charging !== 'none' ? CHARGING[b.charging] : null
  // a hold that ran out before payment: grey card, stamped EXPIRED, no usable QR
  const expired = b.status === 'expired'
  // payment rejected by the admin: rose card with void stripes, stamped REJECTED, shows the reason
  const rejected = b.status === 'rejected'
  const dead = expired || rejected
  const t = expired ? { ...THEMES[kind], ...EXPIRED_THEME } : rejected ? { ...THEMES[kind], ...REJECTED_THEME } : THEMES[kind]
  // after the entry scan the back turns into the EXIT pass (amber), scanned at the exit gate to check out
  const inside = b.status === 'approved' && !!b.actual_entry_at && !!b.exit_code
  // …but only after a short delay from entry (admin setting); until then the card shows a countdown
  const now = useNow(1000)
  const exitWait = inside && b.exit_ready_at ? new Date(b.exit_ready_at) - now : 0

  return (
    <div className="w-full">
      <FlipCard
        front={(
          <div className={`relative flex h-full flex-col overflow-hidden rounded-[28px] bg-gradient-to-br p-6 text-ink-950 shadow-[0_24px_60px_-24px] ${t.front}`}>
            {expired ? null : rejected ? <RejectedPattern /> : ev ? <EvPattern /> : acc ? <AccessiblePattern /> : <StandardPattern />}
            <div className="relative flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 border-ink-950 text-lg leading-none" style={poster}>P</span>
              <span className="text-[15px] leading-[1.05] tracking-wide" style={poster}>
                ParkFlow<br />{t.cardName}<br />{cardDate(b.entry_time)}
              </span>
              {(ev || acc) && (
                <span className={`ml-auto flex items-center gap-1 rounded-full bg-ink-950 px-3 py-1 text-sm tracking-wider ${t.ink}`} style={poster}>
                  {ev ? <><Bolt className="h-3.5 w-3.5" /> {charger ? charger.short : 'EV bay'}</> : <><Wheelchair className="h-3.5 w-3.5" /> Accessible</>}
                </span>
              )}
            </div>
            <p className="relative mt-3 text-2xl leading-none tracking-wide" style={poster}>{t.slotName}</p>
            <p className="relative mt-2 truncate text-4xl uppercase leading-none" style={poster}>{b.full_name}</p>

            <p className="relative mt-2 flex-1 text-[9.5rem] leading-[0.82] sm:text-[8.5rem] xl:text-[10rem]" style={poster} aria-label={`Bay ${bay}`}>
              {lvl}-<br />{num}
            </p>

            <div className="relative mt-4 flex items-center justify-between gap-2">
              <span className={`rounded-full bg-ink-950 px-4 py-1.5 text-sm font-semibold ${t.ink}`}>
                {expired ? 'Hold expired' : rejected ? 'Payment rejected' : checkedOut ? 'Checked out' : inside ? `Inside · ${formatTime(b.actual_entry_at)}` : 'Approved'}
              </span>
              <span className="font-mono text-sm font-bold tracking-wider">{b.id}</span>
            </div>
          </div>
        )}
        back={(
          <div className="flex h-full flex-col rounded-[28px] border border-white/10 bg-gradient-to-b from-ink-800 to-ink-950 p-6 shadow-[0_24px_60px_-28px] shadow-black">
            <div className="flex items-center justify-between gap-2">
              <span className="bg-gradient-to-b from-white to-slate-400 bg-clip-text text-4xl leading-none text-transparent" style={poster}>ParkFlow</span>
              {inside ? (
                <span className="flex items-center gap-1 rounded-full border border-amber-400/70 bg-amber-400/10 px-3 py-1 text-sm tracking-wider text-amber-300" style={poster}>
                  <ExitArrow className="h-3.5 w-3.5" /> Exit pass
                </span>
              ) : (
                <span className={`flex items-center gap-1 rounded-full border px-3 py-1 text-sm tracking-wider ${t.pill}`} style={poster}>
                  {ev && <Bolt className="h-3.5 w-3.5" />}{acc && <Wheelchair className="h-3.5 w-3.5" />}{t.passName}
                </span>
              )}
            </div>

            {dead ? (
              <div className="flex flex-1 flex-col items-center justify-center py-6 text-center">
                <div className="relative">
                  {/* a dummy, faded code: it is not a valid pass and the gate rejects it */}
                  <div className={`rounded-3xl p-3 opacity-70 ${rejected ? 'bg-rose-300/60' : 'bg-slate-500/70'}`}>
                    <QRCodeSVG value={`PARKFLOW|${b.id}|EXPIRED`} size={176} level="L" bgColor="transparent" fgColor={rejected ? '#4c0519' : '#1f2937'} />
                  </div>
                  <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-[18deg] whitespace-nowrap rounded-xl border-[3px] border-rose-400 bg-rose-950/60 px-3 py-1 text-[2.6rem] tracking-[0.1em] text-rose-400 shadow-[0_0_24px_-4px_rgba(251,113,133,0.6)] backdrop-blur-[1px]" style={poster}>
                    {rejected ? 'Rejected' : 'Not found'}
                  </span>
                </div>
                <p className={`mt-6 text-[2.6rem] leading-none tracking-wide ${rejected ? 'text-rose-300' : 'text-slate-300'}`} style={poster}>No entry code</p>
                {rejected ? (
                  <div className="mt-3 w-full max-w-[16rem] rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-left">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-rose-300/80">Reason from admin</p>
                    <p className="mt-0.5 line-clamp-2 text-sm text-rose-100">{b.rejected_reason || 'Payment could not be verified'}</p>
                  </div>
                ) : (
                  <p className="mt-2 max-w-[15rem] text-sm text-slate-400">This hold was released before payment.</p>
                )}
              </div>
            ) : inside && exitWait > 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-6 text-center">
                <div className="relative">
                  {/* placeholder code, blurred: the real exit QR is generated when the timer ends */}
                  <div className="rounded-3xl bg-white/90 p-3 opacity-60 blur-[6px]">
                    <QRCodeSVG value={`PARKFLOW-WAIT|${b.id}`} size={176} level="L" bgColor="transparent" fgColor="#1f2937" />
                  </div>
                  <div className="absolute inset-0 grid place-items-center">
                    <span className="rounded-2xl border border-amber-400/60 bg-ink-950/85 px-4 py-2 font-mono text-3xl font-bold tracking-wider text-amber-300 shadow-[0_0_30px_-6px_rgba(251,191,36,0.6)]">
                      {formatDuration(exitWait)}
                    </span>
                  </div>
                </div>
                <p className="mt-6 text-[2.6rem] leading-none tracking-wide text-amber-300" style={poster}>Exit pass soon</p>
                <p className="mt-2 max-w-[16rem] text-sm text-slate-400">
                  Entered at {formatTime(b.actual_entry_at)}. Your exit QR appears here at {formatTime(b.exit_ready_at)}.
                </p>
              </div>
            ) : inside ? (
              <div className="flex flex-1 flex-col items-center justify-center py-6 text-center">
                <div className="rounded-3xl bg-white p-3 shadow-[0_0_0_10px_rgba(251,191,36,0.14),0_0_50px_-6px_rgba(251,191,36,0.6)]">
                  <QRCodeSVG value={exitPassText(b, bay)} size={176} level="M" bgColor="#ffffff" fgColor="#000000" />
                </div>
                <p className="mt-6 text-5xl leading-none tracking-wide text-amber-300" style={poster}>Scan to exit</p>
                <p className="mt-2 text-sm text-slate-400">Entered at {formatTime(b.actual_entry_at)}. Show this at the exit gate.</p>
                <p className="mt-1 font-mono text-xs tracking-[0.25em] text-slate-500">{b.exit_code}</p>
              </div>
            ) : (
            <div className="flex flex-1 flex-col items-center justify-center py-6">
              <div className={`rounded-3xl bg-white p-3 ${t.glow} ${checkedOut ? 'opacity-40 grayscale' : ''}`}>
                <QRCodeSVG value={entryPassText(b, bay)} size={176} level="M" bgColor="#ffffff" fgColor="#000000" />
              </div>
              <p className={`mt-6 text-5xl leading-none tracking-wide ${t.accent}`} style={poster}>
                {checkedOut ? 'Visit complete' : 'Ready to scan'}
              </p>
              <p className="mt-2 text-sm text-slate-400">{checkedOut ? `Checked out ${formatDateTime(b.checked_out_at)}` : 'Show this card at the gate.'}</p>
              {!checkedOut && <p className="mt-1 font-mono text-xs tracking-[0.25em] text-slate-500">{b.entry_code}</p>}
            </div>
            )}

            <div className={`border-t border-dashed pt-4 ${t.line}`}>
              <div className="grid grid-cols-[auto_1fr] gap-x-6">
                <div>
                  <p className="text-xs uppercase tracking-wider text-slate-400">{t.slotShort}</p>
                  <p className="text-3xl leading-tight text-white" style={poster}>{bay}</p>
                  {ev && <p className={`text-xs ${t.ink}`}>{charger ? `${charger.short} · ${formatINR(b.charge_rate_per_unit)}/unit` : 'Parking only'}</p>}
                  {acc && <p className={`text-xs ${t.ink}`}>Next to the lift</p>}
                </div>
                <div className="text-right">
                  <p className="text-xs uppercase tracking-wider text-slate-400">{inside ? 'Exit by' : 'Date and time'}</p>
                  <p className="text-base font-semibold leading-snug text-white">{formatDateTime(inside ? b.exit_time : b.entry_time)}</p>
                </div>
              </div>
            </div>
          </div>
        )}
      />

    </div>
  )
}

/** Overrides for an expired hold: cool grey front, muted lines, no glow. Keeps the bay-type names. */
const EXPIRED_THEME = {
  front: 'from-slate-400 via-slate-400 to-slate-300 shadow-black/60', ink: 'text-slate-200',
  glow: '', accent: 'text-slate-300', line: 'border-slate-500/40',
}

/** Overrides for a rejected payment: deep rose front, rose lines, no glow. */
const REJECTED_THEME = {
  front: 'from-rose-400 via-rose-400 to-pink-300 shadow-rose-500/60', ink: 'text-rose-300',
  glow: '', accent: 'text-rose-300', pill: 'border-rose-400/60 text-rose-300', line: 'border-rose-400/30',
}

/** Rejected front background: diagonal "void" stripes and a big ✕ watermark. */
function RejectedPattern() {
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
      <defs>
        <pattern id="rej-stripes" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="5" height="16" fill="#4c0519" fillOpacity="0.08" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#rej-stripes)" />
      <path d="M0 0 L10 10 M10 0 L0 10" transform="translate(150 170) scale(15)" stroke="#4c0519" strokeOpacity="0.12" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

const THEMES = {
  standard: {
    cardName: 'Entry card', slotName: 'Parking slot', passName: 'Entry pass', slotShort: 'Slot',
    front: 'from-brand-400 via-cyan-400 to-cyan-300 shadow-brand-400/70', ink: 'text-brand-300',
    glow: 'shadow-[0_0_0_10px_rgba(34,211,238,0.12),0_0_50px_-6px_rgba(34,211,238,0.55)]',
    accent: 'text-brand-400', pill: 'border-brand-400/60 text-brand-300', line: 'border-brand-400/30',
  },
  accessible: {
    cardName: 'Accessible card', slotName: 'Accessible slot', passName: 'Accessible pass', slotShort: 'Accessible slot',
    front: 'from-sky-300 via-blue-400 to-violet-400 shadow-blue-500/70', ink: 'text-sky-300',
    glow: 'shadow-[0_0_0_10px_rgba(96,165,250,0.15),0_0_50px_-6px_rgba(129,140,248,0.65)]',
    accent: 'text-sky-300', pill: 'border-sky-400/60 text-sky-300', line: 'border-sky-400/30',
  },
  ev: {
    cardName: 'EV entry card', slotName: 'EV charging slot', passName: 'EV pass', slotShort: 'EV slot',
    front: 'from-emerald-400 via-lime-300 to-emerald-300 shadow-emerald-400/70', ink: 'text-emerald-300',
    glow: 'shadow-[0_0_0_10px_rgba(52,211,153,0.14),0_0_50px_-6px_rgba(52,211,153,0.6)]',
    accent: 'text-emerald-400', pill: 'border-emerald-400/60 text-emerald-300', line: 'border-emerald-400/30',
  },
}

const WHEELCHAIR_PATH = 'M12 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm-1 6h2.5v4.5H18l2.6 6.1-1.8.8-2.1-4.9H11V8zm-1.5 3.3v2.3A4 4 0 1 0 15 18.4l1.1 1.8A6 6 0 1 1 9.5 11.3z'

function Wheelchair({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true"><path d={WHEELCHAIR_PATH} /></svg>
  )
}

/** Standard front background: a faint dotted parking grid. */
function StandardPattern() {
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
      <defs>
        <pattern id="std-dots" width="18" height="18" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.4" fill="#04121a" fillOpacity="0.12" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#std-dots)" />
    </svg>
  )
}

/** Accessible front background: soft wave lines, a row of small ♿ icons and one big ♿ watermark. */
function AccessiblePattern() {
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
      <defs>
        <pattern id="acc-waves" width="40" height="16" patternUnits="userSpaceOnUse">
          <path d="M0 8 Q10 2 20 8 T40 8" fill="none" stroke="#0b1033" strokeOpacity="0.09" strokeWidth="2" />
        </pattern>
        <pattern id="acc-icons" width="48" height="48" patternUnits="userSpaceOnUse">
          <path d={WHEELCHAIR_PATH} transform="translate(12 12)" fill="#0b1033" fillOpacity="0.1" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#acc-waves)" />
      <rect y="55%" width="100%" height="45%" fill="url(#acc-icons)" />
      <path d={WHEELCHAIR_PATH} transform="translate(140 160) scale(9)" fill="#0b1033" fillOpacity="0.12" />
    </svg>
  )
}

function ExitArrow({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9" />
    </svg>
  )
}

function Bolt({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" />
    </svg>
  )
}

/** EV front background: diagonal charge stripes, a row of small bolts and one big bolt watermark. */
function EvPattern() {
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
      <defs>
        <pattern id="ev-stripes" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)">
          <rect width="7" height="22" fill="#052e16" fillOpacity="0.07" />
        </pattern>
        <pattern id="ev-bolts" width="46" height="46" patternUnits="userSpaceOnUse">
          <path d="M25 6 15 22h8l-2 12 11-17h-8l1-11z" fill="#052e16" fillOpacity="0.09" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#ev-stripes)" />
      <rect y="55%" width="100%" height="45%" fill="url(#ev-bolts)" />
      <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" transform="translate(150 150) scale(11)" fill="#052e16" fillOpacity="0.12" />
    </svg>
  )
}

/** One card: shows the cyan front; tap / click (or Enter / Space) flips it to the QR on the back. */
function FlipCard({ front, back }) {
  const [flipped, setFlipped] = useState(false)
  const flip = () => setFlipped((f) => !f)
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}
      className="mx-auto w-full max-w-[340px]"
    >
      <div style={{ perspective: 1400 }}>
        <motion.div
          role="button" tabIndex={0}
          aria-label={flipped ? 'Entry card, QR side. Click to show the front' : 'Entry card. Click to show the QR code'}
          aria-pressed={flipped}
          onClick={flip}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip() } }}
          animate={{ rotateY: flipped ? 180 : 0 }}
          transition={{ type: 'spring', stiffness: 70, damping: 14 }}
          whileHover={{ scale: 1.015 }}
          className="relative aspect-[4/7] cursor-pointer rounded-[28px] outline-none focus-visible:ring-4 focus-visible:ring-brand-400/40"
          style={{ transformStyle: 'preserve-3d' }}
        >
          <div className="absolute inset-0" style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}>{front}</div>
          <div className="absolute inset-0" style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}>{back}</div>
        </motion.div>
      </div>
      <p className="mt-3 flex items-center justify-center gap-2 text-sm tracking-[0.25em] text-slate-400" style={poster}>
        <span aria-hidden="true">↻</span> {flipped ? 'Tap to see the front' : 'Tap the card to show the QR'}
      </p>
    </motion.div>
  )
}


/** The four detail tiles shown above the card: vehicle, exit time, payment, and live time / overstay. */
export function CardStats({ booking: b }) {
  const now = useNow(1000)
  const o = computeOverstay(b, now)
  const checkedOut = b.status === 'checked_out'
  const started = now >= new Date(b.entry_time)
  const charging = b.charging && b.charging !== 'none'

  let last
  if (checkedOut) {
    const extra = (b.overstay_charge || 0) + (b.ev_charge || 0)
    last = { k: 'Visit complete', v: extra > 0 ? `${formatINR(extra)} extra` : 'No extra charges', tone: 'violet',
      sub: `Checked out ${formatDateTime(b.checked_out_at)}` }
  } else if (o.isLate && !o.inGrace) {
    last = { k: 'Overstay charge', v: `${formatINR(o.charge)} · ${o.chargeableHours} hr × ${formatINR(b.extra_rate_per_hour)}`, tone: 'rose', pulse: true }
  } else if (o.inGrace) {
    last = { k: 'Grace period', v: `Leave by ${formatTime(o.graceEndsAt)}`, tone: 'brand', sub: `${formatDuration(o.graceEndsAt - now)} left, then ${formatINR(b.extra_rate_per_hour)}/hr` }
  } else {
    last = started
      ? { k: 'Time left', v: formatDuration(new Date(b.exit_time) - now), mono: true, sub: `Then ${formatINR(b.extra_rate_per_hour)}/hr after ${b.grace_minutes} min grace` }
      : { k: 'Valid from', v: formatDateTime(b.entry_time), sub: `${b.duration_hours} hr booking` }
  }

  const tiles = [
    { k: 'Vehicle', v: b.plate, mono: true },
    { k: 'Exit by', v: formatDateTime(b.exit_time), sub: b.actual_entry_at ? `Entered at ${formatTime(b.actual_entry_at)}` : undefined },
    { k: 'Parking paid', v: `${formatINR(b.amount)} · ${b.payment_method === 'wallet' ? 'Wallet' : 'UPI'}`,
      sub: charging ? `${CHARGING[b.charging]?.short} charging · ${b.units_used != null ? `${b.units_used} units = ${formatINR(b.ev_charge)}` : `${formatINR(b.charge_rate_per_unit)}/unit`}` : undefined },
    last,
  ]
  const tone = {
    rose: 'border-rose-400/40 bg-rose-500/[0.08]',
    violet: 'border-violet-400/30 bg-violet-500/[0.08]',
    brand: 'border-brand-400/40 bg-brand-400/[0.07]',
  }
  return (
    <div className="grid grid-cols-2 gap-3">
      {tiles.map((t) => (
        <motion.div key={t.k}
          animate={t.pulse ? { boxShadow: ['0 0 0 0 rgba(244,63,94,0)', '0 0 0 4px rgba(244,63,94,0.18)', '0 0 0 0 rgba(244,63,94,0)'] } : {}}
          transition={{ duration: 1.8, repeat: Infinity }}
          className={`min-w-0 rounded-xl border px-3.5 py-2.5 ${tone[t.tone] ?? 'border-white/10 bg-white/[0.03]'}`}>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">{t.k}</p>
          <p className={`mt-0.5 truncate text-lg font-semibold leading-snug text-white ${t.mono ? 'font-mono tracking-wide' : 'font-display'}`}>{t.v}</p>
          {t.sub && <p className="truncate text-[11px] text-slate-400">{t.sub}</p>}
        </motion.div>
      ))}
    </div>
  )
}
