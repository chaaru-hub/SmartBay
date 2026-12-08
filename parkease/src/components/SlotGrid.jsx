import { AnimatePresence, motion } from 'framer-motion'
import { CarTop } from './Cars'
import { BayTypeIcon } from './BayIcons'
import { levelSlots, SLOT_TYPES, slotLabel, slotType } from '../lib/slots'

const PARKED_COLORS = ['#64748b', '#475569', '#7c8798', '#56657a']

/**
 * Dashed-bay slot picker for one level, grouped into Accessible / Standard / EV charging.
 * On sm+ screens every row uses the same column grid, so all bays are the same size and the
 * rows run edge to edge: accessible bays sit at the left edge, EV bays at the right edge,
 * standard bays fill the row below. The rows spread out to use the full height of the box.
 */
export default function SlotGrid({ settings, levelIdx, occupied, selected, onSelect, disabled, filter = 'all' }) {
  const groups = { accessible: [], standard: [], ev: [] }
  for (const n of levelSlots(levelIdx, settings)) groups[slotType(n, settings)].push(n)
  const freeIn = (list) => list.filter((n) => !occupied.has(n)).length
  const show = (type) => groups[type].length > 0 && (filter === 'all' || filter === type)

  // one shared column count: wide enough for the standard row, and for accessible + gap + EV
  const acc = groups.accessible.length
  const ev = groups.ev.length
  const cols = Math.max(groups.standard.length, acc + ev + 1, 6)
  const colsVar = (k) => `repeat(${k}, minmax(0, 1fr))`

  const section = (type, gridColumn) => {
    const list = groups[type]
    return (
      <section key={type} className="min-w-0 sm:[grid-column:var(--span)]" style={{ '--span': gridColumn }}>
        <h3 className="mb-2.5 flex items-center gap-2 whitespace-nowrap text-sm font-medium text-slate-100">
          <BayTypeIcon type={type} className="h-4 w-4" />
          {SLOT_TYPES[type].plural}
          <span className="text-xs font-normal text-slate-500">· {freeIn(list)} of {list.length} free</span>
        </h3>
        <div className="grid grid-cols-5 gap-2.5 sm:[grid-template-columns:var(--inner)] 2xl:gap-3" style={{ '--inner': colsVar(list.length) }}>
          {list.map((n) => (
            <Bay key={n} n={n} label={slotLabel(n, settings)} type={type} taken={occupied.has(n)}
              selected={selected === n} onSelect={onSelect} disabled={disabled} />
          ))}
        </div>
      </section>
    )
  }

  const topRow = show('accessible') || show('ev')
  return (
    <div className={`flex h-full flex-col justify-around gap-6 ${disabled ? 'pointer-events-none opacity-40' : ''}`} role="radiogroup" aria-label="Parking slots">
      {topRow && (
        <div className="grid gap-x-2.5 gap-y-6 sm:[grid-template-columns:var(--cols)] 2xl:gap-x-3" style={{ '--cols': colsVar(cols) }}>
          {show('accessible') && section('accessible', `1 / span ${acc}`)}
          {show('ev') && section('ev', filter === 'ev' ? `1 / span ${ev}` : `${cols - ev + 1} / span ${ev}`)}
        </div>
      )}
      {show('standard') && (
        <div className="grid gap-x-2.5 sm:[grid-template-columns:var(--cols)] 2xl:gap-x-3" style={{ '--cols': colsVar(cols) }}>
          {section('standard', `1 / span ${groups.standard.length}`)}
        </div>
      )}
    </div>
  )
}

function Bay({ n, label, type, taken, selected, onSelect, disabled }) {
  return (
    <motion.button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={`${label} ${SLOT_TYPES[type].label} ${taken ? 'booked' : 'available'}`}
      disabled={taken || disabled}
      onClick={() => onSelect(n)}
      whileHover={!taken ? { y: -2 } : {}}
      whileTap={!taken ? { scale: 0.96 } : {}}
      className={`relative flex aspect-[3/4] flex-col items-center justify-end overflow-hidden rounded-t-lg border-x-2 border-t-2 px-1 pb-1.5 transition
        ${selected ? 'border-brand-400 bg-brand-400/10 shadow-[0_0_25px_-8px] shadow-brand-400' : ''}
        ${taken ? 'cursor-not-allowed border-slate-600 bg-slate-500/10' : ''}
        ${!selected && !taken ? 'border-dashed border-white/20 hover:border-white/40 hover:bg-white/5' : ''}`}
    >
      <span className={`absolute left-1/2 top-1 -translate-x-1/2 font-mono text-[9px] font-bold ${selected ? 'text-brand-300' : 'text-slate-500'}`}>
        {label}
      </span>
      {taken && <CarTop color={PARKED_COLORS[n % PARKED_COLORS.length]} className="h-[62%] w-auto" />}
      <AnimatePresence>
        {selected && !taken && (
          <motion.div
            key="car"
            className="flex h-[62%] w-full justify-center"
            initial={{ y: '140%', rotate: -8, opacity: 0.4 }}
            animate={{ y: 0, rotate: [-8, 4, 0], opacity: 1 }}
            exit={{ y: '140%', opacity: 0, transition: { duration: 0.25 } }}
            transition={{ type: 'spring', stiffness: 120, damping: 14 }}
          >
            <CarTop color="#22d3ee" className="h-full w-auto drop-shadow-[0_0_10px_rgba(34,211,238,0.55)]" />
          </motion.div>
        )}
      </AnimatePresence>
      {!taken && !selected && (
        <span className="mb-[28%] grid place-items-center">
          {type === 'standard' ? <span className="text-base font-bold text-white/10">P</span> : <BayTypeIcon type={type} className="h-4 w-4 opacity-70" />}
        </span>
      )}
    </motion.button>
  )
}
