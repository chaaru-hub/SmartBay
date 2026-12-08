import { memo } from 'react'
import { motion } from 'framer-motion'

/**
 * Aerial parking lot used as the full-screen hero background.
 *
 * Layout (viewBox 1600 × 930):
 *   lane A  y   0–110  traffic →   serves row A (cars park nose-down)
 *   row A   y 110–260
 *   row B   y 260–410             served by lane B (nose-up)
 *   lane B  y 410–520  traffic ←   serves rows B and C
 *   row C   y 520–670             served by lane B (nose-down)
 *   row D   y 670–820             served by lane C (nose-up)
 *   lane C  y 820–930  traffic →
 *
 * Every lane runs a fixed schedule of "arrive" / "leave" slots so cars sharing a lane
 * never overlap. Each car's keyframes cover exactly one loop, so the animation is seamless.
 */

const W = 1600
const X0 = 140
const BW = 100
const COLS = 13
export const LOT_CYCLE = 56 // seconds
const SPEED = 600 // viewBox units per second

const ROWS = [
  { id: 'A', y0: 110, y1: 260, cy: 185, lane: 'A', flip: true },
  { id: 'B', y0: 260, y1: 410, cy: 335, lane: 'B', flip: false },
  { id: 'C', y0: 520, y1: 670, cy: 595, lane: 'B', flip: true },
  { id: 'D', y0: 670, y1: 820, cy: 745, lane: 'C', flip: false },
]
const LANES = { A: { y: 55, dir: 1 }, B: { y: 465, dir: -1 }, C: { y: 875, dir: 1 } }
// 50 bays = 4 rows x 13 minus 2 hatched no-parking bays. 5 accessible, 15 EV charging.
const key = (r, c) => `${r}-${c}`
const range = (r, cols) => cols.map((c) => key(r, c))
const ACC = new Set([...range(0, [0, 1]), ...range(1, [0, 1]), ...range(3, [0])])
const EVS = new Set([...range(0, [9, 10, 11, 12]), ...range(1, [8, 9, 10, 11]), ...range(2, [8, 9, 10, 11]), ...range(3, [10, 11, 12])])
const HATCH = new Set(range(1, [12]).concat(range(2, [12])))
const isAcc = (r, c) => ACC.has(key(r, c))
const isEV = (r, c) => EVS.has(key(r, c))
const isHatch = (r, c) => HATCH.has(key(r, c))
const ROW_BAYS = (ri) => Array.from({ length: COLS }, (_, c) => c).filter((c) => !isHatch(ri, c))
const bx = (c) => X0 + BW * c + BW / 2

const PALETTE = {
  pearl: '#eef1f4', silver: '#b9c0c7', gunmetal: '#4b5563', black: '#151a22', navy: '#1e3a8a',
  red: '#b91c1c', graphite: '#6b7280', green: '#1f4d3a', cyan: '#0891b2', sky: '#3b82c4',
}

/* ------------------------------------------------------------------ */
/* Schedules                                                          */
/* ------------------------------------------------------------------ */

// Static cars that stay parked the whole time (incl. EVs that keep charging).
const PARKED = [
  { row: 0, col: 5, model: 'suv', color: PALETTE.gunmetal },
  { row: 0, col: 9, model: 'sedan', color: PALETTE.pearl },
  { row: 1, col: 8, model: 'hatch', color: PALETTE.red },
  { row: 1, col: 11, model: 'sedan', color: PALETTE.sky },
  { row: 2, col: 0, model: 'suv', color: PALETTE.silver },
  { row: 2, col: 10, model: 'sport', color: PALETTE.pearl },
  { row: 3, col: 2, model: 'sedan', color: PALETTE.black },
  { row: 3, col: 10, model: 'suv', color: PALETTE.navy },
  { row: 0, col: 12, model: 'sedan', color: PALETTE.silver },
  { row: 2, col: 9, model: 'hatch', color: PALETTE.sky },
  { row: 3, col: 12, model: 'sport', color: PALETTE.black },
]

const LANE_PLANS = [
  {
    offset: 0,
    movers: [
      { row: 0, col: 4, model: 'sedan', color: PALETTE.silver },
      { row: 0, col: 10, model: 'suv', color: PALETTE.pearl },
      { row: 0, col: 0, model: 'hatch', color: PALETTE.sky },
      { row: 0, col: 7, model: 'sport', color: PALETTE.cyan },
      { row: 0, col: 2, model: 'sedan', color: PALETTE.black },
      { row: 0, col: 11, model: 'sedan', color: PALETTE.graphite },
    ],
  },
  {
    offset: 1.2,
    movers: [
      { row: 1, col: 1, model: 'suv', color: PALETTE.pearl },
      { row: 2, col: 5, model: 'sedan', color: PALETTE.red },
      { row: 1, col: 6, model: 'hatch', color: PALETTE.silver },
      { row: 2, col: 2, model: 'sedan', color: PALETTE.navy },
      { row: 1, col: 10, model: 'sedan', color: PALETTE.pearl },
      { row: 2, col: 8, model: 'suv', color: PALETTE.black },
      { row: 1, col: 3, model: 'sport', color: PALETTE.red },
      { row: 2, col: 11, model: 'hatch', color: PALETTE.green },
    ],
  },
  {
    offset: 2.3,
    movers: [
      { row: 3, col: 5, model: 'suv', color: PALETTE.graphite },
      { row: 3, col: 0, model: 'sedan', color: PALETTE.silver },
      { row: 3, col: 9, model: 'hatch', color: PALETTE.cyan },
      { row: 3, col: 3, model: 'sedan', color: PALETTE.gunmetal },
      { row: 3, col: 11, model: 'sedan', color: PALETTE.pearl },
      { row: 3, col: 7, model: 'sport', color: PALETTE.navy },
    ],
  },
]

/** Arrive on even slots, leave on odd slots, so a lane only ever has one manoeuvre at a time. */
function schedule(plan) {
  const n = plan.movers.length
  const G = LOT_CYCLE / (2 * n)
  return plan.movers.map((m, i) => ({
    ...m,
    arrive: (plan.offset + 2 * i * G) % LOT_CYCLE,
    leave: (plan.offset + ((2 * i + n + 1) % (2 * n)) * G) % LOT_CYCLE,
  }))
}

/** Keyframes for one car over one full loop (absolute seconds, starting at its arrival). */
function buildFrames({ row, col, arrive, leave }) {
  const r = ROWS[row]
  const lane = LANES[r.lane]
  const dir = lane.dir
  const x = bx(col)
  const by = r.cy
  const yL = lane.y
  const s = Math.sign(by - yL) // +1: bay below the lane
  const hd = dir > 0 ? 90 : 270 // heading while driving
  const pr = s > 0 ? 180 : hd === 90 ? 0 : 360 // heading when parked
  const mid = (hd + pr) / 2
  const xIn = dir > 0 ? -170 : W + 170
  const xOut = dir > 0 ? W + 170 : -170

  const F = []
  const push = (t, px, py, rot, extra = {}) => F.push({ t, x: px, y: py, r: rot, lit: 1, chg: 0, o: 1, ease: 'linear', ...extra })

  // arrive: drive along the lane, swing in, settle
  let t = arrive
  push(t, xIn, yL, hd)
  const x1 = x - dir * 80
  t += Math.abs(x1 - xIn) / SPEED
  push(t, x1, yL, hd, { ease: 'easeOut' })
  t += 0.5
  push(t, x - dir * 25, yL + s * 40, mid)
  t += 0.7
  push(t, x, by, pr, { ease: 'easeOut', lit: 0 })
  const parkedAt = t
  t += 0.6
  push(t, x, by, pr, { lit: 0, chg: 1 })

  // leave: reverse out, straighten, drive off
  let d = leave
  if (d <= t) d += LOT_CYCLE
  const leftAt = d
  push(d - 0.4, x, by, pr, { lit: 0, chg: 1 })
  push(d, x, by, pr, { chg: 0 })
  push(d + 0.8, x, by + (yL - by) * 0.45, pr, { ease: 'easeInOut' })
  push(d + 1.5, x - dir * 35, yL + s * 6, mid)
  push(d + 2, x - dir * 5, yL, hd)
  const tEnd = d + 2 + Math.abs(xOut - (x - dir * 5)) / SPEED
  push(tEnd, xOut, yL, hd, { ease: 'easeIn' })

  // wait off-screen, then jump (invisibly) back to the entry side
  const end = arrive + LOT_CYCLE
  push(end - 0.03, xOut, yL, hd)
  push(end - 0.02, xOut, yL, hd, { o: 0 })
  push(end - 0.01, xIn, yL, hd, { o: 0 })
  push(end, xIn, yL, hd)

  return { frames: rotateToZero(F), parkedAt, leftAt }
}

/** Shift a loop that starts at time A so it starts at 0 (splitting the segment that crosses the boundary). */
function rotateToZero(F) {
  if (F[0].t === 0) return F
  const T = LOT_CYCLE
  const i = F.findIndex((f) => f.t >= T)
  const a = F[i - 1]
  const b = F[i]
  const k = (T - a.t) / (b.t - a.t)
  const lerp = (p, q) => p + (q - p) * k
  const cut = { ...b, t: T, x: lerp(a.x, b.x), y: lerp(a.y, b.y), r: lerp(a.r, b.r), lit: lerp(a.lit, b.lit), chg: lerp(a.chg, b.chg), o: lerp(a.o, b.o) }
  const head = [{ ...cut, t: 0 }, ...F.slice(i).filter((f) => f.t > T).map((f) => ({ ...f, t: f.t - T }))]
  const tail = [...F.slice(1, i), cut] // F[0] duplicates the last head frame (same time, same state)
  return [...head, ...tail]
}

const MOVERS = LANE_PLANS.flatMap(schedule).map((m) => {
  const { frames, parkedAt, leftAt } = buildFrames(m)
  return { ...m, frames, parkedAt, leftAt }
})

/** The first lane-A car — the hero's "entry verified" toast is timed to it. */
export const FEATURED = (() => {
  const m = MOVERS[0]
  return { bay: `${ROWS[m.row].id}${m.col + 1}`, parkedFrom: m.parkedAt / LOT_CYCLE, parkedTo: (m.leftAt % LOT_CYCLE) / LOT_CYCLE }
})()

/* ------------------------------------------------------------------ */
/* Cars                                                               */
/* ------------------------------------------------------------------ */

const MODELS = {
  sedan: { L: 126, W: 60, hood: 36, cabin: 56, sunroof: true },
  suv: { L: 134, W: 66, hood: 30, cabin: 70, rails: true },
  hatch: { L: 108, W: 58, hood: 30, cabin: 52 },
  sport: { L: 124, W: 62, hood: 46, cabin: 40, stripe: true },
}

const bodyPath = (hl, hw) =>
  `M${-hw + 5} ${-hl + 18} C${-hw + 6} ${-hl + 3} ${-hw * 0.45} ${-hl} 0 ${-hl} ` +
  `C${hw * 0.45} ${-hl} ${hw - 6} ${-hl + 3} ${hw - 5} ${-hl + 18} L${hw} ${-hl + 42} L${hw} ${hl - 24} ` +
  `C${hw} ${hl - 5} ${hw * 0.5} ${hl} 0 ${hl} C${-hw * 0.5} ${hl} ${-hw} ${hl - 5} ${-hw} ${hl - 24} L${-hw} ${-hl + 42} Z`

/** Top-down car centred on (0,0), nose pointing up. */
function Car({ model = 'sedan', color, beam }) {
  const m = MODELS[model]
  const hl = m.L / 2
  const hw = m.W / 2
  const d = bodyPath(hl, hw)
  const wsY = -hl + m.hood
  const roofY = wsY + 18
  const roofH = m.cabin - 32
  const rwY = roofY + roofH
  const mirror = (node) => [node(1), node(-1)]

  return (
    <g>
      {beam && (
        <motion.g {...beam}>
          <path d={`M${-hw + 12} ${-hl + 6} L${-hw - 30} ${-hl - 170} L${hw * 0.15} ${-hl - 170} Z`} fill="url(#beam)" />
          <path d={`M${hw - 12} ${-hl + 6} L${-hw * 0.15} ${-hl - 170} L${hw + 30} ${-hl - 170} Z`} fill="url(#beam)" />
        </motion.g>
      )}
      {/* soft shadow */}
      <rect x={-hw - 3} y={-hl} width={m.W + 6} height={m.L + 6} rx="24" fill="#000" opacity="0.13" transform="translate(9 11)" />
      <rect x={-hw} y={-hl + 2} width={m.W} height={m.L} rx="18" fill="#000" opacity="0.28" transform="translate(5 6)" />
      {/* tyres */}
      {[-hl + 22, hl - 28].flatMap((ty) => [-hw - 2, hw - 6].map((tx) => (
        <rect key={`${tx}${ty}`} x={tx} y={ty} width="8" height="21" rx="3" fill="#0a0a0a" />
      )))}
      {/* body */}
      <path d={d} fill={color} />
      <path d={d} fill="url(#metal)" />
      <path d={d} fill="url(#gloss)" />
      {mirror((k) => (
        <path key={`crease${k}`} d={`M${k * hw * 0.42} ${wsY - 1} Q${k * hw * 0.48} ${-hl + 20} ${k * hw * 0.3} ${-hl + 7}`} stroke="#000" strokeOpacity="0.16" strokeWidth="1.4" fill="none" />
      ))}
      {m.stripe && (
        <>
          <rect x="-10" y={-hl + 3} width="6" height={m.L - 6} fill="#fff" opacity="0.85" />
          <rect x="4" y={-hl + 3} width="6" height={m.L - 6} fill="#fff" opacity="0.85" />
        </>
      )}
      {/* glass + roof */}
      <path d={`M${-hw + 7} ${roofY} L${-hw + 11} ${wsY + 3} Q0 ${wsY - 5} ${hw - 11} ${wsY + 3} L${hw - 7} ${roofY} Z`} fill="url(#glass)" />
      {mirror((k) => (
        <rect key={`side${k}`} x={k > 0 ? hw - 8 : -hw + 3} y={roofY - 2} width="5" height={roofH + 4} rx="2" fill="#0b1526" opacity="0.9" />
      ))}
      <rect x={-hw + 8} y={roofY} width={m.W - 16} height={roofH} rx="8" fill={color} />
      <rect x={-hw + 8} y={roofY} width={m.W - 16} height={roofH} rx="8" fill="url(#metal)" />
      {m.sunroof && <rect x={-hw + 15} y={roofY + 4} width={m.W - 30} height={roofH * 0.6} rx="5" fill="url(#glass)" />}
      {m.rails && mirror((k) => (
        <line key={`rail${k}`} x1={k * (hw - 12)} y1={roofY + 3} x2={k * (hw - 12)} y2={rwY - 3} stroke="#1f2937" strokeWidth="3" strokeLinecap="round" />
      ))}
      {m.stripe && (
        <>
          <rect x="-10" y={roofY} width="6" height={roofH} fill="#fff" opacity="0.85" />
          <rect x="4" y={roofY} width="6" height={roofH} fill="#fff" opacity="0.85" />
        </>
      )}
      <path d={`M${-hw + 7} ${rwY} L${hw - 7} ${rwY} L${hw - 11} ${rwY + 14} Q0 ${rwY + 18} ${-hw + 11} ${rwY + 14} Z`} fill="url(#glass)" />
      {/* mirrors */}
      {mirror((k) => (
        <rect key={`mir${k}`} x={k > 0 ? hw - 2 : -hw - 6} y={wsY + 7} width="8" height="6" rx="3" fill={color} stroke="#000" strokeOpacity="0.35" />
      ))}
      {/* lights */}
      {mirror((k) => (
        <path key={`hl${k}`} d={`M${k * (hw - 6)} ${-hl + 13} L${k * (hw - 20)} ${-hl + 4} L${k * (hw - 23)} ${-hl + 8} L${k * (hw - 9)} ${-hl + 16} Z`} fill="#e0f2fe" />
      ))}
      {mirror((k) => (
        <path key={`tl${k}`} d={`M${k * (hw - 4)} ${hl - 13} L${k * (hw - 18)} ${hl - 4} L${k * (hw - 20)} ${hl - 1} L${k * (hw - 6)} ${hl - 7} Z`} fill="#dc2626" />
      ))}
    </g>
  )
}

/* ------------------------------------------------------------------ */
/* Static pieces                                                      */
/* ------------------------------------------------------------------ */

function Wheelchair({ x, y, flip }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${flip ? 180 : 0}) scale(1.25)`} stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none">
      <circle cx="-1" cy="-13" r="2.8" fill="#fff" stroke="none" />
      <path d="M-2 -8 V2 H7 L10 10" />
      <path d="M-2 -4 H5" />
      <path d="M-6 -1 A8 8 0 1 0 6 6" />
    </g>
  )
}

const Bolt = ({ x, y, s = 1, fill = '#fff' }) => (
  <path transform={`translate(${x} ${y}) scale(${s})`} d="M2 -14 L-8 2 H-1 L-3 14 L8 -2 H1 Z" fill={fill} />
)

function ChargeFx({ x, y }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <motion.circle r="16" fill="none" stroke="#34d399" strokeWidth="3"
        style={{ transformBox: 'fill-box', originX: 0.5, originY: 0.5 }}
        initial={{ scale: 1, opacity: 0.9 }} animate={{ scale: [1, 2.1], opacity: [0.9, 0] }}
        transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }} />
      <circle r="15" fill="#10b981" />
      <Bolt x={0} y={0} s={0.75} />
      <rect x="-18" y="24" width="36" height="7" rx="3.5" fill="#0f172a" opacity="0.75" />
      <motion.rect x="-16" y="26" width="32" height="3" rx="1.5" fill="#34d399"
        style={{ transformBox: 'fill-box', originX: 0, originY: 0.5 }}
        initial={{ scaleX: 0.12 }} animate={{ scaleX: [0.12, 1] }}
        transition={{ duration: 3, repeat: Infinity, ease: 'linear' }} />
    </g>
  )
}

function Charger({ x, y }) {
  return (
    <g transform={`translate(${x} ${y}) scale(0.62)`}>
      <rect x="-15" y="-11" width="30" height="22" rx="5" fill="#0f172a" stroke="#34d399" strokeWidth="2" />
      <Bolt x={0} y={0} s={0.55} fill="#34d399" />
      <motion.circle cx="11" cy="-7" r="2" fill="#34d399" animate={{ opacity: [1, 0.2, 1] }} transition={{ duration: 1.2, repeat: Infinity }} />
    </g>
  )
}

function Tree({ x, y, r = 24 }) {
  return (
    <g>
      <circle cx={x + 8} cy={y + 10} r={r} fill="#000" opacity="0.22" />
      <circle cx={x} cy={y} r={r} fill="url(#leaf)" />
      <circle cx={x - r * 0.3} cy={y - r * 0.3} r={r * 0.35} fill="#a3e635" opacity="0.25" />
    </g>
  )
}

function BayMarkings({ row, ri }) {
  const laneEnd = row.flip ? row.y0 : row.y1
  const divider = row.flip ? row.y1 : row.y0
  const towardBay = row.flip ? 1 : -1 // direction from lane end into the bay
  return ROW_BAYS(ri).map((c) => {
    const x = bx(c)
    const codeY = divider - towardBay * 20
    const iconY = divider - towardBay * 26
    const textY = laneEnd + towardBay * 30
    const rot = (px, py) => (row.flip ? `rotate(180 ${px} ${py})` : undefined)
    return (
      <g key={c}>
        <text x={x + 22} y={codeY + 7} fontSize="20" textAnchor="middle" transform={rot(x + 22, codeY)} opacity="0.92">{row.id}{c + 1}</text>
        {isAcc(ri, c) && (
          <>
            <Wheelchair x={x - 24} y={iconY} flip={row.flip} />
            <text x={x} y={textY} fontSize="16" textAnchor="middle" transform={rot(x, textY + 4)}>
              <tspan x={x} dy="0">Wheel</tspan><tspan x={x} dy="18">Chair</tspan>
            </text>
          </>
        )}
        {isEV(ri, c) && (
          <g transform={rot(x, textY + 4)}>
            <Bolt x={x - 14} y={textY + 2} s={0.9} />
            <text x={x + 12} y={textY + 9} fontSize="18" textAnchor="middle">EV</text>
          </g>
        )}
      </g>
    )
  })
}

/* ------------------------------------------------------------------ */
/* Scene                                                              */
/* ------------------------------------------------------------------ */

/**
 * Two stacked SVGs with the same viewBox:
 *  - StaticLot: concrete texture, paint, markings, parked cars. Never changes, so it sits on its own
 *    GPU layer and is painted once (the noise filter is expensive to redraw every frame).
 *  - the moving layer: only the cars that drive in/out and the charging pulses.
 * Gradient/pattern ids are document-wide, so the moving layer reuses the defs of the static one.
 */
export default function ParkingLot({ live = true }) {
  return (
    <div className="absolute inset-0" role="img" aria-label="Animated aerial view of a parking lot with accessible and EV charging bays">
      <StaticLot />
      {/* off-screen: drop the moving layer entirely so nothing animates while you read the rest of the page */}
      {live && <svg viewBox="0 0 1600 930" className="absolute inset-0 h-full w-full [transform:translateZ(0)]" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {/* charging pulses on parked EVs */}
        {PARKED.filter((p) => isEV(p.row, p.col)).map((p) => (
          <ChargeFx key={`fx${p.row}${p.col}`} x={bx(p.col)} y={ROWS[p.row].cy - 8} />
        ))}
        <MovingCars />
      </svg>}
    </div>
  )
}

const StaticLot = memo(function StaticLot() {
  return (
    <svg viewBox="0 0 1600 930" className="absolute inset-0 h-full w-full [transform:translateZ(0)]" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <filter id="concrete">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="3" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <linearGradient id="metal" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity="0.42" />
          <stop offset="0.1" stopColor="#000" stopOpacity="0.08" />
          <stop offset="0.3" stopColor="#fff" stopOpacity="0.3" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.05" />
          <stop offset="0.7" stopColor="#fff" stopOpacity="0.22" />
          <stop offset="0.9" stopColor="#000" stopOpacity="0.08" />
          <stop offset="1" stopColor="#000" stopOpacity="0.42" />
        </linearGradient>
        <linearGradient id="gloss" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.2" />
          <stop offset="0.25" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.8" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.22" />
        </linearGradient>
        <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2a3f5a" />
          <stop offset="0.42" stopColor="#0b1220" />
          <stop offset="0.52" stopColor="#4a6380" />
          <stop offset="0.6" stopColor="#0b1220" />
          <stop offset="1" stopColor="#060a12" />
        </linearGradient>
        <linearGradient id="beam" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#e6fbff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#e6fbff" stopOpacity="0" />
        </linearGradient>
        <pattern id="hatch" width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="18" height="18" fill="#8f9396" />
          <rect width="7" height="18" fill="#f8fafc" opacity="0.8" />
        </pattern>
        <radialGradient id="leaf" cx="0.4" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#65a30d" />
          <stop offset="1" stopColor="#2f4f10" />
        </radialGradient>
      </defs>

      {/* concrete with texture and stains */}
      <rect width="1600" height="930" fill="#8f9396" />
      <rect width="1600" height="930" filter="url(#concrete)" opacity="0.16" />
      {[[320, 470, 180], [900, 60, 220], [1150, 600, 160], [600, 760, 200], [1400, 300, 140]].map(([cx, cy, r]) => (
        <ellipse key={`${cx}${cy}`} cx={cx} cy={cy} rx={r} ry={r * 0.6} fill="#000" opacity="0.05" />
      ))}
      {ROWS.flatMap((r) => [3, 6, 9].map((c) => (
        <ellipse key={`oil${r.id}${c}`} cx={bx(c) + (c % 2 ? 6 : -8)} cy={r.cy + 10} rx="18" ry="26" fill="#000" opacity="0.07" />
      )))}

      {/* blue accessible lane + zones */}
      <rect x="10" y="-10" width="110" height="950" fill="#2f5bd8" />
      <line x1="65" y1="-10" x2="65" y2="940" stroke="#fff" strokeWidth="4" strokeDasharray="16 14" opacity="0.9" />
      {ROWS.flatMap((r, ri) => ROW_BAYS(ri).filter((c) => isAcc(ri, c)).map((c) => (
        <rect key={`acc${r.id}${c}`} x={X0 + BW * c + 3} y={r.y0 + 3} width={BW - 6} height={r.y1 - r.y0 - 6} rx="6" fill="#2f5bd8" />
      )))}
      {ROWS.flatMap((r, ri) => [...HATCH].filter((k) => k.startsWith(`${ri}-`)).map((k) => {
        const c = Number(k.split('-')[1])
        return <rect key={`h${k}`} x={X0 + BW * c + 4} y={r.y0 + 4} width={BW - 8} height={r.y1 - r.y0 - 8} fill="url(#hatch)" />
      }))}

      {/* EV paint */}
      {ROWS.flatMap((r, ri) => ROW_BAYS(ri).filter((c) => isEV(ri, c)).map((c) => (
        <rect key={`ev${r.id}${c}`} x={X0 + BW * c + 5} y={r.y0 + 4} width={BW - 10} height={r.y1 - r.y0 - 8} fill="#10b981" opacity="0.55" />
      )))}

      {/* bay lines */}
      <g stroke="#f8fafc" strokeWidth="4" opacity="0.9">
        {[[110, 410], [520, 820]].flatMap(([a, b]) => Array.from({ length: COLS + 1 }, (_, i) => (
          <line key={`${a}-${i}`} x1={X0 + BW * i} y1={a} x2={X0 + BW * i} y2={b} />
        )))}
        <line x1={X0} y1="260" x2={X0 + BW * COLS} y2="260" />
        <line x1={X0} y1="670" x2={X0 + BW * COLS} y2="670" />
      </g>

      {/* planters */}
      {[[110, 410], [520, 820]].map(([a, b]) => (
        <g key={a}>
          <rect x={X0 + BW * COLS + 10} y={a + 6} width="50" height={b - a - 12} rx="12" fill="#3f6212" stroke="#d6d3d1" strokeWidth="4" />
          {[0.17, 0.5, 0.83].map((k) => <Tree key={k} x={X0 + BW * COLS + 35} y={a + (b - a) * k} />)}
        </g>
      ))}

      {/* lane arrows */}
      {Object.values(LANES).flatMap((l) => [520, 1000].map((x) => (
        <path key={`${l.y}${x}`} transform={`translate(${x} ${l.y}) rotate(${l.dir > 0 ? 0 : 180})`} d="M-34 -4 H14 V-14 L34 0 L14 14 V4 H-34 Z" fill="#fff" opacity="0.75" />
      )))}

      <g fontFamily="Inter, sans-serif" fontWeight="700" fill="#fff">
        {ROWS.map((r, ri) => <BayMarkings key={r.id} row={r} ri={ri} />)}
      </g>

      {/* chargers on the dividers, shared by facing EV bays */}
      {ROWS.flatMap((r, ri) => ROW_BAYS(ri).filter((c) => isEV(ri, c)).map((c) => (
        <Charger key={`ch${r.id}${c}`} x={X0 + BW * c + BW - 11} y={r.flip ? r.y1 - 20 : r.y0 + 20} />
      )))}

      {/* parked cars */}
      {PARKED.map((p) => {
        const r = ROWS[p.row]
        const rot = LANES[r.lane].y < r.cy ? 180 : 0
        return (
          <g key={`p${p.row}${p.col}`}>
            <g transform={`translate(${bx(p.col)} ${r.cy}) rotate(${rot})`}>
              <Car model={p.model} color={p.color} />
            </g>
          </g>
        )
      })}
    </svg>
  )
})

function MovingCars() {
  return (
    <>
      {MOVERS.map((m, i) => {
        const F = m.frames
        const times = F.map((f) => f.t / LOT_CYCLE)
        const ease = F.slice(1).map((f) => f.ease)
        const tr = { duration: LOT_CYCLE, times, ease, repeat: Infinity }
        const trLinear = { duration: LOT_CYCLE, times, repeat: Infinity, ease: 'linear' }
        const r = ROWS[m.row]
        return (
          <g key={i}>
            {isEV(m.row, m.col) && (
              <motion.g initial={{ opacity: F[0].chg }} animate={{ opacity: F.map((f) => f.chg) }} transition={trLinear}>
                <ChargeFx x={bx(m.col)} y={r.cy - 8} />
              </motion.g>
            )}
            <motion.g initial={{ opacity: F[0].o }} animate={{ opacity: F.map((f) => f.o) }} transition={trLinear}>
              <motion.g
                style={{ originX: '0px', originY: '0px', transformBox: 'view-box' }}
                initial={{ x: F[0].x, y: F[0].y, rotate: F[0].r }}
                animate={{ x: F.map((f) => f.x), y: F.map((f) => f.y), rotate: F.map((f) => f.r) }}
                transition={tr}
              >
                <Car
                  model={m.model}
                  color={m.color}
                  beam={{ initial: { opacity: F[0].lit }, animate: { opacity: F.map((f) => f.lit) }, transition: trLinear }}
                />
              </motion.g>
            </motion.g>
          </g>
        )
      })}
    </>
  )
}
