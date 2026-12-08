import { useEffect, useState } from 'react'
import { getCustomer, onAuthChange } from '../lib/api'

/** The logged-in customer (or null), kept in sync across tabs. */
export function useCustomer() {
  const [customer, setCustomer] = useState(getCustomer)
  useEffect(() => onAuthChange(() => setCustomer(getCustomer())), [])
  return customer
}
