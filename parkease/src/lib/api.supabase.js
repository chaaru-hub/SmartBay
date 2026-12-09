/**
 * ParkFlow data layer — Supabase implementation (same exports as api.mock.js).
 *
 * Security lives in the database (see the Supabase migrations):
 *   - bookings are created only through the create_booking() function, by a logged-in user
 *   - customers read their own bookings (RLS) or look one up with booking ID + phone (get_booking)
 *   - only users listed in admin_users can read all bookings, verify / reject / check out, change settings
 * Realtime: the database broadcasts on the "slots" channel whenever a booking or the settings change.
 */
import { createClient } from '@supabase/supabase-js'
import { checkNewPassword, normalizePhone, normalizePlate, REF_RE, validateBooking, validateProfile } from './validation'
import { withTotals } from './slots'
import { parsePass } from './pass'
export const HOLD_MINUTES = 15
export const DEMO_ADMIN = null

let client
function sb() {
  if (!client) {
    const url = import.meta.env.VITE_SUPABASE_URL
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY
    if (!url || !key || url.includes('your-project')) throw new Error('Supabase is not configured (check .env)')
    client = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } })
    client.auth.onAuthStateChange((event, session) => {
      // never await inside this callback (supabase-js deadlock); refresh the profile afterwards
      setTimeout(() => refreshCustomer(session, event), 0)
    })
    // The saved login on this device may belong to an account that no longer exists
    // (deleted, or wiped from the database). Ask Supabase once at start-up and forget it if so.
    setTimeout(() => checkSavedLogin(client), 0)
  }
  return client
}

async function checkSavedLogin(c) {
  const { data: { session }, error: sessionError } = await c.auth.getSession()
  if (sessionError) return // e.g. no internet while the app wakes up: keep the user logged in
  if (!session) { // nobody is logged in on this device any more
    if (getCustomer()) setCustomer(null)
    localStorage.removeItem(ADMIN_KEY)
    return
  }
  const { error } = await c.auth.getUser() // asks the server, not the copy on this device
  // only forget the login when the account itself is gone; network or token hiccups never log anyone out
  if (error && (error.code === 'user_not_found' || /does not exist/i.test(error.message))) {
    await c.auth.signOut({ scope: 'local' }).catch(() => {})
    localStorage.removeItem(ADMIN_KEY)
    setCustomer(null)
  }
}

/* ---------------- helpers ---------------- */

const ERRORS = {
  LOGIN_REQUIRED: 'Please log in to book a slot.',
  SLOT_TAKEN: 'Sorry — that slot was just taken for this time. Please pick another.',
  INVALID_PHONE: 'Enter a valid 10-digit mobile number.',
  INVALID_PLATE: 'Enter a valid vehicle number.',
  INVALID_NAME: 'Enter your full name.',
  INVALID_DURATION: 'Duration must be 1–24 hours.',
  INVALID_SLOT: 'That slot does not exist.',
  INVALID_CHARGING: 'Please choose a charging option.',
  WALLET_LOW: 'Not enough money in your Park Wallet. Add money or pay by UPI.',
  REF_USED: 'That UPI reference has already been used.',
  INVALID_TOPUP_AMOUNT: 'Top-up amount must be a whole number between ₹50 and ₹20,000.',
  UNITS_REQUIRED: 'Enter the units (kWh) used for charging (0 – 500).',
  TOPUP_NOT_PENDING: 'This top-up was already reviewed.',
  INVALID_CODE: 'Not a valid ParkFlow pass. Check the code.',
  ALREADY_USED: 'This pass was already used: the car has checked out.',
  NOT_APPROVED: 'This booking is not paid / approved yet.',
  TOO_EARLY: 'Too early: entry opens 30 minutes before the booked time.',
  BOOKING_ENDED: 'This booking has already ended.',
  ALREADY_EXITED: 'This car has already exited.',
  NOT_INSIDE: 'This car was never scanned in at the entry gate.',
  SLOT_BLOCKED: 'That bay is closed for maintenance. Please pick another.',
  NOT_HELD: 'That bay is no longer on hold.',
  START_IN_PAST: 'Entry time cannot be in the past.',
  INVALID_REF: 'Reference must be 6–30 letters or numbers.',
  HOLD_EXPIRED_OR_NOT_FOUND: 'Your 15-minute hold expired or payment was already submitted. Please check your booking.',
  NOT_CHECKABLE: 'Only approved bookings can be checked out.',
  FORBIDDEN: 'Admin login required.',
}
function fail(error) {
  const msg = error?.message || String(error)
  if (/permission denied for function create_booking/.test(msg)) throw new Error(ERRORS.LOGIN_REQUIRED)
  const soon = msg.match(/EXIT_TOO_SOON (ready at ([^)]+))/)
  if (soon) throw new Error(`Exit pass not active yet. It opens at ${soon[1].replace(/^0/, '')}.`)
  const key = Object.keys(ERRORS).find((k) => msg.includes(k))
  throw new Error(key ? ERRORS[key] : msg)
}

/** Database row → the booking shape the pages use. */
function toBooking(r) {
  if (!r?.id) return null
  return {
    id: r.booking_code,
    uuid: r.id,
    full_name: r.full_name,
    phone: r.phone,
    plate: r.plate,
    customer_id: r.user_id,
    slot: r.slot_number,
    slot_type: r.slot_type,
    slot_label: r.slot_label,
    level: r.level,
    entry_time: r.start_time,
    exit_time: r.end_time,
    duration_hours: r.duration_hours,
    hourly_rate: Number(r.hourly_rate),
    extra_rate_per_hour: Number(r.extra_rate_per_hour),
    grace_minutes: r.grace_minutes,
    amount: Number(r.amount),
    parking_amount: Number(r.parking_amount ?? r.amount),
    charging: r.charging ?? (Number(r.ev_charge) > 0 ? 'standard' : 'none'),
    ev_rate_per_hour: Number(r.ev_rate_per_hour ?? 0),
    ev_charge: Number(r.ev_charge ?? 0),
    charge_rate_per_unit: Number(r.charge_rate_per_unit ?? 0),
    units_used: r.units_used == null ? null : Number(r.units_used),
    payment_method: r.payment_method ?? 'upi',
    wallet_deducted: Number(r.wallet_deducted ?? 0),
    collect_at_exit: Number(r.collect_at_exit ?? 0),
    actual_entry_at: r.actual_entry_at ?? null,
    exit_code: r.exit_code ?? null,
    exit_ready_at: r.exit_ready_at ?? null,
    status: r.status,
    hold_expires_at: r.hold_expires_at,
    payment_ref: r.payment_ref,
    payment_submitted_at: r.payment_submitted_at,
    entry_code: r.entry_code,
    verified_at: r.approved_at,
    rejected_reason: r.rejected_reason,
    checked_out_at: r.checked_out_at,
    overstay_hours: r.overstay_hours,
    overstay_charge: r.overstay_amount == null ? null : Number(r.overstay_amount),
    created_at: r.created_at,
  }
}

const toSettings = (s) => withTotals({
  ...s,
  hourly_rate: Number(s.hourly_rate),
  extra_rate_per_hour: Number(s.extra_rate_per_hour),
  ac_rate_per_unit: Number(s.ac_rate_per_unit ?? 10),
  dc_rate_per_unit: Number(s.dc_rate_per_unit ?? 20),
  exit_delay_minutes: Number(s.exit_delay_minutes ?? 5),
  blocked_slots: (s.blocked_slots ?? []).map(Number),
})

/* ---------------- realtime ---------------- */

const listeners = new Set()
let channel = null

export function subscribe(fn) {
  listeners.add(fn)
  if (!channel) {
    channel = sb()
      .channel('slots')
      .on('broadcast', { event: 'changed' }, () => listeners.forEach((l) => l()))
      .subscribe()
  }
  // holds expire on the server; poll gently so countdown pages notice
  const t = setInterval(fn, 30_000)
  return () => {
    listeners.delete(fn)
    clearInterval(t)
    if (!listeners.size && channel) {
      sb().removeChannel(channel)
      channel = null
    }
  }
}

/* ---------------- settings ---------------- */

export async function getSettings() {
  const { data, error } = await sb().from('settings').select('*').eq('id', 1).single()
  if (error) fail(error)
  return toSettings(data)
}

/* ---------------- customer booking ---------------- */

export async function getOccupiedSlots(entry_time, duration_hours) {
  const { data, error } = await sb().rpc('get_busy_slots', {
    p_start: new Date(entry_time).toISOString(),
    p_hours: Number(duration_hours),
  })
  if (error) fail(error)
  return data ?? []
}

export async function createBooking(input) {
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
  const { data, error } = await sb().rpc('create_booking', {
    p_name: v.full_name,
    p_phone: v.phone,
    p_plate: v.plate,
    p_slot: v.slot,
    p_start: new Date(v.entry_time).toISOString(),
    p_hours: v.duration_hours,
    p_charging: input.charging ?? 'none',
  })
  if (error) fail(error)
  return toBooking(data)
}

/** Lookup by booking ID + phone (works without logging in). */
export async function getBooking(id, phone) {
  const { data, error } = await sb().rpc('get_booking', { p_code: (id || '').trim(), p_phone: normalizePhone(phone) })
  if (error) fail(error)
  return toBooking(data)
}

export async function submitPayment(id, phone, payment_ref) {
  const ref = (payment_ref || '').trim().toUpperCase()
  if (!REF_RE.test(ref)) throw new Error('Reference must be 6–30 letters or numbers')
  const { data, error } = await sb().rpc('submit_payment', { p_code: id, p_phone: normalizePhone(phone), p_ref: ref })
  if (error) fail(error)
  return toBooking(data)
}

/* ---------------- admin ---------------- */

const ADMIN_KEY = 'parkflow_admin'

export function getAdminSession() {
  try {
    return JSON.parse(localStorage.getItem(ADMIN_KEY))
  } catch {
    return null
  }
}

export async function adminLogin(email, password) {
  adminSigningIn = true
  try {
    const { data, error } = await sb().auth.signInWithPassword({ email: email.trim().toLowerCase(), password })
    if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Invalid email or password' : error.message)
    const { data: isAdmin } = await sb().rpc('is_admin')
    if (!isAdmin) {
      await sb().auth.signOut()
      throw new Error('This account is not an admin')
    }
    const session = { email: data.user.email, at: Date.now() }
    localStorage.setItem(ADMIN_KEY, JSON.stringify(session))
    setCustomer(null) // the customer who was logged in on this device is replaced by the admin
    return session
  } finally {
    adminSigningIn = false
  }
}

export async function adminLogout() {
  localStorage.removeItem(ADMIN_KEY)
  await sb().auth.signOut()
}

export async function listBookings() {
  const { data, error } = await sb().from('bookings').select('*').order('created_at', { ascending: false }).limit(1000)
  if (error) fail(error)
  return data.map(toBooking)
}

async function adminUpdate(id, from, patch) {
  const { data, error } = await sb().from('bookings').update(patch).eq('booking_code', id).eq('status', from).select().maybeSingle()
  if (error) fail(error)
  if (!data) throw new Error(`This booking is no longer ${from.replace('_', ' ')}`)
  return toBooking(data)
}

export const verifyBooking = (id) => adminUpdate(id, 'verification_pending', { status: 'approved' })

export const rejectBooking = (id, reason = '') =>
  adminUpdate(id, 'verification_pending', { status: 'rejected', rejected_reason: reason.trim() || 'Payment could not be verified' })

/** Check a car out. `units` = kWh used, required when the booking included charging. */
export async function checkoutBooking(id, units = null) {
  const { data: row, error: e1 } = await sb().from('bookings').select('id').eq('booking_code', id).maybeSingle()
  if (e1) fail(e1)
  if (!row) throw new Error('Booking not found')
  const { data, error } = await sb().rpc('admin_checkout', { p_id: row.id, p_units: units === null || units === '' ? null : Number(units) })
  if (error) fail(error)
  return toBooking(data)
}

export async function updateSettings(patch) {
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
  const { data, error } = await sb().from('settings').update(next).eq('id', 1).select().maybeSingle()
  if (error) fail(error)
  if (!data) throw new Error('Admin login required')
  return toSettings(data)
}

export async function uploadQrImage(file) {
  if (!file?.type?.startsWith('image/')) throw new Error('Please choose an image file')
  if (file.size > 1.5 * 1024 * 1024) throw new Error('Image must be under 1.5 MB')
  const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '')
  const path = `qr-${Date.now()}.${ext}`
  const { error: upErr } = await sb().storage.from('payment-qr').upload(path, file, { contentType: file.type, upsert: true })
  if (upErr) fail(upErr)
  const { data: pub } = sb().storage.from('payment-qr').getPublicUrl(path)
  const { data, error } = await sb().from('settings').update({ qr_image_url: pub.publicUrl }).eq('id', 1).select().maybeSingle()
  if (error) fail(error)
  return toSettings(data)
}

/* ---------------- customer accounts (Supabase Auth one-time codes) ---------------- */

const CUSTOMER_KEY = 'parkflow_customer'
const AUTH_EVENT = 'parkflow-auth'

export function getCustomer() {
  try {
    return JSON.parse(localStorage.getItem(CUSTOMER_KEY))
  } catch {
    return null
  }
}

// things remembered on this device for the person using it; wiped when that person changes
const PER_USER_SESSION_KEYS = ['parkease_last_booking']

function setCustomer(c) {
  const before = getCustomer()?.id ?? null
  if ((c?.id ?? null) !== before) PER_USER_SESSION_KEYS.forEach((k) => sessionStorage.removeItem(k)) // start fresh
  if (c) localStorage.setItem(CUSTOMER_KEY, JSON.stringify(c))
  else localStorage.removeItem(CUSTOMER_KEY)
  window.dispatchEvent(new Event(AUTH_EVENT))
}

/** The current login belongs to the admin portal, not a customer. */
let adminSigningIn = false
const isAdminLogin = (user) => adminSigningIn || (getAdminSession()?.email ?? '').toLowerCase() === (user?.email ?? '').toLowerCase()

async function loadProfile(user) {
  const { data } = await sb().from('profiles').select('id, full_name, phone, email, plate, created_at').eq('id', user.id).maybeSingle()
  return {
    id: user.id,
    full_name: data?.full_name ?? '',
    plate: data?.plate ?? null,
    created_at: data?.created_at ?? user.created_at,
    phone: data?.phone ?? (user.phone ? user.phone.replace(/\D/g, '').slice(-10) : null),
    email: data?.email ?? user.email ?? null,
  }
}

async function refreshCustomer(session, event) {
  if (!session?.user) {
    if (getCustomer()) setCustomer(null)
    if (event === 'SIGNED_OUT') localStorage.removeItem(ADMIN_KEY)
    return
  }
  if (event === 'TOKEN_REFRESHED' && getCustomer()?.id === session.user.id) return
  // admin (staff) accounts sign in to the portal; never show one as a customer account
  const staff = isAdminLogin(session.user) || (await sb().rpc('is_admin')).data === true
  if (staff) {
    if (getCustomer()) setCustomer(null)
    return
  }
  const profile = await loadProfile(session.user)
  if (isAdminLogin(session.user)) return // admin signed in while the profile was loading
  // the login may have been dropped meanwhile (account deleted, signed out): don't bring it back
  const { data: { session: still } } = await sb().auth.getSession()
  if (still?.user?.id !== session.user.id) return
  setCustomer(profile)
}

export function onAuthChange(fn) {
  sb() // make sure the auth listener is running
  const onStorage = (e) => e.key === CUSTOMER_KEY && fn()
  window.addEventListener(AUTH_EVENT, fn)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(AUTH_EVENT, fn)
    window.removeEventListener('storage', onStorage)
  }
}

/** Create an account with email + password (no email verification) and log in. */
export async function signUp({ full_name, email, password }) {
  const v = checkAccount({ full_name, email, password }, true)
  const { data, error } = await sb().auth.signUp({ email: v.email, password, options: { data: { full_name: v.full_name } } })
  if (error) {
    if (/already registered|already exists/i.test(error.message)) throw new Error('An account with this email already exists. Log in instead.')
    if (error.code === 'over_email_send_rate_limit' || /email rate limit/i.test(error.message))
      throw new Error('Supabase is still trying to send a confirmation email. Turn off "Confirm email" in Supabase (Authentication → Sign In / Providers → Email), then try again.')
    if (/rate limit/i.test(error.message)) throw new Error('Too many sign-ups right now. Please try again a little later.')
    throw new Error(error.message)
  }
  if (!data.session) {
    throw new Error('Account created, but Supabase still requires email confirmation. Turn off "Confirm email" in Supabase (Authentication → Sign In / Providers → Email).')
  }
  await sb().from('profiles').update({ full_name: v.full_name }).eq('id', data.user.id)
  const customer = { ...(await loadProfile(data.user)), full_name: v.full_name }
  setCustomer(customer)
  return customer
}

/** Log in with email + password. */
export async function signIn({ email, password }) {
  const v = checkAccount({ email, password }, false)
  const { data, error } = await sb().auth.signInWithPassword({ email: v.email, password })
  if (error) {
    if (/invalid login credentials/i.test(error.message)) throw new Error('Wrong email or password')
    if (/not confirmed/i.test(error.message)) throw new Error('This email is not confirmed. Turn off "Confirm email" in Supabase, or confirm it from the dashboard.')
    throw new Error(error.message)
  }
  if ((await sb().rpc('is_admin')).data === true) {
    await sb().auth.signOut({ scope: 'local' })
    throw new Error('This is a staff account. Sign in on the admin portal instead.')
  }
  const customer = await loadProfile(data.user)
  setCustomer(customer)
  return customer
}

function checkAccount({ full_name, email, password }, isNew) {
  const out = { email: (email || '').trim().toLowerCase() }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(out.email)) throw new Error('Enter a valid email address')
  if (!password || password.length < 6) throw new Error('Password must be at least 6 characters')
  if (isNew) {
    out.full_name = (full_name || '').trim()
    if (!/^[A-Za-z][A-Za-z .'-]{1,59}$/.test(out.full_name)) throw new Error('Enter your full name (letters only)')
  }
  return out
}

/** Save name / mobile / vehicle number. Fields left out of `patch` keep their current value. */
export async function updateCustomerProfile(patch) {
  const me = getCustomer()
  if (!me) throw new Error('Please log in')
  const { values, errors } = validateProfile({ ...me, ...patch })
  if (Object.keys(errors).length) throw Object.assign(new Error(Object.values(errors)[0]), { fields: errors })
  const { error } = await sb().from('profiles')
    .update({ ...values, updated_at: new Date().toISOString() }).eq('id', me.id)
  if (error) fail(error)
  const customer = { ...me, ...values }
  setCustomer(customer)
  return customer
}

export async function changePassword(password, confirm) {
  const problem = checkNewPassword(password, confirm)
  if (problem) throw new Error(problem)
  const { error } = await sb().auth.updateUser({ password })
  if (error) throw new Error(/different from the old/i.test(error.message) ? 'New password must be different from the old one' : error.message)
}

/** Permanently delete the logged-in account (profile + wallet). Past bookings stay for the car park's records. */
export async function deleteAccount() {
  if (!getCustomer()) throw new Error('Please log in')
  const { error } = await sb().rpc('delete_my_account')
  if (error) throw new Error(error.message)
  await sb().auth.signOut().catch(() => {})
  localStorage.removeItem(ADMIN_KEY)
  setCustomer(null)
}

export async function logoutCustomer() {
  localStorage.removeItem(ADMIN_KEY)
  await sb().auth.signOut()
  setCustomer(null)
}

export async function listMyBookings() {
  const me = getCustomer()
  if (!me) return []
  const { data, error } = await sb().from('bookings').select('*').eq('user_id', me.id).order('created_at', { ascending: false })
  if (error) fail(error)
  return data.map(toBooking)
}

/* ---------------- Park Wallet ---------------- */

const toTxn = (t) => ({
  id: t.id,
  type: t.type,
  amount: Number(t.amount),
  status: t.status,
  payment_ref: t.payment_ref,
  booking_code: t.booking_code,
  note: t.note,
  balance_after: t.balance_after == null ? null : Number(t.balance_after),
  created_at: t.created_at,
  reviewed_at: t.reviewed_at,
  customer: t.profiles ? { full_name: t.profiles.full_name, email: t.profiles.email, phone: t.profiles.phone } : undefined,
})

/** The logged-in customer's balance and latest transactions. */
export async function getWallet() {
  const me = getCustomer()
  if (!me) return { balance: 0, txns: [] }
  const [{ data: p, error: e1 }, { data: t, error: e2 }] = await Promise.all([
    sb().from('profiles').select('wallet_balance').eq('id', me.id).maybeSingle(),
    sb().from('wallet_txns').select('*').eq('user_id', me.id).order('created_at', { ascending: false }).limit(50),
  ])
  if (e1) fail(e1)
  if (e2) fail(e2)
  return { balance: Number(p?.wallet_balance ?? 0), txns: (t ?? []).map(toTxn) }
}

/** Ask to add money: the customer paid by UPI and gives the reference; an admin approves it. */
export async function requestTopup(amount, ref) {
  const a = Number(amount)
  if (!Number.isInteger(a) || a < 50 || a > 20000) throw new Error(ERRORS.INVALID_TOPUP_AMOUNT)
  const r = (ref || '').trim().toUpperCase()
  if (!REF_RE.test(r)) throw new Error('Reference must be 6–30 letters or numbers')
  const { data, error } = await sb().rpc('request_topup', { p_amount: a, p_ref: r })
  if (error) fail(error)
  return toTxn(data)
}

/** Pay a held booking from the wallet: approved instantly, entry card issued. */
export async function payWithWallet(id) {
  const { data, error } = await sb().rpc('pay_booking_with_wallet', { p_code: id })
  if (error) fail(error)
  return toBooking(data)
}

/** Admin: top-ups waiting for the UPI reference to be checked. */
export async function listPendingTopups() {
  const { data, error } = await sb().from('wallet_txns').select('*, profiles(full_name, email, phone)')
    .eq('type', 'topup').eq('status', 'pending').order('created_at', { ascending: true })
  if (error) fail(error)
  return data.map(toTxn)
}

export async function reviewTopup(id, approve, reason = '') {
  const { data, error } = await sb().rpc('admin_review_topup', { p_id: id, p_approve: approve, p_reason: reason || null })
  if (error) fail(error)
  return toTxn(data)
}

/* ---------------- Google sign-in (Supabase OAuth) ---------------- */

export const GOOGLE_AVAILABLE = true
const GOOGLE_KEY = 'parkflow_google_pending'

/** Sends the browser to Google. `as` = 'customer' | 'admin'; `next` = where to go afterwards. */
export async function signInWithGoogle({ as = 'customer', next = '/book' } = {}) {
  // ask Supabase first, so a switched-off provider shows a clear message here instead of an error page
  try {
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY } })
    const cfg = await res.json()
    if (cfg?.external && !cfg.external.google)
      throw new Error('Google sign-in is not switched on in Supabase yet (Authentication → Sign In / Providers → Google).')
  } catch (err) {
    if (/not switched on/.test(err.message)) throw err // network trouble: let Supabase handle it
  }
  sessionStorage.setItem(GOOGLE_KEY, JSON.stringify({ as, next, at: Date.now() }))
  const back = `${window.location.origin}${as === 'admin' ? '/admin/login' : '/login'}`
  const { error } = await sb().auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: back, queryParams: { prompt: 'select_account' } },
  })
  if (error) {
    sessionStorage.removeItem(GOOGLE_KEY)
    if (/provider is not enabled|unsupported provider/i.test(error.message))
      throw new Error('Google sign-in is not switched on in Supabase yet (Authentication → Sign In / Providers → Google).')
    throw new Error(error.message)
  }
}

/**
 * Call on the login pages. If we just came back from Google, finishes the sign-in and returns
 * { as, next, customer }; otherwise returns null. Throws with a readable message on failure.
 */
export async function finishGoogleSignIn() {
  const pending = (() => { try { return JSON.parse(sessionStorage.getItem(GOOGLE_KEY)) } catch { return null } })()
  const params = new URLSearchParams(window.location.search + '&' + window.location.hash.replace(/^#/, ''))
  const err = params.get('error_description') || params.get('error')
  if (!pending && !err) return null
  sessionStorage.removeItem(GOOGLE_KEY)
  if (err) throw new Error(`Google sign-in was cancelled or failed: ${err.replace(/\+/g, ' ')}`)

  const { data: { session } } = await sb().auth.getSession() // waits for the token in the URL to be processed
  if (window.location.hash || window.location.search) window.history.replaceState(null, '', window.location.pathname)
  if (!session?.user) throw new Error('Google sign-in did not complete. Please try again.')

  if (pending.as === 'admin') {
    const { data: isAdmin } = await sb().rpc('is_admin')
    if (!isAdmin) {
      await sb().auth.signOut()
      throw new Error(`${session.user.email} is not an admin account.`)
    }
    localStorage.setItem(ADMIN_KEY, JSON.stringify({ email: session.user.email, at: Date.now() }))
    setCustomer(null)
    return { as: 'admin', next: pending.next || '/admin', customer: null }
  }
  const customer = await loadProfile(session.user)
  setCustomer(customer)
  return { as: 'customer', next: pending.next || '/book', customer }
}
/* ---------------- Gate scanner ---------------- */

export { parsePass }

/**
 * Admin: scan a pass.
 * Entry QR → { action: 'entered' | 'exit_ready', booking }
 * Exit QR  → { action: 'exited' | 'units_required', booking }  (EV bays: call again with `units`)
 */
export async function gateScan(text, units = null) {
  let id = null
  try {
    const p = parsePass(text)
    id = p.id
    const { data, error } = p.kind === 'exit'
      ? await sb().rpc('admin_gate_exit', { p_code: p.id, p_exit: p.code, p_units: units === null || units === '' ? null : Number(units) })
      : await sb().rpc('admin_gate_scan', { p_code: p.id, p_entry: p.code })
    if (error) fail(error)
    const { data: row, error: e2 } = await sb().from('bookings').select('*').eq('booking_code', data.booking_code).single()
    if (e2) fail(e2)
    return { action: data.action, booking: toBooking(row) }
  } catch (e) {
    // refused passes go into the shared gate log (same log the phone app writes to)
    if (!/internet|fetch|log in|Admin login/i.test(e.message)) sb().rpc('admin_log_denied', { p_code: id, p_reason: e.message }).then(() => {}, () => {})
    throw e
  }
}

/* ---------------- Admin: bays and gate log ---------------- */

/** Admin: the full list of bays closed for maintenance (no new bookings on them). */
export async function setBlockedSlots(list) {
  const clean = [...new Set(list.map(Number))].filter((n) => n > 0).sort((a, b) => a - b)
  const { data, error } = await sb().from('settings').update({ blocked_slots: clean }).eq('id', 1).select().maybeSingle()
  if (error) fail(error)
  if (!data) throw new Error('Only an admin can change bays.')
  return toSettings(data)
}

/** Admin: cancel an unpaid 15-minute hold so the bay is free again. */
export async function releaseHold(id) {
  const { error } = await sb().rpc('admin_release_hold', { p_code: id })
  if (error) fail(error)
}

/** Admin: today's gate scans (entries, exits and refused passes) from every gate. */
export async function listGateLogs() {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const { data, error } = await sb().from('gate_logs').select('*').gte('at', start.toISOString()).order('at', { ascending: false }).limit(500)
  if (error) return []
  return data
}