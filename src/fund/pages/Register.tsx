// /fund/register: Council recommendations and Board decisions (build step 3).
// An immutable register: corrections are new rows. Every decision in it was made
// by the Board, by Fund decision resolution or at a Board meeting. A person
// excluded from an application sees its row only after the applicant is told,
// and then only the organisation, project title, outcome and amount.
import { Fragment, useMemo, useState } from 'react'
import { fmtDate } from '../../lib'
import { Empty, Page, Tag } from '../../ui'
import type { DecisionOutcome, FundStage } from '../types'
import { STAGE_NAME, finYear, money, registerAccess, useFund, useMeId } from '../store'

const OUTCOME: Record<DecisionOutcome, [string, string]> = { approved: ['teal', 'Approved'], declined: ['outline', 'Declined'], deferred: ['yellow', 'Deferred'] }
const METHOD = { fund_resolution: 'Fund decision resolution', board_meeting: 'Board meeting' }

export default function RegisterPage() {
  const f = useFund()
  const id = useMeId()
  const [q, setQ] = useState('')
  const [year, setYear] = useState('')
  const [stage, setStage] = useState('')
  const [outcome, setOutcome] = useState('')
  const [open, setOpen] = useState<string | null>(null)

  const rows = useMemo(() => f.register.map(r => ({ r, access: registerAccess(id, r, f) })).filter(x => x.access !== 'hidden'), [f, id])
  const years = [...new Set(rows.map(x => finYear(x.r.decisionDate)))].sort().reverse()
  const shown = rows.filter(({ r, access }) => {
    if (year && finYear(r.decisionDate) !== year) return false
    if (stage && (access !== 'full' || r.stage !== stage)) return false
    if (outcome && r.outcome !== outcome) return false
    const needle = q.trim().toLowerCase()
    return !needle || `${r.registerNo} ${r.organisationName} ${r.projectTitle}`.toLowerCase().includes(needle)
  }).sort((a, b) => b.r.decisionDate.localeCompare(a.r.decisionDate) || b.r.registerNo.localeCompare(a.r.registerNo))
  const limitedCount = rows.filter(x => x.access === 'limited').length

  // Totals by financial year for the ACNC Annual Information Statement.
  const totals = years.map(y => {
    const inYear = rows.filter(x => finYear(x.r.decisionDate) === y && x.r.outcome === 'approved')
    return { y, n: inYear.length, amount: inYear.reduce((t, x) => t + x.r.amountApproved, 0) }
  })

  return (
    <Page title="Council recommendations and Board decisions" sub="Every Council recommendation and the Board's decision on it. Only the Board decides a grant. Rows are never edited; a correction is a new row.">
      <div className="stats" style={{ gridTemplateColumns: `repeat(${Math.min(4, Math.max(totals.length, 1))}, 1fr)` }}>
        {totals.map(t => (
          <div key={t.y} className="stat"><div className="label">Approved by the Board in {t.y}</div><div className="kpi">{money(t.amount)}</div><div className="foot">{t.n} {t.n === 1 ? 'grant' : 'grants'}, 1 July to 30 June</div></div>
        ))}
      </div>
      <div className="filters">
        <input type="search" placeholder="Search register number, organisation or project" value={q} onChange={e => setQ(e.target.value)} style={{ minWidth: 300 }} />
        <select value={year} onChange={e => setYear(e.target.value)} aria-label="Financial year"><option value="">Any year</option>{years.map(y => <option key={y} value={y}>{y}</option>)}</select>
        <select value={stage} onChange={e => setStage(e.target.value)} aria-label="Stage"><option value="">Any stage</option>{(['seed', 'development', 'presentation'] as FundStage[]).map(s => <option key={s} value={s}>{STAGE_NAME[s]}</option>)}</select>
        <select value={outcome} onChange={e => setOutcome(e.target.value)} aria-label="Board decision"><option value="">Any decision</option>{(Object.keys(OUTCOME) as DecisionOutcome[]).map(o => <option key={o} value={o}>{OUTCOME[o][1]}</option>)}</select>
      </div>
      <div className="card flush pop">
        {shown.length ? (
          <table className="tbl">
            <thead><tr><th>Number</th><th>Decided</th><th>Organisation and project</th><th>Stage</th><th className="num">Requested</th><th>Council recommendation</th><th>Board decision</th><th className="num">Approved</th></tr></thead>
            <tbody>
              {shown.map(({ r, access }) => {
                const full = access === 'full'
                return (
                  <Fragment key={r.id}>
                    <tr className={full ? 'click' : ''} onClick={() => full && setOpen(open === r.id ? null : r.id)} aria-expanded={full ? open === r.id : undefined}>
                      <td className="nowrap bold">{r.registerNo}</td>
                      <td className="small nowrap">{fmtDate(r.decisionDate)}</td>
                      <td><div className="bold">{r.projectTitle}</div><div className="small muted">{r.organisationName}</div></td>
                      <td className="small">{full ? STAGE_NAME[r.stage] : ''}</td>
                      <td className="num small">{full ? money(r.amountRequested) : ''}</td>
                      <td className="small">{full ? r.councilRecommendation : <span className="muted">Not shown: you declared an interest</span>}</td>
                      <td><div className="row wrap" style={{ gap: 6 }}><Tag tone={OUTCOME[r.outcome][0]}>{OUTCOME[r.outcome][1]}</Tag>{full && r.differsFromRecommendation && <Tag tone="hot">Differs from the Council</Tag>}</div></td>
                      <td className="num">{r.amountApproved ? money(r.amountApproved) : ''}</td>
                    </tr>
                    {full && open === r.id && (
                      <tr><td colSpan={8} style={{ background: 'var(--bg)' }}>
                        <div className="kv" style={{ background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 8 }}>
                          {([
                            ['Reference', r.reference], ['How the Board decided', `${METHOD[r.decisionMethod]}, ${fmtDate(r.decisionDate)}`],
                            ['Council recommendation', `${r.councilRecommendation}${r.councilRecommendationDate ? `, finalised ${fmtDate(r.councilRecommendationDate)}` : ''}`],
                            ['Conditions', r.conditionsSummary || 'None'], ['Reasons', r.reasonsPublic || 'Not recorded'],
                            ['Council declarations', r.councilDeclarationsSummary || 'Not recorded'],
                            ['Applicant told', r.applicantNotifiedAt ? fmtDate(r.applicantNotifiedAt) : 'Not yet'],
                            ['Source', r.source === 'manual_record' ? 'Recorded by hand from the Board record' : 'Copied from the Board record by the Initiative Hub'],
                          ] as [string, string][]).map(([k, v]) => <Fragment key={k}><div className="k">{k}</div><div className="applicant-text">{v}</div></Fragment>)}
                        </div>
                      </td></tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        ) : <Empty title="Nothing matches">Try a different search or filter.</Empty>}
      </div>
      {limitedCount > 0 && <div className="small muted" style={{ marginTop: 10 }}>{limitedCount === 1 ? 'One row shows' : `${limitedCount} rows show`} only the organisation, project, decision and amount, because you declared an interest in {limitedCount === 1 ? 'that application' : 'those applications'}.</div>}
    </Page>
  )
}
