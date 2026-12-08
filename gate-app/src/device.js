/**
 * Phone-side helpers for the gate: saved preferences, beep, vibration, keep-awake and log export.
 * Preferences are per device (a phone at the entry gate and one at the exit gate can differ).
 */
import { Capacitor } from '@capacitor/core'
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

export const APP_VERSION = '1.3'

const PREFS_KEY = 'parkflow_gate_prefs'
export const DEFAULT_PREFS = { mode: null, beep: true, vibrate: true, torch: false, awake: true }

export function loadPrefs() {
  try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') } } catch { return { ...DEFAULT_PREFS } }
}
export function savePrefs(p) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)) } catch { /* private mode: keep in memory only */ }
}

export const MODES = {
  entry: { label: 'Entry gate', short: 'Entry gate', desc: 'Admit vehicles by scanning the booking QR.' },
  exit: { label: 'Exit gate', short: 'Exit gate', desc: 'Check vehicles out with their exit pass.' },
  both: { label: 'Entry & exit', short: 'Entry & exit scanner', desc: 'Handle both directions at one gate.' },
}

/* ---------- feedback ---------- */
let audio = null
/** ok = a short high beep; deny = two low beeps. */
export function beep(kind = 'ok') {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)()
    const tones = kind === 'ok' ? [[1320, 0, 0.12]] : [[330, 0, 0.14], [330, 0.2, 0.14]]
    for (const [freq, at, len] of tones) {
      const o = audio.createOscillator()
      const g = audio.createGain()
      o.type = 'sine'
      o.frequency.value = freq
      const t = audio.currentTime + at
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.35, t + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, t + len)
      o.connect(g).connect(audio.destination)
      o.start(t)
      o.stop(t + len + 0.02)
    }
  } catch { /* no audio available */ }
}
export function buzz(kind = 'ok') {
  navigator.vibrate?.(kind === 'ok' ? 150 : [220, 90, 220])
}
export function feedback(prefs, kind) {
  if (prefs.beep) beep(kind)
  if (prefs.vibrate) buzz(kind)
}

/* ---------- keep the screen on while the app is open ---------- */
let lock = null
export async function keepAwake(on) {
  try {
    if (on && document.visibilityState === 'visible' && 'wakeLock' in navigator) {
      if (!lock) {
        lock = await navigator.wakeLock.request('screen')
        lock.addEventListener('release', () => { lock = null })
      }
    } else if (!on && lock) {
      await lock.release()
      lock = null
    }
  } catch { lock = null }
}

/* ---------- auto flashlight: switch the torch on when the camera picture is dark ---------- */
/** Average brightness (0–255) of the live camera picture inside `container`, or null. */
export function frameBrightness(container) {
  const video = container?.querySelector('video')
  if (!video || !video.videoWidth) return null
  const c = document.createElement('canvas')
  c.width = 48
  c.height = 48
  const ctx = c.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(video, 0, 0, 48, 48)
  const d = ctx.getImageData(0, 0, 48, 48).data
  let sum = 0
  for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
  return sum / (d.length / 4)
}

/* ---------- export ---------- */
const csvCell = (v) => {
  const s = v == null ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
export function logsToCsv(logs) {
  const head = ['Time', 'Type', 'Vehicle', 'Name', 'Slot', 'Booking', 'Note', 'Staff']
  const rows = logs.map((l) => [
    new Date(l.at).toLocaleString('en-IN'), l.kind, l.plate, l.full_name, l.slot_label, l.booking_code, l.note, l.staff_email,
  ])
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n')
}

/** Phone: save to the app's cache and open Android's share sheet. Browser: download the file. */
export async function exportCsv(filename, csv) {
  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({ path: filename, data: csv, directory: Directory.Cache, encoding: Encoding.UTF8 })
    await Share.share({ title: 'ParkFlow gate logs', text: filename, files: [uri], dialogTitle: 'Share today\'s gate logs' })
    return
  }
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
