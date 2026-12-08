export const PHONE_RE = /^[6-9]\d{9}$/
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
// Indian plates: TN09AB1234, KA 01 A 1234, DL3CAB1234, and Bharat series 22BH1234AA
export const PLATE_RE = /^([A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}|\d{2}BH\d{4}[A-Z]{1,2})$/
export const REF_RE = /^[A-Za-z0-9]{6,30}$/

export const normalizePlate = (p) => (p || '').toUpperCase().replace(/[\s-]/g, '')
export const normalizePhone = (p) => (p || '').replace(/\D/g, '').slice(-10)

/** Everything except the bay (step 1 of booking). */
export function validateDetails(v, now = new Date()) {
  const e = validateBooking({ ...v, slot: v.slot ?? 1 }, now)
  delete e.slot
  return e
}

export function validateBooking(v, now = new Date()) {
  const e = {}
  if (!v.full_name || v.full_name.trim().length < 2) e.full_name = 'Enter your full name'
  else if (!/^[A-Za-z][A-Za-z .'-]{1,59}$/.test(v.full_name.trim())) e.full_name = 'Use letters, spaces and . \' - only'

  if (!PHONE_RE.test(v.phone || '')) e.phone = 'Enter a valid 10-digit mobile number'

  if (!PLATE_RE.test(normalizePlate(v.plate))) e.plate = 'Enter a valid plate, e.g. TN09AB1234'

  if (!v.entry_time) e.entry_time = 'Pick an entry time'
  else {
    const t = new Date(v.entry_time)
    if (isNaN(t)) e.entry_time = 'Invalid date'
    else if (t.getTime() < now.getTime() - 60_000) e.entry_time = 'Entry time cannot be in the past'
    else if (t.getTime() > now.getTime() + 30 * 86400_000) e.entry_time = 'You can book up to 30 days ahead'
  }

  const d = Number(v.duration_hours)
  if (!Number.isInteger(d) || d < 1 || d > 24) e.duration_hours = 'Duration must be 1–24 hours'

  if (!v.slot) e.slot = 'Choose a parking slot'
  return e
}

/** Profile page: name required; mobile and vehicle number optional. Returns cleaned values + errors. */
export function validateProfile({ full_name, phone, plate }) {
  const v = { full_name: (full_name || '').trim(), phone: normalizePhone(phone) || null, plate: normalizePlate(plate) || null }
  const errors = {}
  if (!/^[A-Za-z][A-Za-z .'-]{1,59}$/.test(v.full_name)) errors.full_name = 'Enter your full name (letters only)'
  if (v.phone && !PHONE_RE.test(v.phone)) errors.phone = 'Enter a valid 10-digit mobile number'
  if (v.plate && !PLATE_RE.test(v.plate)) errors.plate = 'Enter a valid vehicle number, e.g. TN09AB1234'
  return { values: v, errors }
}

export function checkNewPassword(pw, confirm) {
  if (!pw || pw.length < 6) return 'Password must be at least 6 characters'
  if (pw !== confirm) return 'The two passwords do not match'
  return null
}