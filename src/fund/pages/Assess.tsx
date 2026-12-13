// Council assessment screens (build step 3).
// /fund/assess: the member's assigned list. /fund/assess/:id: the declaration gate
// first, then the Seed form (Recommend / Do not recommend / More information
// needed, plus a comment) or the scored form for Development and Presentation
// (each criterion from the criteria version frozen on the application, with its
// guidance and score descriptors). Members see the panel's views only after they
// submit their own (plan section 4.2, step 8).
import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Lock, ShieldCheck } from 'lucide-react'
import { fmtDate, fmtDateTime, nowISO } from '../../lib'
import { missedPitch } from '../pitch'
import { JourneyStrip, NextStepBox } from '../Journey'
import { toast, useStore } from '../../store'
import { Check, Empty, Field, Page, Tag, confirmDialog } from '../../ui'
import type { Assessment, FundApplication, SeedView } from '../types'
import { ApplicationGate, NotAvailable } from '../DeclarationGate'
import {
  RECOMMENDATION_LABEL, STAGE_NAME, VIEW_LABEL, assess, finalRecommendation, canSeeCard, criteriaFor, declStatus, findApp, fundCan, isAssigned, missingAcks, money, nameOf, orgOf, roundConfirmationNeeded,
  ruleResult, ruleText, settingsFor, useFund, useFundCan, useMeId, type FundState,
} from '../store'

type RowState = { label: string; tone: string; group: 'todo' | 'waiting' | 'done' }

/** Where the current member stands on one assigned application. */
function rowState(personId: string, app: FundApplication, f: FundState): RowState {
  const ds = declStatus(personId, app, f)
  const mine = f.assessments.find(a => a.applicationId === app.id && a.assessorId === personId)
  if (ds === 'step_out' || ds === 'excluded') return { label: 'Stepped out', tone: 'outline', group: 'done' }
  if (ds === 'unsure') return { label: 'Unsure, waiting for the resolver', tone: 'yellow', group: 'waiting' }
  if (ds === 'none' || ds === 'redeclare') {
    if (roundConfirmationNeeded(personId, app, f)) return { label: 'Confirm your interests first', tone: 'yellow', group: 'todo' }
    return { label: ds === 'redeclare' ? 'Declare again' : 'Declare', tone: 'yellow', group: 'todo' }
  }
  if (mine?.status === 'submitted') return { label: `Submitted ${fmtDate(mine.submittedAt)}`, tone: 'teal', group: 'done' }
  if (missingAcks(personId, f).length) return { label: 'Acknowledge Council documents', tone: 'yellow', group: 'todo' }
  if (app.state === 'in_assessment') return mine ? { label: 'Draft saved', tone: 'blue', group: 'todo' } : { label: 'To assess', tone: 'yellow', group: 'todo' }
  if (app.state === 'invited') return { label: 'Assessment not open yet', tone: 'soft', group: 'waiting' }
  return { label: 'Closed to assessment', tone: 'outline', group: 'done' }
}

export function AssessList() {
  const f = useFund()
  const id = useMeId()
  const board = useStore(s => s.people)
  const can = useFundCan()
  const nav = useNavigate()
  const rows = f.assignments.filter(a => a.personId === id)
    .map(a => ({ a, app: findApp(a.applicationId, f)! }))
    .filter(x => x.app && canSeeCard(id, x.app, f, board))
    .map(x => ({ ...x, st: rowState(id, x.app, f) }))
    .sort((x, y) => x.a.dueOn.localeCompare(y.a.dueOn))
  const todo = rows.filter(r => r.st.group === 'todo')
  const toFinalise = can('councilChair') ? f.applications.filter(a => a.state === 'in_assessment' && canSeeCard(id, a, f, board)) : []

  const table = (title: string, list: typeof rows, empty: string) => (
    <div className="card flush pop">
      <div className="card-h"><h3>{title}</h3><span className="small muted">{list.length}</span></div>
      {list.length ? (
        <table className="tbl">
          <thead><tr><th>Application</th><th>Stage and amount</th><th>Where you are</th><th>Due</th></tr></thead>
          <tbody>
            {list.map(({ a, app, st }) => {
              const clear = declStatus(id, app, f) === 'clear'
              const flagged = f.exclusions.some(e => e.applicationId === app.id && e.personId === id && e.proposed && !e.liftedAt)
              return (
                <tr key={a.id} className="click" onClick={() => nav(`/fund/assess/${app.id}`)}>
                  <td><div className="bold applicant-text">{app.card.projectTitle}</div><div className="small muted applicant-text">{app.card.organisationName}</div></td>
                  <td className="small">{clear ? `${STAGE_NAME[app.stage]}, ${money(app.amountRequested)}` : <span className="muted">{['step_out', 'excluded'].includes(declStatus(id, app, f)) ? 'Not shown' : 'Shown after you declare'}</span>}</td>
                  <td><div className="row wrap" style={{ gap: 6 }}><Tag tone={st.tone}>{st.label}</Tag>{flagged && <Tag tone="hot">Possible conflict flagged</Tag>}{a.role === 'panel_lead' && <Tag tone="soft">Panel lead</Tag>}</div></td>
                  <td className="small nowrap">{st.group === 'done' ? '' : fmtDate(a.dueOn)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      ) : <Empty title={empty} />}
    </div>
  )

  return (
    <Page title="My assessments" sub="Applications assigned to you. Declare on each one before you see more than the organisation, project title, key people and partners."
      actions={todo.length ? <button className="btn" onClick={() => nav(`/fund/assess/${todo[0].app.id}`)}>Start next task</button> : undefined}>
      <div className="stack">
        {table('To do', todo, 'Nothing waiting on you')}
        {toFinalise.length > 0 && (
          <div className="card flush pop">
            <div className="card-h"><h3>Recommendations for you to finalise</h3><span className="small muted">Council chair</span></div>
            {toFinalise.map(app => {
              const rr = ruleResult(app, f)
              const ready = rr.outcome !== 'not_enough'
              return (
                <div key={app.id} className="lrow click" onClick={() => nav(`/fund/applications/${app.id}/recommendation`)}>
                  <div className="grow"><div className="title applicant-text">{app.card.projectTitle}</div><div className="small muted applicant-text">{app.card.organisationName}</div></div>
                  <span className="small">{declStatus(id, app, f) === 'clear' ? rr.summary : 'Declare to see the panel'}</span>
                  <Tag tone={ready ? 'yellow' : 'soft'}>{ready ? 'Ready to finalise' : 'Waiting for assessments'}</Tag>
                </div>
              )
            })}
          </div>
        )}
        {table('Waiting', rows.filter(r => r.st.group === 'waiting'), 'Nothing waiting on others')}
        {table('Done', rows.filter(r => r.st.group === 'done'), 'Nothing finished yet')}
        <div className="small muted">If an applicant approaches you about their application, refer them to Fund staff and tell the Fund manager. Approaches are logged on the application.</div>
      </div>
    </Page>
  )
}

export default function AssessPage() {
  const { id } = useParams()
  const f = useFund()
  const me = useMeId()
  const app = findApp(id, f)
  // Only an assigned Council member assesses. Anything else gets the same "not available" message.
  if (!app || !isAssigned(me, app.id, f) || !fundCan(me, 'council', f)) return <NotAvailable />
  return <ApplicationGate app={app}><AssessBody app={app} /></ApplicationGate>
}

const KV = ({ rows }: { rows: [string, ReactNode][] }) => (
  <div className="kv">{rows.map(([k, v]) => [<div key={k + 'k'} className="k">{k}</div>, <div key={k + 'v'}>{v}</div>])}</div>
)

/** What a Council member sees of the application: the Council view, never contacts or staff-only notes. */
function Material({ app, f }: { app: FundApplication; f: FundState }) {
  const org = orgOf(app, f)
  const cs = criteriaFor(app, f), st = settingsFor(app, f)
  const round = f.rounds.find(r => r.id === app.roundId)
  const earlier = f.fundedProjects.filter(p => p.organisationId === app.organisationId)
  const prev = app.previousApplicationId ? f.recommendations.find(r => r.applicationId === app.previousApplicationId && r.status === 'final') : undefined
  return (
    <div className="stack">
      <div className="card flush pop">
        <div className="card-h"><h3>The application</h3><span className="small muted">{app.reference}</span></div>
        <KV rows={[
          ['Organisation', <span className="applicant-text">{org?.legalName ?? app.card.organisationName}</span>],
          ['State and type', `${org?.state ?? ''}, ${org?.orgType === 'commercial' ? 'commercial' : org?.orgType === 'statutory' ? 'statutory body' : 'not for profit'}${org?.allianceMember ? ', Alliance member' : ''}`],
          ['Earlier Fund grants', earlier.length ? earlier.map(p => `${p.projectTitle} (${STAGE_NAME[p.stage]}, ${money(p.amountApproved)})`).join('; ') : 'None'],
          ['Stage', STAGE_NAME[app.stage]],
          ['Amount requested', money(app.amountRequested)],
          ...(round ? [['Round', round.name] as [string, ReactNode]] : []),
          ['Key people', <span className="applicant-text">{app.card.keyPeople.join('\n')}</span>],
          ['Partners', <span className="applicant-text">{app.card.partnerNames.join('\n') || 'None given'}</span>],
          ['Fixed for this application', `Criteria version ${cs.version} and ${STAGE_NAME[app.stage]} settings version ${st.version}, in force when it was received on ${fmtDate(app.receivedAt)}`],
        ]} />
      </div>
      <div className="card pop stack tight">
        <h3 style={{ fontSize: 15 }}>About the project</h3>
        <div className="applicant-text">{app.summary}</div>
      </div>
      {app.conversation?.note && (
        <div className="card pop stack tight">
          <h3 style={{ fontSize: 15 }}>{app.conversation.type === 'pitch' ? 'Pitch' : 'Seed chat'}: what was said</h3>
          <div className="small muted">Recorded by Fund staff, {fmtDate(app.conversation.heldAt)}. A record of the conversation, with no merit opinion.</div>
          <div className="applicant-text">{app.conversation.note}</div>
        </div>
      )}
      {prev && <div className="card pop stack tight"><h3 style={{ fontSize: 15 }}>Reasons given on the earlier application</h3><div className="applicant-text">{prev.reasons}</div></div>}
    </div>
  )
}

function AssessBody({ app }: { app: FundApplication }) {
  const f = useFund()
  const me = useMeId()
  const st = settingsFor(app, f), cs = criteriaFor(app, f)
  const crit = cs.criteria.filter(c => c.stages.includes(app.stage))
  const mine = f.assessments.find(a => a.applicationId === app.id && a.assessorId === me)
  const submitted = mine?.status === 'submitted'
  const open = app.state === 'in_assessment' && !submitted
  const myDecl = f.declarations.filter(d => d.applicationId === app.id && d.personId === me).sort((a, b) => b.attestedAt.localeCompare(a.attestedAt))[0]
  const missed = missedPitch(me, app.id, f)
  const [form, setForm] = useState<Pick<Assessment, 'seedView' | 'scores' | 'overallView' | 'comment' | 'applicantFeedback' | 'missedPitchAttestedAt'>>({
    missedPitchAttestedAt: mine?.missedPitchAttestedAt, seedView: mine?.seedView, scores: mine?.scores ?? {}, overallView: mine?.overallView, comment: mine?.comment ?? '', applicantFeedback: mine?.applicantFeedback ?? '',
  })
  const scored = st.method === 'scored'
  const scoredCount = crit.filter(c => form.scores[c.id]?.score).length
  const avg = scoredCount ? Math.round((crit.reduce((t, c) => t + (form.scores[c.id]?.score ?? 0), 0) / scoredCount) * 10) / 10 : undefined
  const complete = (scored ? scoredCount === crit.length && !!form.overallView && !!form.comment.trim() : !!form.seedView && !!form.comment.trim()) && (!missed || !!form.missedPitchAttestedAt)
  const setScore = (cid: string, patch: Partial<{ score: number; comment: string }>) =>
    setForm({ ...form, scores: { ...form.scores, [cid]: { ...{ score: 0, comment: '' }, ...form.scores[cid], ...patch } } })
  const missing = [
    ...(missed && !form.missedPitchAttestedAt ? ['confirm you have caught up on the pitch'] : []),
    ...(scored ? [...(scoredCount < crit.length ? [`score ${crit.length - scoredCount} more ${crit.length - scoredCount === 1 ? 'criterion' : 'criteria'}`] : []), ...(!form.overallView ? ['choose your overall recommendation'] : [])]
      : (!form.seedView ? ['choose your view'] : [])),
    ...(!form.comment.trim() ? ['write your reasons'] : []),
  ]
  const save = () => { if (assess(app.id, form)) toast('Draft saved. Only you can see it.') }
  const submit = async () => {
    if (!(await confirmDialog('Submit your assessment?', 'Once submitted it is locked. Only the Council chair can reopen it. You will then see the panel\'s views.', 'Submit assessment'))) return
    assess(app.id, form, true)
  }

  return (
    <Page title={app.projectTitle} sub={<><span className="applicant-text">{app.card.organisationName}</span> · {STAGE_NAME[app.stage]} · {money(app.amountRequested)}</>}
      actions={undefined}>
      <JourneyStrip app={app} />
      {!open && <NextStepBox app={app} />}
      {(() => {
        const rec = finalRecommendation(app.id, f)
        const dec = f.decisions.find(d => d.applicationId === app.id)
        if (!rec) return null
        return (
          <div className="alert info small">
            <span><b>Council recommendation:</b> {RECOMMENDATION_LABEL[rec.recommendation]}{rec.amount ? `, ${money(rec.amount)}` : ''}.
              {dec ? <> <b>Board decision:</b> {dec.outcome === 'approved' ? 'approved' : dec.outcome}, {fmtDate(dec.decidedOn)}.</> : ' The Board has not decided yet.'}</span>
          </div>
        )
      })()}
      <div className="rechead">
        <Tag tone="teal"><ShieldCheck size={13} />You declared no conflict{myDecl ? `, ${fmtDateTime(myDecl.attestedAt)}` : ''}</Tag>
        {submitted ? <Tag tone="teal">Assessment submitted {fmtDate(mine!.submittedAt)}</Tag> : app.state === 'in_assessment' ? <Tag tone={mine ? 'blue' : 'yellow'}>{mine ? 'Draft saved' : 'Not started'}</Tag> : <Tag tone="soft">Assessment not open</Tag>}
        <Link className="link small" to="/fund/assess">Back to my assessments</Link>
      </div>
      <div className="assess-grid">
        <Material app={app} f={f} />
        <div className="stack">
          {!submitted && app.state !== 'in_assessment' && (
            <div className="card pop"><Empty title="Assessment is not open yet">{app.state === 'invited' ? 'Assessment opens once the conversation note is recorded and enough of the panel has declared no conflict.' : 'This application is no longer open for assessment.'}</Empty></div>
          )}
          {open && missed && (
            <div className="card pop stack tight">
              <div className="alert warn small">You were not at this pitch ({missed.session.title}). You can still assess it once you have caught up.</div>
              <Check checked={!!form.missedPitchAttestedAt} onChange={v => setForm({ ...form, missedPitchAttestedAt: v ? nowISO() : undefined })}>
                I have {missed.session.recordingAvailable ? 'watched the recording of the pitch or ' : ''}read the pitch note in full
              </Check>
            </div>
          )}
          {open && !scored && <SeedForm form={form} setForm={setForm} />}
          {open && scored && (
            <>
              <div className="card pop stack tight">
                <div className="spread"><h3 style={{ fontSize: 15 }}>Score each criterion</h3><span className="small muted">{scoredCount} of {crit.length} scored{avg !== undefined ? `, your average ${avg} of ${cs.scaleMax}` : ''}</span></div>
                <div className="small">Criteria version {cs.version}, scale {cs.scaleMin} to {cs.scaleMax}. Choose the description that best fits the proposal. Judge the proposal, not the size of the company.</div>
                <Link className="link small" to="/fund/library">Open the assessment guide</Link>
              </div>
              {crit.map(c => {
                const sc = form.scores[c.id]?.score ?? 0
                return (
                  <div key={c.id} className="card pop stack tight">
                    <div className="spread"><span className="bold">{c.label}</span><span className="small muted">{sc ? `${sc} of ${cs.scaleMax}` : 'Not scored'}</span></div>
                    <div className="small muted">{c.guidance}</div>
                    <div className="scorescale" role="radiogroup" aria-label={c.label}>
                      {Array.from({ length: cs.scaleMax - cs.scaleMin + 1 }, (_, i) => cs.scaleMin + i).map(n => (
                        <label key={n} className={`scoreopt ${sc === n ? 'on' : ''}`}>
                          <input type="radio" name={`score-${c.id}`} checked={sc === n} onChange={() => setScore(c.id, { score: n })} aria-label={`${n}: ${c.descriptors[n]}`} />
                          <span className="n">{n}</span><span className="d">{c.descriptors[n]}</span>
                        </label>
                      ))}
                    </div>
                    <Field label="Comment on this criterion (optional)"><textarea rows={2} value={form.scores[c.id]?.comment ?? ''} onChange={e => setScore(c.id, { comment: e.target.value })} /></Field>
                  </div>
                )
              })}
              <div className="card pop stack">
                <h3 style={{ fontSize: 15 }}>Your overall recommendation</h3>
                <div className="stack tight" role="radiogroup" aria-label="Overall recommendation">
                  {(['recommend', 'do_not_recommend'] as const).map(v => (
                    <label key={v} className={`declopt ${form.overallView === v ? 'on' : ''}`}><input type="radio" name="overall" checked={form.overallView === v} onChange={() => setForm({ ...form, overallView: v })} /><span className="bold">{VIEW_LABEL[v]}</span></label>
                  ))}
                </div>
                <CommentFields form={form} setForm={setForm} />
                <div className="small muted">How the rule works for this application: {ruleText(st, cs.scaleMax)}</div>
              </div>
            </>
          )}
          {submitted && <MyAssessment a={mine!} app={app} f={f} />}
          <PanelViews app={app} />
        </div>
      </div>
      {open && (
        <div className="submitbar" role="region" aria-label="Submit your assessment">
          <div className="grow small">{scored && <span className="bold">{scoredCount} of {crit.length} scored{avg !== undefined ? `, your average ${avg}` : ''}. </span>}{missing.length ? <>To submit: {missing.join(', ')}.</> : <span className="bold">Ready to submit.</span>}</div>
          <button className="btn ghost" onClick={save}>Save draft</button>
          <button className="btn" disabled={!complete} onClick={submit}>Submit assessment</button>
        </div>
      )}
    </Page>
  )
}

type FormState = Pick<Assessment, 'seedView' | 'scores' | 'overallView' | 'comment' | 'applicantFeedback'>

function CommentFields({ form, setForm }: { form: FormState; setForm: (f: FormState) => void }) {
  return (
    <>
      <Field label="Your reasons" hint="Required. Seen by the panel after they submit, the Council chair and Fund staff. Not sent to the applicant.">
        <textarea rows={4} value={form.comment} onChange={e => setForm({ ...form, comment: e.target.value })} />
      </Field>
      <Field label="Feedback for the applicant (optional)" hint="May be passed to the applicant without your name.">
        <textarea rows={2} value={form.applicantFeedback ?? ''} onChange={e => setForm({ ...form, applicantFeedback: e.target.value })} />
      </Field>
    </>
  )
}

function SeedForm({ form, setForm }: { form: FormState; setForm: (f: FormState) => void }) {
  const opt = (v: SeedView, sub: string) => (
    <label className={`declopt ${form.seedView === v ? 'on' : ''}`}>
      <input type="radio" name="seedview" checked={form.seedView === v} onChange={() => setForm({ ...form, seedView: v })} />
      <span><span className="bold">{VIEW_LABEL[v]}</span><span className="small muted" style={{ display: 'block' }}>{sub}</span></span>
    </label>
  )
  return (
    <div className="card pop stack">
      <div><h3 style={{ fontSize: 15 }}>Seed: your view</h3><div className="small muted">Seed requests are not scored. Give your view and the reasons for it.</div></div>
      <div className="stack tight" role="radiogroup" aria-label="Your view">
        {opt('recommend', 'The idea is ready for a Seed grant.')}
        {opt('do_not_recommend', 'The request should not be funded at this stage.')}
        {opt('more_information', 'You need an answer from the applicant first. Your question goes through Fund staff, and the reply clock pauses.')}
      </div>
      <CommentFields form={form} setForm={setForm} />
    </div>
  )
}

function MyAssessment({ a, app, f }: { a: Assessment; app: FundApplication; f: FundState }) {
  const cs = criteriaFor(app, f)
  const crit = cs.criteria.filter(c => c.stages.includes(app.stage))
  return (
    <div className="card flush pop">
      <div className="card-h"><h3>Your assessment</h3><Tag tone="teal">Submitted {fmtDateTime(a.submittedAt)}</Tag></div>
      <KV rows={[
        ['Your view', VIEW_LABEL[(a.seedView ?? a.overallView)!]],
        ...crit.filter(c => a.scores[c.id]).map(c => [c.label, `${a.scores[c.id].score} of ${cs.scaleMax}${a.scores[c.id].comment ? `. ${a.scores[c.id].comment}` : ''}`] as [string, ReactNode]),
        ['Your reasons', <span className="applicant-text">{a.comment}</span>],
        ...(a.applicantFeedback ? [['Feedback for the applicant', <span className="applicant-text">{a.applicantFeedback}</span>] as [string, ReactNode]] : []),
      ]} />
      <div className="small muted" style={{ padding: '10px 20px', borderTop: '1px solid var(--line)' }}>Submitted assessments are locked. Ask the Council chair if it needs to be reopened.</div>
    </div>
  )
}

/**
 * The panel's views. Fund staff and the Council chair see them; a Council member
 * sees them only after submitting their own (unless the stage settings say otherwise).
 */
export function PanelViews({ app, title = 'The panel\'s views' }: { app: FundApplication; title?: string }) {
  const f = useFund()
  const me = useMeId()
  const can = useFundCan()
  const st = settingsFor(app, f), cs = criteriaFor(app, f)
  const crit = cs.criteria.filter(c => c.stages.includes(app.stage))
  const mineSubmitted = f.assessments.some(a => a.applicationId === app.id && a.assessorId === me && a.status === 'submitted')
  // An assessor on this panel (the chair included) sees the others only after submitting. The chair, when not on the panel, sees them to finalise.
  const onPanel = f.assignments.some(a => a.applicationId === app.id && a.personId === me)
  const allowed = can('fundStaff') || (onPanel ? mineSubmitted || st.seeOthersBeforeSubmit : can('councilChair'))
  if (!allowed) {
    return (
      <div className="card pop gate-locked">
        <Lock size={20} />
        <div className="stack tight"><div className="bold">{title}</div><div className="small">You can see the other members' assessments once you have submitted yours. This keeps each view independent.</div></div>
      </div>
    )
  }
  const panel = f.assignments.filter(a => a.applicationId === app.id)
  const done = f.assessments.filter(a => a.applicationId === app.id && a.status === 'submitted')
  const scored = st.method === 'scored'
  return (
    <div className="stack">
      <div className="card flush pop">
        <div className="card-h"><h3>{title}</h3><span className="small muted">{done.length} of {panel.filter(a => !['step_out', 'excluded'].includes(declStatus(a.personId, app, f))).length} submitted</span></div>
        <table className="tbl">
          <thead><tr><th>Member</th><th>Status</th>{scored && crit.map(c => <th key={c.id} className="num crit-h">{c.label}</th>)}<th>View</th></tr></thead>
          <tbody>
            {panel.map(p => {
              const a = f.assessments.find(x => x.applicationId === app.id && x.assessorId === p.personId)
              const ds = declStatus(p.personId, app, f)
              const out = ds === 'step_out' || ds === 'excluded'
              const sub = a?.status === 'submitted'
              return (
                <tr key={p.id}>
                  <td className="bold">{nameOf(p.personId)}{p.personId === me && <span className="small muted"> (you)</span>}</td>
                  <td>{out ? <Tag tone="outline">Stepped out</Tag> : ds === 'unsure' ? <Tag tone="yellow">Unsure, waiting</Tag> : ds === 'none' || ds === 'redeclare' ? <Tag tone="yellow">Not declared yet</Tag> : sub ? <Tag tone="teal">Submitted</Tag> : a ? <Tag tone="blue">Draft</Tag> : <Tag tone="yellow">Not started</Tag>}</td>
                  {scored && crit.map(c => <td key={c.id} className="num">{sub ? a!.scores[c.id]?.score ?? '' : ''}</td>)}
                  <td className="small">{sub ? VIEW_LABEL[(a!.seedView ?? a!.overallView)!] : ''}</td>
                </tr>
              )
            })}
            {scored && done.length > 0 && (
              <tr><td className="muted">Average</td><td />{crit.map(c => <td key={c.id} className="num bold">{(done.reduce((t, a) => t + (a.scores[c.id]?.score ?? 0), 0) / done.length).toFixed(1)}</td>)}<td /></tr>
            )}
          </tbody>
        </table>
      </div>
      {done.map(a => (
        <div key={a.id} className="card pop stack tight">
          <div className="spread"><span className="bold">{nameOf(a.assessorId)}: {VIEW_LABEL[(a.seedView ?? a.overallView)!]}</span><span className="small muted">{fmtDateTime(a.submittedAt)}</span></div>
          <div className="applicant-text">{a.comment}</div>
          {scored && crit.some(c => a.scores[c.id]?.comment) && <div className="small">{crit.filter(c => a.scores[c.id]?.comment).map(c => <div key={c.id}><span className="bold">{c.label}: </span>{a.scores[c.id].comment}</div>)}</div>}
          {a.applicantFeedback && <div className="small"><span className="bold">Feedback for the applicant: </span>{a.applicantFeedback}</div>}
        </div>
      ))}
    </div>
  )
}
