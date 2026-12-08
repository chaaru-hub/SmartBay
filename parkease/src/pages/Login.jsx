import { useEffect, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import Page, { Alert, Spinner } from '../components/Page'
import { LogoMark } from '../components/Logo'
import GoogleButton from '../components/GoogleButton'
import { useCustomer } from '../hooks/useCustomer'
import { finishGoogleSignIn, signIn, signUp, updateCustomerProfile } from '../lib/api'

const pendingGoogle = () => {
  try { return JSON.parse(sessionStorage.getItem('parkflow_google_pending')) } catch { return null }
}

const ease = [0.22, 1, 0.36, 1]
const slide = {
  initial: { opacity: 0, x: 24 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -24 },
  transition: { duration: 0.3, ease },
}

export default function Login() {
  const loc = useLocation()
  const navigate = useNavigate()
  const customer = useCustomer()
  // where to go afterwards; survives the round trip to Google
  const [next] = useState(() => loc.state?.from || pendingGoogle()?.next || '/book')

  const [mode, setMode] = useState('login') // 'login' | 'signup'
  const [form, setForm] = useState({ full_name: '', email: '', password: '' })
  const [showPw, setShowPw] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [googleBusy, setGoogleBusy] = useState(() => !!pendingGoogle())

  // back from Google → finish signing in
  useEffect(() => {
    let live = true
    finishGoogleSignIn()
      .catch((err) => live && setError(err.message))
      .finally(() => live && setGoogleBusy(false))
    return () => { live = false }
  }, [])

  if (googleBusy) {
    return (
      <Page className="grid min-h-[50vh] place-items-center">
        <p className="flex items-center gap-3 text-slate-300"><Spinner className="h-5 w-5 text-brand-400" /> Signing you in with Google…</p>
      </Page>
    )
  }

  // logged in → go on (or ask for a name if the account has none yet)
  if (customer?.full_name) return <Navigate to={next} replace />
  const needsName = customer && !customer.full_name

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const switchMode = (m) => { setMode(m); setError('') }

  async function submit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (needsName) await updateCustomerProfile({ full_name: form.full_name })
      else if (mode === 'signup') await signUp(form)
      else await signIn(form)
      navigate(next, { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const signup = mode === 'signup'
  const canSubmit = needsName
    ? form.full_name.trim().length >= 2
    : form.email.trim() && form.password.length >= 6 && (!signup || form.full_name.trim().length >= 2)

  return (
    <Page className="max-w-6xl !py-6 sm:!py-10">
      <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14">
        {/* ---------- left: pitch ---------- */}
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease }} className="hidden lg:block">
          <LogoMark className="h-16 w-16" glow />
          <h1 className="mt-6 font-display text-5xl font-semibold leading-[1.05] tracking-tight text-white">
            Log in to book<br /><span className="text-brand-400">your bay.</span>
          </h1>
          <p className="mt-4 max-w-md text-lg text-slate-400">
            Your bookings and entry cards stay linked to your account.
          </p>
          <ul className="mt-8 space-y-4 text-slate-300">
            {[
              ['Quick sign up', 'Just your name, email and a password.'],
              ['Your bookings, together', 'See every booking and entry card in one place.'],
              ['Faster next time', 'Your name is filled in for you.'],
            ].map(([t, d]) => (
              <li key={t} className="flex gap-3">
                <span className="mt-1 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-400/15 text-xs text-brand-300">✓</span>
                <span><span className="font-medium text-white">{t}</span><span className="block text-sm text-slate-400">{d}</span></span>
              </li>
            ))}
          </ul>
        </motion.div>

        {/* ---------- right: card ---------- */}
        <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease, delay: 0.1 }}
          className="glass mx-auto w-full max-w-md overflow-hidden p-6 sm:p-8">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <LogoMark className="h-10 w-10" />
            <span className="font-display text-xl font-semibold text-white">ParkFlow</span>
          </div>

          {needsName ? (
            <form onSubmit={submit} noValidate>
              <h2 className="font-display text-2xl font-semibold text-white">Welcome to ParkFlow 👋</h2>
              <p className="mt-1 text-sm text-slate-400">What should we call you? This name goes on your entry cards.</p>
              <Field label="Full name">
                <input className="input" autoComplete="name" autoFocus maxLength={60} value={form.full_name} onChange={set('full_name')} placeholder="Priya Kumar" />
              </Field>
              {error && <div className="mt-4"><Alert>{error}</Alert></div>}
              <button className="btn-primary mt-6 w-full py-3 text-base" disabled={busy || !canSubmit}>
                {busy ? <Spinner /> : 'Continue to booking →'}
              </button>
            </form>
          ) : (
            <>
              <h2 className="font-display text-2xl font-semibold text-white">{signup ? 'Create your account' : 'Welcome back'}</h2>
              <p className="mt-1 text-sm text-slate-400">{signup ? 'It takes less than a minute.' : 'Log in with your email and password.'}</p>

              <div className="relative mt-6 grid grid-cols-2 rounded-full border border-white/10 bg-black/30 p-1" role="tablist">
                {[['login', 'Log in'], ['signup', 'Create account']].map(([m, label]) => (
                  <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => switchMode(m)}
                    className={`relative z-10 rounded-full py-2 text-sm font-medium transition ${mode === m ? 'text-ink-950' : 'text-slate-300 hover:text-white'}`}>
                    {mode === m && <motion.span layoutId="login-mode" className="absolute inset-0 -z-10 rounded-full bg-brand-400" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
                    {label}
                  </button>
                ))}
              </div>

              <AnimatePresence mode="wait">
                <motion.form key={mode} {...slide} onSubmit={submit} noValidate>
                  {signup && (
                    <Field label="Full name">
                      <input className="input" autoComplete="name" autoFocus maxLength={60} value={form.full_name} onChange={set('full_name')} placeholder="Priya Kumar" />
                    </Field>
                  )}
                  <Field label="Email address">
                    <input className="input" type="email" autoComplete="email" autoFocus={!signup} value={form.email} onChange={set('email')} placeholder="you@example.com" />
                  </Field>
                  <Field label="Password">
                    <div className="relative">
                      <input className="input pr-16" type={showPw ? 'text' : 'password'} autoComplete={signup ? 'new-password' : 'current-password'}
                        value={form.password} onChange={set('password')} placeholder={signup ? 'At least 6 characters' : '••••••••'} />
                      <button type="button" onClick={() => setShowPw((s) => !s)}
                        className="absolute inset-y-0 right-3 my-auto h-fit rounded-md px-2 py-1 text-xs font-medium text-slate-400 hover:text-white">
                        {showPw ? 'Hide' : 'Show'}
                      </button>
                    </div>
                  </Field>

                  {error && <div className="mt-4"><Alert>{error}</Alert></div>}

                  <button className="btn-primary mt-6 w-full py-3 text-base" disabled={busy || !canSubmit}>
                    {busy ? <><Spinner /> {signup ? 'Creating account…' : 'Logging in…'}</> : signup ? 'Create account' : 'Log in'}
                  </button>

                  <p className="mt-4 text-center text-sm text-slate-400">
                    {signup ? 'Already have an account? ' : 'New to ParkFlow? '}
                    <button type="button" className="font-medium text-brand-300 hover:text-brand-200" onClick={() => switchMode(signup ? 'login' : 'signup')}>
                      {signup ? 'Log in' : 'Create an account'}
                    </button>
                  </p>
                </motion.form>
              </AnimatePresence>

              <div className="my-5 flex items-center gap-3 text-xs text-slate-500"><span className="h-px flex-1 bg-white/10" />or<span className="h-px flex-1 bg-white/10" /></div>
              <GoogleButton className="w-full" next={next} onError={setError} />
              <p className="mt-5 text-center text-xs text-slate-500">By continuing you agree to ParkFlow&apos;s booking and overstay terms.</p>
            </>
          )}
        </motion.div>
      </div>
    </Page>
  )
}

function Field({ label, children }) {
  return (
    <label className="mt-4 block">
      <span className="label">{label}</span>
      {children}
    </label>
  )
}
