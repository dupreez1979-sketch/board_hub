// Rounds for Development and Presentation, with their timelines, applications and
// the envelope. Seed runs all year with no rounds.
import { Link, useNavigate, useParams } from 'react-router-dom'
import { fmtDate, todayISO } from '../../lib'
import { Empty, Page, Tag } from '../../ui'
import { useStore } from '../../store'
import type { Round } from '../types'
import { NotAvailable } from '../DeclarationGate'
import { missingAcks, STAGE_NAME, STATE_LABEL, STATE_TONE, canSeeApplication, canSeeCard, declStatus, envelopePosition, finalRecommendation, money, useFund, useFundCan, useMeId } from '../store'
import { roundApps, setRoundStatus, stageList } from '../workflow'
import { RoundTimeline } from './Home'

const STATUS: Record<Round['status'], [string, string]> = {
  planned: ['soft', 'Planned'], open: ['blue', 'Open for expressions of interest'], assessing: ['blue', 'Assessing'], with_board: ['yellow', 'With the Board'], closed: ['outline', 'Closed'],
}

export function RoundsList() {
  const f = useFund()
  const nav = useNavigate()
  const rounds = [...f.rounds].sort((a, b) => b.cutoffDate.localeCompare(a.cutoffDate))
  return (
    <Page title="Rounds" sub={<>Development and Presentation requests are considered in rounds aligned to Board meetings. Seed runs all year, with no rounds. An expression of interest joins the round whose cut-off falls on or after the day it is loaded. <Link to="/fund/how">How a grant is decided</Link></>}>
      <div className="card flush pop">
        {rounds.length ? (
          <table className="tbl">
            <thead><tr><th>Round</th><th>Stages</th><th>Cut-off</th><th>Council meeting</th><th>Board meeting</th><th>Applicants told by</th><th className="num">Applications</th><th>Status</th></tr></thead>
            <tbody>
              {rounds.map(r => (
                <tr key={r.id} className="click" onClick={() => nav(`/fund/rounds/${r.id}`)}>
                  <td className="bold">{r.name}</td><td className="small">{stageList(r.stages)}</td><td className="nowrap">{fmtDate(r.cutoffDate)}</td><td className="nowrap">{fmtDate(r.councilMeetingDate)}</td>
                  <td className="nowrap">{fmtDate(r.boardMeetingDate)}</td><td className="nowrap">{fmtDate(r.applicantsToldBy)}</td><td className="num">{roundApps(r, f).length + f.register.filter(x => x.roundId === r.id && !x.applicationId).length}</td>
                  <td><Tag tone={STATUS[r.status][0]}>{STATUS[r.status][1]}</Tag></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty title="No rounds yet" />}
      </div>
      <p className="small muted" style={{ marginTop: 12 }}>Cut-off dates are published as "to be considered in the next round, express interest by". Between rounds, a larger request can reach the Board only by the urgent route.</p>
    </Page>
  )
}

export function RoundPage() {
  const { id } = useParams()
  const f = useFund()
  const me = useMeId()
  const board = useStore(s => s.people)
  const can = useFundCan()
  const nav = useNavigate()
  const r = f.rounds.find(x => x.id === id)
  if (!r) return <NotAvailable />
  const staff = can('fundStaff')
  // Council members see only applications assigned to them.
  const apps = roundApps(r, f).filter(a => canSeeCard(me, a, f, board))
  const needAcks = missingAcks(me, f).length > 0
  const decidedBefore = f.register.filter(x => x.roundId === r.id && !x.applicationId)
  const env = envelopePosition(f)
  const recommended = roundApps(r, f).filter(a => a.state === 'recommended').reduce((t, a) => t + (finalRecommendation(a.id, f)?.amount ?? 0), 0)
  const main = staff && r.status === 'open' ? { label: 'Close intake', run: () => setRoundStatus(r.id, 'assessing') }
    : staff && r.status === 'assessing' ? { label: 'Mark round ready', run: () => setRoundStatus(r.id, 'with_board') } : null
  return (
    <Page title={r.name} sub={`${stageList(r.stages)}. Cut-off ${fmtDate(r.cutoffDate)}; the Board decides on ${fmtDate(r.boardMeetingDate)}.`}
      actions={main && <button className="btn" onClick={main.run}>{main.label}</button>}>
      <div className="rechead"><Tag tone={STATUS[r.status][0]}>{STATUS[r.status][1]}</Tag>{r.status === 'open' && r.cutoffDate < todayISO() && <Tag tone="hot">Cut-off has passed</Tag>}</div>
      <div className="fund-cols">
        <div className="card flush pop">
          <div className="card-h"><h3>Applications in this round</h3><span className="small muted">{apps.length + decidedBefore.length}</span></div>
          {decidedBefore.length > 0 && decidedBefore.map(x => (
            <div key={x.id} className="lrow click" onClick={() => nav('/fund/register')}>
              <div className="grow"><div className="bold applicant-text">{x.projectTitle}</div><div className="small muted applicant-text">{x.organisationName} · {STAGE_NAME[x.stage]} · decided {fmtDate(x.decisionDate)}, see the register</div></div>
              <Tag tone={x.outcome === 'approved' ? 'teal' : x.outcome === 'deferred' ? 'yellow' : 'outline'}>{x.outcome === 'approved' ? `Approved ${money(x.amountApproved)}` : x.outcome === 'deferred' ? 'Deferred' : 'Declined'}</Tag>
            </div>
          ))}
          {apps.length ? (
            <table className="tbl">
              <thead><tr><th>Organisation and project</th><th>Stage</th><th className="num">Requested</th><th>State</th></tr></thead>
              <tbody>
                {apps.map(a => {
                  const open = canSeeApplication(me, a, f, board)
                  const out = ['step_out', 'excluded'].includes(declStatus(me, a, f))
                  return (
                    <tr key={a.id} className="click" onClick={() => nav(open ? `/fund/applications/${a.id}` : needAcks && !out ? '/fund/library' : `/fund/declare/${a.id}`)}>
                      <td><div className="bold applicant-text">{a.card.projectTitle}</div><div className="small muted applicant-text">{a.card.organisationName}</div></td>
                      <td>{open ? STAGE_NAME[a.stage] : <span className="small muted">{out ? 'Not shown' : needAcks ? 'Read the Council documents first' : 'Declare to see'}</span>}</td>
                      <td className="num">{open ? money(a.amountRequested) : ''}</td>
                      <td>{open ? <Tag tone={STATE_TONE[a.state]}>{STATE_LABEL[a.state]}</Tag> : out ? <Tag tone="outline">Stepped out</Tag> : needAcks ? <Tag tone="yellow">Acknowledge documents</Tag> : <Tag tone="yellow">Declare to open</Tag>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ) : decidedBefore.length ? null : <Empty title="No applications yet">Applications loaded before the cut-off join this round.</Empty>}
        </div>
        <div className="stack">
          <div className="card flush pop"><div className="card-h"><h3>Timeline</h3></div><RoundTimeline r={r} /></div>
          {r.stages.some(x => x !== 'seed') && (
            <div className="card flush pop">
              <div className="card-h"><h3>Pitch sessions</h3><span className="small muted">{fmtDate(r.pitchWindowStart)} to {fmtDate(r.pitchWindowEnd)}</span></div>
              {f.pitchSessions.filter(x => x.roundId === r.id).sort((a, b) => a.date.localeCompare(b.date)).map(x => (
                <div key={x.id} className="lrow click" role="link" tabIndex={0} onClick={() => nav(`/fund/pitches/${x.id}`)} onKeyDown={e => e.key === 'Enter' && nav(`/fund/pitches/${x.id}`)}>
                  <span className="grow small"><span className="bold">{fmtDate(x.date)}</span> {x.title}</span>
                  <span className="small muted">{x.slots.length} {x.slots.length === 1 ? 'pitch' : 'pitches'}</span>
                </div>
              ))}
              {!f.pitchSessions.some(x => x.roundId === r.id) && <div className="lrow small muted">No pitch sessions yet.</div>}
            </div>
          )}
          {staff && (
            <div className="card pop stack tight">
              <h3 style={{ fontSize: 15 }}>Fund budget, {env.year}</h3>
              <div className="row" style={{ alignItems: 'baseline' }}><span className="kpi">{money(env.remaining)}</span><span className="small muted">remaining of {money(env.amount)}</span></div>
              <div className="small">Recommended in this round, waiting for the Board: {money(recommended)}</div>
              <div className="small muted">An approval can never exceed funds received or pledged in writing.</div>
            </div>
          )}
        </div>
      </div>
    </Page>
  )
}
