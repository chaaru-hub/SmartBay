import { useState } from 'react'
import { motion } from 'framer-motion'
import { Alert, Spinner } from '../../components/Page'
import { checkoutBooking } from '../../lib/api'
import { bayLabel } from '../../lib/slots'
import { useNow } from '../../hooks/useNow'
import { CHARGING, chargingCost, computeOverstay, simulateUnits } from '../../lib/pricing'
import { formatDateTime, formatINR, formatTime } from '../../lib/format'

/** Check-out window: overstay + EV charger reading, taken from the Park Wallet first; render it on <body> (createPortal). */
export default function CheckoutModal({ b, onClose }) {
  const now = useNow(1000)
  const o = computeOverstay(b, now)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null)
  const charging = b.charging && b.charging !== 'none'
  // simulated charger reading, taken when the window opens (Re-read takes a new one)
  const [units, setUnits] = useState(() => (charging ? simulateUnits(b) : null))
  const [reading, setReading] = useState(false)
  const chg = done ? done.ev_charge : charging ? chargingCost(units, b.charge_rate_per_unit) : 0
  const over = done ? done.overstay_charge : o.charge
  const total = chg + over

  function reRead() {
    setReading(true)
    setTimeout(() => { setUnits(simulateUnits(b)); setReading(false) }, 700)
  }

  async function confirm() {
    setBusy(true)
    setError('')
    try { setDone(await checkoutBooking(b.id, charging ? units : null)) } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  return (
    <motion.div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div className="glass w-full max-w-3xl !rounded-xl bg-ink-900/95 p-6" initial={{ scale: 0.96, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96, y: 20 }}
        onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Check out booking">
        <div className="mb-4 flex items-baseline justify-between gap-3 border-b border-white/10 pb-3">
          <h3 className="font-display text-xl font-semibold">Check out {bayLabel(b)}</h3>
          <p className="text-sm text-slate-400">{b.full_name} · <span className="font-mono">{b.plate}</span></p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-4">
        <dl className="space-y-1.5 rounded-lg bg-white/5 p-4 text-sm">
          <Line k="Booked exit" v={formatDateTime(b.exit_time)} />
          <Line k="Grace period" v={`${b.grace_minutes} min (until ${formatTime(o.graceEndsAt)})`} />
          <Line k="Now" v={formatDateTime(done?.checked_out_at ?? now)} />
          <Line k="Chargeable hours" v={done ? done.overstay_hours : o.chargeableHours} />
          <Line k="Extra rate" v={`${formatINR(b.extra_rate_per_hour)}/hr`} />
          <Line k="Overstay" v={formatINR(over)} />
        </dl>
        {charging && (
          <div className="rounded-lg border border-brand-400/30 bg-brand-400/[0.07] p-4 text-sm">
            <p className="mb-2 font-medium text-white">{CHARGING[b.charging]?.label} · {formatINR(b.charge_rate_per_unit)}/unit</p>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-wider text-slate-400">Units used (charger reading)</p>
                <p className="font-mono text-2xl font-bold text-white">{reading ? '…' : (done?.units_used ?? units)} <span className="text-sm font-normal text-slate-400">kWh</span></p>
              </div>
              {!done && (
                <button type="button" className="btn-ghost !rounded-md !px-3 !py-1.5 text-xs" onClick={reRead} disabled={reading || busy}>
                  {reading ? <Spinner /> : '↻ Re-read'}
                </button>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-400">{done?.units_used ?? units} × {formatINR(b.charge_rate_per_unit)} = <b className="text-brand-200">{formatINR(chg)}</b></p>
          </div>
        )}
        </div>
        <div className="flex flex-col">
        <div className={`mb-4 flex-1 rounded-lg p-4 text-center ${total > 0 ? 'bg-rose-500/15' : 'bg-emerald-500/10'}`}>
          {done ? (
            <>
              <p className="text-xs uppercase tracking-wider text-slate-400">Taken from Park Wallet</p>
              <p className="font-display text-2xl font-semibold">{formatINR(done.wallet_deducted - (done.payment_method === 'wallet' ? done.amount : 0))}</p>
              <p className="mt-2 text-xs uppercase tracking-wider text-slate-400">Collect at exit</p>
              <p className={`font-display text-3xl font-semibold ${done.collect_at_exit > 0 ? 'text-rose-200' : 'text-emerald-200'}`}>{formatINR(done.collect_at_exit)}</p>
            </>
          ) : (
            <>
              <p className="text-xs uppercase tracking-wider text-slate-400">Total due{charging ? ' (charging + overstay)' : ''}</p>
              <p className="font-display text-3xl font-semibold">{formatINR(total)}</p>
              {total > 0 && <p className="mt-1 text-xs text-slate-400">Taken from the customer&apos;s Park Wallet first; any shortfall is collected at the exit.</p>}
            </>
          )}
        </div>
        {error && <div className="mb-3"><Alert>{error}</Alert></div>}
        {done ? (
          <button className="btn-primary w-full !rounded-md" onClick={onClose}>Done</button>
        ) : (
          <div className="flex gap-2">
            <button className="btn-primary flex-1 !rounded-md" onClick={confirm} disabled={busy || reading}>{busy ? <Spinner /> : 'Confirm check-out'}</button>
            <button className="btn-ghost !rounded-md" onClick={onClose}>Cancel</button>
          </div>
        )}
        </div>
        </div>
      </motion.div>
    </motion.div>
  )
}

function Line({ k, v }) {
  return <div className="flex justify-between gap-3"><dt className="text-slate-400">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
}
