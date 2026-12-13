// Applications list with filters. Before declaring on an application, a person
// sees only its card (organisation and project title) in this list.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { fmtDate } from '../../lib'
import { Empty, Page, Tag } from '../../ui'
import type { AppState, FundStage } from '../types'
import { useStore } from '../../store'
import { STAGE_NAME, STATE_LABEL, STATE_TONE, canSeeApplication, canSeeCard, declStatus, money, useFund, useFundCan, useMeId } from '../store'

const STAGES: FundStage[] = ['seed', 'development', 'presentation']
const GROUPS: Record<string, { label: string; states: AppState[] }> = {
  open: { label: 'Open', states: ['received', 'screening', 'on_hold', 'invited', 'in_assessment', 'recommended', 'with_board', 'deferred'] },
  decided: { label: 'Decided by the Board', states: ['approved', 'declined'] },
  closed: { label: 'Closed or withdrawn', states: ['closed', 'withdrawn'] },
}
const DECL_TAG: Record<string, [string, string]> = {
  none: ['yellow', 'Declare to open'], redeclare: ['yellow', 'Declare again'], unsure: ['yellow', 'Unsure, waiting'], step_out: ['outline', 'Stepped out'], excluded: ['outline', 'Excluded'],
}

export default function ApplicationsList() {
  const f = useFund()
  const id = useMeId()
  const board = useStore(s => s.people)
  const can = useFundCan()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [group, setGroup] = useState('open')
  const [state, setState] = useState('')
  const [stage, setStage] = useState('')
  const [round, setRound] = useState('')
  const [mine, setMine] = useState(false)

  const visible = f.applications.filter(a => canSeeCard(id, a, f, board))
  const rows = visible.filter(a => {
    const open = canSeeApplication(id, a, f, board)
    if (mine && declStatus(id, a, f) === 'clear') return false
    if (state ? a.state !== state : group && !GROUPS[group].states.includes(a.state)) return false
    // Stage and round are not on the card. Rows not yet declared on are never filtered by them.
    if (open && stage && a.stage !== stage) return false
    if (open && round && (round === 'none' ? !!a.roundId : a.roundId !== round)) return false
    const needle = q.trim().toLowerCase()
    if (needle && !`${a.card.organisationName} ${a.card.projectTitle} ${open ? a.reference : ''}`.toLowerCase().includes(needle)) return false
    return true
  }).sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
  const toDeclare = visible.filter(a => ['none', 'redeclare'].includes(declStatus(id, a, f))).length

  return (
    <Page title="Applications" sub={can('fundStaff') ? 'Every application. Declare on each one before you see more than its card.' : 'Applications assigned to you. Declare on each one before you see more than its card.'}>
      <div className="filters">
        <input type="search" placeholder="Search organisation, title or reference" value={q} onChange={e => setQ(e.target.value)} style={{ minWidth: 280 }} />
        <select value={group} onChange={e => { setGroup(e.target.value); setState('') }} aria-label="Group">
          {Object.entries(GROUPS).map(([k, g]) => <option key={k} value={k}>{g.label}</option>)}<option value="">All applications</option>
        </select>
        <select value={state} onChange={e => setState(e.target.value)} aria-label="State">
          <option value="">Any state</option>{(Object.keys(STATE_LABEL) as AppState[]).map(s => <option key={s} value={s}>{STATE_LABEL[s]}</option>)}
        </select>
        <select value={stage} onChange={e => setStage(e.target.value)} aria-label="Stage">
          <option value="">Any stage</option>{STAGES.map(s => <option key={s} value={s}>{STAGE_NAME[s]}</option>)}
        </select>
        <select value={round} onChange={e => setRound(e.target.value)} aria-label="Round">
          <option value="">Any round</option><option value="none">Seed and between rounds</option>{f.rounds.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <label className="check small"><input type="checkbox" checked={mine} onChange={e => setMine(e.target.checked)} /><span>Waiting for my declaration ({toDeclare})</span></label>
      </div>
      <div className="card flush pop">
        {rows.length ? (
          <table className="tbl">
            <thead><tr><th>Reference</th><th>Organisation and project</th><th>Stage</th><th className="num">Amount</th><th>Round</th><th>State</th><th>Next date</th></tr></thead>
            <tbody>
              {rows.map(a => {
                const open = canSeeApplication(id, a, f, board)
                const ds = declStatus(id, a, f)
                const locked = ds === 'step_out' || ds === 'excluded'
                const hidden = <span className="small muted">Declare to see</span>
                return (
                  <tr key={a.id} className={locked ? '' : 'click'} onClick={() => !locked && nav(open ? `/fund/applications/${a.id}` : `/fund/declare/${a.id}`)}>
                    <td className="nowrap">{open ? a.reference : hidden}</td>
                    <td><div className="bold applicant-text">{a.card.projectTitle}</div><div className="small muted applicant-text">{a.card.organisationName}</div></td>
                    <td>{open ? STAGE_NAME[a.stage] : hidden}</td>
                    <td className="num">{open ? money(a.amountRequested) : ''}</td>
                    <td className="small">{open ? (f.rounds.find(r => r.id === a.roundId)?.name ?? <span className="muted">None</span>) : ''}</td>
                    <td>{open ? <Tag tone={STATE_TONE[a.state]}>{STATE_LABEL[a.state]}</Tag> : <Tag tone={DECL_TAG[ds]?.[0] ?? 'yellow'}>{DECL_TAG[ds]?.[1] ?? 'Declare to open'}</Tag>}
                      {open && a.clockPaused && <div className="tiny muted">Clock paused</div>}</td>
                    <td className="small nowrap">{open && a.fitReplyDueOn && ['received', 'screening'].includes(a.state) ? `Reply by ${fmtDate(a.fitReplyDueOn)}` : ''}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : <Empty title="No applications match">Try a different filter.</Empty>}
      </div>
    </Page>
  )
}
