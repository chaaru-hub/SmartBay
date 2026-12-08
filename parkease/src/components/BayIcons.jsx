import { slotLabel } from '../lib/slots'

export function WheelchairIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="10" cy="4" r="1.6" fill="currentColor" stroke="none" />
      <path d="M10 7.5v6h6l2.5 5" />
      <path d="M10 10.5h5" />
      <path d="M6.5 11.5a5.5 5.5 0 1 0 8 5.5" />
    </svg>
  )
}

export function BoltIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z" />
    </svg>
  )
}

/** Small icon for a bay type (nothing for standard bays). */
export function BayTypeIcon({ type, className = 'h-4 w-4' }) {
  if (type === 'accessible') return <WheelchairIcon className={`${className} text-sky-400`} />
  if (type === 'ev') return <BoltIcon className={`${className} text-emerald-400`} />
  return null
}

/** "P-07" with its type icon, e.g. for tables and summaries. */
export function SlotTag({ slot, type, label, showLabel = false }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-mono">
      <BayTypeIcon type={type} className="h-3.5 w-3.5" />
      {label ?? slotLabel(slot)}
      {showLabel && type && type !== 'standard' && (
        <span className="font-sans text-xs font-normal text-slate-400">{type === 'ev' ? 'EV charging' : 'Accessible'}</span>
      )}
    </span>
  )
}
