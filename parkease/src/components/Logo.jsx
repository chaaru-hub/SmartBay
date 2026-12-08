import { motion } from 'framer-motion'

export const BRAND = { name: 'ParkFlow', tagline: 'Smoother city traffic' }

// Ring with a gap at roughly 10–11 o'clock, like the ParkFlow mark.
const R = 40
const C = 50
const pt = (deg) => {
  const a = (deg * Math.PI) / 180
  return `${(C + R * Math.cos(a)).toFixed(2)} ${(C + R * Math.sin(a)).toFixed(2)}`
}
const ARC = `M${pt(268)} A${R} ${R} 0 1 1 ${pt(226)}`

/** The circular "P" mark. `glow` adds a soft pulsing halo. */
export function LogoMark({ className = 'h-9 w-9', glow = false, draw = true }) {
  return (
    <span className={`relative inline-grid shrink-0 place-items-center ${className}`}>
      {glow && (
        <motion.span
          className="absolute inset-0 rounded-full bg-brand-400/40 blur-xl"
          animate={{ opacity: [0.3, 0.75, 0.3], scale: [0.9, 1.1, 0.9] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}
      <svg viewBox="0 0 100 100" className="relative h-full w-full" aria-hidden="true">
        <motion.path
          d={ARC}
          fill="none"
          stroke="currentColor"
          strokeWidth="9"
          strokeLinecap="round"
          className="text-brand-400"
          initial={draw ? { pathLength: 0 } : false}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
        />
        <text x="50" y="51" textAnchor="middle" dominantBaseline="central" fill="#fff" fontFamily="Outfit, Inter, sans-serif" fontWeight="700" fontSize="46">
          P
        </text>
      </svg>
    </span>
  )
}

/** Mark + "ParkFlow" + optional tagline. */
export default function Logo({ tagline = true, className = '', markClass = 'h-9 w-9' }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark className={markClass} />
      <span className="flex flex-col leading-none">
        <span className="font-display text-lg font-semibold tracking-tight text-white">{BRAND.name}</span>
        {tagline && <span className="mt-1 hidden text-[11px] font-medium text-brand-400 sm:block">{BRAND.tagline}</span>}
      </span>
    </span>
  )
}
