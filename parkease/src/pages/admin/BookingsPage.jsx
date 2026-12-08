import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence } from 'framer-motion'
import { bayLabel } from '../../lib/slots'
import { formatINR } from '../../lib/format'
import { CHARGING } from '../../lib/pricing'
import { AdminHeader, Bay, btn, Card, SearchBox, Segments, StatusPill, windowText } from './AdminUI'
import CheckoutModal from './CheckoutModal'

const PER_PAGE = 8
const TABS = [
  ['all', 'All', () => true],
  ['approved', 'Approved', (b) => b.status === 'approved'],
  ['pending', 'Pending', (b) => b.status === 'verification_pending' || b.status === 'pending_payment'],
  ['expired', 'Hold expired', (b) => b.status === 'expired'],
  ['checked_out', 'Checked out', (b) => b.status === 'checked_out'],
  ['rejected', 'Rejected', (b) => b.status === 'rejected'],
]

/** Every booking, newest first, with status tabs, search, pages and CSV export. Click an approved row to check the car out. */
export default function BookingsPage({ bookings }) {
  const [tab, setTab] = useState('all')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(0)
  const [checkout, setCheckout] = useState(null)

  const sorted = useMemo(() => [...bookings].sort((a, b) => new Date(b.created_at || b.entry_time) - new Date(a.created_at || a.entry_time)), [bookings])
  const counts = Object.fromEntries(TABS.map(([id, , f]) => [id, sorted.filter(f).length]))
  const rows = useMemo(() => {
    const f = TABS.find((t) => t[0] === tab)[2]
    const s = q.trim().toUpperCase()
    return sorted.filter(f).filter((b) => !s || [b.id, b.plate, b.full_name.toUpperCase(), b.phone].some((x) => (x || '').includes(s)))
  }, [sorted, tab, q])
  useEffect(() => setPage(0), [tab, q])
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE))
  const shown = rows.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE)

  function exportCsv() {
    const head = ['Booking ID', 'Name', 'Phone', 'Plate', 'Bay', 'Entry', 'Exit', 'Amount', 'Paid by', 'Charging', 'Units', 'Overstay', 'Status']
    const cell = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
    const lines = rows.map((b) => [b.id, b.full_name, b.phone, b.plate, bayLabel(b), new Date(b.entry_time).toLocaleString('en-IN'), new Date(b.exit_time).toLocaleString('en-IN'),
      b.amount, b.payment_method === 'wallet' ? 'Wallet' : 'UPI', CHARGING[b.charging]?.short ?? '', b.units_used ?? '', b.overstay_charge || 0, b.status])
    const csv = [head, ...lines].map((r) => r.map(cell).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: `parkflow-bookings-${new Date().toISOString().slice(0, 10)}.csv` })
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }

  return (
    <>
      <AdminHeader title="All bookings" subtitle="Every booking made on ParkFlow, newest first.">
        <button className={btn.ghost} onClick={exportCsv} disabled={!rows.length}>Export CSV</button>
      </AdminHeader>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <Segments value={tab} onChange={setTab}
          items={TABS.filter(([id]) => id !== 'rejected' || counts.rejected > 0).map(([id, label]) => ({ id, label, count: counts[id] }))} />
        <SearchBox value={q} onChange={setQ} placeholder="Search ID, name or plate" />
      </div>

      <Card className="overflow-hidden">
        {/* phones: one card per booking */}
        <ul className="divide-y divide-white/[0.07] lg:hidden">
          {!shown.length ? (
            <li className="px-5 py-10 text-center text-sm text-slate-400">No bookings found.</li>
          ) : shown.map((b) => {
            const canOut = b.status === 'approved'
            return (
              <li key={b.id}>
                <button type="button" disabled={!canOut} onClick={() => setCheckout(b)}
                  className="flex w-full items-center gap-3 px-4 py-3.5 text-left enabled:active:bg-white/[0.03]">
                  <Bay label={bayLabel(b)} className="w-14 shrink-0 text-[1.6rem]" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-mono text-[12px] font-bold tracking-wide text-white">{b.id} · {b.plate}</span>
                    <span className="block truncate text-[12px] font-medium text-slate-200">{b.full_name.toUpperCase()}</span>
                    <span className="block truncate text-[11px] text-slate-500">{windowText(b.entry_time, b.exit_time)}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1.5">
                    <span className="text-[14px] font-semibold text-white">{formatINR(b.amount + (b.ev_charge || 0) + (b.overstay_charge || 0))}</span>
                    <span className="origin-right scale-90"><StatusPill status={b.status} /></span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>

        <div className="overflow-x-auto max-lg:hidden">
          <table className="w-full min-w-[60rem] text-left">
            <thead>
              <tr className="border-b border-white/[0.07] text-[13px] font-semibold uppercase tracking-[0.18em] text-slate-400">
                {['Booking ID', 'Holder', 'Plate', 'Bay', 'Time', 'Amount', 'Status'].map((h) => <th key={h} className="whitespace-nowrap px-5 py-5 font-semibold first:pl-8 last:pr-8">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.07]">
              {!shown.length ? (
                <tr><td colSpan={7} className="px-8 py-12 text-center text-slate-400">No bookings found.</td></tr>
              ) : shown.map((b) => {
                const canOut = b.status === 'approved'
                return (
                  <tr key={b.id} onClick={canOut ? () => setCheckout(b) : undefined}
                    className={`group text-[16px] ${canOut ? 'cursor-pointer hover:bg-white/[0.03]' : ''}`} title={canOut ? 'Click to check this car out' : undefined}>
                    <td className="whitespace-nowrap px-5 py-5 pl-8 font-mono font-bold tracking-wide text-white">{b.id}</td>
                    <td className="max-w-[13rem] truncate whitespace-nowrap px-5 py-5 text-white" title={b.full_name}>{b.full_name.toUpperCase()}</td>
                    <td className="whitespace-nowrap px-5 py-5 font-mono font-semibold tracking-wide text-slate-200">{b.plate}</td>
                    <td className="px-5 py-5"><Bay label={bayLabel(b)} className="text-[2rem]" /></td>
                    <td className="whitespace-nowrap px-5 py-5 text-slate-300">{windowText(b.entry_time, b.exit_time)}</td>
                    <td className="whitespace-nowrap px-5 py-5 font-semibold text-white">{formatINR(b.amount + (b.ev_charge || 0) + (b.overstay_charge || 0))}</td>
                    <td className="py-5 pl-5 pr-8">
                      <span className="flex items-center gap-3">
                        <StatusPill status={b.status} />
                        {canOut && <span className="hidden text-sm font-semibold text-brand-300 group-hover:inline">Check out →</span>}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] px-4 py-4 lg:px-8 lg:py-5">
          <span className="text-[13px] text-slate-400 lg:text-[15px]">
            {rows.length ? `Showing ${page * PER_PAGE + 1} to ${Math.min(rows.length, (page + 1) * PER_PAGE)} of ${rows.length}` : 'Showing 0 of 0'}
          </span>
          <div className="flex gap-3">
            <button className={btn.ghost + ' !py-2.5'} disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</button>
            <button className={btn.ghost + ' !py-2.5'} disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>Next</button>
          </div>
        </div>
      </Card>

      {createPortal(<AnimatePresence>{checkout && <CheckoutModal b={checkout} onClose={() => setCheckout(null)} />}</AnimatePresence>, document.body)}
    </>
  )
}
