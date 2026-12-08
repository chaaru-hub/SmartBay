import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import Page, { Alert, PageHeader, Spinner } from '../components/Page'
import StatusBadge from '../components/StatusBadge'
import EntryCard from '../components/EntryCard'
import { SlotTag } from '../components/BayIcons'
import { bayLabel } from '../lib/slots'
import { getBooking, getCustomer, payWithWallet, submitPayment, subscribe } from '../lib/api'
import { useWallet } from '../hooks/useWallet'
import { useSettings } from '../hooks/useSettings'
import { useNow } from '../hooks/useNow'
import { formatDateTime, formatDuration, formatINR, slotLabel } from '../lib/format'
import { PHONE_RE } from '../lib/validation'
import { CHARGING } from '../lib/pricing'
import { LAST_BOOKING_KEY } from './Book'

function rememberedPhone(id) {
  try {
    const last = JSON.parse(sessionStorage.getItem(LAST_BOOKING_KEY))
    return last?.id === id ? last.phone : ''
  } catch {
    return ''
  }
}

export default function Payment() {
  const { id } = useParams()
  const location = useLocation()
  const [phone, setPhone] = useState(location.state?.phone || rememberedPhone(id))
  const [booking, setBooking] = useState(undefined) // undefined = loading, null = not found
  const settings = useSettings()

  const load = useCallback(async () => {
    if (!phone) return
    setBooking(await getBooking(id, phone))
  }, [id, phone])

  useEffect(() => {
    load()
    return subscribe(load)
  }, [load])

  if (!phone) return <Page><PhoneGate id={id} onSubmit={setPhone} /></Page>
  if (booking === undefined) return <Page><div className="grid h-64 place-items-center"><Spinner className="h-8 w-8 text-brand-400" /></div></Page>
  if (booking === null)
    return (
      <Page className="max-w-lg">
        <Alert>We couldn't find booking <b>{id}</b> for that phone number.</Alert>
        <button className="btn-ghost mt-4" onClick={() => setPhone('')}>Try another number</button>
      </Page>
    )

  return (
    <Page className="max-w-4xl">
      <PageHeader eyebrow="Step 3 of 3 · Pay" title="Payment" subtitle={<>Booking <span className="font-mono text-slate-200">{booking.id}</span></>}>
        <StatusBadge status={booking.status} />
      </PageHeader>
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Summary booking={booking} />
        <AnimatePresence mode="wait">
          <motion.div key={booking.status} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
            {booking.status === 'pending_payment' && <PayPanel booking={booking} qr={settings?.qr_image_url} onDone={setBooking} onExpire={load} />}
            {booking.status === 'verification_pending' && <Pending booking={booking} />}
            {booking.status === 'approved' && <Approved booking={booking} />}
            {booking.status === 'checked_out' && <Approved booking={booking} />}
            {(booking.status === 'rejected' || booking.status === 'expired') && <Dead booking={booking} />}
          </motion.div>
        </AnimatePresence>
      </div>
    </Page>
  )
}

function Summary({ booking: b }) {
  const rows = [
    ['Name', b.full_name],
    ['Phone', `+91 ${b.phone}`],
    ['Plate', <span className="font-mono tracking-widest">{b.plate}</span>],
    ['Slot', <SlotTag slot={b.slot} label={bayLabel(b)} type={b.slot_type} showLabel />],
    ['Entry', formatDateTime(b.entry_time)],
    ['Exit', formatDateTime(b.exit_time)],
    ['Parking', `${b.duration_hours} hr × ${formatINR(b.hourly_rate)} = ${formatINR(b.parking_amount ?? b.duration_hours * b.hourly_rate)}`],
    ...(b.slot_type === 'ev' ? [['Charging', chargingText(b)]] : []),
  ]
  return (
    <div className="glass h-fit p-6">
      <h2 className="mb-3 font-display text-lg font-semibold">Booking summary</h2>
      <dl className="divide-y divide-white/5 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-2.5"><dt className="text-slate-400">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
        ))}
      </dl>
      <div className="mt-4 flex items-baseline justify-between rounded-xl bg-brand-400/10 px-4 py-3">
        <span className="text-sm text-brand-200">Amount to pay</span>
        <span className="font-display text-2xl font-semibold text-brand-300">{formatINR(b.amount)}</span>
      </div>
    </div>
  )
}

/** e.g. "DC fast · ₹20/unit, billed after your visit" or "12.5 units × ₹20 = ₹250" */
export function chargingText(b) {
  if (!b.charging || b.charging === 'none') return 'Not included (park only)'
  const name = CHARGING[b.charging]?.short ?? 'EV'
  if (b.units_used != null) return `${name} · ${b.units_used} units × ${formatINR(b.charge_rate_per_unit)} = ${formatINR(b.ev_charge)}`
  return `${name} · ${formatINR(b.charge_rate_per_unit)}/unit, billed from your wallet when you leave`
}

const METHODS = [
  { id: 'wallet', label: 'Park Wallet', hint: 'Instant · paid from your balance', icon: WalletIcon },
  { id: 'upi', label: 'UPI', hint: 'Scan the QR with any UPI app', icon: UpiIcon },
  { id: 'card', label: 'Credit / debit card', hint: 'Coming soon', icon: CardIcon, soon: true },
]

function PayPanel({ booking, qr, onDone, onExpire }) {
  const now = useNow(1000)
  const left = new Date(booking.hold_expires_at) - now
  const loggedIn = !!getCustomer()
  const wallet = useWallet()
  const [method, setMethod] = useState(loggedIn ? 'wallet' : 'upi')
  const [ref, setRef] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (left <= 0) onExpire()
  }, [left <= 0]) // eslint-disable-line react-hooks/exhaustive-deps

  const balance = wallet?.balance ?? 0
  const walletShort = method === 'wallet' && wallet && balance < booking.amount
  const canPay =
    !busy && left > 0 &&
    ((method === 'wallet' && loggedIn && wallet && !walletShort) || (method === 'upi' && ref.length >= 6))

  async function pay(e) {
    e.preventDefault()
    if (!canPay) return
    setError('')
    setBusy(true)
    try {
      onDone(method === 'wallet' ? await payWithWallet(booking.id) : await submitPayment(booking.id, booking.phone, ref))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const urgent = left < 3 * 60_000
  return (
    <form onSubmit={pay} noValidate className="glass flex flex-col overflow-hidden !p-0">
      {/* ---------- slot held for ---------- */}
      <div className={`flex items-center justify-between border-b border-white/10 px-6 py-4 ${urgent ? 'bg-rose-500/10' : ''}`}>
        <span className={`text-sm font-medium ${urgent ? 'text-rose-200' : 'text-slate-200'}`}>Slot held for</span>
        <span className={`rounded-lg border px-3 py-1 font-mono text-lg font-bold ${urgent ? 'border-rose-400/40 text-rose-200' : 'border-white/15 text-white'}`}>
          {formatDuration(left)}
        </span>
      </div>

      <div className="flex-1 p-6">
        {/* ---------- payment methods ---------- */}
        <h2 className="mb-3 font-display text-lg font-semibold text-white">Payment methods</h2>
        <div className="space-y-2.5" role="radiogroup" aria-label="Payment method">
          {METHODS.map((m) => {
            const on = method === m.id
            const off = m.soon || (m.id === 'wallet' && !loggedIn)
            const Icon = m.icon
            return (
              <button key={m.id} type="button" role="radio" aria-checked={on} disabled={off}
                onClick={() => { setMethod(m.id); setError('') }}
                className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition
                  ${on ? 'border-brand-400 bg-brand-400/10 shadow-[0_0_24px_-10px] shadow-brand-400' : 'border-white/10 bg-white/[0.02] hover:border-white/25'}
                  ${off ? 'cursor-not-allowed opacity-50 hover:border-white/10' : ''}`}>
                <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-brand-400' : 'border-white/25'}`}>
                  {on && <span className="h-2.5 w-2.5 rounded-full bg-brand-400" />}
                </span>
                <Icon className={`h-5 w-5 shrink-0 ${on ? 'text-brand-300' : 'text-slate-400'}`} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-white">{m.label}</span>
                  <span className="block text-xs text-slate-400">
                    {m.id === 'wallet' && !loggedIn ? 'Log in to use your wallet' : m.hint}
                  </span>
                </span>
                {m.id === 'wallet' && loggedIn && (
                  <span className="font-mono text-sm text-brand-200">{wallet ? formatINR(balance) : '…'}</span>
                )}
                {m.soon && <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-300">Soon</span>}
              </button>
            )
          })}
        </div>

        {/* ---------- details for the chosen method ---------- */}
        <AnimatePresence mode="wait">
          <motion.div key={method} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }} className="mt-5">
            {method === 'wallet' && wallet && (
              walletShort ? (
                <Alert kind="warn">
                  Your wallet has {formatINR(balance)}, you need {formatINR(booking.amount)}.{' '}
                  <Link to="/wallet" className="font-semibold underline">Add money</Link> or choose UPI.
                </Alert>
              ) : (
                <p className="rounded-xl bg-white/5 px-4 py-3 text-sm text-slate-300">
                  {formatINR(booking.amount)} will be debited from your Park Wallet right away. Balance after payment:{' '}
                  <b className="font-mono text-white">{formatINR(balance - booking.amount)}</b>
                </p>
              )
            )}

            {method === 'upi' && (
              <div className="space-y-4">
                <div className="mx-auto grid aspect-square w-full max-w-[220px] place-items-center overflow-hidden rounded-2xl bg-white p-3">
                  {qr ? (
                    <img src={qr} alt="Payment QR code" className="h-full w-full object-contain" />
                  ) : (
                    <div className="text-center text-sm text-slate-500">QR not uploaded yet.<br />Ask the parking admin.</div>
                  )}
                </div>
                <p className="text-center text-sm text-slate-400">
                  Scan & pay <b className="text-brand-300">{formatINR(booking.amount)}</b>, then enter the transaction number below.
                </p>
                <label className="block">
                  <span className="label">UPI transaction number (UTR)</span>
                  <input className="input font-mono uppercase tracking-wider" value={ref} autoFocus
                    onChange={(e) => setRef(e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 30))}
                    placeholder="e.g. 412345678901" />
                </label>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        {error && <div className="mt-4"><Alert>{error}</Alert></div>}
      </div>

      {/* ---------- one Pay button for every method ---------- */}
      <div className="border-t border-white/10 px-6 py-4">
        <button className="btn-primary w-full py-3 text-base" disabled={!canPay}>
          {busy ? <><Spinner /> Processing…</> : `Pay ${formatINR(booking.amount)}`}
        </button>
        <p className="mt-2 text-center text-xs text-slate-500">
          {method === 'upi' ? 'We verify your UPI payment, then issue the entry card.' : 'Your entry card is issued as soon as the payment goes through.'}
        </p>
      </div>
    </form>
  )
}

function WalletIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H18v3" /><rect x="3" y="8" width="18" height="12" rx="2.5" /><path d="M16 14h2" />
    </svg>
  )
}
function UpiIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3M21 14v.01M14 21h3M21 18v3" />
    </svg>
  )
}
function CardIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.5" y="5" width="19" height="14" rx="2.5" /><path d="M2.5 10h19M6.5 15h4" />
    </svg>
  )
}

function Pending({ booking }) {
  return (
    <div className="glass p-8 text-center">
      <motion.div className="mx-auto mb-5 grid h-20 w-20 place-items-center rounded-full border-2 border-brand-400/50 text-4xl"
        animate={{ rotate: [0, 180, 180, 360] }} transition={{ duration: 2.4, repeat: Infinity, times: [0, 0.4, 0.6, 1] }}>
        ⏳
      </motion.div>
      <h2 className="font-display text-2xl font-semibold">Verification pending</h2>
      <p className="mt-2 text-sm text-slate-400">
        We received reference <span className="font-mono text-slate-200">{booking.payment_ref}</span>. Your entry card will appear automatically once the admin verifies it — keep this page open.
      </p>
      <Link to={`/card?id=${booking.id}`} className="btn-ghost mt-6">Go to My Entry Card</Link>
    </div>
  )
}

function Approved({ booking }) {
  return (
    <div className="glass p-8 text-center">
      <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 200, damping: 12 }}
        className="mx-auto mb-5 grid h-20 w-20 place-items-center rounded-full bg-emerald-400 text-4xl text-ink-950">✓</motion.div>
      <h2 className="font-display text-2xl font-semibold">{booking.payment_method === 'wallet' ? 'Paid from your wallet!' : 'Payment verified!'}</h2>
      <p className="mt-2 text-sm text-slate-400">Your entry card for bay {bayLabel(booking)} is ready.</p>
      <Link to={`/card?id=${booking.id}`} className="btn-primary mt-6">View entry card →</Link>
    </div>
  )
}

function Dead({ booking }) {
  const expired = booking.status === 'expired'
  if (expired || booking.status === 'rejected')
    return (
      <div>
        <EntryCard booking={booking} />
        <div className="text-center">
          <p className="mt-4 text-sm text-slate-400">
            {expired ? 'The 15-minute hold ran out before payment, so the slot was released.' : 'The admin could not verify this payment, so the slot was released.'}
          </p>
          <Link to="/book" className="btn-primary mt-4">Book again</Link>
        </div>
      </div>
    )
  return (
    <div className="glass p-8 text-center">
      <div className="mx-auto mb-5 grid h-20 w-20 place-items-center rounded-full bg-rose-500/15 text-4xl">{expired ? '⌛' : '✕'}</div>
      <h2 className="font-display text-2xl font-semibold">{expired ? 'Hold expired' : 'Payment rejected'}</h2>
      <p className="mt-2 text-sm text-slate-400">
        {expired ? 'The 15-minute hold ran out before payment was submitted, so the slot was released.' : booking.rejected_reason}
      </p>
      <Link to="/book" className="btn-primary mt-6">Book again</Link>
    </div>
  )
}

function PhoneGate({ id, onSubmit }) {
  const [v, setV] = useState('')
  return (
    <form className="glass mx-auto max-w-md space-y-4 p-6" onSubmit={(e) => { e.preventDefault(); if (PHONE_RE.test(v)) onSubmit(v) }}>
      <h1 className="font-display text-xl font-semibold">Continue booking {id}</h1>
      <p className="text-sm text-slate-400">Enter the phone number you booked with.</p>
      <input className="input" inputMode="numeric" value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="9876543210" />
      <button className="btn-primary w-full" disabled={!PHONE_RE.test(v)}>Continue</button>
    </form>
  )
}
