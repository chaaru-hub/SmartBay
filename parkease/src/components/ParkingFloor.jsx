import { AnimatePresence, motion } from 'framer-motion'
import { CarTop } from './Cars'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { LEVEL_NAMES, levelSlots, SLOT_TYPES, slotLabel, slotType } from '../lib/slots'

/**
 * Floor plan of one car-park level, drawn like the real thing: lift + stairs + ramp core,
 * two rows of bays facing a two-way drive aisle, structural pillars, wheel stops,
 * painted bay numbers, accessible bays next to the lift and EV bays with wall chargers.
 *
 * Drawn in a 1000 × 600 "landscape" plan. On narrow screens every point is mirrored
 * across the diagonal so the same plan becomes a 600 × 1000 portrait plan.
 */

const X0 = 170
const X1 = 980
const TOP = { y0: 30, y1: 200 } // bays against the top wall, nose up
const BOT = { y0: 400, y1: 570 } // bays against the bottom wall, nose down
const AISLE_Y = 300
const PARKED = ['#64748b', '#475569', '#7c8798', '#94a3b8', '#334155']

function useGeom() {
  const portrait = useMediaQuery('(max-width: 640px)')
  const P = (x, y) => (portrait ? [y, x] : [x, y])
  const R = (x, y, w, h) => (portrait ? { x: y, y: x, width: h, height: w } : { x, y, width: w, height: h })
  const A = (deg) => (portrait ? (270 - deg + 360) % 360 : deg)
  const poly = (pts) => pts.map(([x, y]) => P(x, y).join(',')).join(' ')
  return { portrait, P, R, A, poly, viewBox: portrait ? '0 0 600 1000' : '0 0 1000 600' }
}

/** Where each bay of the level sits. */
function bayLayout(settings) {
  const n = settings.slots_per_level
  const topCount = Math.ceil(n / 2)
  const botCount = n - topCount
  return Array.from({ length: n }, (_, i) => {
    const top = i < topCount
    const idx = top ? i : i - topCount
    const count = top ? topCount : botCount
    const w = (X1 - X0) / count
    const row = top ? TOP : BOT
    return { pos: i + 1, top, x: X0 + idx * w, w, y0: row.y0, y1: row.y1, cx: X0 + idx * w + w / 2 }
  })
}

const Wheelchair = ({ x, y, s = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none">
    <circle cx="-1" cy="-13" r="3" fill="#fff" stroke="none" />
    <path d="M-2 -8 V2 H7 L10 10" />
    <path d="M-2 -4 H5" />
    <path d="M-6 -1 A8 8 0 1 0 6 6" />
  </g>
)
const Bolt = ({ x, y, s = 1, fill = '#fff' }) => (
  <path transform={`translate(${x} ${y}) scale(${s})`} d="M2 -14 L-8 2 H-1 L-3 14 L8 -2 H1 Z" fill={fill} />
)

export default function ParkingFloor({ settings, levelIdx, occupied, selected, onSelect, disabled, filter = 'all' }) {
  const g = useGeom()
  const { P, R, A, poly } = g
  const slots = levelSlots(levelIdx, settings)
  const bays = bayLayout(settings)
  const levelName = LEVEL_NAMES[levelIdx]
  const up = LEVEL_NAMES[levelIdx + 1] && levelIdx + 1 < settings.levels ? `▲ To Level ${LEVEL_NAMES[levelIdx + 1]}` : null
  const down = levelIdx > 0 ? `▼ To Level ${LEVEL_NAMES[levelIdx - 1]}` : '▼ Exit'
  const at = (x, y) => {
    const [px, py] = P(x, y)
    return { x: px, y: py }
  }

  return (
    <svg viewBox={g.viewBox} className="h-auto w-full select-none" role="radiogroup" aria-label={`Level ${levelName} floor plan`}>
      <defs>
        <filter id="pf-noise">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <filter id="pf-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>

      {/* slab + walls */}
      <rect {...R(8, 8, 984, 584)} rx="18" fill="#2a2e34" stroke="#4b5563" strokeWidth="6" />
      <rect {...R(8, 8, 984, 584)} rx="18" filter="url(#pf-noise)" opacity="0.12" />

      {/* core: lift, stairs, ramp */}
      <rect {...R(24, 26, 126, 118)} rx="8" fill="#1b1e23" stroke="#5b6471" strokeWidth="2" />
      <text {...at(87, 74)} textAnchor="middle" fontSize="20" fontWeight="700" fill="#e2e8f0">LIFT</text>
      <text {...at(87, 104)} textAnchor="middle" fontSize="18" fill="#22d3ee">▲▼</text>

      <rect {...R(24, 156, 126, 112)} rx="8" fill="#1b1e23" stroke="#5b6471" strokeWidth="2" />
      {Array.from({ length: 7 }, (_, i) => {
        const [x1, y1] = P(36, 172 + i * 12)
        const [x2, y2] = P(138, 172 + i * 12)
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#5b6471" strokeWidth="2" />
      })}
      <text {...at(87, 258)} textAnchor="middle" fontSize="15" fontWeight="700" fill="#e2e8f0">STAIRS</text>

      <rect {...R(24, 282, 126, 290)} rx="8" fill="#353a42" stroke="#5b6471" strokeWidth="2" />
      {[0, 1, 2, 3].map((i) => (
        <polyline key={i} points={poly([[50, 330 + i * 42], [87, 310 + i * 42], [124, 330 + i * 42]])} fill="none" stroke="#e2e8f0" strokeOpacity="0.5" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      ))}
      <text {...at(87, 498)} textAnchor="middle" fontSize="16" fontWeight="700" fill="#e2e8f0">RAMP</text>
      {up && <text {...at(87, 526)} textAnchor="middle" fontSize="13" fill="#22d3ee">{up}</text>}
      <text {...at(87, up ? 552 : 526)} textAnchor="middle" fontSize="13" fill="#94a3b8">{down}</text>

      {/* drive aisle */}
      {(() => {
        const [x1, y1] = P(X0, AISLE_Y)
        const [x2, y2] = P(X1 - 20, AISLE_Y)
        return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#e2e8f0" strokeOpacity="0.45" strokeWidth="4" strokeDasharray="22 18" />
      })()}
      {[330, 860].map((x) => (
        <g key={x}>
          <polygon points={poly([[x - 40, 255], [x + 10, 255], [x + 10, 243], [x + 40, 262], [x + 10, 281], [x + 10, 269], [x - 40, 269]])} fill="#e2e8f0" opacity="0.55" />
          <polygon points={poly([[x + 40, 331], [x - 10, 331], [x - 10, 319], [x - 40, 338], [x - 10, 357], [x - 10, 345], [x + 40, 345]])} fill="#e2e8f0" opacity="0.55" />
        </g>
      ))}
      <text {...at(595, 312)} textAnchor="middle" fontSize="44" fontWeight="800" fill="#fff" opacity="0.08" letterSpacing="6">
        LEVEL {levelName}
      </text>
      <text {...at(160, 300)} textAnchor="middle" fontSize="12" fontWeight="700" fill="#22d3ee" opacity="0.9">IN / OUT</text>

      {/* bays */}
      {bays.map((b) => {
        const n = slots[b.pos - 1]
        const type = slotType(n, settings)
        const taken = occupied.has(n)
        const isSel = selected === n
        const dim = filter !== 'all' && filter !== type
        const carCy = b.top ? (b.y0 + b.y1) / 2 - 4 : (b.y0 + b.y1) / 2 + 4
        const [ccx, ccy] = P(b.cx, carCy)
        const rot = A(b.top ? 0 : 180)
        const wallY = b.top ? b.y0 : b.y1
        const aisleY = b.top ? b.y1 : b.y0
        const from = b.top ? [0, 150] : [0, -150]
        const [ox, oy] = g.portrait ? [from[1], from[0]] : from
        const label = slotLabel(n, settings)
        const interactive = !taken && !disabled

        return (
          <g
            key={n}
            role="radio"
            aria-checked={isSel}
            aria-label={`${label} ${SLOT_TYPES[type].label} ${taken ? 'booked' : 'available'}`}
            aria-disabled={!interactive}
            tabIndex={interactive ? 0 : -1}
            onClick={() => interactive && onSelect(n)}
            onKeyDown={(e) => {
              if (interactive && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault()
                onSelect(n)
              }
            }}
            className={`outline-none transition-opacity duration-300 ${interactive ? 'group cursor-pointer' : 'cursor-not-allowed'}`}
            opacity={dim ? 0.22 : 1}
          >
            {/* paint */}
            <rect {...R(b.x + 3, b.y0 + 3, b.w - 6, b.y1 - b.y0 - 6)}
              fill={type === 'accessible' ? '#1d4ed8' : type === 'ev' ? '#047857' : '#2a2e34'}
              opacity={type === 'standard' ? 0 : 0.8} />
            {/* hover / focus / selected highlight */}
            <rect {...R(b.x + 4, b.y0 + 4, b.w - 8, b.y1 - b.y0 - 8)} rx="4"
              fill={isSel ? 'rgba(34,211,238,0.18)' : 'transparent'}
              stroke={isSel ? '#22d3ee' : 'transparent'} strokeWidth="3"
              filter={isSel ? 'url(#pf-glow)' : undefined}
              className={!isSel && interactive ? 'group-hover:fill-cyan-400/10 group-hover:stroke-cyan-400/60 group-focus-visible:stroke-cyan-400' : ''} />
            {/* wheel stop */}
            <rect {...R(b.cx - b.w * 0.25, b.top ? wallY + 14 : wallY - 20, b.w * 0.5, 6)} rx="3" fill="#cbd5e1" opacity="0.55" />
            {/* markings */}
            {type === 'accessible' && <Wheelchair {...(() => { const [x, y] = P(b.cx, b.top ? aisleY - 52 : aisleY + 52); return { x, y } })()} s={1.5} />}
            {type === 'ev' && (
              <>
                <Bolt {...(() => { const [x, y] = P(b.cx, b.top ? aisleY - 52 : aisleY + 52); return { x, y } })()} s={1.2} />
                {/* wall charger */}
                <rect {...R(b.cx - 13, b.top ? wallY - 2 : wallY - 12, 26, 14)} rx="3" fill="#0f172a" stroke="#34d399" strokeWidth="2" />
                <circle {...(() => { const [cx, cy] = P(b.cx + 7, b.top ? wallY + 5 : wallY - 5); return { cx, cy } })()} r="2.5" fill="#34d399" />
              </>
            )}
            <text {...at(b.cx, b.top ? aisleY - 14 : aisleY + 24)} textAnchor="middle" fontSize="17" fontWeight="700"
              fill={isSel ? '#22d3ee' : '#e2e8f0'} opacity={isSel ? 1 : 0.85} fontFamily="JetBrains Mono, monospace">
              {label}
            </text>

            {/* cars */}
            {taken && (
              <g transform={`rotate(${rot} ${ccx} ${ccy})`}>
                <CarTop color={PARKED[n % PARKED.length]} x={ccx - 26} y={ccy - 47} width="52" height="94" />
              </g>
            )}
            <AnimatePresence>
              {isSel && !taken && (
                <motion.g
                  key="sel"
                  initial={{ x: ox, y: oy, opacity: 0 }}
                  animate={{ x: 0, y: 0, opacity: 1 }}
                  exit={{ x: ox, y: oy, opacity: 0, transition: { duration: 0.25 } }}
                  transition={{ type: 'spring', stiffness: 110, damping: 15 }}
                >
                  <g transform={`rotate(${rot} ${ccx} ${ccy})`}>
                    <CarTop color="#22d3ee" x={ccx - 26} y={ccy - 47} width="52" height="94" />
                  </g>
                </motion.g>
              )}
            </AnimatePresence>
          </g>
        )
      })}

      {/* bay lines */}
      <g stroke="#f1f5f9" strokeWidth="3" opacity="0.85">
        {bays.map((b) => {
          const [ax, ay] = P(b.x, b.y0)
          const [bx2, by2] = P(b.x, b.y1)
          return <line key={`l${b.pos}`} x1={ax} y1={ay} x2={bx2} y2={by2} />
        })}
        {[TOP, BOT].map((row) => {
          const [ax, ay] = P(X1, row.y0)
          const [bx2, by2] = P(X1, row.y1)
          return <line key={`end${row.y0}`} x1={ax} y1={ay} x2={bx2} y2={by2} />
        })}
      </g>

      {/* structural pillars every 3 bays, on the walls */}
      {bays.filter((b) => (b.top ? b.pos - 1 : b.pos - 1 - Math.ceil(settings.slots_per_level / 2)) % 3 === 0).map((b) => (
        <rect key={`p${b.pos}`} {...R(b.x - 11, (b.top ? b.y0 : b.y1) - 11, 22, 22)} rx="3" fill="#6b7280" stroke="#1f2937" strokeWidth="2" />
      ))}
    </svg>
  )
}

/** How many bays of each type are free on a level. */
export function levelStats(levelIdx, settings, occupied) {
  const stats = { free: 0, total: 0, accessible: 0, ev: 0, standard: 0 }
  for (const n of levelSlots(levelIdx, settings)) {
    stats.total++
    if (occupied.has(n)) continue
    stats.free++
    stats[slotType(n, settings)]++
  }
  return stats
}
