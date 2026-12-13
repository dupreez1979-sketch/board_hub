// Simulated step-up check. Loading an expression of interest, and sending to or
// recording from the Board, need a two-step code entered in the last 15 minutes
// (auth plan section 9). Any six digits are accepted in the prototype.
import { useEffect, useState } from 'react'
import { Modal } from '../ui'

let lastCodeAt = 0
let ask: (() => Promise<boolean>) | null = null

/** Prototype only: after switching person in the demo bar, treat the code as just entered (15 minutes). */
export const skipStepUpAfterSwitch = () => { lastCodeAt = Date.now() }

/** Resolve true if a code was entered in the last 15 minutes, otherwise ask for one. */
export const stepUp = (): Promise<boolean> =>
  Date.now() - lastCodeAt < 15 * 60000 ? Promise.resolve(true) : ask?.() ?? Promise.resolve(true)

export function StepUpHost() {
  const [pending, setPending] = useState<((ok: boolean) => void) | null>(null)
  const [code, setCode] = useState('')
  useEffect(() => { ask = () => new Promise(done => { setCode(''); setPending(() => done) }); return () => { ask = null } }, [])
  if (!pending) return null
  const close = (ok: boolean) => { if (ok) lastCodeAt = Date.now(); pending(ok); setPending(null) }
  return (
    <Modal title="Enter your two-step code" onClose={() => close(false)}
      footer={<><button className="btn ghost small" onClick={() => close(false)}>Cancel</button><button className="btn small" disabled={!/^\d{6}$/.test(code)} onClick={() => close(true)}>Confirm</button></>}>
      <p className="small">Your last code was more than 15 minutes ago. Enter the six-digit code from your authenticator app. In this prototype any six digits work.</p>
      <input type="text" inputMode="numeric" autoFocus maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} aria-label="Two-step code"
        onKeyDown={e => e.key === 'Enter' && /^\d{6}$/.test(code) && close(true)} style={{ fontSize: 22, letterSpacing: 8, textAlign: 'center' }} />
    </Modal>
  )
}
