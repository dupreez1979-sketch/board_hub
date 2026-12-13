// Module plumbing shared by the board shell and the Fund shell: the "Viewing as"
// demo bar, the module switcher and the RequireModule route guard.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { MODULES, MODULE_LIST, moduleForPath, type ModuleId } from '../modules'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { mutate, resetDemo, toast, useStore } from '../store'
import { confirmDialog } from '../ui'
import { ACCESS_LABEL, fullName } from '../lib'
import type { Person } from '../types'
import type { Module } from './types'
import { ROLE_LABEL, fundRolesOf, hasModule, useFund, useMeId } from './store'
import { skipStepUpAfterSwitch } from './StepUp'

/** Hook: does the current user hold a module? */
export function useHasModule() {
  const f = useFund()
  const board = useStore(s => s.people)
  const id = useMeId()
  return (m: Module, who: string = id) => hasModule(who, m, f, board)
}

/** Where a person lands: the preferred module if they hold it, otherwise the first module they hold, in switcher order. */
export const homeFor = (has: (m: Module) => boolean, prefer?: ModuleId) => {
  const held = MODULE_LIST.filter(m => has(m.access))
  return (held.find(m => m.id === prefer) ?? held[0])?.home ?? '/'
}

/**
 * Route guard. A person without the module is sent to the first module they do hold,
 * with no hint that the page exists (plan section 7.3, item 12).
 */
export function RequireModule({ module, children }: { module: Module; children: ReactNode }) {
  const has = useHasModule()
  if (has(module)) return <>{children}</>
  const other = MODULE_LIST.find(m => has(m.access))
  if (other) return <Navigate to={other.home} replace />
  return <div className="empty" style={{ padding: 80 }}><h3>No access</h3><div>Your account has no module access. Contact the company secretary.</div></div>
}

/**
 * The module name at the top of the sidebar. For someone with more than one module it is also the
 * switcher: it opens a list of every module they hold, each in its own colour, read from MODULE_LIST,
 * so it works the same for two modules or ten.
 */
export function ModuleSwitcher() {
  const has = useHasModule()
  const { pathname } = useLocation()
  const current = MODULES[moduleForPath(pathname)]
  const held = MODULE_LIST.filter(m => has(m.access))
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const listId = useId()
  useEffect(() => { setOpen(false) }, [pathname])
  useEffect(() => {
    if (!open) return
    const click = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); ref.current?.querySelector('button')?.focus() } }
    document.addEventListener('mousedown', click); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', click); document.removeEventListener('keydown', key) }
  }, [open])
  const title = <>{current.name}<span className="modname-d">{current.desc}</span></>
  if (held.length < 2) return <div className="modname" style={{ borderLeftColor: current.accent }}>{title}</div>
  return (
    <div className="modpick" ref={ref}>
      <button type="button" className="modname" style={{ borderLeftColor: current.accent }} aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}>
        <span className="modname-t">{title}</span>
        <span className="modname-sw">Switch module<ChevronDown size={14} /></span>
      </button>
      {open && (
        <ul className="modlist" id={listId} aria-label="Your modules">
          {held.map(m => (
            <li key={m.id}>
              <Link to={m.home} className={m.id === current.id ? 'on' : ''} aria-current={m.id === current.id ? 'true' : undefined}>
                <i style={{ background: m.colour, borderColor: m.accent }} aria-hidden="true" />
                <span className="grow"><b>{m.name}</b><small>{m.desc}</small></span>
                {m.id === current.id && <Check size={15} aria-label="You are here" />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function labelFor(p: Person | { id: string; firstName: string; lastName: string }, board?: Person) {
  const roles = fundRolesOf(p.id).map(r => ROLE_LABEL[r])
  if (!board) return `${fullName(p as Person)} (${roles.join(', ') || 'Fund'})`
  const boardLabel = `${ACCESS_LABEL[board.access]}${board.boardMember && board.access !== 'director' && board.access !== 'chair' ? ', board member' : ''}`
  return `${fullName(board)} (${boardLabel}${roles.length ? `; Fund: ${roles.join(', ')}` : ''})`
}

type Who = { id: string; firstName: string; lastName: string; board?: Person }

/** One line on what this person does, and what to try first, for the demo bar. */
function describe(w: Who): { line: string; tryThis: string } {
  const roles = fundRolesOf(w.id)
  const b = w.board
  if (b?.access === 'secretary' && roles.length) return { line: 'Company secretary: sends Fund items to the Board and records its decisions. Also has Fund staff access.', tryThis: 'open Board submissions' }
  if (roles.includes('fund_manager')) return { line: 'Runs the Fund day to day: intake, screening, panels and Board submissions.', tryThis: 'open Intake and load an expression of interest' }
  if (roles.includes('fund_officer') && b?.access === 'secretary') return { line: 'Company secretary: sends Fund items to the Board and records its decisions. Also a Fund officer.', tryThis: 'open Board submissions' }
  if (roles.includes('fund_officer')) return { line: 'Supports the Fund manager with intake and records.', tryThis: 'open Intake' }
  if (roles.includes('council_chair')) return { line: 'Chairs the Council: assesses, resolves conflicts and finalises recommendations.', tryThis: 'finalise a recommendation from Tasks' }
  if (roles.includes('council_member')) return { line: 'Council member: declares interests, then scores and recommends.', tryThis: 'open a task and declare your interests' }
  if (roles.includes('board_liaison')) return { line: 'Director who attends Council meetings as a link to the Board, without assessing.', tryThis: 'open Council meetings' }
  if (b?.access === 'secretary') return { line: 'Company secretary: runs Board meetings and papers.', tryThis: 'open Board submissions' }
  if (b?.access === 'chair') return { line: 'Chairs the Board.', tryThis: 'check the dashboard for votes and papers' }
  if (b?.boardMember) return { line: 'Director: reads papers, votes and declares interests.', tryThis: 'check the dashboard for open votes' }
  if (b?.access === 'administrator') return { line: 'Runs the Hub for the company: people, settings and meetings.', tryThis: 'open People' }
  return { line: 'Company staff with access to some Board material.', tryThis: 'open the dashboard' }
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
  const everyone: Who[] = [...boardPeople.map(p => ({ id: p.id, firstName: p.firstName, lastName: p.lastName, board: p })), ...fundPeople.map(p => ({ id: p.id, firstName: p.firstName, lastName: p.lastName }))]
  const groupOf = (w: Who) => {
    const r = fundRolesOf(w.id)
    if (w.board?.boardMember) return 'Board'
    if (w.board) return 'Company staff'
    if (r.includes('fund_manager') || r.includes('fund_officer')) return 'Fund staff'
    return 'Council'
  }
  const GROUPS = ['Board', 'Company staff', 'Fund staff', 'Council']
  const me = everyone.find(w => w.id === id)
  const pick = (next: string) => {
    const w = everyone.find(x => x.id === next)
    mutate(st => { st.userId = next })
    skipStepUpAfterSwitch()
    nav(homeFor(m => has(m, next), moduleForPath(loc.pathname)))
    if (w) {
      const roles = fundRolesOf(w.id).map(r => ROLE_LABEL[r])
      const role = w.board ? `${ACCESS_LABEL[w.board.access]}${roles.length ? `; ${roles.join(', ')}` : ''}` : roles.join(', ')
      toast(`Now viewing as ${w.firstName} ${w.lastName}, ${role.toLowerCase()}. Try: ${describe(w).tryThis}.`)
    }
  }
  return (
    <div className="demo-bar">
      <span>Prototype with sample data.</span>
      <span className="row" style={{ gap: 6 }}>Viewing as
        <select value={id} onChange={e => pick(e.target.value)} style={{ width: 'auto', maxWidth: 460, padding: '2px 6px', fontSize: 12, fontWeight: 600 }} aria-label="View as another person">
          {GROUPS.map(g => {
            const list = everyone.filter(w => groupOf(w) === g)
            return list.length ? (
              <optgroup key={g} label={g}>
                {list.map(w => <option key={w.id} value={w.id}>{w.board ? labelFor(w.board, w.board) : labelFor(w)}</option>)}
              </optgroup>
            ) : null
          })}
        </select>
      </span>
      {me && <span className="demo-role">{describe(me).line}</span>}
      <button className="link tiny right" onClick={async () => {
        if (!(await confirmDialog('Reset the sample data?', 'Every change made in this prototype (meetings, people, documents, votes, notes and Fund records) will be lost, and the original sample data will be loaded again.', 'Reset sample data'))) return
        resetDemo(); nav(MODULES[moduleForPath(loc.pathname)].home); toast('Sample data reset')
      }}>Reset sample data</button>
    </div>
  )
}
