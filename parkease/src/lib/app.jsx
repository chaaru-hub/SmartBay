import { Capacitor } from '@capacitor/core'

/**
 * The Android apps offered on the website. build-apk.ps1 / build-admin-apk.ps1 copy each fresh APK to
 * public/downloads/, so the website always serves the latest build. Keep version/size in step with the builds.
 */
export const APPS = {
  customer: { name: 'ParkFlow', file: 'ParkFlow.apk', url: '/downloads/ParkFlow.apk', version: '1.0', size: '4.7 MB', android: '8.0+' },
  // staff-only app: the admin portal + gate scanner. Signing in still needs an admin account.
  admin: { name: 'ParkFlow Admin', file: 'ParkFlow-Admin.apk', url: '/downloads/ParkFlow-Admin.apk', version: '1.0', size: '4.9 MB', android: '8.0+' },
  // gate scanner for the phone at the barrier (built from gate-app/). Signs in with an admin account.
  gate: { name: 'ParkFlow Gate', file: 'ParkFlow-Gate.apk', url: '/downloads/ParkFlow-Gate.apk', version: '1.4', size: '5.6 MB', android: '8.0+' },
}
export const APP = APPS.customer // minSdkVersion 26 → Android 8.0+

/** The APK in the public "downloads" folder of Supabase Storage. Any phone, on any network,
 *  can download it from here. (?download= makes the phone save it instead of trying to open it.) */
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
export const publicApkUrl = (app = APP) => SUPABASE_URL
  ? `${SUPABASE_URL.replace(/\/$/, '')}/storage/v1/object/public/downloads/${app.file}?download=${app.file}`
  : ''
export const PUBLIC_APK_URL = publicApkUrl(APP)

/** Is this APK uploaded to the public folder yet? (checked once per app, then remembered) */
const publicChecks = {}
const onLocalhost = () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname)

export function hasPublicApk(app = APP) {
  // the live site's own copy already works on any network and is always the newest build,
  // so the Supabase copy is only a fallback for the local dev server
  if (!onLocalhost()) return Promise.resolve(false)
  const url = publicApkUrl(app)
  publicChecks[app.file] ??= url
    ? fetch(url, { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok).catch(() => false)
    : Promise.resolve(false)
  return publicChecks[app.file]
}

/** Where the QR code points.
 *  1. The public Supabase file: works on mobile data or any Wi-Fi.
 *  2. Otherwise this site's own copy. On localhost we swap in the PC's Wi-Fi address,
 *     so a phone on the same Wi-Fi can still reach it. */
export function apkLink(isPublic = false, app = APP) {
  if (isPublic) return { href: publicApkUrl(app), public: true, local: false, lan: false }
  const { protocol, hostname, port } = window.location
  const local = onLocalhost()
  const host = local && __LAN_IP__ ? __LAN_IP__ : hostname
  const lanIp = /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(hostname) // dev server opened by its Wi-Fi address
  // a real website (https, public host) can be reached from mobile data or any Wi-Fi
  const pub = !local && !lanIp && protocol === 'https:'
  return { href: `${protocol}//${host}${port ? `:${port}` : ''}${app.url}`, public: pub, local, lan: (local && !!__LAN_IP__) || lanIp }
}

/** Phones download straight away; on a computer we show a QR code to scan with the phone instead.
 *  `which` = 'customer' (default) or 'admin'. */
const isPhone = () => /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
export const OPEN_DOWNLOAD = 'parkflow-open-download'
export function onDownloadClick(e, which = 'customer') {
  if (isPhone() || e.metaKey || e.ctrlKey || e.shiftKey) return // normal download
  e.preventDefault()
  window.dispatchEvent(new CustomEvent(OPEN_DOWNLOAD, { detail: which }))
}

/** The "Get the ParkFlow app" section at the bottom of the home page. */
export const GET_APP_ID = 'get-app'
export function scrollToGetApp() {
  const el = document.getElementById(GET_APP_ID)
  if (!el) return false
  el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  return true
}

/** The separate "ParkFlow Admin" APK is built with `--mode admin` (.env.admin sets VITE_APP=admin):
 *  it only contains the admin portal and the gate scanner, no customer pages. */
export const IS_ADMIN_APP = import.meta.env.VITE_APP === 'admin'

/** True inside the installed Android app: hide "download the app" prompts there. */
export const isNativeApp = Capacitor.isNativePlatform()

export function AndroidLogo({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path fill="#3ddc84" d="M17.6 9.48l1.84-3.18a.38.38 0 0 0-.66-.38l-1.86 3.22a11.4 11.4 0 0 0-9.84 0L5.22 5.92a.38.38 0 0 0-.66.38L6.4 9.48A10.8 10.8 0 0 0 1 18h22a10.8 10.8 0 0 0-5.4-8.52zM7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5zm10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5z" />
    </svg>
  )
}
