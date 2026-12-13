import { Link, useNavigate } from 'react-router-dom'
import { fmtDate, fmtLongDate, fmtTime, todayISO } from '../../lib'
import { Empty, Page, Tag } from '../../ui'
import type { FundStage, Round } from '../types'
import type { FundState } from '../store'
import {
  PIPELINE_STATES, STAGE_NAME, STATE_LABEL, STATE_TONE, envelopePosition, missingAcks, money, nextRound, seedBatchStatus, useFund, useFundCan, useMeId, usePeople, useTasks,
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

/** The Fund budget meter, used on the Fund overview page. */
export function BudgetCard({ f }: { f: FundState }) {
  const env = envelopePosition(f)
  const pct = (n: number) => `${env.amount ? Math.min(100, (n / env.amount) * 100) : 0}%`
  return (
    <div className="stat" style={{ gridColumn: 'span 2' }}>
      <div className="label">Fund budget left, {env.year}</div>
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
  )
}

/** Counts of live applications by state and stage, used on the Fund overview page. */
export function PipelineTable({ f }: { f: FundState }) {
  const env = envelopePosition(f)
  const count = (state: string, stage?: FundStage) => f.applications.filter(a => a.state === state && (!stage || a.stage === stage)).length
  const fy = `${env.year.slice(0, 4)}-07-01`
  return (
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
          <tr><td className="muted">Decided this financial year</td>{STAGES.map(s => <td key={s} className="num muted">{f.register.filter(r => r.stage === s && r.decisionDate >= fy).length}</td>)}
            <td className="num muted">{f.register.filter(r => r.decisionDate >= fy).length}</td></tr>
        </tbody>
      </table>
    </div>
  )
}

/** The Fund manager's numbers page: budget, pipeline and the round timeline. */
export function FundOverview() {
  const f = useFund()
  const round = nextRound(f)
  const live = f.applications.filter(a => PIPELINE_STATES.includes(a.state))
  const intakeWaiting = f.intake.filter(i => i.status === 'received' || i.status === 'needs_attention').length
  return (
    <Page title="Fund overview" sub="The Fund budget, the pipeline and the next round, in one place.">
      <div className="stats">
        <BudgetCard f={f} />
        <div className="stat"><div className="label">In the pipeline</div><div className="kpi">{live.length}</div><div className="foot">Applications not yet decided</div></div>
        <div className="stat"><div className="label">Intake waiting</div><div className="kpi">{intakeWaiting}</div><div className="foot">Load within 2 business days of receipt</div></div>
      </div>
      <div className="fund-cols">
        <div className="stack"><PipelineTable f={f} /></div>
        <div className="stack">
          <div className="card flush pop">
            <div className="card-h"><h3>{round ? round.name : 'Next round'}</h3></div>
            {round ? <RoundTimeline r={round} /> : <Empty title="No round planned">The next round will appear here once its dates are set.</Empty>}
          </div>
        </div>
      </div>
    </Page>
  )
}

function TasksCard({ limit = 6 }: { limit?: number }) {
  const tasks = useTasks()
  const nav = useNavigate()
  const more = tasks.length - limit
  return (
    <div className="card flush pop">
      <div className="card-h"><h3>Waiting on you</h3>{tasks.length > 0 && <button className="link small" onClick={() => nav('/fund/tasks')}>See all {tasks.length} tasks</button>}</div>
      {tasks.length ? tasks.slice(0, limit).map(t => <TaskRow key={t.id} t={t} />) : <Empty title="All clear">Nothing is waiting on you in the Fund.</Empty>}
      {more > 0 && <div className="lrow small"><button className="link" onClick={() => nav('/fund/tasks')}>{more} more {more === 1 ? 'task' : 'tasks'}</button></div>}
    </div>
  )
}

function NextCouncilMeeting({ personId }: { personId: string }) {
  const f = useFund()
  const nav = useNavigate()
  const m = f.councilMeetings.filter(x => x.status === 'planned' && x.meetingDate >= todayISO()).sort((a, b) => a.meetingDate.localeCompare(b.meetingDate))[0]
  const reply = m?.replies?.[personId]
  return (
    <div className="card pop stack tight">
      <h3 style={{ fontSize: 15 }}>Next Council meeting</h3>
      {m ? (
        <>
          <div className="bold">{fmtLongDate(m.meetingDate)}{m.startTime ? `, ${fmtTime(m.startTime)}` : ''}</div>
          {m.location && <div className="small muted">{m.location}</div>}
          {m.agenda?.length ? <div className="small">{m.agenda.length} {m.agenda.length === 1 ? 'application' : 'applications'} to discuss</div> : null}
          {reply && <div><Tag tone={reply === 'accepted' ? 'teal' : reply === 'declined' ? 'outline' : 'yellow'}>{reply === 'accepted' ? 'You are coming' : reply === 'declined' ? 'You sent apologies' : 'Reply needed'}</Tag></div>}
          <div><button className="btn ghost sm" onClick={() => nav('/fund/meetings')}>Open Council meetings</button></div>
        </>
      ) : <div className="small muted">No Council meeting is planned yet. You will be invited when one is set.</div>}
    </div>
  )
}

function RoleCard({ kind }: { kind: 'member' | 'chair' | 'liaison' }) {
  const f = useFund()
  const days = f.stageSettings.filter(c => c.status === 'in_force').map(c => c.responseDays)
  const window = days.length ? (Math.min(...days) === Math.max(...days) ? `${Math.min(...days)} business days` : `${Math.min(...days)} to ${Math.max(...days)} business days, depending on the stage`) : 'the time shown on each task'
  return (
    <div className="card pop stack tight rolecard">
      <h3 style={{ fontSize: 15 }}>Your role</h3>
      {kind === 'liaison' ? (
        <ol className="small">
          <li>You attend Council meetings as a non-assessing link to the Board. You do not score or recommend.</li>
          <li>Confirm your interests before each round, and declare on any application you know of.</li>
          <li>Keep everything you see confidential. The Board decides every grant on the Council's recommendation.</li>
        </ol>
      ) : (
        <ol className="small">
          <li>Declare any interest before you see an application. If you have a conflict, you step out of it.</li>
          <li>Score each application against the published criteria, 1 to 5, and say whether you recommend it.</li>
          <li>Submit within {window} of the assessment opening.</li>
          <li>{kind === 'chair' ? 'You finalise the Council\'s recommendation once enough assessments are in.' : 'The Council chair finalises the Council\'s recommendation.'} The Board makes the decision.</li>
          <li>Keep applications, scores and discussion confidential.</li>
        </ol>
      )}
      <div className="row small" style={{ gap: 14 }}><Link to="/fund/library">Council library</Link><Link to="/fund/how">How a grant is decided</Link></div>
    </div>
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
  const chair = can('councilChair')
  const council = can('council')
  const liaison = can('boardLiaison')
  const round = nextRound(f)
  const env = envelopePosition(f)
  const batch = seedBatchStatus(f)
  const letters = f.decisions.filter(d => !d.letterSentAt)
  const live = f.applications.filter(a => PIPELINE_STATES.includes(a.state))
  const acks = missingAcks(id, f)
  const myOutcomes = f.register.filter(r => r.applicationId && r.applicantNotifiedAt && f.assessments.some(a => a.applicationId === r.applicationId && a.assessorId === id && a.status === 'submitted'))
    .sort((a, b) => b.decisionDate.localeCompare(a.decisionDate)).slice(0, 5)
  const next = tasks[0]
  const roleKind: 'member' | 'chair' | 'liaison' | null = staff ? null : chair ? 'chair' : council ? 'member' : liaison ? 'liaison' : null
  const sub = staff ? 'What is waiting on you first. The numbers are on the Fund overview page.'
    : chair ? 'Your assessments, the recommendations to finalise and the next Council meeting.'
    : council ? 'Your assessments and the next Council meeting. The Board decides every grant; the Council advises.'
    : liaison ? 'The next Council meeting and what to confirm before it.'
    : 'Your Fund tasks and the round timeline.'

  return (
    <Page title="Welcome back," accent={`${me?.firstName ?? ''}.`} sub={sub}
      actions={next && <button className="btn" onClick={() => nav(next.to)}>{staff ? 'Review next' : 'Start next task'}</button>}>

      {(council || liaison) && acks.length > 0 && (
        <div className="alert warn small">
          <span>Before you can see applications, acknowledge {acks.length === 1 ? 'one Council document' : `${acks.length} Council documents`}: {acks.map(d => d.name).join(', ')}.</span>
          <button className="btn sm" onClick={() => nav('/fund/library')}>Open the library</button>
        </div>
      )}

      <div className="fund-cols">
        <div className="stack">
          <TasksCard />

          {!staff && council && (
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

          {staff && (
            <div className="card flush pop">
              <div className="card-h"><h3>Letters to send</h3><span className="small muted">Within 3 business days of the decision</span></div>
              {letters.length ? letters.map(d => {
                const a = f.applications.find(x => x.id === d.applicationId)
                return (
                  <div key={d.id} className="lrow click" onClick={() => nav(`/fund/applications/${d.applicationId}/letters`)}>
                    <div className="grow"><div className="title">{a?.projectTitle}</div><div className="small muted">Board decision {fmtDate(d.decidedOn)}: {d.outcome}</div></div>
                  </div>
                )
              }) : <div className="lrow small muted">No outcome letters are waiting.</div>}
            </div>
          )}
        </div>

        <div className="stack">
          {roleKind && <RoleCard kind={roleKind} />}
          {(council || liaison) && <NextCouncilMeeting personId={id} />}

          {staff && (
            <div className="card pop stack tight click" onClick={() => nav('/fund/overview')} role="link">
              <h3 style={{ fontSize: 15 }}>Fund overview</h3>
              <div><span className="bold">{money(env.remaining)}</span> <span className="small muted">of {money(env.amount)} left in {env.year}</span></div>
              <div className="small">{live.length} {live.length === 1 ? 'application' : 'applications'} in the pipeline, {money(env.pending)} waiting for the Board</div>
              <div className="small"><Link to="/fund/overview" onClick={e => e.stopPropagation()}>Budget, pipeline and timeline</Link></div>
            </div>
          )}

          {staff && (
            <div className="card pop stack tight">
              <h3 style={{ fontSize: 15 }}>Seed batch for the Board</h3>
              {batch.waiting.length ? (
                <>
                  <div>{batch.waiting.length} Seed {batch.waiting.length === 1 ? 'recommendation is' : 'recommendations are'} final and waiting for a Fund decision resolution.</div>
                  <div className="small muted">{batch.rule}{batch.proposeBy ? `, so by ${fmtDate(batch.proposeBy)}` : ''}.</div>
                  {batch.due ? <Tag tone="yellow">Batch due now</Tag> : null}
                </>
              ) : <div className="small muted">No Seed recommendations are waiting. {batch.rule}.</div>}
              {f.batches.filter(b => b.status !== 'closed').map(b => (
                <div key={b.id} className="small">
                  {b.status === 'ready' ? 'Batch ready for the company secretary' : b.route === 'meeting' ? 'Placed on a Board agenda' : 'Batch sent'}: {b.applicationIds.length} {b.applicationIds.length === 1 ? 'item' : 'items'}
                  {' · '}<Tag tone={b.status === 'ready' ? 'outline' : 'yellow'}>{b.status === 'ready' ? 'Ready' : b.status === 'sent' ? 'Sent' : 'Open'}</Tag>
                  {b.closesAt ? <> · closes by {fmtDate(b.closesAt)}</> : null}
                </div>
              ))}
            </div>
          )}

          {(staff || council) && (
            <div className="card flush pop">
              <div className="card-h"><h3>{round ? round.name : 'Next round'}</h3>{round && <Tag tone="soft">{STAGE_NAME[round.stages[0]]} and {STAGE_NAME[round.stages[1]]}</Tag>}</div>
              {round ? <RoundTimeline r={round} /> : <Empty title="No round planned">The next round will appear here once its dates are set.</Empty>}
              <div className="lrow small muted">Seed runs all year, with no rounds.</div>
            </div>
          )}

          <div className="alert info small">
            <span>The Board decides every grant. The Children's Theatre Advisory Council recommends, and Fund staff administer. <Link to="/fund/how">How a grant is decided</Link></span>
          </div>
        </div>
      </div>
    </Page>
  )
}
