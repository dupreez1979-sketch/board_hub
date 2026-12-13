// The application record. Opened only through the shared declaration gate.
// Tabs: Summary, Eligibility, Conversation, Declarations, Assessments,
// Recommendation, Board, Letters, History. One pink main action, which depends
// on the state and the person's role. Nobody here approves a grant: the Board
// decides, and its decision is only copied in from the Board's own record.
import { useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { fmtDate, fmtDateTime, todayISO } from '../../lib'
import { Empty, Field, Menu, Modal, Page, Tabs, Tag, confirmDialog, type MenuItem } from '../../ui'
import { toast } from '../../store'
import type { AppState, CheckResult, DecisionOutcome, FundApplication, FundDecision, LetterCode, RecommendationKind } from '../types'
import { ApplicationGate, NotAvailable } from '../DeclarationGate'
import { stepUp } from '../StepUp'
import { eligibilityTests } from '../seed'
import { letterTemplates, OUTCOME_CODES } from '../letters'
import {
  CATEGORY_LABEL, DECL_LABEL, RECOMMENDATION_LABEL, ROLE_LABEL, STAGE_NAME, STATE_LABEL, STATE_TONE, confirmExclusion, criteriaFor, declStatus, envelopePosition,
  escalationFlags, finalRecommendation, findApp, finaliseRecommendation, fundCan, fundRolesOf, isAssigned, money, nameOf, orgOf, recordBoardDecision, resolveUnsure,
  ruleResult, ruleText, settingsFor, submitToBoard, useFund, useFundCan, useMeId, type FundState,
} from '../store'
import { PanelViews } from './Assess' // step 3: members' views on the recommendation screen
import {
  LETTER_STATES, addPanelMember, closeIneligible, discardLetter, draftLetter, invite, openAssessment, panelReadiness, putOnHold, recordConversation, resume, returnToAssessment,
  sendLetter, sendReminder, setCheck, startScreening, updateLetter, withdraw,
} from '../workflow'
import { missedPitch, slotFor } from '../pitch'
import { nextStep, routeReason, scoringInWords } from '../journey'
import { JourneyStrip, NextStepBox } from '../Journey'

type TabId = 'summary' | 'eligibility' | 'conversation' | 'declarations' | 'assessments' | 'recommendation' | 'board' | 'letters' | 'history'
const ALL_TABS: { id: TabId; label: string; staffOnly?: boolean }[] = [
  { id: 'summary', label: 'Summary' }, { id: 'eligibility', label: 'Eligibility', staffOnly: true }, { id: 'conversation', label: 'Conversation' },
  { id: 'declarations', label: 'Declarations' }, { id: 'assessments', label: 'Assessments' }, { id: 'recommendation', label: 'Recommendation' },
  { id: 'board', label: 'Board' }, { id: 'letters', label: 'Letters', staffOnly: true }, { id: 'history', label: 'History', staffOnly: true },
]
const RESULT_LABEL: Record<CheckResult, string> = { pass: 'Pass', fail: 'Fail', unclear: 'Not yet checked', not_applicable: 'Not applicable' }
const RESULT_TONE: Record<CheckResult, string> = { pass: 'teal', fail: 'hot', unclear: 'yellow', not_applicable: 'outline' }
const OUTCOME_TONE: Record<DecisionOutcome, string> = { approved: 'teal', declined: 'outline', deferred: 'yellow' }

export default function ApplicationRecord() {
  const { id } = useParams()
  const f = useFund()
  const me = useMeId()
  const can = useFundCan()
  const app = findApp(id, f)
  if (!app) return <NotAvailable />
  // Council members (not staff or the chair) have one page per application: their assessment page.
  if (can('council') && !can('fundStaff') && !can('councilChair') && isAssigned(me, app.id, f)) return <Navigate to={`/fund/assess/${app.id}`} replace />
  return <ApplicationGate app={app}><Record app={app} /></ApplicationGate>
}

function Record({ app }: { app: FundApplication }) {
  const { tab: tabParam } = useParams()
  const f = useFund()
  const me = useMeId()
  const can = useFundCan()
  const nav = useNavigate()
  const staff = can('fundStaff'), chair = can('councilChair'), bridge = can('boardBridge')
  const tabs = ALL_TABS.filter(t => staff || !t.staffOnly)
  const tab: TabId = tabs.some(t => t.id === tabParam) ? tabParam as TabId : 'summary'
  const setTab = (t: TabId) => nav(`/fund/applications/${app.id}${t === 'summary' ? '' : `/${t}`}`, { replace: true })
  const [modal, setModal] = useState<'' | 'invite' | 'hold' | 'withdraw'>('')
  const org = orgOf(app, f)
  const flags = escalationFlags(app, f)
  const round = f.rounds.find(r => r.id === app.roundId)
  const draft = f.boardDrafts.find(d => d.applicationId === app.id && d.status !== 'submitted')
  const decision = f.decisions.find(d => d.applicationId === app.id)
  const outcomeDraft = f.letters.find(l => l.applicationId === app.id && l.status === 'draft' && OUTCOME_CODES.includes(l.templateCode))
  const draftLetters = f.letters.filter(l => l.applicationId === app.id && l.status === 'draft')
  const myAssessment = f.assessments.find(a => a.applicationId === app.id && a.assessorId === me)
  const assigned = f.assignments.some(a => a.applicationId === app.id && a.personId === me)

  // The one pink main action for this person and state.
  let main: { label: string; run: () => void } | null = null
  const go = (t: TabId) => () => setTab(t)
  if (staff) {
    const anyFail = app.eligibility.some(e => e.result === 'fail')
    const allPass = eligibilityTests.filter(t => t.stages.includes(app.stage)).every(t => ['pass', 'not_applicable'].includes(app.eligibility.find(e => e.testCode === t.code)?.result ?? ''))
    if (app.state === 'received') main = { label: 'Start screening', run: () => { if (startScreening(app.id)) setTab('eligibility') } }
    else if (app.state === 'screening') main = anyFail && can('fundManager') ? { label: 'Close as ineligible', run: () => closeIneligible(app.id) }
      : allPass ? { label: app.stage === 'seed' ? 'Invite to a Seed chat' : 'Invite to pitch', run: () => setModal('invite') } : tab === 'eligibility' ? null : { label: 'Check eligibility', run: go('eligibility') }
    else if (app.state === 'on_hold') main = { label: 'Information received, resume', run: () => resume(app.id) }
    else if (app.state === 'invited') {
      const ps = slotFor(app.id, f), r = panelReadiness(app, f)
      if (ps && !ps.slot.attendance) main = ps.session.date <= todayISO() ? { label: 'Record who attended', run: () => nav(`/fund/pitches/${ps.session.id}`) } : null
      else if (r.st.conversationRequired && !app.conversation?.note) main = { label: app.stage === 'seed' ? 'Write the Seed chat note' : 'Write the pitch note', run: go('conversation') }
      else if (!r.undeclared.length && r.quorate) main = { label: 'Open assessment', run: () => openAssessment(app.id) }
    }
    else if (app.state === 'recommended' && draft?.status === 'draft') main = { label: 'Prepare for the Board', run: () => nav('/fund/board') }
    else if (['approved', 'declined', 'deferred'].includes(app.state) && outcomeDraft) main = { label: 'Check and send outcome letter', run: go('letters') }
    else if (app.state === 'deferred' && decision?.letterSentAt) main = { label: 'Return to assessment', run: () => returnToAssessment(app.id) }
  }
  if (bridge && app.state === 'recommended' && draft?.status === 'ready')
    main = { label: draft.route === 'fast' ? 'Open for voting' : 'Place on agenda', run: async () => { if (await stepUp()) submitToBoard(app.id, draft.route) } }
  // Fast route outcomes are copied back automatically when the resolution item closes; only a meeting decision is recorded by hand.
  if (bridge && app.state === 'with_board' && app.route === 'meeting') main = { label: 'Record the Board\'s decision', run: go('board') }
  // On the recommendation tab the finalise form carries the pink action itself.
  if (chair && app.state === 'in_assessment' && ruleResult(app, f).outcome !== 'not_enough') main = tab === 'recommendation' ? null : { label: 'Finalise recommendation', run: go('recommendation') }
  if (!staff && !chair && can('council') && assigned && app.state === 'in_assessment' && myAssessment?.status !== 'submitted') main = { label: 'Assess', run: () => nav(`/fund/assess/${app.id}`) }

  const step = nextStep(app, f)
  const remindable = (staff || chair) && !!step.waitingOn?.length && (app.state === 'invited' || app.state === 'in_assessment')
  const fixes = <>
    {remindable && <button className="btn ghost small" onClick={() => sendReminder(app.id, step.waitingOn!, app.state === 'invited' ? 'declare' : 'assess')}>Send reminder</button>}
    {staff && app.state === 'invited' && step.actor === 'panel' && tab !== 'declarations' && <button className="btn ghost small" onClick={go('declarations')}>Add a panel member</button>}
  </>
  const more: MenuItem[] = staff ? [
    { label: 'Put on hold: information needed', disabled: !['screening', 'in_assessment'].includes(app.state), onClick: () => setModal('hold') },
    { label: 'Close as ineligible', disabled: app.state !== 'screening' || !app.eligibility.some(e => e.result === 'fail') || !can('fundManager'), hint: 'Only for a failed published test, approved by the Fund manager', onClick: () => closeIneligible(app.id) },
    'sep',
    { label: 'Record withdrawal', disabled: ['approved', 'declined', 'closed', 'withdrawn'].includes(app.state), onClick: () => setModal('withdraw') },
  ] : []

  return (
    <Page title={app.projectTitle} sub={<><span className="applicant-text">{org?.legalName ?? app.card.organisationName}</span> · {app.reference} · {STAGE_NAME[app.stage]} · {money(app.amountRequested)}</>}
      actions={more.length > 0 ? <Menu items={more} trigger={<button className="btn ghost">More</button>} /> : undefined}>
      <JourneyStrip app={app} />
      <NextStepBox app={app} action={main && <button className="btn" onClick={main.run}>{main.label}</button>} fixes={fixes} />
      <div className="rechead">
        {app.state === 'on_hold' && <Tag tone="yellow">On hold</Tag>}
        <span className="small muted" title={routeReason(app, f)}>Board: {app.route === 'fast' ? 'vote between meetings' : 'next Board meeting'}</span>
        {round && <Link to={`/fund/rounds/${round.id}`} className="link small">{round.name}</Link>}
        {app.clockPaused && <Tag tone="yellow">Reply clock paused</Tag>}
        {flags.map(fl => <Tag key={fl} tone="hot">{fl}</Tag>)}
        {staff && draftLetters.length > 0 && <button className="link small" onClick={go('letters')}>{draftLetters.length} {draftLetters.length === 1 ? 'letter' : 'letters'} drafted, not sent</button>}
      </div>
      <Tabs value={tab} onChange={setTab} tabs={tabs.map(t => ({ id: t.id, label: t.label }))} />
      <div style={{ marginTop: 16 }}>
        {tab === 'summary' && <SummaryTab app={app} f={f} staff={staff} />}
        {tab === 'eligibility' && <EligibilityTab app={app} />}
        {tab === 'conversation' && <ConversationTab app={app} staff={staff} />}
        {tab === 'declarations' && <DeclarationsTab app={app} />}
        {tab === 'assessments' && <AssessmentsTab app={app} />}
        {tab === 'recommendation' && <RecommendationTab app={app} />}
        {tab === 'board' && <BoardTab app={app} decision={decision} />}
        {tab === 'letters' && <LettersTab app={app} />}
        {tab === 'history' && <HistoryTab app={app} />}
      </div>
      {modal === 'invite' && <InviteModal app={app} onClose={() => setModal('')} />}
      {modal === 'hold' && <TextModal title="Put on hold: information needed" label="What information is needed?" hint="This goes into letter L4 to the applicant. The reply clock pauses." yes="Put on hold" onClose={() => setModal('')} onYes={t => putOnHold(app.id, t)} />}
      {modal === 'withdraw' && <TextModal title="Record withdrawal" label="How did the applicant ask to withdraw?" hint="For example: email from the primary contact on 12 December 2026. Letter W1 is drafted." yes="Record withdrawal" onClose={() => setModal('')} onYes={t => withdraw(app.id, t)} />}
    </Page>
  )
}

function TextModal({ title, label, hint, yes, onClose, onYes }: { title: string; label: string; hint: string; yes: string; onClose: () => void; onYes: (t: string) => boolean }) {
  const [t, setT] = useState('')
  return (
    <Modal title={title} onClose={onClose} footer={<><button className="btn ghost small" onClick={onClose}>Cancel</button><button className="btn small" disabled={!t.trim()} onClick={() => onYes(t) && onClose()}>{yes}</button></>}>
      <Field label={label} hint={hint}><textarea rows={3} value={t} onChange={e => setT(e.target.value)} autoFocus /></Field>
    </Modal>
  )
}

const KV = ({ rows }: { rows: [string, ReactNode][] }) => (
  <div className="kv">{rows.map(([k, v]) => [<div key={k + 'k'} className="k">{k}</div>, <div key={k + 'v'}>{v}</div>])}</div>
)

function SummaryTab({ app, f, staff }: { app: FundApplication; f: FundState; staff: boolean }) {
  const org = orgOf(app, f)
  const contact = f.contacts.find(c => c.id === app.primaryContactId)
  const st = settingsFor(app, f), cs = criteriaFor(app, f)
  const parent = f.fundedProjects.find(p => p.id === app.parentProjectId)
  const earlier = f.register.filter(r => r.organisationName === org?.legalName && r.applicationId !== app.id)
  return (
    <div className="split">
      <div className="stack">
        <div className="card pop stack tight">
          <h3 style={{ fontSize: 15 }}>About the project</h3>
          <div className="applicant-text">{app.summary || <span className="muted">No summary given.</span>}</div>
        </div>
        <div className="card flush pop">
          <div className="card-h"><h3>Card</h3><span className="small muted">Version {app.card.cardVersion}. What everyone sees before declaring.</span></div>
          <KV rows={[['Key people', <span className="applicant-text">{app.card.keyPeople.join('\n')}</span>], ['Partners', <span className="applicant-text">{app.card.partnerNames.join('\n') || 'None'}</span>]]} />
        </div>
        {earlier.length > 0 && (
          <div className="card flush pop">
            <div className="card-h"><h3>Earlier Fund decisions for this organisation</h3></div>
            {earlier.map(r => <div key={r.id} className="lrow small"><span className="grow">{r.registerNo}: {r.projectTitle} ({STAGE_NAME[r.stage]})</span><Tag tone={OUTCOME_TONE[r.outcome]}>{r.outcome === 'approved' ? `Approved ${money(r.amountApproved)}` : r.outcome === 'declined' ? 'Declined' : 'Deferred'}</Tag></div>)}
          </div>
        )}
      </div>
      <div className="stack">
        <div className="card flush pop">
          <div className="card-h"><h3>Organisation</h3></div>
          <KV rows={[
            ['Legal name', <span className="applicant-text">{org?.legalName}</span>], ['ABN', org?.abn ?? <Tag tone="hot">None</Tag>],
            ['Type', org ? { not_for_profit: 'Not for profit', statutory: 'Statutory body', commercial: 'Commercial' }[org.orgType] : ''], ['State', org?.state ?? ''],
            ['Charity registered', org?.charityRegistered ? 'Yes' : 'No'], ['Children\'s Theatre Alliance member', org?.allianceMember ? 'Yes' : 'No'],
            ...(staff ? [['Primary contact', contact ? <span className="applicant-text">{`${contact.fullName}\n${contact.email}\n${contact.phone}`}</span> : <span className="muted">None recorded</span>] as [string, ReactNode]] : []),
          ]} />
        </div>
        <div className="card flush pop">
          <div className="card-h"><h3>Request</h3></div>
          <KV rows={[
            ['Stage', STAGE_NAME[app.stage]], ['Amount requested', money(app.amountRequested)], ['How the Board decides', routeReason(app, f)],
            ['Round', f.rounds.find(r => r.id === app.roundId)?.name ?? (app.stage === 'seed' ? 'Seed runs all year, no round' : 'Between rounds')],
            ['Received', fmtDate(app.receivedAt)], ...(app.fitReplyDueOn ? [['First reply to applicant due', fmtDate(app.fitReplyDueOn)] as [string, ReactNode]] : []),
            ...(staff ? [['Fund officer', nameOf(app.assignedOfficerId)] as [string, ReactNode]] : []),
            ['Criteria', `Version ${cs.version} (fixed when received)`], ['Stage settings', `${STAGE_NAME[app.stage]} version ${st.version} (fixed when received)`],
            ...(parent ? [['Follows', `${parent.grantReference}: ${parent.projectTitle}`] as [string, ReactNode]] : []),
            ...(app.closedReason ? [['Closed because', { ineligible: 'Failed a published eligibility test', withdrawn: 'Withdrawn by the applicant', decided: 'Board decided and letter sent' }[app.closedReason]] as [string, ReactNode]] : []),
          ]} />
        </div>
      </div>
    </div>
  )
}

function EligibilityTab({ app }: { app: FundApplication }) {
  const f = useFund()
  const editable = app.state === 'screening' || app.state === 'on_hold'
  const tests = eligibilityTests.filter(t => t.stages.includes(app.stage))
  const [ev, setEv] = useState<Record<string, string>>(() => Object.fromEntries(app.eligibility.map(e => [e.testCode, e.evidence])))
  const [saved, setSaved] = useState(false)
  const resultOf = (code: string) => app.eligibility.find(e => e.testCode === code)?.result ?? 'unclear'
  const left = tests.filter(t => resultOf(t.code) === 'unclear')
  const failed = tests.filter(t => resultOf(t.code) === 'fail')
  const save = (code: string, result: CheckResult) => { if (setCheck(app.id, code, result, ev[code] ?? '')) setSaved(true) }
  const saveAll = () => { tests.forEach(t => setCheck(app.id, t.code, resultOf(t.code), ev[t.code] ?? '')); setSaved(true); toast(left.length ? `Saved. ${left.length} ${left.length === 1 ? 'test' : 'tests'} still to check.` : 'Saved.') }
  return (
    <div className="stack">
      {editable && (failed.length ? <div className="alert warn small">{failed.length} published {failed.length === 1 ? 'test' : 'tests'} failed: {failed.map(t => t.label).join('; ')}. The Fund manager decides whether to close it as ineligible. Give the evidence for each failure.</div>
        : left.length ? <div className="alert info small">{left.length} of {tests.length} {left.length === 1 ? 'test' : 'tests'} still to check: {left.map(t => t.label).join('; ')}.</div>
        : <div className="alert ok small">All {tests.length} published tests passed. Next: invite the applicant to {app.stage === 'seed' ? 'a Seed chat' : 'pitch'}, using the button above.</div>)}
      <div className="card flush pop">
        <table className="tbl">
          <thead><tr><th>Published test</th><th>Result</th><th>Evidence</th><th>Checked by</th></tr></thead>
          <tbody>
            {tests.map(t => {
              const c = app.eligibility.find(e => e.testCode === t.code)
              const result = c?.result ?? 'unclear'
              return (
                <tr key={t.code}>
                  <td>{t.label}</td>
                  <td>{editable ? (
                    <select value={result} onChange={e => save(t.code, e.target.value as CheckResult)} style={{ width: 'auto' }} aria-label={`Result for ${t.label}`}>
                      {(Object.keys(RESULT_LABEL) as CheckResult[]).map(r => <option key={r} value={r}>{RESULT_LABEL[r]}</option>)}
                    </select>) : <Tag tone={RESULT_TONE[result]}>{RESULT_LABEL[result]}</Tag>}</td>
                  <td>{editable ? <input type="text" value={ev[t.code] ?? ''} placeholder={result === 'fail' ? 'Required for a failed test' : ''} onChange={e => { setEv({ ...ev, [t.code]: e.target.value }); setSaved(false) }}
                    onBlur={() => save(t.code, result)} /> : <span className="small">{c?.evidence || <span className="muted">None</span>}</span>}</td>
                  <td className="small">{c?.checkedBy ? nameOf(c.checkedBy) : <span className="muted">Not checked</span>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {editable && <div className="lrow spread"><span className="small muted">{saved ? 'All changes saved.' : 'Changes save as you go.'}</span><button className="btn ghost small" onClick={saveAll}>Save checks</button></div>}
      </div>
      {!editable && app.state === 'received' && <div className="small muted">Start screening to record the checks.</div>}
      <div className="small muted">Staff close an application only when a published test objectively fails, with the Fund manager's approval. Doubts about fit or quality go to the Council, and the Board decides. Also checked: overdue reporting on earlier grants ({orgOf(app, f)?.reportingOverdue ? 'overdue' : 'none overdue'}) and the "not funded" list.</div>
    </div>
  )
}

function ConversationTab({ app, staff }: { app: FundApplication; staff: boolean }) {
  const f = useFund()
  const nav = useNavigate()
  const st = settingsFor(app)
  const c = app.conversation
  const slot = slotFor(app.id, f)
  const missed = app.stage === 'seed' ? [] : f.assignments.filter(a => a.applicationId === app.id && missedPitch(a.personId, app.id, f)).map(a => a.personId)
  const [note, setNote] = useState(c?.note ?? '')
  const canWrite = staff && ['invited', 'in_assessment'].includes(app.state)
  return (
    <div className="split">
      <div className="card flush pop">
        <div className="card-h"><h3>{app.stage === 'seed' ? 'Seed chat with Fund staff' : 'Pitch to a Council panel'}</h3></div>
        <KV rows={[
          ...(slot ? [['Pitch session', <a href="#" onClick={e => { e.preventDefault(); nav(`/fund/pitches/${slot.session.id}`) }}>{slot.session.title}</a>] as [string, ReactNode],
            ['Applicant', slot.slot.applicantReply === 'confirmed' ? 'Confirmed' : slot.slot.applicantReply === 'not_sent' ? 'Not invited yet' : slot.slot.applicantReply === 'sent' ? 'Invited, no reply yet' : 'Asked for another time'] as [string, ReactNode],
            ['Panel present', slot.slot.attendance ? (slot.slot.attendance.panelPresent.map(nameOf).join(', ') || 'None') : <span className="muted">Not recorded yet</span>] as [string, ReactNode]] : []),
          ...(missed.length ? [['Missed the pitch', `${missed.map(nameOf).join(', ')}. They can assess after watching the recording or reading the note.`] as [string, ReactNode]] : []),
          ['Booked for', c?.scheduledAt ? fmtDateTime(c.scheduledAt) : <span className="muted">Not booked</span>], ['Held', c?.heldAt ? fmtDateTime(c.heldAt) : <span className="muted">Not yet</span>],
          ['Staff lead', c?.staffLeadId ? nameOf(c.staffLeadId) : <span className="muted">None</span>], ['Required by the stage settings', st.conversationRequired ? 'Yes' : 'No'],
        ]} />
        <div className="lrow" style={{ display: 'block' }}>
          <div className="small bold" style={{ marginBottom: 6 }}>Prompts from {STAGE_NAME[app.stage]} settings version {st.version}</div>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{st.pitchPrompts.map(p => <li key={p}>{p}</li>)}</ul>
        </div>
      </div>
      <div className="card pop stack tight">
        <h3 style={{ fontSize: 15 }}>Conversation note</h3>
        <div className="small muted">What was said, recorded within 2 business days. No merit opinion.</div>
        {canWrite ? <>
          <textarea rows={7} value={note} onChange={e => setNote(e.target.value)} />
          <div><button className="btn ghost small" disabled={!note.trim() || note === c?.note} onClick={() => recordConversation(app.id, note)}>Save note</button></div>
        </> : <div className="applicant-text">{c?.note || <span className="muted">No note recorded yet.</span>}</div>}
      </div>
    </div>
  )
}

const STATUS_TAG: Record<string, [string, string]> = {
  clear: ['teal', 'No conflict'], none: ['yellow', 'Not declared'], redeclare: ['yellow', 'Names changed, declare again'], unsure: ['yellow', 'Unsure, waiting for a resolver'],
  step_out: ['outline', 'Stepped out'], excluded: ['outline', 'Excluded'],
}

function DeclarationsTab({ app }: { app: FundApplication }) {
  const f = useFund()
  const me = useMeId()
  const can = useFundCan()
  const staff = can('fundStaff')
  const seesNotes = can('councilChair') || can('boardBridge') || can('fundManager')
  const [notes, setNotes] = useState<Record<string, string>>({})
  const panel = f.assignments.filter(a => a.applicationId === app.id)
  const people = [...new Set([...panel.map(a => a.personId), ...f.declarations.filter(d => d.applicationId === app.id).map(d => d.personId), ...f.exclusions.filter(e => e.applicationId === app.id && !e.proposed).map(e => e.personId)])]
  const proposed = f.exclusions.filter(e => e.applicationId === app.id && e.proposed && !e.liftedAt)
  const r = panelReadiness(app, f)
  const roleOf = (p: string) => panel.find(a => a.personId === p) ? (panel.find(a => a.personId === p)!.role === 'panel_lead' ? 'Panel lead' : 'Panel member') : fundRolesOf(p, f).map(x => ROLE_LABEL[x]).join(', ') || 'Staff'
  return (
    <div className="stack">
      <div className="spread">
        <div className="small">Card version {app.card.cardVersion}. Panel: {r.clear.length} of {r.panel.length} clear; {r.st.minResponses} needed for assessment.</div>
        <Tag tone={r.quorate && !r.undeclared.length ? 'teal' : 'yellow'}>{r.quorate && !r.undeclared.length ? 'Panel ready' : r.undeclared.length ? `${r.undeclared.length} waiting` : 'Not quorate'}</Tag>
      </div>
      {proposed.map(e => (
        <div key={e.id} className="alert warn small">
          <span className="grow">Proposed exclusion for {nameOf(e.personId)}: {e.matchedOn}. They still declare as usual.</span>
          {staff && e.personId !== me && <span className="row" style={{ gap: 6 }}><button className="btn ghost small" onClick={() => confirmExclusion(e.id, false)}>Dismiss</button><button className="btn ghost small" onClick={() => confirmExclusion(e.id, true)}>Confirm exclusion</button></span>}
        </div>
      ))}
      <div className="card flush pop">
        <table className="tbl">
          <thead><tr><th>Person</th><th>Role</th><th>Declaration</th><th>Category</th><th>Declared</th></tr></thead>
          <tbody>
            {people.map(p => {
              const ds = declStatus(p, app, f)
              const mine = f.declarations.filter(d => d.applicationId === app.id && d.personId === p).sort((a, b) => b.attestedAt.localeCompare(a.attestedAt))
              const latest = mine[0]
              const unsure = mine.find(d => d.choice === 'unsure' && !d.resolution)
              const canResolve = unsure && p !== me && (fundCan(p, 'councilChair', f) ? can('boardBridge') : can('councilChair') || can('boardBridge'))
              return (
                <tr key={p}>
                  <td className="bold">{nameOf(p)}</td>
                  <td className="small">{roleOf(p)}</td>
                  <td>
                    <Tag tone={STATUS_TAG[ds][0]}>{STATUS_TAG[ds][1]}</Tag>
                    {latest?.resolvedBy && <div className="tiny muted">Resolved by {nameOf(latest.resolvedBy)}: {DECL_LABEL[latest.resolution!]}</div>}
                    {(seesNotes || p === me) && latest?.description && <div className="small applicant-text" style={{ marginTop: 4 }}>{latest.description}</div>}
                    {canResolve && (
                      <div className="stack tight" style={{ marginTop: 8 }}>
                        <input type="text" placeholder="Resolution note" value={notes[unsure.id] ?? ''} onChange={e => setNotes({ ...notes, [unsure.id]: e.target.value })} />
                        <span className="row" style={{ gap: 6 }}>
                          <button className="btn ghost small" onClick={() => resolveUnsure(unsure.id, 'no_conflict', notes[unsure.id] ?? '')}>Resolve: no conflict</button>
                          <button className="btn ghost small" onClick={() => resolveUnsure(unsure.id, 'step_out', notes[unsure.id] ?? '')}>Resolve: step out</button>
                        </span>
                      </div>
                    )}
                  </td>
                  <td className="small">{latest?.category && ds !== 'clear' ? CATEGORY_LABEL[latest.category] : ''}</td>
                  <td className="small nowrap">{latest ? fmtDateTime(latest.attestedAt) : ''}{latest && latest.cardVersion !== app.card.cardVersion && <div className="tiny muted">Declared on version {latest.cardVersion} of the names</div>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {staff && ['invited', 'in_assessment'].includes(app.state) && <AddPanelMember app={app} />}
      <div className="small muted">Declarations cannot be edited. Once someone has a conflict on an application, they stay out of it unless the Fund manager and the company secretary together agree to lift it. The Board sees who declared what, and how each conflict was managed.</div>
    </div>
  )
}

/** Staff add a Council member when someone steps out and the panel is short. */
function AddPanelMember({ app }: { app: FundApplication }) {
  const f = useFund()
  const [pick, setPick] = useState('')
  const r = panelReadiness(app, f)
  const council = [...new Set(f.roles.filter(x => (x.role === 'council_member' || x.role === 'council_chair') && x.startsOn <= todayISO() && (!x.endsOn || x.endsOn >= todayISO())).map(x => x.personId))]
    .filter(p => !r.panel.some(a => a.personId === p) && !['step_out', 'excluded'].includes(declStatus(p, app, f)))
  if (!council.length) return null
  return (
    <div className="card pop stack tight">
      <h3 style={{ fontSize: 15 }}>Add a panel member</h3>
      <div className="small muted">{r.quorate ? 'The panel is quorate. Add a member only if the Council chair asks.' : `The panel needs ${r.st.minResponses} clear members and has ${r.clear.length}. Add a Council member; they get a task to declare.`}</div>
      <div className="row wrap" style={{ gap: 8 }}>
        <select value={pick} onChange={e => setPick(e.target.value)} style={{ width: 'auto' }} aria-label="Council member to add">
          <option value="">Choose a Council member</option>
          {council.map(p => <option key={p} value={p}>{nameOf(p)}</option>)}
        </select>
        <button className="btn ghost small" disabled={!pick} onClick={() => { if (addPanelMember(app.id, pick)) setPick('') }}>Add to panel</button>
      </div>
    </div>
  )
}

function AssessmentsTab({ app }: { app: FundApplication }) {
  const f = useFund()
  const me = useMeId()
  const can = useFundCan()
  const staff = can('fundStaff') || can('councilChair')
  const st = settingsFor(app, f), cs = criteriaFor(app, f)
  const crit = cs.criteria.filter(c => c.stages.includes(app.stage))
  const panel = f.assignments.filter(a => a.applicationId === app.id)
  const mineSubmitted = f.assessments.some(a => a.applicationId === app.id && a.assessorId === me && a.status === 'submitted')
  if (!staff && !mineSubmitted && !st.seeOthersBeforeSubmit) {
    return <div className="card pop"><Empty title="Submit your own assessment first" action={app.state === 'in_assessment' ? <Link className="btn ghost small" to={`/fund/assess/${app.id}`}>Go to my assessment</Link> : undefined}>You can see the panel's views once you have submitted yours.</Empty></div>
  }
  const done = f.assessments.filter(a => a.applicationId === app.id && a.status === 'submitted')
  const rr = ruleResult(app, f)
  return (
    <div className="stack">
      <div className="card pop spread">
        <div><div className="bold">Rule result: {rr.summary}</div><div className="small muted">{st.method === 'scored' ? `Scored against criteria version ${cs.version}, scale ${cs.scaleMin} to ${cs.scaleMax}.` : 'Seed: Recommend, Do not recommend or More information needed, with a comment.'} {st.minResponses} responses needed.</div></div>
        <Tag tone={rr.outcome === 'recommend' ? 'teal' : rr.outcome === 'not_enough' ? 'yellow' : rr.outcome === 'split' ? 'yellow' : 'outline'}>{{ recommend: 'Recommend', do_not_recommend: 'Do not recommend', split: 'Split', more_information: 'More information needed', not_enough: 'Waiting for responses' }[rr.outcome]}</Tag>
      </div>
      <div className="card flush pop">
        <table className="tbl">
          <thead><tr><th>Panel member</th><th>Status</th>{st.method === 'scored' && crit.map(c => <th key={c.id} className="num crit-h">{c.label}</th>)}<th>View</th></tr></thead>
          <tbody>
            {panel.map(p => {
              const a = f.assessments.find(x => x.applicationId === app.id && x.assessorId === p.personId)
              const ds = declStatus(p.personId, app, f)
              const out = ds === 'step_out' || ds === 'excluded'
              const sub = a?.status === 'submitted'
              return (
                <tr key={p.id}>
                  <td className="bold">{nameOf(p.personId)}</td>
                  <td>{out ? <Tag tone="outline">Stepped out</Tag> : sub ? <Tag tone="teal">Submitted {fmtDate(a!.submittedAt)}</Tag> : a ? <Tag tone="blue">Draft</Tag> : <Tag tone="yellow">Not started</Tag>}</td>
                  {st.method === 'scored' && crit.map(c => <td key={c.id} className="num">{sub ? a!.scores[c.id]?.score ?? '' : ''}</td>)}
                  <td className="small">{sub ? ({ recommend: 'Recommend', do_not_recommend: 'Do not recommend', more_information: 'More information needed' }[(a!.seedView ?? a!.overallView)!]) : ''}</td>
                </tr>
              )
            })}
            {st.method === 'scored' && done.length > 0 && (
              <tr><td className="muted">Average</td><td />{crit.map(c => <td key={c.id} className="num bold">{(done.reduce((t, a) => t + (a.scores[c.id]?.score ?? 0), 0) / done.length).toFixed(1)}</td>)}<td /></tr>
            )}
          </tbody>
        </table>
      </div>
      {done.map(a => (
        <div key={a.id} className="card pop stack tight">
          <div className="spread"><span className="bold">{nameOf(a.assessorId)}</span><span className="small muted">{fmtDateTime(a.submittedAt)}</span></div>
          <div className="applicant-text">{a.comment}</div>
          {a.applicantFeedback && <div className="small"><span className="bold">Feedback for the applicant: </span>{a.applicantFeedback}</div>}
        </div>
      ))}
    </div>
  )
}

function RecommendationTab({ app }: { app: FundApplication }) {
  const f = useFund()
  const can = useFundCan()
  const rec = finalRecommendation(app.id, f)
  const versions = f.recommendations.filter(r => r.applicationId === app.id).sort((a, b) => b.version - a.version)
  const rr = rec?.ruleResult ?? ruleResult(app, f)
  const canFinalise = can('councilChair') && app.state === 'in_assessment' && rr.outcome !== 'not_enough'
  const st = settingsFor(app, f)
  const RR_TAG: Record<string, [string, string]> = { recommend: ['teal', 'Scoring says: recommend'], do_not_recommend: ['outline', 'Scoring says: do not recommend'], split: ['yellow', 'No clear result'],
    more_information: ['yellow', 'More information needed'], not_enough: ['yellow', 'Waiting for assessments'] }
  return (
    <div className="stack">
      <div className="card pop stack tight">
        <div className="spread"><h3 style={{ fontSize: 15 }}>Council scoring result</h3><Tag tone={RR_TAG[rr.outcome][0]}>{RR_TAG[rr.outcome][1]}</Tag></div>
        <div className="bold">{rec ? rr.summary : scoringInWords(app, f)}</div>
        <div className="small muted">The rule for {STAGE_NAME[app.stage]} requests: {ruleText(st, criteriaFor(app, f).scaleMax)} The Hub works this out from the panel's assessments.</div>
      </div>
      {!rec && <PanelViews app={app} title="Members' views" />}
      {rec ? (
        <div className="card flush pop">
          <div className="card-h"><h3>Council recommendation, version {rec.version}</h3><Tag tone="teal">Final</Tag></div>
          <KV rows={[
            ['Recommendation', `${RECOMMENDATION_LABEL[rec.recommendation]}${rec.amount ? ` ${money(rec.amount)}` : ''}`], ['Conditions', rec.conditions || 'None'], ['Reasons', <span className="applicant-text">{rec.reasons}</span>],
            ['Dissent', rec.dissent || 'None'], ['Differs from the scoring result', rec.differsFromRule ? <Tag tone="hot">Yes</Tag> : 'No'],
            ...(rec.moderationNote ? [['Moderation note', rec.moderationNote] as [string, ReactNode]] : []),
            ['Declarations', rec.declarationSummary], ['Finalised', `${nameOf(rec.finalisedBy)}, ${fmtDateTime(rec.finalisedAt)}`],
          ]} />
        </div>
      ) : !canFinalise && <div className="card pop"><Empty title="No recommendation yet">The Council chair finalises the recommendation once enough panel members have assessed.</Empty></div>}
      {canFinalise && <FinaliseForm app={app} />}
      {versions.filter(v => v.status === 'superseded').map(v => <div key={v.id} className="small muted">Version {v.version} superseded: {RECOMMENDATION_LABEL[v.recommendation]} {v.amount ? money(v.amount) : ''}, {fmtDate(v.finalisedAt)}</div>)}
    </div>
  )
}

function FinaliseForm({ app }: { app: FundApplication }) {
  const f = useFund()
  const rr = ruleResult(app, f)
  const [o, setO] = useState({ recommendation: (rr.outcome === 'do_not_recommend' ? 'decline' : rr.outcome === 'recommend' ? 'fund' : '') as RecommendationKind | '', amount: app.amountRequested, conditions: '', reasons: '', dissent: '', moderationNote: '' })
  const ruleFund = rr.outcome === 'recommend'
  const undeclared = f.assignments.filter(a => a.applicationId === app.id && !f.declarations.some(d => d.applicationId === app.id && d.personId === a.personId))
  const differs = !!o.recommendation && (rr.outcome === 'recommend' || rr.outcome === 'do_not_recommend') && ruleFund !== o.recommendation.startsWith('fund')
  const needNote = differs || rr.outcome === 'split'
  const why = undeclared.length ? 'Every panel member must declare first.' : !o.recommendation ? 'Choose a recommendation.' : !o.reasons.trim() ? 'Write the reasons.' : needNote && !o.moderationNote.trim() ? 'Write the reason and moderation note.' : ''
  const round = f.rounds.find(r => r.id === app.roundId)
  const go = async () => {
    if (!o.recommendation) return
    const what = `${RECOMMENDATION_LABEL[o.recommendation]}${o.recommendation.startsWith('fund') ? ` ${money(o.amount)}` : ''}`
    if (!(await confirmDialog('Finalise this recommendation?', `${what}. Fund staff then prepare it for the Board${app.route === 'meeting' && round ? ` meeting on ${fmtDate(round.boardMeetingDate)}` : ' vote between meetings'}. You cannot change it afterwards; a correction is a new version.`, 'Yes, finalise'))) return
    finaliseRecommendation(app.id, { ...o, recommendation: o.recommendation })
  }
  return (
    <div className="card pop stack">
      <h3 style={{ fontSize: 15 }}>Finalise the recommendation</h3>
      <div className="grid3">
        <Field label="Recommendation"><select value={o.recommendation} onChange={e => setO({ ...o, recommendation: e.target.value as RecommendationKind })}><option value="">Choose…</option>{(Object.keys(RECOMMENDATION_LABEL) as RecommendationKind[]).map(k => <option key={k} value={k}>{RECOMMENDATION_LABEL[k]}</option>)}</select></Field>
        {o.recommendation.startsWith('fund') && <Field label="Amount ($)"><input type="number" value={o.amount} onChange={e => setO({ ...o, amount: Number(e.target.value) })} /></Field>}
        {o.recommendation === 'fund_with_conditions' && <Field label="Conditions"><input type="text" value={o.conditions} onChange={e => setO({ ...o, conditions: e.target.value })} /></Field>}
      </div>
      <Field label="Reasons" hint="Against the criteria. These go to the Board and, if the Board adopts them, to the applicant."><textarea rows={3} value={o.reasons} onChange={e => setO({ ...o, reasons: e.target.value })} /></Field>
      <Field label="Dissent (optional)"><input type="text" value={o.dissent} onChange={e => setO({ ...o, dissent: e.target.value })} /></Field>
      {needNote && <Field label="Reason and moderation note" hint={rr.outcome === 'split' ? 'Required: there is no clear scoring result. Say how you reached the recommendation. The Board sees this.' : 'Required: your recommendation differs from the scoring result. The Board sees this.'}><textarea rows={2} value={o.moderationNote} onChange={e => setO({ ...o, moderationNote: e.target.value })} /></Field>}
      {undeclared.length > 0 && <div className="alert warn small">Waiting for a declaration from {undeclared.map(a => nameOf(a.personId)).join(', ')}. Every panel member must declare before the recommendation can be finalised.</div>}
      {differs && <div className="alert warn small">Your recommendation differs from the scoring result. The Board is told, and sees your reason.</div>}
      <div className="row"><button className="btn" disabled={!!why} onClick={go}>Finalise recommendation</button>
        <span className="small muted">{why || 'Fund staff then prepare it for the Board. Only the Board decides the grant.'}</span></div>
    </div>
  )
}

function BoardTab({ app, decision }: { app: FundApplication; decision?: FundDecision }) {
  const f = useFund()
  const can = useFundCan()
  const draft = f.boardDrafts.filter(d => d.applicationId === app.id).sort((a, b) => (b.submittedAt ?? '').localeCompare(a.submittedAt ?? ''))[0]
  const batch = f.batches.find(b => b.applicationIds.includes(app.id))
  const env = envelopePosition(f)
  const flags = escalationFlags(app, f)
  const staffSide = can('fundStaff') || can('boardBridge')
  return (
    <div className="stack">
      <div className="alert info small">The Board of the National Children's Theatre Initiative decides every grant. Fund staff mark a submission ready; the company secretary sends it to the Board; the Board's decision is copied back from its own record.</div>
      <div className="split">
        <div className="card flush pop">
          <div className="card-h"><h3>Board submission</h3>{draft && <Tag tone={draft.status === 'submitted' ? 'blue' : draft.status === 'ready' ? 'yellow' : 'soft'}>{{ draft: 'Draft', ready: 'Ready for the company secretary', submitted: 'Sent to the Board' }[draft.status]}</Tag>}</div>
          {draft ? <KV rows={[
            ['Route', draft.route === 'fast' ? 'Fund decision resolution' : 'Agenda item at the next Board meeting'], ["How it serves the Initiative's purpose", draft.purposeFit || <span className="muted">Not written yet</span>],
            ...(staffSide ? [['Staff comment', draft.staffComment || <span className="muted">None</span>] as [string, ReactNode]] : []),
            ['Fund budget', draft.envelopeNote || `${money(env.remaining)} remaining in ${env.year}`],
            ...(draft.markedReadyAt ? [['Marked ready', `${nameOf(draft.markedReadyBy)}, ${fmtDateTime(draft.markedReadyAt)}`] as [string, ReactNode]] : []),
            ...(draft.submittedAt ? [['Sent to the Board', `${nameOf(draft.submittedBy)}, ${fmtDateTime(draft.submittedAt)}`] as [string, ReactNode]] : []),
            ...(batch ? [['Status', <span>{{ ready: 'Batch ready', sent: 'On the agenda', open: 'Open for voting', closed: 'Closed' }[batch.status]}{batch.closesAt && batch.status === 'open' ? `, closes by ${fmtDate(batch.closesAt)}` : ''}</span>] as [string, ReactNode]] : []),
            ['Escalation flags', flags.length ? flags.join('; ') : 'None'],
          ]} /> : <Empty title="Not prepared yet">A Board submission is drafted when the Council chair finalises the recommendation.</Empty>}
        </div>
        <div className="stack">
          {decision ? (
            <div className="card flush pop">
              <div className="card-h"><h3>Board decision</h3><Tag tone={OUTCOME_TONE[decision.outcome]}>{decision.outcome === 'approved' ? `Approved ${money(decision.amount)}` : decision.outcome === 'declined' ? 'Declined' : 'Deferred'}</Tag></div>
              <KV rows={[
                ['Decided by', 'The Board'], ['How', decision.decisionMethod === 'fund_resolution' ? 'Fund decision resolution' : 'Board meeting'], ['Board record', decision.sourceRef], ['Decided on', fmtDate(decision.decidedOn)],
                ...(decision.conditions ? [['Conditions', decision.conditions] as [string, ReactNode]] : []), ['Reasons', decision.reasonsPublic],
                ['Differs from the Council', decision.differsFromRecommendation ? `Yes: ${decision.differenceReason}` : 'No'], ['Letter sent', decision.letterSentAt ? fmtDateTime(decision.letterSentAt) : 'Not yet'],
              ]} />
            </div>
          ) : app.state === 'with_board' && can('boardBridge') && app.route === 'meeting' ? <RecordDecision app={app} /> : (
            <div className="card pop"><Empty title="No Board decision yet">{app.state === 'with_board' ? (app.route === 'fast' ? 'Open for voting as a Fund decision resolution. The outcome is copied here from the Board record when the item closes. Fund staff see status only, never votes.' : 'The Board is considering this request. Fund staff see status only, never votes.') : 'The decision appears here once the Board has decided.'}</Empty></div>
          )}
        </div>
      </div>
    </div>
  )
}

function RecordDecision({ app }: { app: FundApplication }) {
  const f = useFund()
  const rec = finalRecommendation(app.id, f)
  const [o, setO] = useState({ outcome: 'approved' as DecisionOutcome, amount: rec?.amount ?? app.amountRequested, conditions: rec?.conditions ?? '', reasons: '', method: (app.route === 'fast' ? 'fund_resolution' : 'board_meeting') as FundDecision['decisionMethod'], sourceRef: '', differenceReason: '' })
  const differs = !!rec && ((o.outcome === 'approved') !== rec.recommendation.startsWith('fund') || (o.outcome === 'approved' && o.amount !== rec.amount))
  return (
    <div className="card pop stack">
      <h3 style={{ fontSize: 15 }}>Record the Board's decision</h3>
      <div className="small muted">Copy the outcome from the closed Fund decision resolution or the certified Board minute. This records what the Board decided; it is not a decision.</div>
      <div className="grid2">
        <Field label="Board outcome"><select value={o.outcome} onChange={e => setO({ ...o, outcome: e.target.value as DecisionOutcome })}><option value="approved">Approved</option><option value="declined">Declined</option><option value="deferred">Deferred</option></select></Field>
        <Field label="Board record"><select value={o.method} onChange={e => setO({ ...o, method: e.target.value as FundDecision['decisionMethod'] })}><option value="fund_resolution">Closed Fund decision resolution</option><option value="board_meeting">Certified Board minute</option></select></Field>
        {o.outcome === 'approved' && <Field label="Amount approved"><input type="number" value={o.amount} onChange={e => setO({ ...o, amount: Number(e.target.value) })} /></Field>}
        {o.outcome === 'approved' && <Field label="Conditions"><input type="text" value={o.conditions} onChange={e => setO({ ...o, conditions: e.target.value })} /></Field>}
      </div>
      <Field label="Reference to the Board record" hint="For example: Fund decision resolution closed 18 December 2026, item 2"><input type="text" value={o.sourceRef} onChange={e => setO({ ...o, sourceRef: e.target.value })} /></Field>
      {differs && <Field label="The Board's reason for differing from the Council" hint="Required when the Board's decision differs from the recommendation."><textarea rows={2} value={o.differenceReason} onChange={e => setO({ ...o, differenceReason: e.target.value })} /></Field>}
      {!differs && <div className="small muted">The Board agreed with the Council, so the reasons will read "The Board adopted the Council's reasons" followed by those reasons.</div>}
      <div><button className="btn ghost" onClick={async () => { if (await stepUp()) recordBoardDecision(app.id, { ...o, reasons: o.reasons || o.differenceReason }) }}>Record from the Board record</button></div>
    </div>
  )
}

function LettersTab({ app }: { app: FundApplication }) {
  const f = useFund()
  const can = useFundCan()
  const letters = f.letters.filter(l => l.applicationId === app.id).sort((a, b) => (b.sentAt ?? b.draftedAt).localeCompare(a.sentAt ?? a.draftedAt))
  const [open, setOpen] = useState<string>(letters.find(l => l.status === 'draft')?.id ?? '')
  const [code, setCode] = useState<LetterCode | ''>('')
  const available = letterTemplates.filter(t => !OUTCOME_CODES.includes(t.code) && t.code !== 'R1' && LETTER_STATES[t.code].includes(app.state as AppState))
  return (
    <div className="stack">
      <div className="row wrap">
        <select value={code} onChange={e => setCode(e.target.value as LetterCode)} style={{ width: 'auto' }} aria-label="Letter template">
          <option value="">Draft a letter from a template</option>
          {available.map(t => <option key={t.code} value={t.code}>{t.code}: {t.name}</option>)}
        </select>
        <button className="btn ghost small" disabled={!code} onClick={() => { if (code && draftLetter(app.id, code)) setCode('') }}>Draft</button>
        <span className="small muted">Outcome letters are drafted from the Board's recorded decision only. Letters never carry assessor names, scores or discussion.</span>
      </div>
      <div className="card flush pop">
        {letters.length ? letters.map(l => (
          <div key={l.id}>
            <div className="lrow click" onClick={() => setOpen(open === l.id ? '' : l.id)}>
              <Tag tone="soft">{l.templateCode}</Tag>
              <div className="grow"><div className="title">{l.subject}</div><div className="small muted">{l.status === 'sent' ? `Sent ${fmtDateTime(l.sentAt)} by ${nameOf(l.sentBy)}` : `Drafted ${fmtDateTime(l.draftedAt)} by ${nameOf(l.draftedBy)}`} · template version {l.templateVersion}</div></div>
              <Tag tone={l.status === 'sent' ? (l.deliveryStatus === 'bounced' ? 'hot' : 'teal') : 'yellow'}>{l.status === 'sent' ? (l.deliveryStatus === 'bounced' ? 'Bounced' : 'Sent') : 'Draft'}</Tag>
            </div>
            {open === l.id && (
              <div className="lrow" style={{ display: 'block' }}>
                {l.status === 'draft' ? <>
                  <textarea className="letter-body" value={l.body} onChange={e => updateLetter(l.id, e.target.value)} aria-label="Letter text" />
                  <div className="row" style={{ marginTop: 10 }}>
                    <button className="btn ink small" onClick={() => sendLetter(l.id)}>Send letter</button>
                    {!OUTCOME_CODES.includes(l.templateCode) && <button className="btn ghost small" onClick={() => discardLetter(l.id)}>Discard draft</button>}
                    {OUTCOME_CODES.includes(l.templateCode) && !can('fundManager') && <span className="small muted">The Fund manager sends outcome letters.</span>}
                    {/\{\{\w+\}\}/.test(l.body) && <span className="small" style={{ color: '#a31a3e' }}>Fill in the fields shown in double braces.</span>}
                  </div>
                </> : <div className="letter-body">{l.body}</div>}
              </div>
            )}
          </div>
        )) : <Empty title="No letters yet" />}
      </div>
    </div>
  )
}

function HistoryTab({ app }: { app: FundApplication }) {
  const f = useFund()
  const audit = f.audit.filter(a => a.applicationId === app.id)
  const rows = [
    ...app.events.map(e => ({ at: e.at, who: e.actor, text: e.text, state: e.toState && e.toState !== e.fromState ? STATE_LABEL[e.toState] : '' })),
    ...audit.map(a => ({ at: a.at, who: a.actor, text: `${a.area}: ${a.text}`, state: '' })),
  ].sort((a, b) => b.at.localeCompare(a.at))
  return (
    <div className="card flush pop">
      <table className="tbl">
        <thead><tr><th>When</th><th>Who</th><th>What</th><th>State</th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}><td className="small nowrap">{fmtDateTime(r.at)}</td><td className="small nowrap">{nameOf(r.who)}</td><td className="small">{r.text}</td><td>{r.state && <Tag tone="soft">{r.state}</Tag>}</td></tr>)}</tbody>
      </table>
    </div>
  )
}

function InviteModal({ app, onClose }: { app: FundApplication; onClose: () => void }) {
  const f = useFund()
  const st = settingsFor(app, f)
  const council = [...new Set(f.roles.filter(r => (r.role === 'council_member' || r.role === 'council_chair') && r.startsOn <= todayISO() && (!r.endsOn || r.endsOn >= todayISO())).map(r => r.personId))]
  const names = [app.card.organisationName, ...app.card.keyPeople, ...app.card.partnerNames].map(s => s.toLowerCase())
  const matchFor = (p: string) => f.standingInterests.find(si => si.personId === p && names.some(n => n.includes(si.organisationName.toLowerCase())))
  const excluded = (p: string) => f.exclusions.some(e => e.applicationId === app.id && e.personId === p && !e.proposed && !e.liftedAt)
  const ordered = council.filter(p => !excluded(p)).sort((a, b) => Number(!!matchFor(a)) - Number(!!matchFor(b)) || Number(fundCan(b, 'councilChair', f)) - Number(fundCan(a, 'councilChair', f)))
  const [panel, setPanel] = useState<string[]>(ordered.filter(p => !matchFor(p) && (app.stage !== 'seed' || !fundCan(p, 'councilChair', f))).slice(0, st.assessorsAssigned))
  const [when, setWhen] = useState('')
  const seed = app.stage === 'seed'
  const sessions = f.pitchSessions.filter(s => s.status !== 'held' && s.date >= todayISO()).sort((a, b) => a.date.localeCompare(b.date))
  const [sessionId, setSessionId] = useState(seed ? '' : sessions[0]?.id ?? '')
  return (
    <Modal title={seed ? 'Invite to a Seed chat and assign the panel' : 'Invite to pitch and assign the panel'} onClose={onClose} wide
      footer={<><button className="btn ghost small" onClick={onClose}>Cancel</button><button className="btn small" onClick={() => invite(app.id, sessionId ? '' : when, panel, sessionId || undefined) && onClose()}>Invite</button></>}>
      <div className="stack">
        {!seed && (
          <Field label="Pitch to the Council panel" hint="Pitches are grouped into pitch sessions. The applicant and panel are invited from the session page.">
            <select value={sessionId} onChange={e => setSessionId(e.target.value)}>
              {sessions.map(s => <option key={s.id} value={s.id}>{s.title}: {fmtDate(s.date)}, {s.slots.length} {s.slots.length === 1 ? 'pitch' : 'pitches'} so far</option>)}
              <option value="">A separate time, outside a pitch session</option>
            </select>
          </Field>
        )}
        {(seed || !sessionId) && <Field label={seed ? 'Seed chat with Fund staff' : 'Separate pitch time'}><input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} /></Field>}
        <div>
          <div className="label" style={{ marginBottom: 6 }}>Panel ({panel.length} chosen; {STAGE_NAME[app.stage]} settings ask for {st.assessorsAssigned}, at least {st.minResponses} must respond)</div>
          <div className="stack tight">
            {ordered.map(p => {
              const m = matchFor(p)
              return (
                <label key={p} className={`declopt ${panel.includes(p) ? 'on' : ''}`}>
                  <input type="checkbox" checked={panel.includes(p)} onChange={e => setPanel(e.target.checked ? [...panel, p] : panel.filter(x => x !== p))} />
                  <span><span className="bold">{nameOf(p)}</span> <span className="small muted">{fundRolesOf(p, f).map(r => ROLE_LABEL[r]).join(', ')}</span>
                    {m && <span className="small" style={{ display: 'block', color: '#6a4b00' }}>Interests register match: {m.organisationName}. A proposed exclusion will be created; staff confirm it.</span>}</span>
                </label>
              )
            })}
          </div>
        </div>
        <div className="small muted">{sessionId
          ? 'Inviting drafts letter L1 (first reply to the applicant), adds the pitch to the session and gives each panel member a task to declare. Letter L6 (pitch invitation) goes out when you send the session invitations.'
          : 'Inviting drafts letters L1 (first reply to the applicant) and L5 (booking), and gives each panel member a task to declare. The Council chair confirms the panel.'}</div>
      </div>
    </Modal>
  )
}
