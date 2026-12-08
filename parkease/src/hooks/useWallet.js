import { useCallback, useEffect, useState } from 'react'
import { getWallet, subscribe } from '../lib/api'
import { useCustomer } from './useCustomer'

/** Live Park Wallet of the logged-in customer: { balance, txns } or null while loading. */
export function useWallet() {
  const customer = useCustomer()
  const [wallet, setWallet] = useState(null)
  const load = useCallback(() => getWallet().then(setWallet).catch(() => setWallet({ balance: 0, txns: [] })), [])
  useEffect(() => {
    if (!customer) return setWallet(null)
    load()
    return subscribe(load)
  }, [customer?.id, load]) // eslint-disable-line react-hooks/exhaustive-deps
  return wallet
}
