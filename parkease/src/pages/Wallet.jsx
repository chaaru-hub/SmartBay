import { useState } from 'react'
import { motion } from 'framer-motion'
import Page, { Alert, PageHeader, Spinner } from '../components/Page'
import { BayTypeIcon } from '../components/BayIcons'
import { requestTopup } from '../lib/api'
import { useWallet } from '../hooks/useWallet'
import { useSettings } from '../hooks/useSettings'
import { formatDateTime, formatINR } from '../lib/format'

const PRESETS = [100, 200, 500, 1000]
const TXN = {
  topup: { label: 'Added money', icon: '＋' },
  booking: { label: 'Parking payment', icon: 'P' },
  checkout: { label: 'Charging / overstay', icon: '⚡' },
  refund: { label: 'Refund', icon: '↺' },
}

export default function Wallet() {
  const wallet = useWallet()
  const settings = useSettings()
  const pending = wallet?.txns.filter((t) => t.status === 'pending') ?? []

  return (
    <Page className="max-w-5xl">
      <PageHeader eyebrow="Park Wallet" title="Your wallet" subtitle="Add money once, then pay for parking in one tap. EV charging is taken from your wallet when you leave." />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="space-y-6">
          {/* ---------- balance ---------- */}
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
            className="relative overflow-hidden rounded-3xl border border-brand-400/30 bg-gradient-to-br from-brand-500/25 via-ink-900 to-black p-6">
            <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-brand-400/20 blur-3xl" />
            <p className="text-sm text-brand-200">Available balance</p>
            <p className="mt-1 font-display text-5xl font-semibold text-white">{wallet ? formatINR(wallet.balance) : '…'}</p>
            {pending.length > 0 && (
              <p className="mt-3 text-sm text-amber-200">
                {formatINR(pending.reduce((s, t) => s + t.amount, 0))} waiting for verification
              </p>
            )}
          </motion.div>

          {/* ---------- how charging works ---------- */}
          <div className="glass p-5 text-sm">
            <p className="flex items-center gap-2 font-medium text-white"><BayTypeIcon type="ev" /> EV charging is billed per unit</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-white/5 px-3 py-2"><p className="text-xs text-slate-400">AC charging</p><p className="font-display text-xl font-semibold text-brand-300">{settings ? formatINR(settings.ac_rate_per_unit) : '…'}<span className="text-sm text-slate-400"> /unit</span></p></div>
              <div className="rounded-xl bg-white/5 px-3 py-2"><p className="text-xs text-slate-400">DC fast charging</p><p className="font-display text-xl font-semibold text-brand-300">{settings ? formatINR(settings.dc_rate_per_unit) : '…'}<span className="text-sm text-slate-400"> /unit</span></p></div>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-400">
              1 unit = 1 kWh. When you leave, the attendant records the units your car used and the cost (plus any overstay) is taken from this wallet.
              If the wallet is short, the rest is collected at the exit.
            </p>
          </div>
        </div>

        <div className="space-y-6">
          <AddMoney qr={settings?.qr_image_url} />

          {/* ---------- history ---------- */}
          <section className="glass p-5">
            <h2 className="font-display text-lg font-semibold text-white">Transactions</h2>
            {!wallet ? (
              <p className="mt-4 text-sm text-slate-500"><Spinner /> Loading…</p>
            ) : wallet.txns.length === 0 ? (
              <p className="mt-4 text-sm text-slate-400">No transactions yet. Add money to get started.</p>
            ) : (
              <ul className="mt-3 divide-y divide-white/5">
                {wallet.txns.map((t) => {
                  const credit = t.amount > 0
                  return (
                    <li key={t.id} className="flex items-center gap-3 py-3">
                      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold ${credit ? 'bg-emerald-400/15 text-emerald-300' : 'bg-white/10 text-slate-300'}`}>{TXN[t.type]?.icon}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-white">{TXN[t.type]?.label}{t.booking_code ? ` · ${t.booking_code}` : ''}</span>
                        <span className="block truncate text-xs text-slate-400">
                          {formatDateTime(t.created_at)}{t.note && t.type !== 'topup' ? ` · ${t.note}` : ''}{t.payment_ref && t.type === 'topup' ? ` · UTR ${t.payment_ref}` : ''}
                        </span>
                        {t.status === 'rejected' && <span className="block text-xs text-rose-300">Rejected: {t.note}</span>}
                      </span>
                      <span className="text-right">
                        <span className={`block font-mono text-sm font-semibold ${t.status === 'rejected' ? 'text-slate-500 line-through' : credit ? 'text-emerald-300' : 'text-slate-200'}`}>
                          {credit ? '+' : '−'}{formatINR(Math.abs(t.amount))}
                        </span>
                        {t.status === 'pending'
                          ? <span className="text-[11px] text-amber-200">Verifying…</span>
                          : t.balance_after != null && <span className="text-[11px] text-slate-500">Bal {formatINR(t.balance_after)}</span>}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </Page>
  )
}

function AddMoney({ qr }) {
  const [amount, setAmount] = useState(500)
  const [ref, setRef] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setMsg(null)
    setBusy(true)
    try {
      await requestTopup(amount, ref)
      setRef('')
      setMsg({ kind: 'success', text: `Request sent. ${formatINR(amount)} will be added as soon as the admin verifies your payment.` })
    } catch (err) {
      setMsg({ kind: 'error', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="glass p-5">
      <h2 className="font-display text-lg font-semibold text-white">Add money</h2>
      <div className="mt-4 grid gap-5 sm:grid-cols-[minmax(0,1fr)_170px]">
        <div className="space-y-4">
          <div>
            <span className="label">Amount</span>
            <div className="grid grid-cols-4 gap-2">
              {PRESETS.map((p) => (
                <button key={p} type="button" onClick={() => setAmount(p)}
                  className={`rounded-xl border py-2 text-sm font-medium transition ${amount === p ? 'border-brand-400 bg-brand-400/15 text-white' : 'border-white/10 text-slate-300 hover:border-white/25'}`}>
                  ₹{p}
                </button>
              ))}
            </div>
            <div className="mt-2 flex">
              <span className="grid place-items-center rounded-l-2xl border border-r-0 border-white/10 bg-white/5 px-3 text-sm text-slate-400">₹</span>
              <input className="input rounded-l-none" inputMode="numeric" value={amount}
                onChange={(e) => setAmount(Number(e.target.value.replace(/\D/g, '').slice(0, 5)) || '')} aria-label="Custom amount" />
            </div>
            <p className="mt-1 text-xs text-slate-500">₹50 – ₹20,000</p>
          </div>
          <label className="block">
            <span className="label">UPI transaction reference (UTR)</span>
            <input className="input font-mono uppercase tracking-wider" value={ref} placeholder="e.g. 412345678901"
              onChange={(e) => setRef(e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 30))} />
          </label>
        </div>
        <div className="text-center">
          <div className="mx-auto grid aspect-square w-full max-w-[170px] place-items-center overflow-hidden rounded-2xl bg-white p-2">
            {qr ? <img src={qr} alt="Payment QR code" className="h-full w-full object-contain" />
              : <span className="px-3 text-xs text-slate-500">QR not uploaded yet. Ask the parking admin.</span>}
          </div>
          <p className="mt-2 text-xs text-slate-400">Scan & pay <b className="text-brand-300">{amount ? formatINR(amount) : '₹—'}</b>, then enter the UTR.</p>
        </div>
      </div>
      {msg && <div className="mt-4"><Alert kind={msg.kind}>{msg.text}</Alert></div>}
      <button className="btn-primary mt-4 w-full py-3" disabled={busy || !amount || ref.length < 6}>
        {busy ? <><Spinner /> Sending…</> : `I have paid ${amount ? formatINR(amount) : ''} — add to wallet`}
      </button>
    </form>
  )
}
