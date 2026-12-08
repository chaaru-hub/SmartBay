const MAP = {
  pending_payment: ['Awaiting payment', 'bg-indigo-400/10 text-indigo-300 ring-indigo-400/30'],
  verification_pending: ['Verification pending', 'bg-brand-400/10 text-brand-300 ring-brand-400/30'],
  approved: ['Approved', 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/30'],
  rejected: ['Rejected', 'bg-rose-400/10 text-rose-300 ring-rose-400/30'],
  expired: ['Hold expired', 'bg-slate-400/10 text-slate-300 ring-slate-400/30'],
  checked_out: ['Checked out', 'bg-violet-400/10 text-violet-300 ring-violet-400/30'],
}
export const STATUS_LABEL = Object.fromEntries(Object.entries(MAP).map(([k, v]) => [k, v[0]]))

export default function StatusBadge({ status }) {
  const [label, cls] = MAP[status] ?? [status, 'bg-white/10 text-slate-300 ring-white/20']
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${cls}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  )
}
