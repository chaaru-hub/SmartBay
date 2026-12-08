import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Page, { Alert, PageHeader, Spinner } from '../components/Page'
import StatusBadge from '../components/StatusBadge'
import { useCustomer } from '../hooks/useCustomer'
import { changePassword, deleteAccount, listMyBookings, subscribe, updateCustomerProfile } from '../lib/api'
import { formatDateTime } from '../lib/format'
import { bayLabel } from '../lib/slots'

const initials = (name) => (name ? name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase() : '•')
const fromCustomer = (c) => ({ full_name: c?.full_name ?? '', phone: c?.phone ?? '', plate: c?.plate ?? '' })

export default function Profile() {
  const customer = useCustomer()
  const [form, setForm] = useState(() => fromCustomer(customer))
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})

  const [pw, setPw] = useState({ password: '', confirm: '' })
  const [pwBusy, setPwBusy] = useState(false)
  const [pwMsg, setPwMsg] = useState(null) // { kind, text }

  const [bookings, setBookings] = useState(null)
  useEffect(() => {
    const load = () => listMyBookings().then(setBookings).catch(() => setBookings([]))
    load()
    return subscribe(load)
  }, [])

  // the account finished loading after this page opened → fill the form once
  useEffect(() => {
    setForm((f) => (f.full_name || f.phone || f.plate ? f : fromCustomer(customer)))
  }, [customer])

  const dirty = JSON.stringify(form) !== JSON.stringify(fromCustomer(customer))
  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }))
    setSaved(false)
    setFieldErrors((fe) => ({ ...fe, [k]: undefined }))
  }

  async function save(e) {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      const c = await updateCustomerProfile(form)
      setForm(fromCustomer(c))
      setSaved(true)
    } catch (err) {
      setFieldErrors(err.fields ?? {})
      setError(err.fields ? '' : err.message)
    } finally {
      setSaving(false)
    }
  }

  async function savePassword(e) {
    e.preventDefault()
    setPwMsg(null)
    setPwBusy(true)
    try {
      await changePassword(pw.password, pw.confirm)
      setPw({ password: '', confirm: '' })
      setPwMsg({ kind: 'success', text: 'Password changed.' })
    } catch (err) {
      setPwMsg({ kind: 'error', text: err.message })
    } finally {
      setPwBusy(false)
    }
  }

  if (!customer) return null
  const active = bookings?.filter((b) => ['pending_payment', 'verification_pending', 'approved'].includes(b.status)).length ?? 0

  return (
    <Page className="max-w-5xl">
      <PageHeader eyebrow="Account" title="Your profile" subtitle="Keep your details up to date. We use them to fill in your bookings." />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        {/* ---------- left: identity card ---------- */}
        <aside className="glass h-fit p-6 text-center">
          <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-brand-400 font-display text-2xl font-bold text-ink-950 shadow-[0_0_40px_-8px] shadow-brand-400/60">
            {initials(customer.full_name)}
          </div>
          <p className="mt-4 font-display text-xl font-semibold text-white">{customer.full_name || 'New user'}</p>
          <p className="truncate text-sm text-slate-400">{customer.email}</p>
          {customer.created_at && (
            <p className="mt-1 text-xs text-slate-500">Member since {new Date(customer.created_at).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</p>
          )}
          <div className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 text-left">
            <Stat k="Bookings" v={bookings ? bookings.length : '…'} />
            <Stat k="Active" v={bookings ? active : '…'} />
          </div>
          <Link to="/book" className="btn-primary mt-5 w-full">Book a slot</Link>
        </aside>

        <div className="space-y-6">
          {/* ---------- personal details ---------- */}
          <form onSubmit={save} noValidate className="glass p-6">
            <h2 className="font-display text-lg font-semibold text-white">Personal details</h2>
            <p className="mt-1 text-sm text-slate-400">Your mobile and vehicle number are filled in for you when you book.</p>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Full name" error={fieldErrors.full_name} className="sm:col-span-2">
                <input className={`input ${fieldErrors.full_name ? 'input-error' : ''}`} autoComplete="name" maxLength={60}
                  value={form.full_name} onChange={set('full_name')} />
              </Field>
              <Field label="Email address" hint="Your login email can't be changed here.">
                <input className="input cursor-not-allowed opacity-60" value={customer.email ?? ''} readOnly tabIndex={-1} />
              </Field>
              <Field label="Mobile number" error={fieldErrors.phone}>
                <div className="flex">
                  <span className="grid place-items-center rounded-l-2xl border border-r-0 border-white/10 bg-white/5 px-3 text-sm text-slate-400">+91</span>
                  <input className={`input rounded-l-none ${fieldErrors.phone ? 'input-error' : ''}`} inputMode="numeric" autoComplete="tel-national"
                    value={form.phone} onChange={(e) => set('phone')({ target: { value: e.target.value.replace(/\D/g, '').slice(0, 10) } })} placeholder="9876543210" />
                </div>
              </Field>
              <Field label="Vehicle number" error={fieldErrors.plate} className="sm:col-span-2">
                <input className={`input font-mono uppercase ${fieldErrors.plate ? 'input-error' : ''}`} maxLength={14}
                  value={form.plate} onChange={set('plate')} placeholder="TN09AB1234" />
              </Field>
            </div>

            {error && <div className="mt-4"><Alert>{error}</Alert></div>}
            {saved && !dirty && <div className="mt-4"><Alert kind="success">Profile saved.</Alert></div>}

            <div className="mt-5 flex justify-end gap-3">
              {dirty && <button type="button" className="btn-ghost" onClick={() => { setForm(fromCustomer(customer)); setFieldErrors({}); setError('') }}>Cancel</button>}
              <button className="btn-primary" disabled={saving || !dirty}>{saving ? <><Spinner /> Saving…</> : 'Save changes'}</button>
            </div>
          </form>

          {/* ---------- password ---------- */}
          <form onSubmit={savePassword} noValidate className="glass p-6">
            <h2 className="font-display text-lg font-semibold text-white">Change password</h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="New password">
                <input className="input" type="password" autoComplete="new-password" value={pw.password}
                  onChange={(e) => setPw((p) => ({ ...p, password: e.target.value }))} placeholder="At least 6 characters" />
              </Field>
              <Field label="Confirm new password">
                <input className="input" type="password" autoComplete="new-password" value={pw.confirm}
                  onChange={(e) => setPw((p) => ({ ...p, confirm: e.target.value }))} />
              </Field>
            </div>
            {pwMsg && <div className="mt-4"><Alert kind={pwMsg.kind}>{pwMsg.text}</Alert></div>}
            <div className="mt-5 flex justify-end">
              <button className="btn-ghost" disabled={pwBusy || !pw.password || !pw.confirm}>{pwBusy ? <Spinner /> : 'Update password'}</button>
            </div>
          </form>

          {/* ---------- recent bookings ---------- */}
          <section className="glass p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-white">Recent bookings</h2>
              <Link to="/card" className="text-sm font-medium text-brand-300 hover:text-brand-200">Entry cards →</Link>
            </div>
            {!bookings ? (
              <p className="mt-4 text-sm text-slate-500"><Spinner /> Loading…</p>
            ) : bookings.length === 0 ? (
              <p className="mt-4 text-sm text-slate-400">No bookings yet. <Link to="/book" className="text-brand-300">Book your first bay →</Link></p>
            ) : (
              <ul className="mt-4 divide-y divide-white/5">
                {bookings.slice(0, 5).map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <span>
                      <span className="font-mono text-sm text-white">{bayLabel(b)} · {b.id}</span>
                      <span className="block text-xs text-slate-400">{formatDateTime(b.entry_time)} · {b.plate}</span>
                    </span>
                    <span className="flex items-center gap-3">
                      <StatusBadge status={b.status} />
                      {b.status === 'pending_payment' && <Link to={`/pay/${b.id}`} className="text-sm text-brand-300">Pay →</Link>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <DeleteAccount />
        </div>
      </div>
    </Page>
  )
}

function Field({ label, hint, error, className = '', children }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {error ? <span className="field-error">{error}</span> : hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  )
}

function Stat({ k, v }) {
  return (
    <div className="bg-ink-950/90 px-4 py-3">
      <p className="text-xs text-slate-400">{k}</p>
      <p className="font-display text-2xl font-semibold text-brand-300">{v}</p>
    </div>
  )
}

function DeleteAccount() {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ok = text.trim().toUpperCase() === 'DELETE'

  async function remove(e) {
    e.preventDefault()
    if (!ok) return
    setError('')
    setBusy(true)
    sessionStorage.setItem('parkflow_account_deleted', '1') // tells RequireCustomer to send us home
    try {
      await deleteAccount()
      navigate('/', { replace: true })
    } catch (err) {
      sessionStorage.removeItem('parkflow_account_deleted')
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <section className="rounded-3xl border border-rose-400/25 bg-rose-500/[0.04] p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-rose-200">Delete account</h2>
          <p className="mt-1 max-w-md text-sm text-slate-400">
            Permanently remove your account, profile and Park Wallet. Any wallet balance is lost. This can't be undone.
          </p>
        </div>
        {!open && (
          <button type="button" className="btn-danger" onClick={() => setOpen(true)}>Delete my account</button>
        )}
      </div>

      {open && (
        <form onSubmit={remove} className="mt-5 border-t border-rose-400/15 pt-5">
          <label className="block">
            <span className="label">Type DELETE to confirm</span>
            <input className="input font-mono uppercase sm:max-w-xs" value={text} autoFocus autoComplete="off"
              onChange={(e) => { setText(e.target.value); setError('') }} placeholder="DELETE" />
          </label>
          {error && <div className="mt-4"><Alert>{error}</Alert></div>}
          <div className="mt-5 flex flex-wrap justify-end gap-3">
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => { setOpen(false); setText(''); setError('') }}>Cancel</button>
            <button className="btn rounded-full bg-rose-500 text-white hover:bg-rose-400" disabled={!ok || busy}>
              {busy ? <><Spinner /> Deleting…</> : 'Permanently delete'}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
