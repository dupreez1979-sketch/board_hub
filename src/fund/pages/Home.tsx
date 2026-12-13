import { useNavigate } from 'react-router-dom'
import { fmtDate, todayISO } from '../../lib'
import { Empty, Page, Tag } from '../../ui'
import type { FundStage, Round } from '../types'
import {
  PIPELINE_STATES, STAGE_NAME, STATE_LABEL, STATE_TONE, envelopePosition, money, nextRound, seedBatchStatus, useFund, useFundCan, useMeId, usePeople, useTasks,
} from '../store'
import { TaskRow } from './Tasks'

const STAGES: FundStage[] = ['seed', 'development', 'presentation']

export function RoundTimeline({ r }: { r: Round }) {
  const today = todayISO()
  const steps: [string, string][] = [
    [r.cutoffDate, 'Express interest by (cut-off)'], [r.fitReplyBy, 'Fit replies sent by'], [r.pitchWindowStart, `Pitches to the Council, to ${fmtDate(r.pitchWindowEnd)}`],
    [r.councilMeetingDate, 'Council moderation meeting'], [r.boardPaperDeadline, 'Board paper deadline'], [r.boardMeetingDate, 'Board meeting decides'], [r.applicantsToldBy, 'Applicants told by'],
  ]
  const nextIdx = steps.findIndex(([d]) => d >= today)
  return (
    <ul className="timeline">
      {steps.map(([d, label], i) => (
        <li key={label} className={i < nextIdx || nextIdx < 0 ? 'past' : i === nextIdx ? 'next' : ''}>
          <span className="when">{fmtDate(d)}</span><span className="grow">{label}</span>{i === nextIdx && <Tag tone="blue">Next</Tag>}
        </li>
      ))}
    </ul>
  )
}

export default function FundHome() {
  const f = useFund()
  const id = useMeId()
  const people = usePeople()
  const me = people(id)
  const can = useFundCan()
  const tasks = useTasks()
  const nav = useNavigate()
  const staff = can('fundStaff')
  const round = nextRound(f)
  const env = envelopePosition(f)
  const batch = seedBatchStatus(f)
  const letters = f.decisions.filter(d => !d.letterSentAt)
  const intakeWaiting = f.intake.filter(i => i.status === 'received' || i.status === 'needs_attention').length
  const count = (state: string, stage?: FundStage) => f.applications.filter(a => a.state === state && (!stage || a.stage === stage)).length
  const live = f.applications.filter(a => PIPELINE_STATES.includes(a.state))
  // Council members see recent outcomes only on applications they assessed themselves.
  const myOutcomes = f.register.filter(r => r.applicationId && r.applicantNotifiedAt && f.assessments.some(a => a.applicationId === r.applicationId && a.assessorId === id && a.status === 'submitted'))
    .sort((a, b) => b.decisionDate.localeCompare(a.decisionDate)).slice(0, 5)
  const next = tasks[0]
  const pct = (n: number) => `${env.amount ? Math.min(100, (n / env.amount) * 100) : 0}%`

  return (
    <Page title="Welcome back," accent={`${me?.firstName ?? ''}.`}
      sub={staff ? 'The Fund\'s work waiting on you, the pipeline, the next round and the envelope.' : 'Your Fund tasks and the round timeline. The Board decides every grant; the Council advises.'}
      actions={next && <button className="btn" onClick={() => nav(next.to)}>{staff ? 'Review next' : 'Start next task'}</button>}>

      {staff && (
        <div className="stats">
          <div className="stat" style={{ gridColumn: 'span 2' }}>
            <div className="label">Envelope remaining, {env.year}</div>
            <div className="row" style={{ alignItems: 'baseline' }}><div className="kpi">{money(env.remaining)}</div><span className="muted small">of {money(env.amount)}</span></div>
            <div className="meter" role="img" aria-label={`${money(env.committed)} approved by the Board, ${money(env.pending)} waiting for the Board, ${money(Math.max(0, env.remaining - env.pending))} not yet committed`}>
              <span className="committed" style={{ width: pct(env.committed) }} /><span className="pending" style={{ width: pct(env.pending) }} />
            </div>
            <div className="legend">
              <span><i style={{ background: 'var(--ink)' }} />Approved by the Board {money(env.committed)}</span>
              <span><i style={{ background: '#e0b53a' }} />Recommended, waiting for the Board {money(env.pending)}</span>
              <span><i style={{ background: 'var(--wash)' }} />Not yet committed {money(Math.max(0, env.remaining - env.pending))}</span>
            </div>
          </div>
          <div className="stat"><div className="label">In the pipeline</div><div className="kpi">{live.length}</div><div className="foot">Applications not yet decided</div></div>
          <div className="stat"><div className="label">Intake waiting</div><div className="kpi">{intakeWaiting}</div><div className="foot">Load within 2 business days of receipt</div></div>
        </div>
      )}

      <div className="fund-cols">
        <div className="stack">
          <div className="card flush pop">
            <div className="card-h"><h3>Waiting on you</h3><button className="link small" onClick={() => nav('/fund/tasks')}>All tasks ({tasks.length})</button></div>
            {tasks.length ? tasks.slice(0, 6).map(t => <TaskRow key={t.id} t={t} />) : <Empty title="All clear">Nothing is waiting on you in the Fund.</Empty>}
          </div>

          {staff && (
            <div className="card flush pop">
              <div className="card-h"><h3>Pipeline</h3><span className="small muted">Counts by state and stage</span></div>
              <table className="tbl">
                <thead><tr><th>State</th>{STAGES.map(s => <th key={s} className="num">{STAGE_NAME[s]}</th>)}<th className="num">Total</th></tr></thead>
                <tbody>
                  {PIPELINE_STATES.map(st => (
                    <tr key={st}>
                      <td><Tag tone={count(st) ? STATE_TONE[st] : 'outline'}>{STATE_LABEL[st]}</Tag></td>
                      {STAGES.map(s => <td key={s} className="num">{count(st, s) || <span className="muted">0</span>}</td>)}
                      <td className="num bold">{count(st)}</td>
                    </tr>
                  ))}
                  <tr><td className="muted">Decided this financial year</td>{STAGES.map(s => <td key={s} className="num muted">{f.register.filter(r => r.stage === s && r.decisionDate >= `${env.year.slice(0, 4)}-07-01`).length}</td>)}
                    <td className="num muted">{f.register.filter(r => r.decisionDate >= `${env.year.slice(0, 4)}-07-01`).length}</td></tr>
                </tbody>
              </table>
            </div>
          )}

          {!staff && can('council') && (
            <div className="card flush pop">
              <div className="card-h"><h3>Recent outcomes on your assessments</h3></div>
              {myOutcomes.length ? myOutcomes.map(r => (
                <div key={r.id} className="lrow">
                  <div className="grow"><div className="title">{r.projectTitle}</div><div className="small muted">{r.organisationName} · {STAGE_NAME[r.stage]} · Board decision {fmtDate(r.decisionDate)}</div></div>
                  <Tag tone={r.outcome === 'approved' ? 'teal' : r.outcome === 'deferred' ? 'yellow' : 'outline'}>{r.outcome === 'approved' ? `Approved ${money(r.amountApproved)}` : r.outcome === 'deferred' ? 'Deferred' : 'Declined'}</Tag>
                </div>
              )) : <Empty title="No outcomes yet">Board decisions on applications you assessed appear here once the applicant is told.</Empty>}
            </div>
          )}
        </div>

        <div className="stack">
          <div className="card flush pop">
            <div className="card-h"><h3>{round ? round.name : 'Next round'}</h3>{round && <Tag tone="soft">{STAGE_NAME[round.stages[0]]} and {STAGE_NAME[round.stages[1]]}</Tag>}</div>
            {round ? <RoundTimeline r={round} /> : <Empty title="No round planned">The next round will appear here once its dates are set.</Empty>}
            <div className="lrow small muted">Seed runs all year, with no rounds.</div>
          </div>

          {staff && (
            <div className="card pop stack tight">
              <h3 style={{ fontSize: 15 }}>Seed batch for the Board</h3>
              {batch.waiting.length ? (
                <>
                  <div>{batch.waiting.length} Seed {batch.waiting.length === 1 ? 'recommendation is' : 'recommendations are'} final and waiting for a Fund decision resolution.</div>
                  <div className="small muted">A batch is proposed at 3 final Seed recommendations or 10 business days after the oldest{batch.proposeBy ? `, so by ${fmtDate(batch.proposeBy)}` : ''}.</div>
                  {batch.due ? <Tag tone="yellow">Batch due now</Tag> : null}
                </>
              ) : <div className="small muted">No Seed recommendations are waiting. A batch is proposed at 3 final Seed recommendations or 10 business days after the oldest.</div>}
              {f.batches.filter(b => b.status !== 'closed').map(b => (
                <div key={b.id} className="small">
                  {b.status === 'ready' ? 'Batch ready for the company secretary' : b.route === 'meeting' ? 'Placed on a Board agenda' : 'Batch sent'}: {b.applicationIds.length} {b.applicationIds.length === 1 ? 'item' : 'items'}
                  {' · '}<Tag tone={b.status === 'ready' ? 'outline' : 'yellow'}>{b.status === 'ready' ? 'Ready' : b.status === 'sent' ? 'Sent' : 'Open'}</Tag>
                  {b.closesAt ? <> · closes by {fmtDate(b.closesAt)}</> : null}
                </div>
              ))}
            </div>
          )}

          {staff && (
            <div className="card flush pop">
              <div className="card-h"><h3>Letters to send</h3><span className="small muted">Within 3 business days of the decision</span></div>
              {letters.length ? letters.map(d => {
                const a = f.applications.find(x => x.id === d.applicationId)
                return (
                  <div key={d.id} className="lrow click" onClick={() => nav(`/fund/applications/${d.applicationId}`)}>
                    <div className="grow"><div className="title">{a?.projectTitle}</div><div className="small muted">Board decision {fmtDate(d.decidedOn)}: {d.outcome}</div></div>
                  </div>
                )
              }) : <div className="lrow small muted">No outcome letters are waiting.</div>}
            </div>
          )}

          <div className="alert info small">
            <span>The Board decides every grant. The Children's Theatre Advisory Council recommends, and Fund staff administer.</span>
          </div>
        </div>
      </div>
    </Page>
  )
}
