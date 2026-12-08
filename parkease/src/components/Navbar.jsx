import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import Logo from './Logo'
import { useCustomer } from '../hooks/useCustomer'
import { adminLogout, getAdminSession, logoutCustomer } from '../lib/api'
import { useWallet } from '../hooks/useWallet'
import { formatINR } from '../lib/format'
import { GET_APP_ID, IS_ADMIN_APP, isNativeApp, scrollToGetApp } from '../lib/app'

const LINKS = [
  { to: '/book', label: 'Book a slot' },
  { to: '/card', label: 'My Entry Card' },
  { to: '/admin', label: 'Admin' },
]

const who = (c) => c.full_name || (c.phone ? `+91 ${c.phone}` : c.email)
const initials = (c) => (c.full_name ? c.full_name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase() : '•')

export default function Navbar() {
  const [open, setOpen] = useState(false)
  const customer = useCustomer()
  // on admin pages, hide the customer links (Book a slot, My Entry Card)
  const location = useLocation()
  const onAdmin = IS_ADMIN_APP || location.pathname.startsWith('/admin')
  // customer pages: just "Book a slot" (My Entry Card and Admin live in the footer and the user menu)
  const links = onAdmin ? LINKS.filter((l) => l.to === '/admin') : LINKS.filter((l) => l.to === '/book')
  // signed-in admin on admin pages: show "admin" instead of the customer menu
  const admin = onAdmin && location.pathname !== '/admin/login' ? getAdminSession()?.email?.split('@')[0] : null
  // "Get the app": on the home page glide down to the download section; elsewhere go home first (/#get-app)
  const getApp = (e) => { if (location.pathname === '/' && scrollToGetApp()) e.preventDefault() }
  const cls = ({ isActive }) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition ${isActive ? 'bg-white/10 text-brand-300' : 'text-slate-300 hover:text-white'}`
  return (
    <header className="sticky top-0 z-40 border-b border-white/5 bg-ink-950/85 backdrop-blur-md [transform:translateZ(0)]">
      <nav className={`mx-auto flex items-center justify-between px-4 py-3 ${onAdmin ? "max-w-[100rem] sm:px-8" : "max-w-6xl"}`}>
        <Link to={IS_ADMIN_APP ? '/admin' : '/'} className="flex items-center gap-2.5" onClick={() => setOpen(false)}>
          <Logo />
        </Link>
        <div className="hidden items-center gap-1 md:flex">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} className={onAdmin ? cls : ({ isActive }) => `mr-3 px-3 py-2 text-sm font-semibold transition ${isActive ? 'text-brand-300' : 'text-white hover:text-brand-300'}`}>{l.label}</NavLink>
          ))}
          {!onAdmin && !isNativeApp && (
            <Link to={`/#${GET_APP_ID}`} onClick={getApp}
              className="ml-2 inline-flex items-center gap-2 rounded-full border border-brand-400/70 bg-brand-400/10 px-4 py-2 text-sm font-semibold text-brand-300 transition hover:bg-brand-400/20">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11m-5-5 5 5 5-5M5 20h14" /></svg>
              Get the app
            </Link>
          )}
          {admin ? <AdminMenu name={admin} /> : IS_ADMIN_APP ? null : customer ? <UserMenu customer={customer} /> : (
            <Link to="/login" className="ml-3 inline-flex items-center rounded-full border border-white/25 px-5 py-2 text-sm font-semibold text-white transition hover:border-white/50 hover:bg-white/5">Log in</Link>
          )}
        </div>
        {onAdmin && (
          <div className="md:hidden">
            {admin ? <AdminMenu name={admin} /> : (
              <span className="rounded-full border border-brand-400/50 bg-brand-400/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-brand-300">Admin</span>
            )}
          </div>
        )}
        <button
          className={`rounded-lg p-2 text-slate-300 hover:bg-white/10 md:hidden ${onAdmin ? 'hidden' : ''}`}
          onClick={() => setOpen((o) => !o)}
          aria-label="Toggle menu"
          aria-expanded={open}
        >
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2">
            {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
        </button>
      </nav>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-t border-white/5 md:hidden"
          >
            <div className="flex flex-col gap-1 px-4 py-3">
              {(onAdmin ? links : LINKS).map((l) => (
                <NavLink key={l.to} to={l.to} className={cls} onClick={() => setOpen(false)}>{l.label}</NavLink>
              ))}
              {!onAdmin && !isNativeApp && (
                <Link to={`/#${GET_APP_ID}`} className="rounded-lg px-3 py-2 text-sm font-semibold text-brand-300" onClick={(e) => { setOpen(false); getApp(e) }}>
                  ↓ Get the Android app
                </Link>
              )}
              {IS_ADMIN_APP ? null : customer ? (
                <div className="mt-2 flex items-center justify-between rounded-xl bg-white/5 px-3 py-2 text-sm">
                  <Link to="/profile" className="text-slate-200" onClick={() => setOpen(false)}>{who(customer)} · Profile</Link>
                  <Link to="/wallet" className="text-brand-300" onClick={() => setOpen(false)}>Wallet</Link>
                  <button className="text-brand-300" onClick={() => { logoutCustomer(); setOpen(false) }}>Log out</button>
                </div>
              ) : (
                <Link to="/login" className="btn-ghost mt-2" onClick={() => setOpen(false)}>Log in</Link>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}

function UserMenu({ customer }) {
  const [open, setOpen] = useState(false)
  const wallet = useWallet()
  const ref = useRef(null)
  const navigate = useNavigate()
  useEffect(() => {
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])
  return (
    <div ref={ref} className="relative ml-3">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 py-1 pl-1 pr-3 text-sm text-slate-200 hover:bg-white/10">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-brand-400 text-xs font-bold text-ink-950">{initials(customer)}</span>
        <span className="max-w-36 truncate">{who(customer)}</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
            className="absolute right-0 mt-2 w-60 rounded-2xl border border-white/10 bg-ink-900/95 p-2 shadow-2xl backdrop-blur-xl">
            <div className="px-3 py-2">
              <p className="text-sm font-medium text-white">{customer.full_name || 'New user'}</p>
              <p className="truncate text-xs text-slate-400">{customer.phone ? `+91 ${customer.phone}` : customer.email}</p>
            </div>
            <Link to="/wallet" onClick={() => setOpen(false)} className="flex items-center justify-between rounded-xl px-3 py-2 text-sm text-slate-200 hover:bg-white/5">
              Park Wallet <span className="font-mono text-xs text-brand-300">{wallet ? formatINR(wallet.balance) : ''}</span>
            </Link>
            <Link to="/profile" onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2 text-sm text-slate-200 hover:bg-white/5">Profile</Link>
            <Link to="/card" onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2 text-sm text-slate-200 hover:bg-white/5">My bookings</Link>
            <button onClick={async () => { await logoutCustomer(); setOpen(false); navigate('/') }}
              className="w-full rounded-xl px-3 py-2 text-left text-sm text-rose-300 hover:bg-white/5">Log out</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Signed-in admin: name chip; tap it for Sign out (on phones this replaces the per-page Sign out buttons). */
function AdminMenu({ name }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const navigate = useNavigate()
  useEffect(() => {
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('touchstart', close)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('touchstart', close) }
  }, [])
  return (
    <div ref={ref} className="relative md:ml-3">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 py-1 pl-1 pr-3 text-sm font-medium text-white hover:bg-white/10">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-brand-400 text-xs font-bold text-ink-950">{name[0].toUpperCase()}</span>
        <span className="max-w-32 truncate">{name}</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
            className="absolute right-0 mt-2 w-48 rounded-2xl border border-white/10 bg-ink-900/95 p-2 shadow-2xl backdrop-blur-xl">
            <p className="px-3 py-2 text-xs text-slate-400">Signed in as admin</p>
            <button onClick={async () => { setOpen(false); await adminLogout(); navigate('/admin/login', { replace: true }) }}
              className="w-full rounded-xl px-3 py-2 text-left text-sm text-rose-300 hover:bg-white/5">Sign out</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
