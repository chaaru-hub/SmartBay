import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import Page, { Alert, Spinner } from '../components/Page'
import EntryCard, { CardStats } from '../components/EntryCard'
import StatusBadge from '../components/StatusBadge'
import { getBooking, listMyBookings, subscribe } from '../lib/api'
import { useCustomer } from '../hooks/useCustomer'
import { PHONE_RE } from '../lib/validation'
import { formatDateTime } from '../lib/format'
import { bayLabel } from '../lib/slots'
import { LAST_BOOKING_KEY } from './Book'

function remembered() {
  try { return JSON.parse(sessionStorage.getItem(LAST_BOOKING_KEY)) || {} } catch { return {} }
}

const ease = [0.22, 1, 0.36, 1]

export default function MyCard() {
  const [params] = useSearchParams()
  const last = remembered()
  const initialId = (params.get('id') || last.id || '').toUpperCase()
  const [id, setId] = useState(initialId)
  const [phone, setPhone] = useState(last.id === initialId ? last.phone || '' : '')
  const [query, setQuery] = useState(null) // {id, phone} once submitted
  const [booking, setBooking] = useState(undefined)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!query) return
    setBooking(await getBooking(query.id, query.phone))
  }, [query])

  useEffect(() => {
    if (!query) return
    let alive = true
    setBusy(true)
    load().finally(() => alive && setBusy(false))
    const off = subscribe(load) // realtime: card appears as soon as admin approves
    return () => { alive = false; off() }
  }, [query, load])

  const valid = id.trim().length >= 4 && PHONE_RE.test(phone)

  // the logged-in user's own bookings, kept live
  const customer = useCustomer()
  const [mine, setMine] = useState(null)
  useEffect(() => {
    if (!customer) return setMine([])
    const loadMine = () => listMyBookings().then(setMine).catch(() => setMine([]))
    loadMine()
    return subscribe(loadMine)
  }, [customer])
  const open = (b) => {
    setId(b.id)
    setPhone(b.phone)
    setQuery({ id: b.id, phone: b.phone })
  }

  // arriving with a remembered id + phone (e.g. from the payment page) → look it up
  useEffect(() => {
    if (valid && !query) setQuery({ id: id.trim().toUpperCase(), phone })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // otherwise open the newest card that is ready
  useEffect(() => {
    if (query || !mine?.length) return
    const ready = mine.find((b) => b.status === 'approved') ?? mine[0]
    open(ready)
  }, [mine]) // eslint-disable-line react-hooks/exhaustive-deps

  const showCard = booking && (booking.status === 'approved' || booking.status === 'checked_out')

  return (
    <Page className="max-w-6xl">
      {/* ---------- header: title + steps | lookup ---------- */}
      <motion.header initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }}
        className="mb-5 grid items-center gap-6 lg:grid-cols-[auto_minmax(0,560px)] lg:justify-between lg:gap-12">
        <div>
          <h1 className="font-display text-4xl font-semibold tracking-tight text-white sm:text-5xl">My Entry Card</h1>
          <div className="mt-3"><Steps /></div>
        </div>
        <form className="glass grid items-end gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]" noValidate
          onSubmit={(e) => { e.preventDefault(); if (valid) setQuery({ id: id.trim().toUpperCase(), phone }) }}>
          <label className="block">
            <span className="mb-1.5 block text-sm text-slate-300">Booking ID</span>
            <input className="input font-mono uppercase" placeholder="PF…" value={id}
              onChange={(e) => setId(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12))} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm text-slate-300">Phone number</span>
            <input className="input" placeholder="10-digit phone" inputMode="numeric" value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} />
          </label>
          <button className="btn-primary h-[46px] !rounded-xl px-6" disabled={!valid || busy}>{busy ? <Spinner /> : 'Find my card'}</button>
        </form>
      </motion.header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
        {/* ---------- left: detail tiles + your bookings ---------- */}
        <div className="min-w-0 space-y-3">
        {showCard && <CardStats booking={booking} />}
        <section className="glass overflow-hidden !p-0">
          <h2 className="border-b border-white/10 px-5 py-4 font-display text-lg font-semibold text-white">Your bookings</h2>
          {mine === null ? (
            <p className="px-5 py-6 text-sm text-slate-500"><Spinner /> Loading…</p>
          ) : mine.length === 0 ? (
            <p className="px-5 py-6 text-sm text-slate-400">
              {customer ? <>No bookings yet. <Link to="/book" className="text-brand-300">Book a slot →</Link></> : <>Log in to see your bookings, or look one up above.</>}
            </p>
          ) : (
            <ul className="divide-y divide-white/[0.06]">
              {mine.map((b) => {
                const on = query?.id === b.id
                return (
                  <li key={b.id}>
                    <button type="button" onClick={() => open(b)}
                      className={`grid w-full grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-3 px-5 py-3 text-left text-sm transition sm:grid-cols-[4rem_7rem_minmax(0,1fr)_auto]
                        ${on ? 'bg-brand-400/[0.09]' : 'hover:bg-white/[0.04]'}`}>
                      <span className={`font-mono font-semibold ${on ? 'text-brand-200' : 'text-white'}`}>{bayLabel(b)}</span>
                      <span className="truncate font-mono text-slate-300">{b.id}</span>
                      <span className="hidden text-center text-slate-400 sm:block">{formatDateTime(b.entry_time)}</span>
                      <span className="justify-self-end"><StatusBadge status={b.status} /></span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
        </div>

        {/* ---------- right: the card ---------- */}
        <div>
          <AnimatePresence mode="wait">
            {!query && (
              <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                className="mx-auto grid aspect-[4/7] max-w-[340px] place-items-center rounded-[28px] border border-dashed border-white/15 p-8 text-center">
                <div>
                  <p className="font-display text-lg font-semibold text-white">Your entry card appears here</p>
                  <p className="mt-2 text-sm text-slate-400">Pick a booking or look one up.</p>
                </div>
              </motion.div>
            )}
            {query && booking === null && (
              <motion.div key="nf" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <Alert>No booking matches that ID and phone number.</Alert>
              </motion.div>
            )}
            {showCard && (
              <motion.div key={`card-${booking.id}`}><EntryCard booking={booking} /></motion.div>
            )}
            {(booking?.status === 'expired' || booking?.status === 'rejected') && (
              <motion.div key={`exp-${booking.id}`}>
                <EntryCard booking={booking} />
                <div className="mt-3 text-center"><Link to="/book" className="btn-primary">Book again</Link></div>
              </motion.div>
            )}
            {booking && !showCard && booking.status !== 'expired' && booking.status !== 'rejected' && (
              <motion.div key={`st-${booking.id}-${booking.status}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                className="glass p-6">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-sm text-slate-300">{bayLabel(booking)} · {booking.id}</span>
                  <StatusBadge status={booking.status} />
                </div>
                <Timeline status={booking.status} />
                <div className="mt-6 text-sm text-slate-300">
                  {booking.status === 'pending_payment' && <>Payment not submitted yet. <Link className="text-brand-300 underline" to={`/pay/${booking.id}`} state={{ phone: booking.phone }}>Complete payment →</Link></>}
                  {booking.status === 'verification_pending' && <span className="flex items-center gap-2"><Spinner className="h-3 w-3 text-brand-300" /> Waiting for admin to verify your payment. This page updates automatically.</span>}
                  {booking.status === 'rejected' && <>Rejected: {booking.rejected_reason}. <Link className="text-brand-300 underline" to="/book">Book again</Link></>}
                  {booking.status === 'expired' && <>The 15-minute hold expired before payment. <Link className="text-brand-300 underline" to="/book">Book again</Link></>}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </Page>
  )
}

/** 1 Slot — 2 Payment — 3 Entry card (this page). */
function Steps() {
  const steps = ['Slot', 'Payment', 'Entry card']
  return (
    <ol className="flex items-center gap-2 text-xs" aria-label="Booking steps">
      {steps.map((s, i) => {
        const current = i === steps.length - 1
        return (
          <li key={s} className="flex items-center gap-2">
            <span className={`grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold ${current ? 'bg-brand-400 text-ink-950' : 'bg-brand-400/15 text-brand-300'}`}>{i + 1}</span>
            <span className={current ? 'font-semibold text-white' : 'text-brand-300'}>{s}</span>
            {i < steps.length - 1 && <span className="mx-1 h-px w-8 bg-brand-400/40" />}
          </li>
        )
      })}
    </ol>
  )
}

function Timeline({ status }) {
  const steps = ['Slot held', 'Payment submitted', 'Verified']
  const idx = { pending_payment: 0, verification_pending: 1, approved: 2 }[status] ?? 0
  const failed = status === 'rejected' || status === 'expired'
  return (
    <ol className="flex items-center gap-2">
      {steps.map((s, i) => (
        <li key={s} className="flex flex-1 items-center gap-2">
          <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold
            ${i < idx || (i === idx && !failed) ? 'bg-brand-400 text-ink-950' : failed && i === idx + 1 ? 'bg-rose-500/30 text-rose-200' : 'bg-white/10 text-slate-500'}`}>
            {i < idx ? '✓' : i + 1}
          </span>
          <span className="hidden text-xs text-slate-400 sm:inline">{s}</span>
          {i < steps.length - 1 && <span className={`h-0.5 flex-1 rounded ${i < idx ? 'bg-brand-400' : 'bg-white/10'}`} />}
        </li>
      ))}
    </ol>
  )
}
