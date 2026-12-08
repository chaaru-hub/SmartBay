import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Spinner } from '../../components/Page'
import { rejectBooking, reviewTopup, verifyBooking } from '../../lib/api'
import { bayLabel } from '../../lib/slots'
import { formatDateTime, formatINR } from '../../lib/format'
import { CHARGING } from '../../lib/pricing'
import { AdminHeader, Bay, btn, Card, clock, SearchBox, Segments, StatusPill, windowText } from './AdminUI'

/** "4128 9937 0214" — reference split into groups of four so it is easy to read out. */
const groups = (ref) => (ref || '').replace(/\s+/g, '').replace(/(.{4})(?=.)/g, '$1 ')

export default function PaymentsPage({ bookings, topups, signOut }) {
  const [view, setView] = useState('pending')
  const [q, setQ] = useState('')
  const [proof, setProof] = useState(null)

  const upi = (b) => b.payment_ref && b.payment_method !== 'wallet'
  const lists = useMemo(() => ({
    pending: bookings.filter((b) => b.status === 'verification_pending').sort((a, b) => new Date(b.payment_submitted_at) - new Date(a.payment_submitted_at)),
    verified: bookings.filter((b) => ['approved', 'checked_out'].includes(b.status) && upi(b)).sort((a, b) => new Date(b.verified_at || b.payment_submitted_at) - new Date(a.verified_at || a.payment_submitted_at)),
    rejected: bookings.filter((b) => b.status === 'rejected'),
  }), [bookings])
  const match = (b) => {
    const s = q.trim().toUpperCase()
    return !s || [b.id, b.plate, b.full_name?.toUpperCase(), b.payment_ref].some((x) => (x || '').includes(s))
  }
  const rows = lists[view].filter(match)
  const tops = view === 'pending' ? topups.filter((t) => !q.trim() || [t.payment_ref, t.customer?.full_name?.toUpperCase()].some((x) => (x || '').includes(q.trim().toUpperCase()))) : []

  return (
    <>
      <AdminHeader title="Payments" subtitle="Check each UPI payment, then approve it to release the entry card.">
        <Link to="/admin/scan" className={btn.primary}>Gate scanner</Link>
        <button className={`${btn.ghost} max-lg:hidden`} onClick={signOut}>Sign out</button>
      </AdminHeader>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <Segments value={view} onChange={setView} items={[
          { id: 'pending', label: 'Pending', count: lists.pending.length + topups.length },
          { id: 'verified', label: 'Verified', count: lists.verified.length },
          { id: 'rejected', label: 'Rejected', count: lists.rejected.length },
        ]} />
        <SearchBox value={q} onChange={setQ} placeholder="Search booking ID or plate" />
      </div>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/[0.07] px-6 py-5 sm:px-8">
          <h2 className="font-display text-xl font-bold text-white">
            {view === 'pending' ? 'Awaiting verification' : view === 'verified' ? 'Verified payments' : 'Rejected payments'}
          </h2>
          <span className="text-sm text-slate-400">Newest first · Live</span>
        </div>
        {!rows.length ? (
          <p className="px-8 py-12 text-center text-slate-400">
            {view === 'pending' ? (q ? 'Nothing matches.' : 'All caught up. New UPI payments appear here instantly.') : 'Nothing here yet.'}
          </p>
        ) : (
          <ul className="divide-y divide-white/[0.07]">
            <AnimatePresence initial={false}>
              {rows.map((b) => <PaymentRow key={b.id} b={b} view={view} onProof={() => setProof(b)} />)}
            </AnimatePresence>
          </ul>
        )}
      </Card>

      {view === 'pending' && tops.length > 0 && (
        <Card className="mt-6 overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/[0.07] px-6 py-5 sm:px-8">
            <h2 className="font-display text-xl font-bold text-white">Park Wallet top-ups</h2>
            <span className="text-sm text-slate-400">Money goes into the customer&apos;s wallet</span>
          </div>
          <ul className="divide-y divide-white/[0.07]">
            <AnimatePresence initial={false}>{tops.map((t) => <TopupRow key={t.id} t={t} />)}</AnimatePresence>
          </ul>
        </Card>
      )}

      {createPortal(<AnimatePresence>{proof && <ProofModal b={proof} onClose={() => setProof(null)} />}</AnimatePresence>, document.body)}
    </>
  )
}

function PaymentRow({ b, view, onProof }) {
  const [busy, setBusy] = useState('')
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const act = (kind, fn) => async () => {
    setBusy(kind); setError('')
    try { await fn() } catch (e) { setError(e.message); setBusy('') }
  }
  return (
    <motion.li layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: 40 }} className="px-6 py-5 sm:px-8">
      <div className="grid items-center gap-x-6 gap-y-4 md:grid-cols-[5.5rem_minmax(0,1.2fr)_minmax(13rem,1fr)_6.5rem_auto]">
        <Bay label={bayLabel(b)} className="text-[2.75rem]" />
        <div className="min-w-0">
          <p className="font-mono text-lg font-bold tracking-wide text-white">{b.id}</p>
          <p className="truncate text-[15px] text-slate-400">{b.full_name.toUpperCase()} · <span className="font-mono font-semibold text-slate-300">{b.plate}</span></p>
        </div>
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-slate-400">UPI reference</p>
          <p className="whitespace-nowrap font-mono text-[17px] font-bold tracking-wider text-white">{groups(b.payment_ref) || '—'}</p>
        </div>
        <div>
          <p className="font-display text-3xl font-bold text-white">{formatINR(b.amount)}</p>
          <p className="text-[14px] text-slate-400">{b.payment_submitted_at ? clock(b.payment_submitted_at) : ''}</p>
        </div>
        <div className="flex flex-wrap gap-3 md:justify-end">
          {view === 'pending' ? (
            <>
              <button className={btn.ghost + ' !py-2.5'} onClick={onProof}>View proof</button>
              <button className={btn.danger} disabled={!!busy} onClick={() => setRejecting((r) => !r)}>Reject</button>
              <button className={btn.ok} disabled={!!busy} onClick={act('ok', () => verifyBooking(b.id))}>{busy === 'ok' ? <Spinner /> : 'Approve'}</button>
            </>
          ) : view === 'verified' ? (
            <><StatusPill status={b.status} /><button className={btn.ghost + ' !py-2'} onClick={onProof}>Details</button></>
          ) : (
            <span className="max-w-[16rem] text-right text-sm text-rose-300">{b.rejected_reason || 'Rejected'}</span>
          )}
        </div>
      </div>
      {rejecting && (
        <div className="mt-4 flex flex-wrap gap-3 md:pl-[7rem]">
          <input className="input !w-auto min-w-[16rem] flex-1" placeholder="Reason, e.g. reference not found" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={120} autoFocus />
          <button className={btn.danger} disabled={!!busy} onClick={act('no', () => rejectBooking(b.id, reason))}>{busy === 'no' ? <Spinner /> : 'Confirm reject'}</button>
          <button className={btn.ghost + ' !py-2.5'} onClick={() => setRejecting(false)}>Cancel</button>
        </div>
      )}
      {error && <p className="mt-3 text-sm text-rose-300 md:pl-[7rem]">{error}</p>}
    </motion.li>
  )
}

function TopupRow({ t }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const act = (approve) => async () => {
    setBusy(approve ? 'ok' : 'no'); setError('')
    try { await reviewTopup(t.id, approve) } catch (e) { setError(e.message); setBusy('') }
  }
  return (
    <motion.li layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: 40 }} className="px-6 py-5 sm:px-8">
      <div className="grid items-center gap-x-6 gap-y-4 md:grid-cols-[5.5rem_minmax(0,1.2fr)_minmax(13rem,1fr)_6.5rem_auto]">
        <span className="grid h-12 w-16 place-items-center rounded-xl bg-emerald-500/10 text-[11px] font-bold uppercase tracking-wider text-emerald-300">Wallet</span>
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold text-white">{(t.customer?.full_name || 'Customer').toUpperCase()}</p>
          <p className="truncate text-[15px] text-slate-400">{t.customer?.email}{t.customer?.phone ? ` · +91 ${t.customer.phone}` : ''}</p>
        </div>
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-slate-400">UPI reference</p>
          <p className="font-mono text-[17px] font-bold tracking-wider text-white">{groups(t.payment_ref)}</p>
        </div>
        <div>
          <p className="font-display text-3xl font-bold text-emerald-300">+{formatINR(t.amount)}</p>
          <p className="text-[14px] text-slate-400">{clock(t.created_at)}</p>
        </div>
        <div className="flex gap-3 md:justify-end">
          <button className={btn.danger} disabled={!!busy} onClick={act(false)}>{busy === 'no' ? <Spinner /> : 'Reject'}</button>
          <button className={btn.ok} disabled={!!busy} onClick={act(true)}>{busy === 'ok' ? <Spinner /> : 'Approve'}</button>
        </div>
      </div>
      {error && <p className="mt-3 text-sm text-rose-300">{error}</p>}
    </motion.li>
  )
}

/** What the customer submitted, to match against the UPI app / bank statement. */
function ProofModal({ b, onClose }) {
  const rows = [
    ['Booking', b.id],
    ['Name', b.full_name],
    ['Phone', `+91 ${b.phone}`],
    ['Vehicle', b.plate],
    ['Bay', `${bayLabel(b)}${b.slot_type === 'ev' ? ' · EV' : b.slot_type === 'accessible' ? ' · Accessible' : ''}`],
    ['Time', windowText(b.entry_time, b.exit_time)],
    ['Amount', formatINR(b.amount)],
    ['Submitted', b.payment_submitted_at ? formatDateTime(b.payment_submitted_at) : '—'],
  ]
  return (
    <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div role="dialog" aria-modal="true" aria-label="Payment proof" onClick={(e) => e.stopPropagation()}
        initial={{ scale: 0.96, y: 16 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96, y: 16 }}
        className="w-full max-w-lg rounded-[26px] border border-white/10 bg-[#0d1116] p-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.2em] text-slate-400">Payment proof</p>
            <h3 className="mt-1 font-display text-2xl font-bold text-white">UPI reference</h3>
          </div>
          <StatusPill status={b.status} />
        </div>
        <p className="mt-4 rounded-2xl border border-brand-400/30 bg-brand-400/10 px-5 py-4 text-center font-mono text-2xl font-bold tracking-[0.12em] text-brand-100">{groups(b.payment_ref)}</p>
        <p className="mt-2 text-center text-xs text-slate-400">Find this 12-digit reference in your UPI app or bank statement and check the amount matches.</p>
        <dl className="mt-5 divide-y divide-white/[0.07] text-[15px]">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-2.5"><dt className="text-slate-400">{k}</dt><dd className="text-right font-medium text-white">{v}</dd></div>
          ))}
          {b.charging && b.charging !== 'none' && (
            <div className="flex justify-between gap-4 py-2.5"><dt className="text-slate-400">Charging</dt><dd className="text-right font-medium text-white">{CHARGING[b.charging]?.label}, billed at exit</dd></div>
          )}
        </dl>
        <button className={btn.ghost + ' mt-5 w-full'} onClick={onClose}>Close</button>
      </motion.div>
    </motion.div>
  )
}
