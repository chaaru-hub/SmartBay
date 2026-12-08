/** Small building blocks shared by the admin pages (header, cards, tabs, status pills). */

export const poster = { fontFamily: 'var(--font-poster)' }

export function AdminHeader({ title, subtitle, children }) {
  return (
    // phones: title on the left, one small action on the right (like a native app); desktop: big header
    <header className="mb-5 flex items-start justify-between gap-3 lg:mb-7 lg:flex-wrap lg:items-end lg:gap-4">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-brand-400 lg:text-[13px]">Admin portal</p>
        <h1 className="mt-1 font-display text-[32px] font-bold leading-tight tracking-tight text-white lg:mt-2 lg:text-5xl">{title}</h1>
        {subtitle && <p className="mt-1 text-[13px] leading-snug text-slate-400 lg:mt-2 lg:text-[15px]">{subtitle}</p>}
      </div>
      {children && (
        <div className="flex shrink-0 gap-2 pt-1 *:max-lg:rounded-xl *:max-lg:px-3.5 *:max-lg:py-2 *:max-lg:text-[13px] lg:flex-wrap lg:gap-3 lg:pt-0">
          {children}
        </div>
      )}
    </header>
  )
}

export function Card({ className = '', children }) {
  return <section className={`rounded-[26px] border border-white/10 bg-[#0d1116] ${className}`}>{children}</section>
}

/** Segmented tabs with counts: [{ id, label, count }] */
export function Segments({ items, value, onChange }) {
  return (
    <div className="inline-flex max-w-full gap-1 overflow-x-auto rounded-full border border-white/10 bg-[#0d1116] p-1 [scrollbar-width:none] lg:flex-wrap lg:p-1.5" role="tablist">
      {items.map((t) => {
        const on = value === t.id
        return (
          <button key={t.id} role="tab" aria-selected={on} onClick={() => onChange(t.id)}
            className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-semibold transition lg:px-4 lg:py-2 lg:text-[15px] ${on ? 'bg-brand-400 text-ink-950' : 'text-slate-200 hover:text-white'}`}>
            {t.label}{t.count != null && <> {t.count}</>}
          </button>
        )
      })}
    </div>
  )
}

export function SearchBox({ value, onChange, placeholder }) {
  return (
    <label className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-[#0d1116] px-4 py-3 focus-within:border-brand-400/60 sm:w-[27rem]">
      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
      <input className="w-full bg-transparent text-[15px] text-white placeholder:text-slate-500 outline-none" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </label>
  )
}

const PILL = {
  approved: ['Approved', 'bg-emerald-500/15 text-emerald-300', 'bg-emerald-400'],
  verification_pending: ['Pending', 'bg-amber-400/15 text-amber-300', 'bg-amber-300'],
  pending_payment: ['Awaiting payment', 'bg-sky-400/10 text-sky-300', 'bg-sky-300'],
  expired: ['Hold expired', 'bg-white/[0.07] text-slate-300', 'bg-slate-300'],
  checked_out: ['Checked out', 'bg-violet-500/15 text-violet-300', 'bg-violet-300'],
  rejected: ['Rejected', 'bg-rose-500/15 text-rose-300', 'bg-rose-300'],
}
export function StatusPill({ status }) {
  const [label, cls, dot] = PILL[status] ?? [status, 'bg-white/10 text-slate-300', 'bg-slate-300']
  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-semibold ${cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />{label}
    </span>
  )
}

/** Tall poster-style bay label, e.g. A-07 */
export function Bay({ label, className = 'text-3xl' }) {
  return <span className={`whitespace-nowrap leading-none tracking-wide text-brand-400 ${className}`} style={poster}>{label}</span>
}

export const btn = {
  primary: 'inline-flex items-center justify-center gap-2 rounded-2xl bg-brand-400 px-6 py-3 text-[15px] font-semibold text-ink-950 shadow-[0_0_30px_-8px] shadow-brand-400/70 transition hover:bg-brand-300 disabled:opacity-50',
  ghost: 'inline-flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-3 text-[15px] font-semibold text-white transition hover:bg-white/[0.08] disabled:opacity-50',
  danger: 'inline-flex items-center justify-center gap-2 rounded-2xl border border-rose-400/30 bg-rose-500/10 px-5 py-2.5 text-[15px] font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50',
  ok: 'inline-flex items-center justify-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-5 py-2.5 text-[15px] font-semibold text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50',
}

/** "04 Dec · 9:00 to 11:00 pm" */
export function windowText(from, to) {
  const a = new Date(from)
  const b = new Date(to)
  const day = a.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
  const t = (d, withAmPm) => {
    const s = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase()
    return withAmPm ? s : s.replace(/\s?(am|pm)$/, '')
  }
  const same = (a.getHours() < 12) === (b.getHours() < 12)
  return `${day} · ${t(a, !same)} to ${t(b, true)}`
}
export const clock = (d) => new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase()
