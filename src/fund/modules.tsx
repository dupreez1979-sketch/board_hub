// Module plumbing shared by the board shell and the Fund shell: the "Viewing as"
// demo bar, the Board / Fund switcher and the RequireModule route guard.
import type { ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { mutate, resetDemo, toast, useStore } from '../store'
import { confirmDialog } from '../ui'
import { ACCESS_LABEL, fullName } from '../lib'
import type { Person } from '../types'
import type { Module } from './types'
import { ROLE_LABEL, fundRolesOf, hasModule, useFund, useMeId } from './store'

/** Hook: does the current user hold a module? */
export function useHasModule() {
  const f = useFund()
  const board = useStore(s => s.people)
  const id = useMeId()
  return (m: Module, who: string = id) => hasModule(who, m, f, board)
}

/** Where a person lands: the board dashboard if they hold the board module, otherwise the Fund home. */
export const homeFor = (has: (m: Module) => boolean, prefer?: Module) =>
  prefer && has(prefer) ? (prefer === 'fund' ? '/fund' : '/') : has('board') ? '/' : '/fund'

/**
 * Route guard. A person without the module is sent to the module they do hold,
 * with no hint that the page exists (plan section 7.3, item 12).
 */
export function RequireModule({ module, children }: { module: Module; children: ReactNode }) {
  const has = useHasModule()
  if (has(module)) return <>{children}</>
  const other: Module = module === 'board' ? 'fund' : 'board'
  if (has(other)) return <Navigate to={other === 'fund' ? '/fund' : '/'} replace />
  return <div className="empty" style={{ padding: 80 }}><h3>No access</h3><div>Your account has no module access. Contact the company secretary.</div></div>
}

/** Governance / Fund switcher, shown only to people who hold both modules. */
export function ModuleSwitcher() {
  const has = useHasModule()
  const inFund = useLocation().pathname.startsWith('/fund')
  if (!has('board') || !has('fund')) return null
  return (
    <nav className="modswitch" aria-label="Switch module">
      <Link to="/" className={inFund ? '' : 'on'} aria-current={inFund ? undefined : 'true'}>Governance</Link>
      <Link to="/fund" className={inFund ? 'on' : ''} aria-current={inFund ? 'true' : undefined}>Fund</Link>
    </nav>
  )
}

function labelFor(p: Person | { id: string; firstName: string; lastName: string }, board?: Person) {
  const roles = fundRolesOf(p.id).map(r => ROLE_LABEL[r])
  if (!board) return `${fullName(p as Person)} (${roles.join(', ') || 'Fund'})`
  const boardLabel = `${ACCESS_LABEL[board.access]}${board.boardMember && board.access !== 'director' && board.access !== 'chair' ? ', board member' : ''}`
  return `${fullName(board)} (${boardLabel}${roles.length ? `; Fund: ${roles.join(', ')}` : ''})`
}

/** The prototype's yellow bar: "Viewing as" picker and "Reset sample data". Used by both shells. */
export function DemoBar() {
  const id = useMeId()
  const boardPeople = useStore(s => s.people).filter(p => !p.removed)
  const fundPeople = useFund(s => s.people)
  useFund(s => s.roles)
  const has = useHasModule()
  const nav = useNavigate()
  const loc = useLocation()
  const inFund = loc.pathname.startsWith('/fund')
  const pick = (next: string) => {
    mutate(st => { st.userId = next })
    nav(homeFor(m => has(m, next), inFund ? 'fund' : 'board'))
  }
  return (
    <div className="demo-bar">
      <span>Prototype with sample data.</span>
      <span className="row" style={{ gap: 6 }}>Viewing as
        <select value={id} onChange={e => pick(e.target.value)} style={{ width: 'auto', maxWidth: 460, padding: '2px 6px', fontSize: 12, fontWeight: 600 }} aria-label="View as another person">
          <optgroup label="Governance (some also use the Fund)">
            {boardPeople.map(p => <option key={p.id} value={p.id}>{labelFor(p, p)}</option>)}
          </optgroup>
          <optgroup label="Children's Theatre Investment Fund only">
            {fundPeople.map(p => <option key={p.id} value={p.id}>{labelFor(p)}</option>)}
          </optgroup>
        </select>
      </span>
      <button className="link tiny right" onClick={async () => {
        if (!(await confirmDialog('Reset the sample data?', 'Every change made in this prototype (meetings, people, documents, votes, notes and Fund records) will be lost, and the original sample data will be loaded again.', 'Reset sample data'))) return
        resetDemo(); nav(inFund ? '/fund' : '/'); toast('Sample data reset')
      }}>Reset sample data</button>
    </div>
  )
}
