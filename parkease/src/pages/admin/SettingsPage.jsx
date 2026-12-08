import { useEffect, useState } from 'react'
import { Alert, Spinner } from '../../components/Page'
import { HOLD_MINUTES, updateSettings, uploadQrImage } from '../../lib/api'
import { LEVEL_NAMES } from '../../lib/slots'
import { AdminHeader, btn, Card } from './AdminUI'

const KEYS = ['hourly_rate', 'ac_rate_per_unit', 'dc_rate_per_unit', 'extra_rate_per_hour', 'grace_minutes', 'exit_delay_minutes',
  'levels', 'slots_per_level', 'accessible_per_level', 'ev_per_level']

/** Rates, rules, layout and the UPI QR. Save applies to new bookings; existing bookings keep their rates. */
export default function SettingsPage({ settings }) {
  const [form, setForm] = useState(null)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  useEffect(() => { if (settings && !form) setForm(settings) }, [settings, form])
  if (!form) return <div className="grid h-64 place-items-center"><Spinner className="h-7 w-7 text-brand-400" /></div>

  const dirty = KEYS.some((k) => String(form[k]) !== String(settings[k]))
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }))

  async function save() {
    setBusy(true); setMsg(null)
    try {
      setForm(await updateSettings(form))
      setMsg({ kind: 'success', text: 'Saved. New rates apply to new bookings; existing bookings keep the rates they were booked with.' })
    } catch (e) { setMsg({ kind: 'error', text: e.message }) } finally { setBusy(false) }
  }
  async function onFile(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true); setMsg(null)
    try {
      const s = await uploadQrImage(file)
      setForm((f) => ({ ...f, qr_image_url: s.qr_image_url }))
      setMsg({ kind: 'success', text: 'Payment QR updated. Customers see it on the payment page.' })
    } catch (err) { setMsg({ kind: 'error', text: err.message }) } finally { setUploading(false); e.target.value = '' }
  }

  const n = (k) => Number(form[k]) || 0
  const standard = n('slots_per_level') - n('accessible_per_level') - n('ev_per_level')

  return (
    <>
      <AdminHeader title="Settings" subtitle="Rates, booking rules, car park layout and payments.">
        <button className={btn.ghost} disabled={!dirty || busy} onClick={() => { setForm(settings); setMsg(null) }}>Discard</button>
        <button className={btn.primary} disabled={!dirty || busy} onClick={save}>{busy ? <Spinner /> : <><span className="lg:hidden">Save</span><span className="max-lg:hidden">Save changes</span></>}</button>
      </AdminHeader>

      {msg && <div className="mb-6"><Alert kind={msg.kind}>{msg.text}</Alert></div>}

      <div className="grid gap-7 xl:grid-cols-2">
        <Section title="Pricing" sub="Rates guests see when booking.">
          <Num label="Parking" value={form.hourly_rate} onChange={set('hourly_rate')} rupee unit="per hr" min={1} />
          <Num label="EV charging, AC" value={form.ac_rate_per_unit} onChange={set('ac_rate_per_unit')} rupee unit="per unit" />
          <Num label="EV charging, DC" value={form.dc_rate_per_unit} onChange={set('dc_rate_per_unit')} rupee unit="per unit" />
          <Num label="Overstay" value={form.extra_rate_per_hour} onChange={set('extra_rate_per_hour')} rupee unit="per hr" />
        </Section>

        <Section title="Booking rules" sub="How long holds and stays last.">
          <Fixed label="Hold time while paying" value={HOLD_MINUTES} unit="minutes" />
          <Fixed label="Longest stay" value={24} unit="hours" />
          <Num label="Overstay grace" value={form.grace_minutes} onChange={set('grace_minutes')} unit="minutes" />
          <Num label="Exit QR delay" hint="After the car is scanned in" value={form.exit_delay_minutes} onChange={set('exit_delay_minutes')} unit="minutes" />
        </Section>

        <Section title="Car park layout" sub="Levels and how bays are split on each level.">
          <Num label="Levels" hint={`A to ${LEVEL_NAMES[Math.max(0, Math.min(n('levels'), 8) - 1)]}`} value={form.levels} onChange={set('levels')} unit="levels" min={1} />
          <Num label="Bays per level" value={form.slots_per_level} onChange={set('slots_per_level')} unit="bays" min={4} />
          <Num label="Accessible bays" hint="First bays on each level, by the lift" value={form.accessible_per_level} onChange={set('accessible_per_level')} unit="per level" />
          <Num label="EV charging bays" hint="Last bays on each level" value={form.ev_per_level} onChange={set('ev_per_level')} unit="per level" />
          <p className="pt-4 text-[14px] text-slate-400">
            {n('levels') * n('slots_per_level')} bays in total · per level {n('accessible_per_level')} accessible, {standard >= 0 ? `${standard} standard` : 'too many special bays'}, {n('ev_per_level')} EV.
          </p>
        </Section>

        <Section title="Payment" sub="Where guests send their UPI payment.">
          <div className="flex flex-wrap items-center gap-6 py-4">
            <div className="grid h-36 w-36 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white p-2">
              {form.qr_image_url ? <img src={form.qr_image_url} alt="Current payment QR" className="h-full w-full object-contain" />
                : <span className="text-center text-sm text-slate-500">No QR yet</span>}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[16px] font-medium text-white">UPI QR code</p>
              <p className="mt-1 text-[14px] text-slate-400">Shown on the payment page. Guests pay to it and enter their UPI reference; you approve it under Payments.</p>
              <label className={btn.ghost + ' mt-4 cursor-pointer !py-2.5'}>
                {uploading ? <Spinner /> : form.qr_image_url ? 'Replace QR image' : 'Upload QR image'}
                <input type="file" accept="image/*" className="sr-only" onChange={onFile} disabled={uploading} />
              </label>
            </div>
          </div>
          <Fixed label="Park Wallet payments" value="Approved instantly" />
        </Section>
      </div>
    </>
  )
}

function Section({ title, sub, children }) {
  return (
    <Card className="min-w-0 p-4 sm:p-8">
      <h2 className="font-display text-xl font-bold text-white sm:text-2xl">{title}</h2>
      <p className="mt-1 text-[13px] text-slate-400 sm:text-[15px]">{sub}</p>
      <div className="mt-5 divide-y divide-white/[0.07] border-t border-white/[0.07]">{children}</div>
    </Card>
  )
}

function Num({ label, hint, value, onChange, rupee, unit, min = 0 }) {
  return (
    <label className="flex items-center justify-between gap-3 py-3 sm:gap-4 sm:py-4">
      <span className="min-w-0">
        <span className="block text-[14px] text-white sm:text-[17px]">{label}</span>
        {hint && <span className="block text-[12px] text-slate-400 sm:text-[14px]">{hint}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-2 sm:gap-3">
        <span className="flex w-[5.5rem] items-center rounded-xl border border-white/10 bg-black/40 px-3 py-2 focus-within:border-brand-400/60 sm:w-[7.5rem] sm:rounded-2xl sm:px-4 sm:py-3">
          {rupee && <span className="font-semibold text-white sm:text-lg">₹</span>}
          <input type="number" min={min} step="1" value={value} onChange={(e) => onChange(e.target.value)}
            className="w-full min-w-0 bg-transparent text-right font-semibold text-white outline-none [appearance:textfield] sm:text-lg [&::-webkit-inner-spin-button]:appearance-none" />
        </span>
        <span className="w-[3.5rem] text-[12px] text-slate-400 sm:w-[4.5rem] sm:text-[14px]">{unit}</span>
      </span>
    </label>
  )
}

function Fixed({ label, value, unit }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3 sm:gap-4 sm:py-4">
      <span className="text-[14px] text-white sm:text-[17px]">{label}</span>
      <span className="flex shrink-0 items-center gap-2 sm:gap-3">
        <span className={`rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2 text-right font-semibold text-slate-300 sm:rounded-2xl sm:px-4 sm:py-3 sm:text-lg ${unit ? 'w-[5.5rem] sm:w-[7.5rem]' : ''}`}>{value}</span>
        {unit && <span className="w-[3.5rem] text-[12px] text-slate-400 sm:w-[4.5rem] sm:text-[14px]">{unit}</span>}
      </span>
    </div>
  )
}
