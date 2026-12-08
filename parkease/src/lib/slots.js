/**
 * Multi-level car park layout.
 *
 * Bays are stored as plain numbers 1…total (simple for the database) and shown as
 * level + position, e.g. bay 23 → "B-03" with 20 bays per level.
 *
 * Inside every level:
 *   positions 1 … accessible_per_level          wheelchair-accessible (next to the lift)
 *   last ev_per_level positions                 EV charging
 *   everything in between                       standard
 */
export const LEVEL_NAMES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']

export const DEFAULT_LAYOUT = { levels: 3, slots_per_level: 20, accessible_per_level: 2, ev_per_level: 5 }

export const SLOT_TYPES = {
  accessible: { label: 'Accessible', plural: 'Accessible bays', note: 'Wheelchair-accessible bays next to the lift' },
  standard: { label: 'Standard', plural: 'Standard bays', note: 'Regular parking bays' },
  ev: { label: 'EV charging', plural: 'EV charging bays', note: 'Bays with a charger for electric vehicles' },
}

/** Adds the derived totals (total_slots, ev_slots, accessible_slots) to a layout. */
export function withTotals(s) {
  return {
    ...s,
    total_slots: s.levels * s.slots_per_level,
    ev_slots: s.levels * s.ev_per_level,
    accessible_slots: s.levels * s.accessible_per_level,
  }
}

const perLevel = (s) => s?.slots_per_level ?? DEFAULT_LAYOUT.slots_per_level

export const levelIndex = (n, s) => Math.floor((n - 1) / perLevel(s))
export const levelName = (n, s) => LEVEL_NAMES[levelIndex(n, s)] ?? '?'
export const posInLevel = (n, s) => ((n - 1) % perLevel(s)) + 1
export const slotLabel = (n, s) => `${levelName(n, s)}-${String(posInLevel(n, s)).padStart(2, '0')}`

export function slotType(n, s) {
  const p = posInLevel(n, s)
  const acc = s?.accessible_per_level ?? DEFAULT_LAYOUT.accessible_per_level
  const ev = s?.ev_per_level ?? DEFAULT_LAYOUT.ev_per_level
  if (p <= acc) return 'accessible'
  if (p > perLevel(s) - ev) return 'ev'
  return 'standard'
}

/** Bay numbers on level `li` (0-based). */
export const levelSlots = (li, s) => Array.from({ length: perLevel(s) }, (_, i) => li * perLevel(s) + i + 1)

/** Label for a stored booking (uses the label saved at booking time when present). */
export const bayLabel = (b) => b.slot_label ?? slotLabel(b.slot)
