import { motion } from 'framer-motion'

export default function Page({ children, className = '' }) {
  return (
    <motion.main
      // quick fade out, soft glide in: page changes feel instant but not abrupt
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] } }}
      exit={{ opacity: 0, transition: { duration: 0.12, ease: 'easeIn' } }}
      className={`mx-auto w-full max-w-6xl px-4 py-8 sm:py-12 ${className}`}
    >
      {children}
    </motion.main>
  )
}

export function Alert({ kind = 'error', children }) {
  const cls = {
    error: 'border-rose-400/30 bg-rose-500/10 text-rose-200',
    info: 'border-sky-400/30 bg-sky-500/10 text-sky-200',
    success: 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200',
    warn: 'border-brand-400/30 bg-brand-500/10 text-brand-200',
  }[kind]
  return <div role={kind === 'error' ? 'alert' : 'status'} className={`rounded-xl border px-4 py-3 text-sm ${cls}`}>{children}</div>
}

export function Spinner({ className = 'h-4 w-4' }) {
  return <span className={`inline-block animate-spin rounded-full border-2 border-current border-t-transparent ${className}`} />
}

/** Page title block matching the landing page: eyebrow, big Outfit headline, subtitle, optional right-side slot. */
export function PageHeader({ eyebrow, title, subtitle, center = false, compact = false, children }) {
  return (
    <motion.header
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className={`flex flex-wrap gap-4 ${compact ? 'mb-4' : 'mb-8 sm:mb-10'} ${center ? 'flex-col items-center text-center' : 'items-end justify-between'}`}
    >
      <div className={center ? 'max-w-xl' : ''}>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className={`font-display font-semibold tracking-tight text-white ${compact ? 'mt-1 text-3xl sm:text-4xl' : 'mt-2 text-4xl sm:text-5xl'}`}>{title}</h1>
        {subtitle && <p className={`text-slate-400 ${compact ? 'mt-1 text-sm' : 'mt-3'}`}>{subtitle}</p>}
      </div>
      {children}
    </motion.header>
  )
}
