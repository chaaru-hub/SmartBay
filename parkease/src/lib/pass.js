/**
 * What the QR codes on the entry card contain.
 *   entry pass: PARKFLOW|<booking id>|<entry code>|<bay>
 *   exit pass:  PARKFLOW-EXIT|<booking id>|<exit code>|<bay>   (appears once the car has been scanned in)
 * Typed by hand: "<booking id> <code>" — treated as an entry pass, or "EXIT <booking id> <code>".
 */
export const entryPassText = (b, bay) => `PARKFLOW|${b.id}|${b.entry_code}|${bay}`
export const exitPassText = (b, bay) => `PARKFLOW-EXIT|${b.id}|${b.exit_code}|${bay}`

export function parsePass(text) {
  const t = (text || '').trim().toUpperCase()
  let kind = 'entry'
  let parts
  if (t.startsWith('PARKFLOW-EXIT|')) { kind = 'exit'; parts = t.split('|').slice(1) }
  else if (t.startsWith('PARKFLOW|')) parts = t.split('|').slice(1)
  else {
    parts = t.split(/[\s|,]+/)
    if (parts[0] === 'EXIT') { kind = 'exit'; parts = parts.slice(1) }
  }
  const [id, code] = parts
  if (!id || !code || code === 'EXPIRED') throw new Error('Not a valid ParkFlow pass. Check the code.')
  return { kind, id, code }
}
