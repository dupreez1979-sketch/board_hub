// /fund/projects and /fund/projects/:id: the funded projects database (build step 3).
// Every project here was approved by the Board. Fund staff keep the records up to
// date; the Council reads them.
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { fmtDate, todayISO } from '../../lib'
import { Empty, Field, Modal, Page, Tag } from '../../ui'
import type { FundStage, FundedProject, ProjectLocation, ProjectStatus } from '../types'
import { NotAvailable } from '../DeclarationGate'
import {
  PROJECT_STATUS_LABEL, PROJECT_STATUS_TONE, STAGE_NAME, addProjectLocation, addProjectRecord, finYear, money, projectAccessIndex, updateProject, useFund, useFundCan,
  type FundState,
} from '../store'

const STAGES: FundStage[] = ['seed', 'development', 'presentation']
const ACCESS_BANDS: Record<string, [string, number, number]> = { high: ['7 to 10 (least access)', 7, 10], mid: ['4 to 6', 4, 6], low: ['1 to 3 (most access)', 1, 3], none: ['Not scored yet', 0, 0] }
const AMOUNT_BANDS: Record<string, [string, number, number]> = { small: ['Under $20,000', 0, 19999], mid: ['$20,000 to $50,000', 20000, 50000], large: ['Over $50,000', 50001, Infinity] }

const statesOf = (p: FundedProject, f: FundState) => {
  const s = new Set(p.locations.map(l => l.state).filter(Boolean) as string[])
  if (!s.size) { const o = f.organisations.find(x => x.id === p.organisationId); if (o?.state) s.add(o.state) }
  return [...s]
}

export function ProjectsList() {
  const f = useFund()
  const can = useFundCan()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [stage, setStage] = useState('')
  const [year, setYear] = useState('')
  const [state, setState] = useState('')
  const [access, setAccess] = useState('')
  const [amount, setAmount] = useState('')
  const [status, setStatus] = useState('')
  const [adding, setAdding] = useState(false)
  const org = (id: string) => f.organisations.find(o => o.id === id)
  const years = [...new Set(f.fundedProjects.map(p => finYear(p.approvedOn)))].sort().reverse()
  const states = [...new Set(f.fundedProjects.flatMap(p => statesOf(p, f)))].sort()
  const rows = f.fundedProjects.filter(p => {
    if (stage && p.stage !== stage) return false
    if (year && finYear(p.approvedOn) !== year) return false
    if (state && !statesOf(p, f).includes(state)) return false
    if (status && p.status !== status) return false
    const ai = projectAccessIndex(p)
    if (access) { const [, lo, hi] = ACCESS_BANDS[access]; if (access === 'none' ? ai !== undefined : ai === undefined || ai < lo || ai > hi) return false }
    if (amount) { const [, lo, hi] = AMOUNT_BANDS[amount]; if (p.amountApproved < lo || p.amountApproved > hi) return false }
    const needle = q.trim().toLowerCase()
    return !needle || `${p.projectTitle} ${org(p.organisationId)?.legalName ?? ''} ${p.grantReference} ${p.locations.map(l => `${l.place} ${l.postcode}`).join(' ')}`.toLowerCase().includes(needle)
  }).sort((a, b) => b.approvedOn.localeCompare(a.approvedOn))
  const total = rows.reduce((t, p) => t + p.amountApproved, 0)
  const children = rows.reduce((t, p) => t + (p.childrenReached ?? 0), 0)
  const anyFilter = q || stage || year || state || access || amount || status

  return (
    <Page title="Funded projects" sub="Every project the Board has funded, with where it reached children. Search and filter to find past grants."
      actions={can('fundStaff') ? <button className="btn" onClick={() => setAdding(true)}>Add project record</button> : undefined}>
      <div className="filters">
        <input type="search" placeholder="Search project, organisation, grant or place" value={q} onChange={e => setQ(e.target.value)} style={{ minWidth: 280 }} />
        <select value={stage} onChange={e => setStage(e.target.value)} aria-label="Stage"><option value="">Any stage</option>{STAGES.map(s => <option key={s} value={s}>{STAGE_NAME[s]}</option>)}</select>
        <select value={year} onChange={e => setYear(e.target.value)} aria-label="Year approved"><option value="">Any year</option>{years.map(y => <option key={y} value={y}>{y}</option>)}</select>
        <select value={state} onChange={e => setState(e.target.value)} aria-label="State"><option value="">Any state</option>{states.map(s => <option key={s} value={s}>{s}</option>)}</select>
        <select value={access} onChange={e => setAccess(e.target.value)} aria-label="Access Index score"><option value="">Any Access Index score</option>{Object.entries(ACCESS_BANDS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
        <select value={amount} onChange={e => setAmount(e.target.value)} aria-label="Amount approved"><option value="">Any amount</option>{Object.entries(AMOUNT_BANDS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
        <select value={status} onChange={e => setStatus(e.target.value)} aria-label="Status"><option value="">Any status</option>{(Object.keys(PROJECT_STATUS_LABEL) as ProjectStatus[]).map(s => <option key={s} value={s}>{PROJECT_STATUS_LABEL[s]}</option>)}</select>
        {anyFilter && <button className="link small" onClick={() => { setQ(''); setStage(''); setYear(''); setState(''); setAccess(''); setAmount(''); setStatus('') }}>Clear filters</button>}
      </div>
      <div className="small muted" style={{ marginBottom: 10 }}>{rows.length} {rows.length === 1 ? 'project' : 'projects'}, {money(total)} approved{children ? `, ${children.toLocaleString('en-AU')} children reached so far` : ''}.</div>
      <div className="card flush pop">
        {rows.length ? (
          <table className="tbl">
            <thead><tr><th>Project</th><th>Stage</th><th>Approved</th><th>Where</th><th className="num" title="Highest Access Index score across the project's locations">Access Index</th><th className="num">Amount</th><th>Status</th></tr></thead>
            <tbody>
              {rows.map(p => {
                const ai = projectAccessIndex(p)
                return (
                  <tr key={p.id} className="click" onClick={() => nav(`/fund/projects/${p.id}`)}>
                    <td><div className="bold">{p.projectTitle}</div><div className="small muted">{org(p.organisationId)?.legalName} · {p.grantReference}</div></td>
                    <td className="small">{STAGE_NAME[p.stage]}</td>
                    <td className="small nowrap">{fmtDate(p.approvedOn)}<div className="tiny muted">{finYear(p.approvedOn)}</div></td>
                    <td className="small">{p.locations.length ? p.locations.map(l => l.place).join(', ') : <span className="muted">Not recorded</span>}<div className="tiny muted">{statesOf(p, f).join(', ')}</div></td>
                    <td className="num">{ai ?? <span className="muted small">Not scored</span>}</td>
                    <td className="num">{money(p.amountApproved)}</td>
                    <td><Tag tone={PROJECT_STATUS_TONE[p.status]}>{PROJECT_STATUS_LABEL[p.status]}</Tag></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : <Empty title="No projects match">Try a different search or clear the filters.</Empty>}
      </div>
      <div className="small muted" style={{ marginTop: 10 }}>Access Index scores run from 1 to 10; a higher score means children in that place have less access to live theatre. Staff enter the score and its version for each location.</div>
      {adding && <AddProjectModal onClose={() => setAdding(false)} onDone={id => nav(`/fund/projects/${id}`)} />}
    </Page>
  )
}

function AddProjectModal({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const f = useFund()
  const [o, setO] = useState({ organisationId: '', projectTitle: '', stage: 'seed' as FundStage, amountApproved: 0, approvedOn: '', boardRef: '', fundingSource: '' })
  return (
    <Modal title="Add project record" onClose={onClose} wide
      footer={<><button className="btn ghost small" onClick={onClose}>Cancel</button><button className="btn small" onClick={() => { const id = addProjectRecord(o); if (id) { onClose(); onDone(id) } }}>Add project record</button></>}>
      <p className="small">For a grant the Board approved outside the Initiative Hub, for example before the Initiative Hub was in use. Grants decided through the Initiative Hub are added automatically when the Board's decision is recorded.</p>
      <div className="grid2">
        <Field label="Organisation"><select value={o.organisationId} onChange={e => setO({ ...o, organisationId: e.target.value })}><option value="">Choose an organisation</option>{f.organisations.map(x => <option key={x.id} value={x.id}>{x.legalName}</option>)}</select></Field>
        <Field label="Project title"><input type="text" value={o.projectTitle} onChange={e => setO({ ...o, projectTitle: e.target.value })} /></Field>
        <Field label="Stage"><select value={o.stage} onChange={e => setO({ ...o, stage: e.target.value as FundStage })}>{STAGES.map(s => <option key={s} value={s}>{STAGE_NAME[s]}</option>)}</select></Field>
        <Field label="Amount the Board approved"><input type="number" min={0} value={o.amountApproved || ''} onChange={e => setO({ ...o, amountApproved: Number(e.target.value) })} /></Field>
        <Field label="Date of the Board decision"><input type="date" max={todayISO()} value={o.approvedOn} onChange={e => setO({ ...o, approvedOn: e.target.value })} /></Field>
        <Field label="Funding source"><input type="text" placeholder="For example: Fund envelope 2026-27" value={o.fundingSource} onChange={e => setO({ ...o, fundingSource: e.target.value })} /></Field>
      </div>
      <Field label="Board record" hint="Required. The certified minute or closed resolution that approved the grant. A manual register entry is created citing it."><input type="text" placeholder="For example: Board meeting of 15 April 2026, minute 5.2 (certified)" value={o.boardRef} onChange={e => setO({ ...o, boardRef: e.target.value })} /></Field>
    </Modal>
  )
}

export function ProjectPage() {
  const { id } = useParams()
  const f = useFund()
  const can = useFundCan()
  const staff = can('fundStaff')
  const p = f.fundedProjects.find(x => x.id === id)
  const [loc, setLoc] = useState<ProjectLocation>({ place: '', postcode: '', state: '', accessIndex: undefined, accessIndexVersion: '2026.1' })
  const [edit, setEdit] = useState(false)
  if (!p) return <NotAvailable />
  const org = f.organisations.find(o => o.id === p.organisationId)
  const reg = f.register.find(r => r.registerNo === p.registerNo)
  const prev = f.fundedProjects.find(x => x.id === p.previousGrantId)
  const next = f.fundedProjects.filter(x => x.previousGrantId === p.id)
  const followOnApps = f.applications.filter(a => a.parentProjectId === p.id && !next.some(n => n.applicationId === a.id))
  const ai = projectAccessIndex(p)
  const rows: [string, React.ReactNode][] = [
    ['Organisation', `${org?.legalName ?? ''}${org?.state ? `, ${org.state}` : ''}`],
    ['Stage', STAGE_NAME[p.stage]],
    ['Approved by the Board', `${fmtDate(p.approvedOn)} (${finYear(p.approvedOn)})`],
    ['Register entry', <Link className="link" to="/fund/register">{p.registerNo}</Link>],
    ['How the Board decided', reg ? (reg.decisionMethod === 'fund_resolution' ? 'Fund decision resolution' : 'Board meeting') : 'Not recorded'],
    ['Amount approved', money(p.amountApproved)],
    ['Paid so far', `${money(p.amountPaid)} (payments are released in the accounting system)`],
    ['Funding source', p.fundingSource],
    ['Children reached', p.childrenReached ? p.childrenReached.toLocaleString('en-AU') : 'Not reported yet'],
    ['Public listing', { off: 'Not listed', ready: 'Ready to list', published: 'Listed on the website' }[p.publicListing]],
    ...(reg?.conditionsSummary && reg.conditionsSummary !== 'None' ? [['Conditions', reg.conditionsSummary] as [string, React.ReactNode]] : []),
    ...(prev ? [['Follows', <Link className="link" to={`/fund/projects/${prev.id}`}>{prev.projectTitle} ({STAGE_NAME[prev.stage]}, {prev.grantReference})</Link>] as [string, React.ReactNode]] : []),
    ...(next.length ? [['Followed by', <>{next.map(n => <div key={n.id}><Link className="link" to={`/fund/projects/${n.id}`}>{n.projectTitle} ({STAGE_NAME[n.stage]})</Link></div>)}</>] as [string, React.ReactNode]] : []),
    ...(followOnApps.length ? [['Follow-on request', followOnApps.map(a => `${a.card.projectTitle} (${STAGE_NAME[a.stage]}, in progress)`).join('; ')] as [string, React.ReactNode]] : []),
  ]
  return (
    <Page title={p.projectTitle} sub={<>{org?.legalName} · {p.grantReference}</>}
      actions={staff ? <button className="btn ghost" onClick={() => setEdit(true)}>Update record</button> : undefined}>
      <div className="rechead">
        <Tag tone={PROJECT_STATUS_TONE[p.status]}>{PROJECT_STATUS_LABEL[p.status]}</Tag>
        {ai !== undefined && <Tag tone="soft">Access Index {ai} of 10</Tag>}
        <Link className="link small" to="/fund/projects">Back to funded projects</Link>
      </div>
      <div className="split">
        <div className="card flush pop">
          <div className="card-h"><h3>Grant</h3></div>
          <div className="kv">{rows.map(([k, v]) => [<div key={k + 'k'} className="k">{k}</div>, <div key={k + 'v'}>{v}</div>])}</div>
        </div>
        <div className="stack">
          <div className="card flush pop">
            <div className="card-h"><h3>Where it reached children</h3><span className="small muted">{p.locations.length} {p.locations.length === 1 ? 'place' : 'places'}</span></div>
            {p.locations.length ? (
              <table className="tbl">
                <thead><tr><th>Place</th><th>Postcode</th><th>State</th><th className="num">Access Index</th><th>Version</th></tr></thead>
                <tbody>{p.locations.map((l, i) => <tr key={i}><td className="bold">{l.place}</td><td>{l.postcode}</td><td>{l.state}</td><td className="num">{l.accessIndex ?? <span className="muted small">Not scored</span>}</td><td className="small muted">{l.accessIndexVersion}</td></tr>)}</tbody>
              </table>
            ) : <Empty title="No places recorded yet">Fund staff add places as the project is made or presented.</Empty>}
            {staff && (
              <div className="stack tight" style={{ padding: '12px 20px', borderTop: '1px solid var(--line)' }}>
                <div className="small bold">Add a place</div>
                <div className="row wrap" style={{ gap: 8 }}>
                  <input type="text" placeholder="Place" value={loc.place} onChange={e => setLoc({ ...loc, place: e.target.value })} style={{ width: 150 }} aria-label="Place" />
                  <input type="text" placeholder="Postcode" maxLength={4} value={loc.postcode} onChange={e => setLoc({ ...loc, postcode: e.target.value.replace(/\D/g, '') })} style={{ width: 100 }} aria-label="Postcode" />
                  <select value={loc.state} onChange={e => setLoc({ ...loc, state: e.target.value })} style={{ width: 90 }} aria-label="State"><option value="">State</option>{['ACT', 'NSW', 'NT', 'QLD', 'SA', 'TAS', 'VIC', 'WA'].map(s => <option key={s}>{s}</option>)}</select>
                  <input type="number" min={1} max={10} placeholder="Access Index" value={loc.accessIndex ?? ''} onChange={e => setLoc({ ...loc, accessIndex: e.target.value ? Number(e.target.value) : undefined })} style={{ width: 130 }} aria-label="Access Index score" />
                  <button className="btn ghost small" onClick={() => { if (addProjectLocation(p.id, loc)) setLoc({ place: '', postcode: '', state: '', accessIndex: undefined, accessIndexVersion: '2026.1' }) }}>Add place</button>
                </div>
                <div className="tiny muted">Access Index version 2026.1. Look up the score for the postcode in the reference table.</div>
              </div>
            )}
          </div>
        </div>
      </div>
      {edit && <EditProjectModal p={p} onClose={() => setEdit(false)} />}
    </Page>
  )
}

function EditProjectModal({ p, onClose }: { p: FundedProject; onClose: () => void }) {
  const [o, setO] = useState({ status: p.status, amountPaid: p.amountPaid, childrenReached: p.childrenReached ?? 0, publicListing: p.publicListing })
  return (
    <Modal title="Update project record" onClose={onClose}
      footer={<><button className="btn ghost small" onClick={onClose}>Cancel</button><button className="btn small" onClick={() => updateProject(p.id, { ...o, childrenReached: o.childrenReached || undefined }) && onClose()}>Save</button></>}>
      <div className="grid2">
        <Field label="Status"><select value={o.status} onChange={e => setO({ ...o, status: e.target.value as ProjectStatus })}>{(Object.keys(PROJECT_STATUS_LABEL) as ProjectStatus[]).map(s => <option key={s} value={s}>{PROJECT_STATUS_LABEL[s]}</option>)}</select></Field>
        <Field label="Paid so far" hint={`Up to ${money(p.amountApproved)}, as recorded in the accounting system.`}><input type="number" min={0} value={o.amountPaid} onChange={e => setO({ ...o, amountPaid: Number(e.target.value) })} /></Field>
        <Field label="Children reached"><input type="number" min={0} value={o.childrenReached || ''} onChange={e => setO({ ...o, childrenReached: Number(e.target.value) })} /></Field>
        <Field label="Public listing"><select value={o.publicListing} onChange={e => setO({ ...o, publicListing: e.target.value as FundedProject['publicListing'] })}><option value="off">Not listed</option><option value="ready">Ready to list</option><option value="published">Listed on the website</option></select></Field>
      </div>
    </Modal>
  )
}
