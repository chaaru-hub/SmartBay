/**
 * ParkFlow Gate — talks to the same Supabase database as the website.
 * Entry scans run `admin_gate_scan`, exit scans `admin_gate_exit`; both also write to `gate_logs`.
 * The admin portal sees every change instantly through realtime.
 */
import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const CONFIGURED = Boolean(url && key)
const sb = CONFIGURED ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } }) : null

const ERRORS = {
  INVALID_CODE: 'Not a valid ParkFlow pass.',
  ALREADY_USED: 'This pass was already used: the car has checked out.',
  NOT_APPROVED: 'This booking is not paid / approved yet.',
  TOO_EARLY: 'Too early: entry opens 30 minutes before the booked time.',
  BOOKING_ENDED: 'This booking has already ended.',
  ALREADY_EXITED: 'This car has already exited.',
  NOT_INSIDE: 'This car was never scanned in at the entry gate.',
  UNITS_REQUIRED: 'Enter the charger units (0 – 500).',
  FORBIDDEN: 'This account is not an admin. Log in again.',
}
/** Errors that are about the connection or login, not the pass — these are not logged as "denied". */
const isSystemError = (msg) => /internet|login has expired|not an admin/i.test(msg)

function message(error) {
  const msg = error?.message || String(error)
  if (/fetch|network/i.test(msg)) return 'No internet connection. Check the phone\'s data / Wi-Fi.'
  if (/permission denied|JWT|not authenticated/i.test(msg)) return 'Your login has expired. Log out and log in again.'
  const soon = msg.match(/EXIT_TOO_SOON \(ready at ([^)]+)\)/)
  if (soon) return `Exit pass not active yet. It opens at ${soon[1].replace(/^0/, '')}.`
  const k = Object.keys(ERRORS).find((x) => msg.includes(x))
  return k ? ERRORS[k] : msg
}
function fail(error) { throw new Error(message(error)) }

// remembered on the phone so reopening the app (even before the network is up) stays logged in
const GATE_ADMIN_KEY = 'parkflow_gate_admin'

/** Logged-in admin's email, or null. Stays logged in until "Log out" or the account is removed. */
export async function currentAdmin() {
  if (!sb) return null
  const { data, error: sessionError } = await sb.auth.getSession()
  const saved = localStorage.getItem(GATE_ADMIN_KEY)
  if (!data.session) {
    if (sessionError && saved) return saved // no internet yet: keep the saved login
    localStorage.removeItem(GATE_ADMIN_KEY)
    return null
  }
  const email = data.session.user.email
  const { data: ok, error } = await sb.rpc('is_admin')
  if (error) return saved === email ? email : null // couldn't check right now: trust the saved login
  if (!ok) { // account is no longer an admin
    localStorage.removeItem(GATE_ADMIN_KEY)
    await sb.auth.signOut({ scope: 'local' }).catch(() => {})
    return null
  }
  localStorage.setItem(GATE_ADMIN_KEY, email)
  return email
}

export async function login(email, password) {
  const { data, error } = await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password })
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Wrong email or password.' : error.message)
  const { data: ok } = await sb.rpc('is_admin')
  if (!ok) {
    await sb.auth.signOut()
    throw new Error('This account is not an admin.')
  }
  localStorage.setItem(GATE_ADMIN_KEY, data.user.email)
  return data.user.email
}

export async function logout() {
  localStorage.removeItem(GATE_ADMIN_KEY)
  await sb.auth.signOut()
}

/**
 * Entry QR: PARKFLOW|<booking id>|<entry code>|<bay>
 * Exit QR:  PARKFLOW-EXIT|<booking id>|<exit code>|<bay>   (shown on the customer's card after entry)
 * Typed by hand: "<booking id> <code>" — works for both; "EXIT <booking id> <code>" forces exit.
 */
export function parsePass(text) {
  const t = (text || '').trim().toUpperCase()
  let kind = 'entry'
  let parts
  if (t.startsWith('PARKFLOW-EXIT|')) { kind = 'exit'; parts = t.split('|').slice(1) }
  else if (t.startsWith('PARKFLOW|')) parts = t.split('|').slice(1)
  else {
    kind = 'auto'
    parts = t.split(/[\s|,]+/).filter(Boolean)
    if (parts[0] === 'EXIT') { kind = 'exit'; parts = parts.slice(1) }
    else if (parts[0] === 'ENTRY') { kind = 'entry'; parts = parts.slice(1) }
  }
  const [id, code] = parts
  if (!id || !code || code === 'EXPIRED') throw Object.assign(new Error('Not a valid ParkFlow pass.'), { id })
  return { kind, id, code }
}

const runEntry = (id, code) => sb.rpc('admin_gate_scan', { p_code: id, p_entry: code })
const runExit = (id, code, units) => sb.rpc('admin_gate_exit', { p_code: id, p_exit: code, p_units: units })

/**
 * Scan a pass at this gate.
 * mode: 'entry' | 'exit' | 'both' — an entry-only gate refuses exit passes and vice versa.
 * Entry → { action: 'entered' | 'exit_ready', booking }
 * Exit  → { action: 'exited' | 'units_required', booking }  (EV bays: call again with the charger units)
 * Refused scans are written to the gate log, then thrown.
 */
export async function scan(text, units = null, mode = 'both') {
  let id = null
  try {
    const p = parsePass(text)
    id = p.id
    let kind = p.kind
    if (kind === 'exit' && mode === 'entry') throw new Error('This is an entry gate. Send the car to the exit gate.')
    if (kind === 'entry' && mode === 'exit') throw new Error('This is an exit gate. Scan the amber EXIT pass on the card.')
    if (kind === 'auto') kind = mode === 'exit' ? 'exit' : 'entry'

    let res = kind === 'exit' ? await runExit(p.id, p.code, units) : await runEntry(p.id, p.code)
    // a typed code at a two-way gate: if it isn't an entry code, try it as an exit code
    if (p.kind === 'auto' && mode === 'both' && kind === 'entry' && res.error?.message?.includes('INVALID_CODE')) {
      res = await runExit(p.id, p.code, units)
    }
    if (res.error) fail(res.error)
    return { action: res.data.action, booking: await bookingView(res.data.booking_code) }
  } catch (e) {
    if (!isSystemError(e.message)) sb.rpc('admin_log_denied', { p_code: id ?? e.id ?? null, p_reason: e.message }).then(() => {}, () => {})
    throw e
  }
}

async function bookingView(code) {
  const { data: r, error } = await sb.from('bookings').select('*').eq('booking_code', code).single()
  if (error) fail(error)
  const n = (v) => Number(v ?? 0)
  return {
    id: r.booking_code, full_name: r.full_name, plate: r.plate,
    bay: r.slot_label || `#${r.slot_number}`, slot_type: r.slot_type,
    entry_time: r.start_time, exit_time: r.end_time, entered_at: r.actual_entry_at,
    duration_hours: r.duration_hours, grace_minutes: r.grace_minutes ?? 15, extra_rate: n(r.extra_rate_per_hour),
    charging: r.charging, charge_rate: n(r.charge_rate_per_unit),
    exited_at: r.checked_out_at, overstay_hours: r.overstay_hours ?? 0, overstay: n(r.overstay_amount),
    units_used: r.units_used == null ? null : n(r.units_used), ev_charge: n(r.ev_charge),
    wallet: n(r.wallet_deducted), collect: n(r.collect_at_exit),
  }
}

/** A believable charger reading for an EV car (same rule as the admin portal): AC 3.3–7.4 kW, DC 25–50 kW. */
export function simulateUnits(b) {
  const rnd = (a, c) => a + Math.random() * (c - a)
  const hours = Math.max(0.25, Math.min((Date.now() - new Date(b.entered_at || b.entry_time).getTime()) / 3600_000, (b.duration_hours || 1) + 6))
  const kw = b.charging === 'fast' ? rnd(25, 50) : rnd(3.3, 7.4)
  const units = Math.min(kw * hours * rnd(0.55, 0.95), rnd(5, 60))
  return Math.max(0.5, Math.round(units * 10) / 10)
}

/** Cars currently inside (scanned in, not checked out) — for the "Inside now" tab. */
export async function insideNow() {
  const { data, error } = await sb.from('bookings')
    .select('booking_code, full_name, plate, slot_label, slot_number, actual_entry_at, end_time')
    .eq('status', 'approved').not('actual_entry_at', 'is', null)
    .order('actual_entry_at', { ascending: false }).limit(50)
  if (error) fail(error)
  return data
}

/** Today's gate log (all gates), newest first. */
export async function todayLogs() {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const { data, error } = await sb.from('gate_logs').select('*')
    .gte('at', start.toISOString()).order('at', { ascending: false }).limit(500)
  if (error) fail(error)
  return data
}

/** Live updates from the same 'slots' channel the website uses. */
export function onChange(cb) {
  if (!sb) return () => {}
  const ch = sb.channel('slots').on('broadcast', { event: 'changed' }, cb).subscribe()
  return () => { sb.removeChannel(ch) }
}
