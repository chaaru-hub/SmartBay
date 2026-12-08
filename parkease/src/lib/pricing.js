/**
 * Overstay rule: if the car leaves after exit_time + grace period,
 * every started hour beyond the grace period is charged at extra_rate_per_hour.
 * Rates are snapshotted on the booking so later settings changes don't alter old bookings.
 */
export function computeOverstay(booking, now = new Date()) {
  const exit = new Date(booking.exit_time).getTime()
  const grace = booking.grace_minutes ?? 0
  const graceEnds = exit + grace * 60_000
  const lateMs = Math.max(0, now.getTime() - exit)
  const beyondMs = Math.max(0, now.getTime() - graceEnds)
  const chargeableHours = beyondMs > 0 ? Math.ceil(beyondMs / 3600_000) : 0
  return {
    isLate: lateMs > 0,
    inGrace: lateMs > 0 && beyondMs === 0,
    lateMs,
    graceEndsAt: new Date(graceEnds),
    chargeableHours,
    charge: chargeableHours * (booking.extra_rate_per_hour ?? 0),
  }
}

export const bookingAmount = (hours, rate) => Number(hours) * Number(rate)

/**
 * Charging choices on EV bays. Charging is billed per unit (kWh) actually used: the admin
 * enters the units at check-out and the cost is taken from the customer's Park Wallet.
 * `rateKey` is the settings field holding the price per unit.
 */
export const CHARGING = {
  none: { label: 'No charging', short: 'Park only', rateKey: null },
  standard: { label: 'AC charging', short: 'AC', rateKey: 'ac_rate_per_unit' },
  fast: { label: 'DC fast charging', short: 'DC fast', rateKey: 'dc_rate_per_unit' },
}
export const DEFAULT_CHARGING = 'standard'

export const chargingRate = (settings, charging) => {
  const key = CHARGING[charging]?.rateKey
  return key ? Number(settings?.[key]) || 0 : 0
}

/**
 * Price paid when booking = hours × parking rate. Charging is not included: it is billed
 * after the visit (units × rate per unit). (Must match create_booking() in the database.)
 */
export function quote(hours, settings, slotType, charging = DEFAULT_CHARGING) {
  const h = Number(hours) || 0
  const rate = Number(settings?.hourly_rate) || 0
  const chg = slotType === 'ev' && CHARGING[charging] ? charging : 'none'
  const parking = h * rate
  return { hours: h, rate, charging: chg, unitRate: chargingRate(settings, chg), parking, total: parking }
}

/**
 * Simulated charger reading (no real charger is connected yet). Units = charger power ×
 * hours plugged in × a random efficiency, capped by a random battery top-up (5–60 kWh).
 * AC chargers deliver about 3.3–7.4 kW, DC fast chargers about 25–50 kW.
 */
export function simulateUnits(booking, now = new Date()) {
  const rnd = (a, b) => a + Math.random() * (b - a)
  const start = new Date(booking.entry_time).getTime()
  const hours = Math.max(0.25, Math.min((now.getTime() - start) / 3600_000, booking.duration_hours + 6))
  const kw = booking.charging === 'fast' ? rnd(25, 50) : rnd(3.3, 7.4)
  const units = Math.min(kw * hours * rnd(0.55, 0.95), rnd(5, 60))
  return Math.max(0.5, Math.round(units * 10) / 10)
}

export const chargingCost =(units, ratePerUnit) => Math.round(Number(units || 0) * Number(ratePerUnit || 0) * 100) / 100
