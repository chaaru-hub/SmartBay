import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { motion, useInView } from 'framer-motion'
import ParkingLot, { FEATURED, LOT_CYCLE } from '../components/ParkingLot'
import { CarTop } from '../components/Cars'
import { useSettings } from '../hooks/useSettings'
import { getOccupiedSlots, HOLD_MINUTES, subscribe } from '../lib/api'
import { formatINR } from '../lib/format'
import { APP, AndroidLogo, GET_APP_ID, isNativeApp as native, onDownloadClick, scrollToGetApp } from '../lib/app'

const Dot = () => <span className="h-1 w-1 rounded-full bg-slate-600" aria-hidden="true" />

const ease = [0.22, 1, 0.36, 1]
const rise = (delay = 0) => ({
  initial: { opacity: 0, y: 24, filter: 'blur(6px)' },
  animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
  transition: { delay, duration: 0.8, ease },
})
const reveal = (delay = 0) => ({
  initial: { opacity: 0, y: 32 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-80px' },
  transition: { delay, duration: 0.7, ease },
})

/** Free bays for the next hour, kept live. */
function useFreeNow(total) {
  const [taken, setTaken] = useState(null)
  useEffect(() => {
    let alive = true
    const load = () => getOccupiedSlots(new Date().toISOString(), 1).then((l) => alive && setTaken(l.length))
    load()
    const off = subscribe(load)
    return () => { alive = false; off() }
  }, [])
  return total != null && taken != null ? Math.max(0, total - taken) : null
}

export default function Landing() {
  const settings = useSettings()
  const free = useFreeNow(settings?.total_slots)
  // arrived here right after deleting an account → say so once
  // came from "Get the app" on another page (/#get-app) → glide down once the page is in
  const { hash } = useLocation()
  useEffect(() => {
    if (hash !== `#${GET_APP_ID}`) return
    const t = setTimeout(scrollToGetApp, 450)
    return () => clearTimeout(t)
  }, [hash])
  const [deleted, setDeleted] = useState(() => !!sessionStorage.getItem('parkflow_account_deleted'))
  useEffect(() => {
    sessionStorage.removeItem('parkflow_account_deleted')
    if (!deleted) return
    const t = setTimeout(() => setDeleted(false), 6000)
    return () => clearTimeout(t)
  }, [deleted])

  return (
    <motion.main initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="relative overflow-x-clip">
      {deleted && (
        <motion.div role="status" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
          className="fixed left-1/2 top-20 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full border border-white/10 bg-ink-900/95 px-5 py-2.5 text-sm text-slate-200 shadow-2xl backdrop-blur">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />Your account has been deleted.
          <button onClick={() => setDeleted(false)} aria-label="Dismiss" className="ml-1 text-slate-500 hover:text-white">✕</button>
        </motion.div>
      )}
      <Hero settings={settings} free={free} />
      <Stats settings={settings} />
      <Bento settings={settings} />
      <HowItWorks />
      <FinalCta />
    </motion.main>
  )
}

/* ---------------- Hero ---------------- */

function Hero({ settings, free }) {
  // animate the lot (and its synced toast) only while the hero is on screen
  const ref = useRef(null)
  const live = useInView(ref, { margin: '0px 0px -15% 0px' })
  return (
    <section ref={ref} className="relative isolate flex h-[calc(100svh-61px)] min-h-[620px] max-h-[1000px] w-full items-center justify-center overflow-hidden">
      {/* live parking lot background */}
      <motion.div className="absolute inset-0 -z-20" initial={{ scale: 1.08, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 1.6, ease }}>
        <ParkingLot live={live} />
      </motion.div>

      {/* readability overlays */}
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_62%_58%_at_50%_50%,rgba(5,7,13,0.86)_0%,rgba(5,7,13,0.62)_50%,rgba(5,7,13,0.22)_100%)]" />
      <div className="absolute inset-x-0 top-0 -z-10 h-28 bg-gradient-to-b from-ink-950/80 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 -z-10 h-44 bg-gradient-to-b from-transparent to-ink-950" />

      <div className="mx-auto max-w-3xl px-4 text-center">
        {native ? (
          <motion.div {...rise(0.2)} className="mx-auto mb-7 inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/40 py-1 pl-1 pr-4 text-sm text-slate-200 backdrop-blur-md">
            <span className="rounded-full bg-brand-400 px-2.5 py-0.5 text-xs font-semibold text-ink-950">Live</span>
            {free == null ? 'Checking bays…' : <><b className="text-white">{free}</b>&nbsp;of {settings.total_slots} bays free right now</>}
          </motion.div>
        ) : (
          <motion.a {...rise(0.2)} href={`#${GET_APP_ID}`} onClick={(e) => { e.preventDefault(); scrollToGetApp() }}
            className="mx-auto mb-7 inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-black/50 py-1 pl-1 pr-4 text-sm text-slate-100 backdrop-blur-md transition hover:border-brand-400/50">
            <span className="rounded-full bg-brand-400 px-2.5 py-0.5 text-xs font-semibold text-ink-950">New</span>
            ParkFlow for Android is here
          </motion.a>
        )}

        <motion.h1 {...rise(0.3)} className="font-hero text-5xl font-semibold leading-[1.02] tracking-[-0.03em] text-white drop-shadow-[0_6px_30px_rgba(0,0,0,0.7)] sm:text-7xl">
          Park before you
          <br />
          <span className="relative inline-block">
            <span className="bg-gradient-to-r from-cyan-100 via-brand-300 to-brand-500 bg-clip-text text-transparent">even arrive.</span>
            <svg viewBox="0 0 300 20" className="absolute -bottom-3 left-0 w-full" preserveAspectRatio="none" aria-hidden="true">
              <motion.path
                d="M4 14 Q80 2 150 10 T296 8" fill="none" stroke="#22d3ee" strokeWidth="4" strokeLinecap="round"
                initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 1.1, duration: 1, ease }}
              />
            </svg>
          </span>
        </motion.h1>

        <motion.p {...rise(0.4)} className="mx-auto mt-8 max-w-xl text-lg leading-relaxed text-slate-200 drop-shadow-[0_2px_12px_rgba(0,0,0,0.8)]">
          Reserve a guaranteed bay in seconds, pay by QR, and drive straight in with a digital entry card.
          {native ? ' Less circling, less traffic.' : ' Now one tap away on your phone.'}
        </motion.p>

        <motion.div {...rise(0.5)} className="mt-10 flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/book"
            className="inline-flex h-14 items-center gap-2 rounded-full bg-brand-400 px-7 font-semibold text-ink-950 shadow-[0_0_40px_-8px] shadow-brand-400 transition hover:shadow-[0_0_60px_-6px] hover:shadow-brand-400"
          >
            Book a slot <span aria-hidden="true">→</span>
          </Link>
          {native ? (
            <Link to="/card" className="inline-flex h-14 items-center rounded-full border border-white/20 bg-black/40 px-7 font-medium text-white backdrop-blur-md transition hover:bg-black/60">
              View my entry card
            </Link>
          ) : (
            <a href={`#${GET_APP_ID}`} onClick={(e) => { e.preventDefault(); scrollToGetApp() }}
              className="inline-flex h-14 items-center gap-3 rounded-full bg-white pl-5 pr-7 text-left text-ink-950 transition hover:bg-slate-100 hover:shadow-[0_0_40px_-10px] hover:shadow-white">
              <AndroidLogo className="h-7 w-7" />
              <span className="leading-tight">
                <span className="block text-[11px] font-medium text-slate-600">Download for Android</span>
                <span className="block font-semibold">ParkFlow APK</span>
              </span>
            </a>
          )}
        </motion.div>

        {!native && (
          <motion.p {...rise(0.6)} className="mt-6 flex items-center justify-center gap-3 text-xs text-slate-400">
            <span>v{APP.version}</span><Dot /><span>{APP.size}</span><Dot /><span>Android {APP.android}</span><Dot /><span>Free</span>
          </motion.p>
        )}
      </div>

      {/* "entry verified" toast, timed to a car parking (remounts with the cars, so it stays in sync) */}
      {live && <motion.div
        className="absolute bottom-8 left-6 hidden items-center gap-3 rounded-2xl border border-white/15 bg-black/55 p-3 pr-5 backdrop-blur-xl md:flex"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: [0, 0, 1, 1, 0, 0], y: [20, 20, 0, 0, 10, 10] }}
        transition={{
          duration: LOT_CYCLE,
          times: [0, FEATURED.parkedFrom, FEATURED.parkedFrom + 0.02, FEATURED.parkedFrom + 0.2, FEATURED.parkedFrom + 0.22, 1],
          repeat: Infinity,
        }}
      >
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-400 text-lg font-bold text-ink-950">✓</span>
        <div>
          <p className="text-sm font-semibold text-white">Bay {FEATURED.bay} · Entry verified</p>
          <p className="font-mono text-xs text-slate-400">KA01MJ2024 · gate opened</p>
        </div>
      </motion.div>}

      {/* legend */}
      <div className="absolute bottom-8 right-6 hidden items-center gap-4 rounded-full border border-white/15 bg-black/55 px-4 py-2 text-xs font-medium text-white backdrop-blur-xl md:flex">
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-[#2f5bd8]" /> Accessible</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-emerald-500" /> EV charging</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border border-white/70" /> Standard</span>
      </div>

      {/* scroll cue */}
      <motion.div
        className="absolute bottom-6 left-1/2 hidden h-10 w-6 -translate-x-1/2 justify-center rounded-full border-2 border-white/30 pt-2 sm:flex"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.6 }}
      >
        <motion.span className="h-2 w-1 rounded-full bg-white/70" animate={{ y: [0, 10, 0] }} transition={{ duration: 1.6, repeat: Infinity }} />
      </motion.div>
    </section>
  )
}

/* ---------------- Stats strip ---------------- */

function Stats({ settings }) {
  const items = [
    { v: settings ? formatINR(settings.hourly_rate) : '–', k: 'per hour' },
    { v: settings?.total_slots ?? '–', k: settings ? `bays on ${settings.levels} levels · ${settings.ev_slots} EV · ${settings.accessible_slots} accessible` : 'bays' },
    { v: `${HOLD_MINUTES} min`, k: 'slot hold while you pay' },
    { v: settings ? `${settings.grace_minutes} min` : '–', k: 'grace on exit' },
  ]
  return (
    <section className="mx-auto max-w-6xl px-4 py-16 sm:py-20">
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-3xl border border-white/10 bg-white/10 md:grid-cols-4">
        {items.map((s, i) => (
          <motion.div key={s.k} {...reveal(i * 0.08)} className="bg-ink-950 px-6 py-8 text-center">
            <p className="font-hero text-3xl font-semibold text-white sm:text-4xl">{s.v}</p>
            <p className="mt-1 text-sm text-slate-400">{s.k}</p>
          </motion.div>
        ))}
      </div>
    </section>
  )
}

/* ---------------- Bento features ---------------- */

function Tile({ className = '', delay = 0, children }) {
  return (
    <motion.div
      {...reveal(delay)}
      whileHover={{ y: -4 }}
      className={`group relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.02] p-6 sm:p-7 ${className}`}
    >
      <div className="pointer-events-none absolute -right-20 -top-20 h-48 w-48 rounded-full bg-brand-400/0 blur-3xl transition duration-500 group-hover:bg-brand-400/20" />
      {children}
    </motion.div>
  )
}

const Eyebrow = ({ children }) => <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-400">{children}</p>
const TileTitle = ({ children }) => <h3 className="mt-2 font-hero text-2xl font-semibold text-white">{children}</h3>
const TileText = ({ children }) => <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-400">{children}</p>

function Bento({ settings }) {
  return (
    <section className="mx-auto max-w-6xl px-4 pb-20">
      <motion.div {...reveal()} className="mb-10 max-w-2xl">
        <Eyebrow>Why ParkFlow</Eyebrow>
        <h2 className="mt-3 font-hero text-4xl font-semibold tracking-tight text-white sm:text-5xl">Everything between your sofa and your bay.</h2>
      </motion.div>

      <div className="grid gap-4 md:grid-cols-6">
        <Tile className="md:col-span-4">
          <Eyebrow>Live slot picker</Eyebrow>
          <TileTitle>Choose the exact bay you want</TileTitle>
          <TileText>See which bays are free for your time window. Overlapping bookings are blocked automatically.</TileText>
          <MiniLot />
        </Tile>

        <Tile className="md:col-span-2" delay={0.1}>
          <Eyebrow>Realtime</Eyebrow>
          <TileTitle>Instant entry card</TileTitle>
          <TileText>Your card appears the moment the admin verifies your payment. No refresh needed.</TileText>
          <div className="mt-8 flex items-center gap-3">
            <span className="relative flex h-12 w-12 items-center justify-center">
              <span className="absolute h-full w-full animate-ping rounded-full bg-emerald-400/30" />
              <span className="relative h-4 w-4 rounded-full bg-emerald-400 shadow-[0_0_20px] shadow-emerald-400" />
            </span>
            <span className="font-mono text-sm text-emerald-300">status → approved</span>
          </div>
        </Tile>

        <Tile className="md:col-span-2" delay={0.05}>
          <Eyebrow>Simple payment</Eyebrow>
          <TileTitle>Scan, pay, done</TileTitle>
          <TileText>Pay with any UPI app using the QR code and submit your reference. We hold your bay for {HOLD_MINUTES} minutes.</TileText>
          <QrArt />
        </Tile>

        <Tile className="md:col-span-2" delay={0.1}>
          <Eyebrow>Digital pass</Eyebrow>
          <TileTitle>Your ticket, on your phone</TileTitle>
          <TileText>Name, plate, bay, entry and exit times, plus a code for the gate.</TileText>
          <MiniPass />
        </Tile>

        <Tile className="md:col-span-2" delay={0.15}>
          <Eyebrow>Fair overstay</Eyebrow>
          <TileTitle>No surprise fees</TileTitle>
          <TileText>
            Running late? You get {settings ? settings.grace_minutes : '…'} minutes of grace. After that it’s
            {' '}{settings ? formatINR(settings.extra_rate_per_hour) : '…'} per extra hour, shown live on your card.
          </TileText>
          <div className="mt-6 h-2 overflow-hidden rounded-full bg-white/10">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-brand-400 to-rose-500"
              initial={{ width: '0%' }} whileInView={{ width: '100%' }} viewport={{ once: true }}
              transition={{ duration: 2.2, ease: 'easeInOut' }}
            />
          </div>
          <div className="mt-2 flex justify-between text-[11px] text-slate-500"><span>Exit time</span><span>Grace</span><span>Extra charge</span></div>
        </Tile>
      </div>
    </section>
  )
}

function MiniLot() {
  const taken = [1, 4, 6, 9]
  return (
    <div className="mt-8 grid max-w-lg grid-cols-6 gap-2 sm:gap-3">
      {Array.from({ length: 12 }, (_, i) => {
        const isTaken = taken.includes(i)
        const isPick = i === 7
        return (
          <div key={i} className={`relative flex aspect-[3/4] items-end justify-center rounded-t-lg border-x-2 border-t-2 pb-1
            ${isPick ? 'border-brand-400 bg-brand-400/10' : isTaken ? 'border-slate-600' : 'border-dashed border-white/15'}`}>
            {isTaken && <CarTop color="#64748b" className="h-[70%] w-auto" />}
            {isPick && (
              <motion.div
                className="flex h-[70%] justify-center"
                initial={{ y: 60, opacity: 0 }}
                animate={{ y: [60, 0, 0, 60], opacity: [0, 1, 1, 0], rotate: [-10, 0, 0, 0] }}
                transition={{ duration: 4, times: [0, 0.25, 0.85, 1], repeat: Infinity, repeatDelay: 0.6, ease: 'easeOut' }}
              >
                <CarTop color="#22d3ee" className="h-full w-auto drop-shadow-[0_0_10px_rgba(34,211,238,0.6)]" />
              </motion.div>
            )}
          </div>
        )
      })}
    </div>
  )
}

function QrArt() {
  // decorative pattern only — not a real code
  const cells = '1110111100101110100110111011010011101001011101110111011010110110100101'.split('')
  return (
    <div className="mt-6 flex items-center gap-4">
      <div className="grid h-20 w-20 grid-cols-7 gap-[3px] rounded-xl bg-white p-2">
        {cells.slice(0, 49).map((c, i) => <span key={i} className={c === '1' ? 'bg-ink-950' : ''} />)}
      </div>
      <motion.span
        className="font-hero text-3xl font-semibold text-white"
        initial={{ opacity: 0, x: -10 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: 0.4 }}
      >
        → ✓
      </motion.span>
    </div>
  )
}

function MiniPass() {
  return (
    <motion.div
      className="mt-6 overflow-hidden rounded-2xl border border-brand-400/30 bg-ink-900"
      initial={{ rotate: -4 }} whileHover={{ rotate: 0, scale: 1.03 }} transition={{ type: 'spring', stiffness: 200 }}
    >
      <div className="flex items-center justify-between bg-brand-400 px-4 py-2 text-xs font-semibold text-ink-950">
        <span>ParkFlow · Entry</span><span>P-12</span>
      </div>
      <div className="flex items-center justify-between px-4 py-3">
        <div>
          <p className="font-mono text-sm tracking-widest text-white">KA01MJ2024</p>
          <p className="text-[11px] text-slate-500">6:30 PM → 8:30 PM</p>
        </div>
        <p className="font-mono text-sm font-bold tracking-widest text-brand-400">7KQ2-M9XP</p>
      </div>
    </motion.div>
  )
}

/* ---------------- How it works ---------------- */

const steps = [
  { n: '01', title: 'Pick time & bay', text: 'Entry time, duration and the exact slot.' },
  { n: '02', title: 'Pay by QR', text: 'Submit your transaction reference.' },
  { n: '03', title: 'Get verified', text: 'Your entry card appears instantly.' },
  { n: '04', title: 'Drive in', text: 'Show your code at the gate.' },
]

function HowItWorks() {
  return (
    <section className="mx-auto max-w-6xl px-4 pb-24">
      <motion.div {...reveal()} className="mb-12 text-center">
        <Eyebrow>How it works</Eyebrow>
        <h2 className="mt-3 font-hero text-4xl font-semibold tracking-tight text-white sm:text-5xl">Four steps. Zero circling.</h2>
      </motion.div>
      <div className="relative grid gap-8 md:grid-cols-4">
        <motion.div
          className="absolute left-0 right-0 top-6 hidden h-px origin-left bg-gradient-to-r from-brand-400 via-brand-400/40 to-transparent md:block"
          initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 1.4, ease }}
        />
        {steps.map((s, i) => (
          <motion.div key={s.n} {...reveal(0.15 * i)} className="relative">
            <span className="relative grid h-12 w-12 place-items-center rounded-full border border-brand-400/40 bg-ink-950 font-hero text-sm font-semibold text-brand-400">
              {s.n}
            </span>
            <h3 className="mt-5 font-hero text-xl font-semibold text-white">{s.title}</h3>
            <p className="mt-1 text-sm text-slate-400">{s.text}</p>
          </motion.div>
        ))}
      </div>
    </section>
  )
}

/* ---------------- Final CTA ---------------- */

function FinalCta() {
  return (
    <section id={GET_APP_ID} className="mx-auto max-w-6xl scroll-mt-24 px-4 pb-24">
      <motion.div {...reveal()} className="relative overflow-hidden rounded-[32px] border border-brand-400/30 bg-gradient-to-br from-brand-400/20 via-ink-900 to-ink-950 px-6 py-14 text-center sm:px-12 sm:py-20">
        <div className="pointer-events-none absolute -bottom-32 left-1/2 h-64 w-[36rem] -translate-x-1/2 rounded-full bg-brand-400/25 blur-[100px]" />
        {native ? (
          // inside the installed app there's nothing to download: invite them to book instead
          <>
            <h2 className="relative font-hero text-4xl font-semibold tracking-tight text-white sm:text-6xl">Your bay is waiting.</h2>
            <p className="relative mx-auto mt-4 max-w-2xl text-slate-300">Book in under a minute and skip the search entirely.</p>
            <div className="relative mt-8 flex justify-center">
              <Link to="/book" className="inline-flex h-14 items-center gap-2 rounded-full bg-white px-7 font-semibold text-ink-950 transition hover:bg-brand-400">
                Book a slot now →
              </Link>
            </div>
          </>
        ) : (
          <>
            <h2 className="relative font-hero text-4xl font-semibold tracking-tight text-white sm:text-6xl">Get the ParkFlow app.</h2>
            <p className="relative mx-auto mt-4 max-w-lg text-slate-300">
              Download the free Android APK and keep your bay booking and entry card one tap away on your phone.
            </p>
            <div className="relative mt-8 flex justify-center">
              <a href={APP.url} download onClick={onDownloadClick}
                className="inline-flex h-14 items-center gap-2.5 rounded-full bg-brand-400 px-8 font-semibold text-ink-950 shadow-[0_0_40px_-10px] shadow-brand-400 transition hover:bg-brand-300 hover:shadow-[0_0_50px_-8px] hover:shadow-brand-400">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11m-5-5 5 5 5-5M5 20h14" /></svg>
                Download Android APK
              </a>
            </div>
            <p className="relative mt-5 text-xs text-slate-400">v{APP.version} · {APP.size} · Android {APP.android} · Free</p>
          </>
        )}
      </motion.div>

      {!native && <InstallSteps />}
    </section>
  )
}

const INSTALL = [
  { title: 'Download', text: 'Tap the download button on your phone and open the file when it finishes.' },
  { title: 'Allow this source', text: 'If asked, switch on "Install unknown apps" for your browser.' },
  { title: 'Install and open', text: 'Tap Install, open ParkFlow and log in to see your entry card.' },
]

function InstallSteps() {
  return (
    <div className="mt-14">
      <motion.div {...reveal()} className="mb-5 flex flex-wrap items-end justify-between gap-2">
        <h3 className="font-hero text-2xl font-semibold text-white sm:text-3xl">How to install the APK</h3>
        <p className="text-xs text-slate-400">Android may warn about apps from outside the Play Store. This is normal.</p>
      </motion.div>
      <div className="grid gap-4 md:grid-cols-3">
        {INSTALL.map((s, i) => (
          <motion.div key={s.title} {...reveal(0.08 * i)} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:p-6">
            <span className="grid h-10 w-10 place-items-center rounded-full border border-brand-400/70 font-hero text-sm font-semibold text-brand-300">{i + 1}</span>
            <h4 className="mt-5 font-hero text-lg font-semibold text-white">{s.title}</h4>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{s.text}</p>
          </motion.div>
        ))}
      </div>
    </div>
  )
}
