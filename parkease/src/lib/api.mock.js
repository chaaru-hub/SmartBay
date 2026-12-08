/**
 * ParkFlow data layer.
 *
 * Every page talks ONLY to the functions exported here. Right now they are backed by a
 * mock "database" in localStorage (with cross-tab realtime via BroadcastChannel), so the
 * whole frontend works without a server. In the backend step this file gets a Supabase
 * implementation with the same function signatures — the pages won't need to change.
 *
 * Booking statuses:
 *   pending_payment       slot held for HOLD_MINUTES while the customer pays
 *   verification_pending  customer submitted a transaction reference
 *   approved              admin verified payment, entry card issued
 *   rejected              admin rejected the payment
 *   expired               hold ran out before payment was submitted
 *   checked_out           car left, overstay (if any) collected
 */
import { addHours } from './format'
import { chargingCost, computeOverstay, quote } from './pricing'
import { checkNewPassword, EMAIL_RE, normalizePhone, normalizePlate, PHONE_RE, PLATE_RE, REF_RE, validateBooking, validateProfile } from './validation'
import { DEFAULT_LAYOUT, levelName, slotLabel, slotType, withTotals } from './slots'
import { parsePass } from './pass'

export const HOLD_MINUTES = 15
const DB_KEY = 'parkease_mock_db_v1'
const SESSION_KEY = 'parkease_mock_admin'

const DEFAULT_DB = {
  settings: {
    hourly_rate: 40,
    extra_rate_per_hour: 60,
    ac_rate_per_unit: 10, // AC charging, ₹ per unit (kWh) used
    dc_rate_per_unit: 20, // DC fast charging, ₹ per unit (kWh) used
    grace_minutes: 15,
    exit_delay_minutes: 5, // exit QR becomes usable this long after the car is scanned in
    ...withTotals(DEFAULT_LAYOUT), // 3 levels (A–C) × 20 bays = 60; 2 accessible + 5 EV per level
    qr_image_url: null,
  },
  bookings: [],
}

/* ---------------- storage + realtime ---------------- */

const listeners = new Set()
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('parkease') : null
const notify = () => listeners.forEach((fn) => fn())
if (channel) channel.onmessage = notify
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => e.key === DB_KEY && notify())
}

function load() {
  try {
    const raw = localStorage.getItem(DB_KEY)
    if (!raw) return structuredClone(DEFAULT_DB)
    const db = JSON.parse(raw)
    // migrate data saved before levels existed: move to the 5-level layout, keep bookings
    if (db.settings.levels === undefined) {
      db.settings = withTotals({ ...db.settings, ...DEFAULT_LAYOUT })
      for (const b of db.bookings) {
        b.slot_type = slotType(b.slot, db.settings)
        b.slot_label = slotLabel(b.slot, db.settings)
        b.level = levelName(b.slot, db.settings)
      }
      localStorage.setItem(DB_KEY, JSON.stringify(db))
    }
    // data saved before per-unit charging and the wallet existed
    db.settings.ac_rate_per_unit ??= DEFAULT_DB.settings.ac_rate_per_unit
    db.settings.dc_rate_per_unit ??= DEFAULT_DB.settings.dc_rate_per_unit
    db.settings.exit_delay_minutes ??= DEFAULT_DB.settings.exit_delay_minutes
    db.settings.blocked_slots ??= []
    db.gate_logs ??= []
    db.wallet_txns ??= []
    return db
  } catch {
    return structuredClone(DEFAULT_DB)
  }
}

function save(db) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db))
  } catch {
    throw new Error('Browser storage is full. Try a smaller QR image.')
  }
  notify()
  channel?.postMessage('change')
}

/** Mark unpaid holds older than HOLD_MINUTES as expired. Returns true if anything changed. */
function sweepExpired(db, now = Date.now()) {
  let changed = false
  for (const b of db.bookings) {
    if (b.status === 'pending_payment' && new Date(b.hold_expires_at).getTime() <= now) {
      b.status = 'expired'
      changed = true
    }
  }
  return changed
}

function withDb(mutator) {
  const db = load()
  const swept = sweepExpired(db)
  const result = mutator(db)
  if (swept || result?.__dirty) save(db)
  return result?.__dirty ? result.value : result
}
const dirty = (value) => ({ __dirty: true, value })

const latency = (ms = 250) => new Promise((r) => setTimeout(r, ms))
const pick = (alphabet, n) => Array.from({ length: n }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('')
const SAFE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newBookingId = () => `PF${pick(SAFE, 6)}`
const newEntryCode = () => `${pick(SAFE, 4)}-${pick(SAFE, 4)}`

const BLOCKING = new Set(['pending_payment', 'verification_pending', 'approved'])
const overlaps = (aStart, aEnd, bStart, bEnd) => aStart < bEnd && bStart < aEnd

function occupiedSlots(db, entry, hours, excludeId) {
  const start = new Date(entry).getTime()
  const end = addHours(entry, hours).getTime()
  const taken = new Set()
  for (const b of db.bookings) {
    if (b.id === excludeId || !BLOCKING.has(b.status)) continue
    if (overlaps(start, end, new Date(b.entry_time).getTime(), new Date(b.exit_time).getTime())) taken.add(b.slot)
  }
  for (const n of db.settings.blocked_slots ?? []) taken.add(n) // closed for maintenance
  return taken
}

/** Public view of a booking for customers (hides nothing sensitive in mock, mirrors future RLS view). */
const clone = (o) => (o ? structuredClone(o) : o)

/* ---------------- realtime ---------------- */

/** Subscribe to any data change. Returns an unsubscribe function. */
export function subscribe(fn) {
  listeners.add(fn)
  // also tick every 30s so expired holds get swept even without writes
  const t = setInterval(() => {
    const db = load()
    if (sweepExpired(db)) save(db)
  }, 30_000)
  return () => {
    listeners.delete(fn)
    clearInterval(t)
  }
}

/* ---------------- settings ---------------- */

export async function getSettings() {
  await latency(100)
  return clone(load().settings)
}

/* ---------------- customer ---------------- */

export async function getOccupiedSlots(entry_time, duration_hours) {
  await latency(120)
  return withDb((db) => [...occupiedSlots(db, entry_time, Number(duration_hours))])
}

export async function createBooking(input) {
  await latency()
  const v = {
    ...input,
    full_name: input.full_name?.trim(),
    phone: normalizePhone(input.phone),
    plate: normalizePlate(input.plate),
    duration_hours: Number(input.duration_hours),
    slot: Number(input.slot),
  }
  const errors = validateBooking(v)
  if (Object.keys(errors).length) throw Object.assign(new Error('Please fix the highlighted fields'), { fields: errors })

  return withDb((db) => {
    const s = db.settings
    if (v.slot < 1 || v.slot > s.total_slots) throw new Error('That slot does not exist')
    if ((s.blocked_slots ?? []).includes(v.slot)) throw new Error('That bay is closed for maintenance. Please pick another.')
    if (occupiedSlots(db, v.entry_time, v.duration_hours).has(v.slot)) {
      throw new Error('Sorry — that slot was just taken for this time. Please pick another.')
    }
    const now = new Date()
    const entry = new Date(v.entry_time)
    const price = quote(v.duration_hours, s, slotType(v.slot, s), input.charging ?? 'none')
    const booking = {
      id: newBookingId(),
      full_name: v.full_name,
      phone: v.phone,
      plate: v.plate,
      customer_id: getCustomer()?.id ?? null,
      slot: v.slot,
      slot_type: slotType(v.slot, s),
      slot_label: slotLabel(v.slot, s),
      level: levelName(v.slot, s),
      entry_time: entry.toISOString(),
      exit_time: addHours(entry, v.duration_hours).toISOString(),
      duration_hours: v.duration_hours,
      hourly_rate: s.hourly_rate,
      extra_rate_per_hour: s.extra_rate_per_hour,
      grace_minutes: s.grace_minutes,
      parking_amount: price.parking,
      charging: price.charging,
      charge_rate_per_unit: price.unitRate,
      units_used: null,
      ev_charge: 0,
      payment_method: 'upi',
      wallet_deducted: 0,
      collect_at_exit: 0,
      actual_entry_at: null,
      amount: price.total,
      status: 'pending_payment',
      hold_expires_at: new Date(now.getTime() + HOLD_MINUTES * 60_000).toISOString(),
      payment_ref: null,
      payment_submitted_at: null,
      entry_code: null,
      verified_at: null,
      rejected_reason: null,
      checked_out_at: null,
      overstay_charge: null,
      created_at: now.toISOString(),
    }
    db.bookings.unshift(booking)
    return dirty(clone(booking))
  })
}

/** Customer lookup: only returns a booking when BOTH id and phone match (mirrors RLS). */
export async function getBooking(id, phone) {
  await latency(150)
  const pid = (id || '').trim().toUpperCase()
  const ph = normalizePhone(phone)
  return withDb((db) => clone(db.bookings.find((b) => b.id === pid && b.phone === ph) ?? null))
}

export async function submitPayment(id, phone, payment_ref) {
  await latency()
  const ref = (payment_ref || '').trim()
  if (!REF_RE.test(ref)) throw new Error('Reference must be 6–30 letters or numbers')
  return withDb((db) => {
    const b = db.bookings.find((x) => x.id === id && x.phone === normalizePhone(phone))
    if (!b) throw new Error('Booking not found')
    if (b.status === 'expired') throw new Error('Your 15-minute hold expired. Please book again.')
    if (b.status !== 'pending_payment') throw new Error('Payment was already submitted for this booking')
    b.payment_ref = ref.toUpperCase()
    b.payment_submitted_at = new Date().toISOString()
    b.status = 'verification_pending'
    return dirty(clone(b))
  })
}

/* ---------------- admin ---------------- */

const DEMO_EMAIL = import.meta.env.VITE_DEMO_ADMIN_EMAIL || 'admin@parkflow.test'
const DEMO_PASSWORD = import.meta.env.VITE_DEMO_ADMIN_PASSWORD || 'parkease123'
export const DEMO_ADMIN = { email: DEMO_EMAIL, password: DEMO_PASSWORD }

export function getAdminSession() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY))
  } catch {
    return null
  }
}

export async function adminLogin(email, password) {
  await latency(400)
  if (email.trim().toLowerCase() !== DEMO_EMAIL.toLowerCase() || password !== DEMO_PASSWORD) {
    throw new Error('Invalid email or password')
  }
  const session = { email: DEMO_EMAIL, at: Date.now() }
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
  return session
}

export async function adminLogout() {
  sessionStorage.removeItem(SESSION_KEY)
}

function requireAdmin() {
  if (!getAdminSession()) throw new Error('Admin login required')
}

export async function listBookings() {
  requireAdmin()
  await latency(150)
  return withDb((db) => clone(db.bookings))
}

export async function verifyBooking(id) {
  requireAdmin()
  await latency()
  return withDb((db) => {
    const b = db.bookings.find((x) => x.id === id)
    if (!b) throw new Error('Booking not found')
    if (b.status !== 'verification_pending') throw new Error(`Cannot verify a booking that is ${b.status}`)
    b.status = 'approved'
    b.entry_code = newEntryCode()
    b.verified_at = new Date().toISOString()
    return dirty(clone(b))
  })
}

export async function rejectBooking(id, reason = '') {
  requireAdmin()
  await latency()
  return withDb((db) => {
    const b = db.bookings.find((x) => x.id === id)
    if (!b) throw new Error('Booking not found')
    if (b.status !== 'verification_pending') throw new Error(`Cannot reject a booking that is ${b.status}`)
    b.status = 'rejected'
    b.rejected_reason = reason.trim() || 'Payment could not be verified'
    return dirty(clone(b))
  })
}

/** Check a car out. `units` = kWh used, required when the booking included charging.
 *  Charging + overstay are taken from the customer's wallet; any shortfall is collected at the exit. */
export async function checkoutBooking(id, units = null) {
  requireAdmin()
  await latency()
  return withDb((db) => {
    const b = db.bookings.find((x) => x.id === id)
    if (!b) throw new Error('Booking not found')
    if (b.status !== 'approved') throw new Error('Only approved bookings can be checked out')
    const charging = b.charging && b.charging !== 'none'
    const u = units === null || units === '' ? null : Number(units)
    if (charging && (u === null || !(u >= 0) || u > 500)) throw new Error('Enter the units (kWh) used for charging (0 – 500).')
    const chg = charging ? chargingCost(u, b.charge_rate_per_unit) : 0
    const o = computeOverstay(b)
    const due = chg + o.charge
    const take = walletDebit(db, b.customer_id, due, {
      type: 'checkout', booking_code: b.id,
      note: [chg > 0 && `Charging ${u} units`, o.charge > 0 && `Overstay ${o.chargeableHours} h`].filter(Boolean).join(' + '),
    })
    b.status = 'checked_out'
    b.checked_out_at = new Date().toISOString()
    b.overstay_hours = o.chargeableHours
    b.overstay_charge = o.charge
    b.units_used = charging ? u : null
    b.ev_charge = chg
    b.wallet_deducted = (b.wallet_deducted || 0) + take
    b.collect_at_exit = due - take
    return dirty(clone(b))
  })
}

export async function updateSettings(patch) {
  requireAdmin()
  await latency()
  const next = {
    hourly_rate: Number(patch.hourly_rate),
    extra_rate_per_hour: Number(patch.extra_rate_per_hour),
    ac_rate_per_unit: Number(patch.ac_rate_per_unit ?? 0),
    dc_rate_per_unit: Number(patch.dc_rate_per_unit ?? 0),
    grace_minutes: Number(patch.grace_minutes),
    exit_delay_minutes: Number(patch.exit_delay_minutes ?? 5),
    levels: Number(patch.levels),
    slots_per_level: Number(patch.slots_per_level),
    accessible_per_level: Number(patch.accessible_per_level),
    ev_per_level: Number(patch.ev_per_level),
  }
  if (!Number.isInteger(next.levels) || next.levels < 1 || next.levels > 8) throw new Error('Levels must be 1–8 (A–H)')
  if (!Number.isInteger(next.slots_per_level) || next.slots_per_level < 4 || next.slots_per_level > 40)
    throw new Error('Bays per level must be 4–40')
  for (const k of ['ev_per_level', 'accessible_per_level']) {
    if (!Number.isInteger(next[k]) || next[k] < 0) throw new Error('EV and accessible bay counts must be 0 or more')
  }
  if (next.ev_per_level + next.accessible_per_level > next.slots_per_level)
    throw new Error('EV + accessible bays cannot be more than the bays on a level')
  if (!(next.hourly_rate > 0)) throw new Error('Hourly rate must be greater than 0')
  if (!(next.extra_rate_per_hour >= 0)) throw new Error('Extra rate cannot be negative')
  if (!(next.ac_rate_per_unit >= 0) || !(next.dc_rate_per_unit >= 0)) throw new Error('Charging rates cannot be negative')
  if (!Number.isInteger(next.grace_minutes) || next.grace_minutes < 0 || next.grace_minutes > 240)
    throw new Error('Grace period must be 0–240 minutes')
  if (!Number.isInteger(next.exit_delay_minutes) || next.exit_delay_minutes < 0 || next.exit_delay_minutes > 120)
    throw new Error('Exit QR delay must be 0–120 minutes')
  return withDb((db) => {
    db.settings = withTotals({ ...db.settings, ...next })
    return dirty(clone(db.settings))
  })
}

export async function uploadQrImage(file) {
  requireAdmin()
  if (!file?.type?.startsWith('image/')) throw new Error('Please choose an image file')
  if (file.size > 1.5 * 1024 * 1024) throw new Error('Image must be under 1.5 MB')
  const dataUrl = await new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = () => reject(new Error('Could not read the file'))
    r.readAsDataURL(file)
  })
  return withDb((db) => {
    db.settings.qr_image_url = dataUrl
    return dirty(clone(db.settings))
  })
}

/* re-exports used by pages */
export { PHONE_RE, PLATE_RE }

/* ---------------- customer accounts (email + password) ----------------
 * Demo mode keeps accounts in this browser. The Supabase version uses Supabase Auth.
 */

const CUSTOMER_KEY = 'parkflow_customer'
const AUTH_EVENT = 'parkflow-auth'

export function getCustomer() {
  try {
    return JSON.parse(localStorage.getItem(CUSTOMER_KEY))
  } catch {
    return null
  }
}

function setCustomerSession(c) {
  if (c) localStorage.setItem(CUSTOMER_KEY, JSON.stringify(c))
  else localStorage.removeItem(CUSTOMER_KEY)
  window.dispatchEvent(new Event(AUTH_EVENT))
}

/** Calls fn whenever the logged-in customer changes (this tab or another). Returns unsubscribe. */
export function onAuthChange(fn) {
  const onStorage = (e) => e.key === CUSTOMER_KEY && fn()
  window.addEventListener(AUTH_EVENT, fn)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(AUTH_EVENT, fn)
    window.removeEventListener('storage', onStorage)
  }
}

/* ---- email + password accounts (demo: stored in this browser, password hashed) ---- */

async function hash(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`parkflow:${text}`))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function checkAccount({ full_name, email, password }, isNew) {
  const out = { email: (email || '').trim().toLowerCase() }
  if (!EMAIL_RE.test(out.email)) throw new Error('Enter a valid email address')
  if (!password || password.length < 6) throw new Error('Password must be at least 6 characters')
  if (isNew) {
    out.full_name = (full_name || '').trim()
    if (!/^[A-Za-z][A-Za-z .'-]{1,59}$/.test(out.full_name)) throw new Error('Enter your full name (letters only)')
  }
  return out
}

const publicCustomer = ({ password_hash, ...c }) => c // eslint-disable-line no-unused-vars

export async function signUp({ full_name, email, password }) {
  const v = checkAccount({ full_name, email, password }, true)
  await latency(400)
  const password_hash = await hash(password)
  const customer = withDb((db) => {
    db.customers ??= []
    if (db.customers.some((c) => c.email === v.email)) throw new Error('An account with this email already exists. Log in instead.')
    const c = { id: `CU${pick(SAFE, 8)}`, email: v.email, phone: null, full_name: v.full_name, password_hash, wallet_balance: 0, created_at: new Date().toISOString() }
    db.customers.push(c)
    return dirty(publicCustomer(clone(c)))
  })
  setCustomerSession(customer)
  return customer
}

export async function signIn({ email, password }) {
  const v = checkAccount({ email, password }, false)
  await latency(400)
  const password_hash = await hash(password)
  const c = withDb((db) => (db.customers ?? []).find((x) => x.email === v.email && x.password_hash === password_hash))
  if (!c) throw new Error('Wrong email or password')
  const customer = publicCustomer(clone(c))
  setCustomerSession(customer)
  return customer
}

export async function updateCustomerProfile(patch) {
  const me = getCustomer()
  if (!me) throw new Error('Please log in')
  await latency(200)
  const { values, errors } = validateProfile({ ...me, ...patch })
  if (Object.keys(errors).length) throw Object.assign(new Error(Object.values(errors)[0]), { fields: errors })
  const customer = withDb((db) => {
    db.customers ??= []
    const c = db.customers.find((x) => x.id === me.id)
    if (!c) throw new Error('Account not found')
    Object.assign(c, values, { updated_at: new Date().toISOString() })
    return dirty(publicCustomer(clone(c)))
  })
  setCustomerSession(customer)
  return customer
}

export async function changePassword(password, confirm) {
  const me = getCustomer()
  if (!me) throw new Error('Please log in')
  const problem = checkNewPassword(password, confirm)
  if (problem) throw new Error(problem)
  const password_hash = await hash(password)
  withDb((db) => {
    const c = (db.customers ?? []).find((x) => x.id === me.id)
    if (!c) throw new Error('Account not found')
    c.password_hash = password_hash
    return dirty(true)
  })
}

export async function logoutCustomer() {
  setCustomerSession(null)
}

/** Permanently delete the logged-in account (profile + wallet). Past bookings stay for the car park's records. */
export async function deleteAccount() {
  const me = getCustomer()
  if (!me) throw new Error('Please log in')
  await latency(300)
  withDb((db) => {
    const active = db.bookings.some((b) => b.customer_id === me.id && ['pending_payment', 'verification_pending', 'approved'].includes(b.status))
    if (active) throw new Error('You have an active booking. Finish or cancel it before deleting your account.')
    db.customers = (db.customers ?? []).filter((c) => c.id !== me.id)
    if (db.wallet_txns) db.wallet_txns = db.wallet_txns.filter((t) => t.user_id !== me.id)
    db.bookings.forEach((b) => { if (b.customer_id === me.id) b.customer_id = null })
    return dirty(true)
  })
  setCustomerSession(null)
}

/** Bookings made by the logged-in customer, newest first. */
export async function listMyBookings() {
  const me = getCustomer()
  if (!me) return []
  await latency(120)
  return withDb((db) => clone(db.bookings.filter((b) => b.customer_id === me.id)))
}

/* ---------------- Park Wallet (demo: kept in this browser) ---------------- */

/** Take up to `due` from a customer's wallet and record it. Returns the amount taken. */
function walletDebit(db, customerId, due, txn) {
  if (!(due > 0) || !customerId) return 0
  const c = (db.customers ?? []).find((x) => x.id === customerId)
  if (!c) return 0
  const take = Math.min(c.wallet_balance || 0, due)
  if (take > 0) {
    c.wallet_balance = (c.wallet_balance || 0) - take
    db.wallet_txns.unshift({ id: `TX${pick(SAFE, 10)}`, user_id: c.id, amount: -take, status: 'completed', balance_after: c.wallet_balance, created_at: new Date().toISOString(), ...txn })
  }
  return take
}

export async function getWallet() {
  const me = getCustomer()
  if (!me) return { balance: 0, txns: [] }
  await latency(120)
  return withDb((db) => {
    const c = (db.customers ?? []).find((x) => x.id === me.id)
    return { balance: c?.wallet_balance || 0, txns: clone((db.wallet_txns ?? []).filter((t) => t.user_id === me.id)) }
  })
}

export async function requestTopup(amount, ref) {
  const me = getCustomer()
  if (!me) throw new Error('Please log in')
  const a = Number(amount)
  if (!Number.isInteger(a) || a < 50 || a > 20000) throw new Error('Top-up amount must be a whole number between ₹50 and ₹20,000.')
  const r = (ref || '').trim().toUpperCase()
  if (!REF_RE.test(r)) throw new Error('Reference must be 6–30 letters or numbers')
  await latency()
  return withDb((db) => {
    db.wallet_txns ??= []
    if (db.wallet_txns.some((t) => t.type === 'topup' && t.status !== 'rejected' && t.payment_ref === r)) throw new Error('That UPI reference has already been used.')
    const t = { id: `TX${pick(SAFE, 10)}`, user_id: me.id, type: 'topup', amount: a, status: 'pending', payment_ref: r, note: 'Wallet top-up', balance_after: null, created_at: new Date().toISOString() }
    db.wallet_txns.unshift(t)
    return dirty(clone(t))
  })
}

export async function payWithWallet(id) {
  const me = getCustomer()
  if (!me) throw new Error('Please log in to pay from your wallet.')
  await latency()
  return withDb((db) => {
    const b = db.bookings.find((x) => x.id === id && x.customer_id === me.id)
    if (!b || b.status !== 'pending_payment') throw new Error('Your 15-minute hold expired or payment was already submitted. Please check your booking.')
    const c = (db.customers ?? []).find((x) => x.id === me.id)
    if (!c || (c.wallet_balance || 0) < b.amount) throw new Error('Not enough money in your Park Wallet. Add money or pay by UPI.')
    walletDebit(db, me.id, b.amount, { type: 'booking', booking_code: b.id, note: `Parking ${b.slot_label}` })
    b.status = 'approved'
    b.payment_method = 'wallet'
    b.payment_ref = `WALLET${pick(SAFE, 6)}`
    b.payment_submitted_at = new Date().toISOString()
    b.entry_code = newEntryCode()
    b.verified_at = new Date().toISOString()
    b.wallet_deducted = b.amount
    return dirty(clone(b))
  })
}

export async function listPendingTopups() {
  requireAdmin()
  await latency(120)
  return withDb((db) => (db.wallet_txns ?? []).filter((t) => t.type === 'topup' && t.status === 'pending').reverse().map((t) => {
    const c = (db.customers ?? []).find((x) => x.id === t.user_id)
    return { ...clone(t), customer: c ? { full_name: c.full_name, email: c.email, phone: c.phone } : undefined }
  }))
}

export async function reviewTopup(id, approve, reason = '') {
  requireAdmin()
  await latency()
  return withDb((db) => {
    const t = (db.wallet_txns ?? []).find((x) => x.id === id && x.type === 'topup')
    if (!t || t.status !== 'pending') throw new Error('This top-up was already reviewed.')
    t.reviewed_at = new Date().toISOString()
    if (approve) {
      const c = (db.customers ?? []).find((x) => x.id === t.user_id)
      if (!c) throw new Error('Account not found')
      c.wallet_balance = (c.wallet_balance || 0) + t.amount
      t.status = 'completed'
      t.balance_after = c.wallet_balance
    } else {
      t.status = 'rejected'
      t.note = reason.trim() || 'Payment could not be verified'
    }
    return dirty(clone(t))
  })
}

/* ---------------- Google sign-in: only with Supabase ---------------- */
export const GOOGLE_AVAILABLE = false
export async function signInWithGoogle() {
  throw new Error('Google sign-in works only with Supabase, not in demo mode.')
}
export async function finishGoogleSignIn() {
  return null
}
/* ---------------- Gate scanner (demo) ---------------- */
export { parsePass }

/** Entry QR → entered / exit_ready.  Exit QR → exited / units_required (EV: call again with units). */
async function gateScanRaw(text, units = null) {
  requireAdmin()
  const { kind, id, code } = parsePass(text)
  await latency()
  if (kind === 'exit') {
    const b = load().bookings.find((x) => x.id === id && (x.exit_code || '').toUpperCase() === code)
    if (!b) throw new Error('Not a valid ParkFlow pass. Check the code.')
    if (b.status === 'checked_out') throw new Error('This car has already exited.')
    if (b.status !== 'approved' || !b.actual_entry_at) throw new Error('This car was never scanned in at the entry gate.')
    if (b.exit_ready_at && Date.now() < new Date(b.exit_ready_at).getTime())
      throw new Error(`Exit pass not active yet. It opens at ${new Date(b.exit_ready_at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })}.`)
    if (b.charging && b.charging !== 'none' && (units === null || units === '')) return { action: 'units_required', booking: clone(b) }
    return { action: 'exited', booking: await checkoutBooking(id, units) }
  }
  return withDb((db) => {
    const b = db.bookings.find((x) => x.id === id && (x.entry_code || '').toUpperCase() === code)
    if (!b) throw new Error('Not a valid ParkFlow pass. Check the code.')
    if (b.status === 'checked_out') throw new Error('This pass was already used: the car has checked out.')
    if (b.status !== 'approved') throw new Error('This booking is not paid / approved yet.')
    if (!b.actual_entry_at) {
      const now = Date.now()
      if (now < new Date(b.entry_time).getTime() - 30 * 60_000) throw new Error('Too early: entry opens 30 minutes before the booked time.')
      if (now > new Date(b.exit_time).getTime()) throw new Error('This booking has already ended.')
      b.actual_entry_at = new Date().toISOString()
      b.exit_code = newEntryCode()
      b.exit_ready_at = new Date(now + (db.settings.exit_delay_minutes ?? 5) * 60_000).toISOString()
      return dirty({ action: 'entered', booking: clone(b) })
    }
    return { action: 'exit_ready', booking: clone(b) }
  })
}

/* ---------------- Admin: bays and gate log (demo) ---------------- */
export async function setBlockedSlots(list) {
  requireAdmin()
  await latency()
  const clean = [...new Set(list.map(Number))].filter((n) => n > 0).sort((a, b) => a - b)
  return withDb((db) => { db.settings.blocked_slots = clean; return dirty(clone(db.settings)) })
}
export async function releaseHold(id) {
  requireAdmin()
  await latency()
  return withDb((db) => {
    const b = db.bookings.find((x) => x.id === id && x.status === 'pending_payment')
    if (!b) throw new Error('That bay is no longer on hold.')
    b.status = 'expired'
    return dirty(true)
  })
}
export async function listGateLogs() {
  requireAdmin()
  const start = new Date(); start.setHours(0, 0, 0, 0)
  return (load().gate_logs ?? []).filter((l) => new Date(l.at) >= start).reverse()
}
function gateLog(kind, b, note = null) {
  withDb((db) => {
    db.gate_logs ??= []
    db.gate_logs.push({ id: Date.now() + Math.random(), at: new Date().toISOString(), kind, booking_code: b?.id ?? null, plate: b?.plate ?? null, full_name: b?.full_name ?? null, slot_label: b ? slotLabel(b.slot, db.settings) : null, note })
    db.gate_logs = db.gate_logs.slice(-500)
    return dirty(true)
  })
}

export async function gateScan(text, units = null) {
  let id = null
  try { id = parsePass(text).id } catch { /* logged below */ }
  try {
    const r = await gateScanRaw(text, units)
    if (r.action === 'entered') gateLog('entry', r.booking)
    if (r.action === 'exited') gateLog('exit', r.booking)
    return r
  } catch (e) {
    gateLog('denied', id ? load().bookings.find((x) => x.id === id) : null, e.message)
    throw e
  }
}
