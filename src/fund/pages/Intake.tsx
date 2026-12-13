// Intake: the list (card fields only), the declare-then-load screen and manual entry.
// Intake is accept, merge or discard only. Staff never reject at intake.
import { Fragment, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ExternalLink } from 'lucide-react'
import { fmtDate, fmtDateTime } from '../../lib'
import { Empty, Field, Modal, Page, Tabs, Tag, confirmDialog } from '../../ui'
import type { ConflictCategory, DeclChoice, FundStage, IntakeSubmission } from '../types'
import { DeclarationCardView, DeclarationForm, IntakeGate, NotAvailable, resolverFor } from '../DeclarationGate'
import { stepUp } from '../StepUp'
import {
  STAGE_NAME, STATE_LABEL, canSeeApplication, inForceCriteria, inForceSettings, loadIntake, money, nameOf, routeFor, useFund, useMeId,
} from '../store'
import { completeManualIntake, createManualIntake, intakeHints, mergeIntake, restoreIntake } from '../workflow'

const STATUS_TONE: Record<IntakeSubmission['status'], string> = { received: 'yellow', needs_attention: 'hot', accepted: 'teal', merged: 'teal', discarded: 'outline' }
const STATUS_LABEL: Record<IntakeSubmission['status'], string> = { received: 'Waiting to load', needs_attention: 'Check first: may be an update', accepted: 'Accepted', merged: 'Merged', discarded: 'Discarded' }
const waiting = (i: IntakeSubmission) => i.status === 'received' || i.status === 'needs_attention'
const STAGES: FundStage[] = ['seed', 'development', 'presentation']

export function IntakeList() {
  const f = useFund()
  const nav = useNavigate()
  const [tab, setTab] = useState<'waiting' | 'handled' | 'discarded'>('waiting')
  const rows = f.intake.filter(i => tab === 'waiting' ? waiting(i) : tab === 'handled' ? i.status === 'accepted' || i.status === 'merged' : i.status === 'discarded')
    .sort((a, b) => (tab === 'waiting' ? a.receivedAt.localeCompare(b.receivedAt) : b.receivedAt.localeCompare(a.receivedAt)))
  const next = f.intake.filter(waiting).sort((a, b) => a.receivedAt.localeCompare(b.receivedAt))[0]
  return (
    <Page title="Intake" sub="Expressions of interest from the online form and manual entries. Only the organisation, project title, key people and partners show until you declare on each one."
      actions={<><Link className="btn ghost" to="/fund/intake/new">Manual entry</Link>{next && <button className="btn" onClick={() => nav(`/fund/intake/${next.id}`)}>Review next</button>}</>}>
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'waiting', label: 'Waiting to load', count: f.intake.filter(waiting).length },
        { id: 'handled', label: 'Accepted and merged', count: f.intake.filter(i => i.status === 'accepted' || i.status === 'merged').length },
        { id: 'discarded', label: 'Discarded', count: f.intake.filter(i => i.status === 'discarded').length },
      ]} />
      <div className="card flush pop" style={{ marginTop: 16 }}>
        {rows.length ? (
          <table className="tbl">
            <thead><tr><th>Reference</th><th>Received</th><th>Organisation</th><th>Project title</th><th>Key people</th><th>Partners</th><th>Status</th></tr></thead>
            <tbody>
              {rows.map(i => (
                <tr key={i.id} className="click" onClick={() => nav(`/fund/intake/${i.id}`)}>
                  <td className="nowrap">{i.reference}</td>
                  <td className="nowrap small">{fmtDate(i.receivedAt.slice(0, 10))}<div className="tiny muted">{i.source === 'manual_entry' ? 'Manual entry' : 'Online form'}</div></td>
                  <td className="applicant-text">{i.organisationNameGiven}</td>
                  <td className="applicant-text bold">{i.projectTitle}</td>
                  <td className="applicant-text small">{i.keyPeople.join('\n')}</td>
                  <td className="applicant-text small">{i.partnerNames.join('\n') || <span className="muted">None</span>}</td>
                  <td><Tag tone={STATUS_TONE[i.status]}>{STATUS_LABEL[i.status]}</Tag>{i.status === 'needs_attention' && i.attentionReason && <div className="tiny muted">{i.attentionReason}</div>}{i.discardReason && <div className="tiny muted">{i.discardReason}</div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty title={tab === 'waiting' ? 'Nothing waiting' : 'Nothing here yet'}>{tab === 'waiting' ? 'New expressions of interest appear here when the online form is submitted.' : 'Handled submissions appear here.'}</Empty>}
      </div>
      <p className="small muted" style={{ marginTop: 12 }}>Load each submission within 2 business days of receipt. Delete the copy in Tally by hand within 7 days of loading. The raw submission is purged from the Initiative Hub 30 days after loading.</p>
    </Page>
  )
}

function abnLink(abn?: string) {
  const digits = abn?.replace(/\D/g, '')
  return digits && digits.length === 11 ? `https://abr.business.gov.au/ABN/View?abn=${digits}` : undefined
}

export function IntakeLoad() {
  const { id } = useParams()
  const f = useFund()
  const it = f.intake.find(i => i.id === id)
  if (!it) return <NotAvailable />
  return (
    <IntakeGate intakeId={it.id} reference={it.reference} card={{ organisationName: it.organisationNameGiven, projectTitle: it.projectTitle, keyPeople: it.keyPeople, partnerNames: it.partnerNames }}>
      <LoadScreen it={it} />
    </IntakeGate>
  )
}

function LoadScreen({ it }: { it: IntakeSubmission }) {
  const f = useFund()
  const me = useMeId()
  const nav = useNavigate()
  const [stage, setStage] = useState<FundStage>(it.stage)
  const [amount, setAmount] = useState(it.amountRequested)
  const [modal, setModal] = useState<'' | 'merge' | 'discard'>('')
  const [mergeInto, setMergeInto] = useState('')
  const [reason, setReason] = useState<IntakeSubmission['discardReason'] | ''>('')
  const h = intakeHints(it)
  const abn = it.payload.find(p => p.label === 'ABN')?.value
  const st = inForceSettings(stage, f)
  const route = routeFor({ stage, amountRequested: amount }, st)
  const outOfRange = amount < st.minAmount || amount > st.maxAmount
  const handled = !(it.status === 'received' || it.status === 'needs_attention')
  const mergeTargets = [...new Map([...h.sameTitleApps, ...h.orgApps].map(a => [a.id, a])).values()].filter(a => !['closed', 'withdrawn', 'approved', 'declined'].includes(a.state))
  const field = (l: string) => it.payload.find(p => p.label === l)?.value

  const accept = async () => {
    if (!(await confirmDialog('Accept this expression of interest?', `It becomes a ${STAGE_NAME[stage]} application for ${money(amount)} and screening starts. The first reply to the applicant is then due.`, 'Yes, accept'))) return
    if (!(await stepUp())) return; const appId = loadIntake(it.id, 'accept', { stage, amount }); if (appId) nav(`/fund/applications/${appId}`) }
  const merge = async () => { if (!mergeInto || !(await stepUp())) return; if (mergeIntake(it.id, mergeInto)) { setModal(''); nav(`/fund/applications/${mergeInto}`) } }
  const discard = async () => { if (!reason || !(await stepUp())) return; if (loadIntake(it.id, 'discard', { discardReason: reason })) { setModal(''); nav('/fund/intake') } }

  return (
    <Page title={`Load ${it.reference}`} sub={<>Received {fmtDateTime(it.receivedAt)} {it.source === 'manual_entry' ? 'by manual entry' : 'through the online form'}. You declared no conflict, so the full submission is open to you.</>}
      actions={!handled && <>
        <button className="btn ghost" onClick={() => setModal('discard')}>Discard</button>
        <button className="btn ghost" onClick={() => setModal('merge')}>Merge</button>
        <button className="btn" onClick={accept}>Accept</button>
      </>}>
      {handled && (
        <div className="alert info small" style={{ marginBottom: 16 }}>
          <span>{STATUS_LABEL[it.status]} by {nameOf(it.handledBy)} on {fmtDateTime(it.handledAt)}.{it.discardReason ? ` Reason: ${it.discardReason}.` : ''}</span>
          <span className="right row">
            {it.applicationId && <Link className="link" to={`/fund/applications/${it.applicationId}`}>Open the application</Link>}
            {it.status === 'discarded' && <button className="btn ghost small" onClick={() => restoreIntake(it.id)}>Restore</button>}
          </span>
        </div>
      )}
      {it.status === 'needs_attention' && <div className="alert warn small" style={{ marginBottom: 16 }}>{it.attentionReason ?? 'This submission needs attention before it is loaded.'}</div>}

      <div className="split">
        <div className="card flush pop">
          <div className="card-h"><h3>Submission</h3><span className="small muted">Read only. Shown exactly as submitted.</span></div>
          <div className="kv">
            <div className="k">Organisation</div><div className="applicant-text">{it.organisationNameGiven}</div>
            <div className="k">Project title</div><div className="applicant-text">{it.projectTitle}</div>
            <div className="k">Key people</div><div className="applicant-text">{it.keyPeople.join('\n')}</div>
            <div className="k">Partners</div><div className="applicant-text">{it.partnerNames.join('\n') || 'None'}</div>
            <div className="k">Stage asked for</div><div>{STAGE_NAME[it.stage]}</div>
            <div className="k">Amount requested</div><div>{money(it.amountRequested)}</div>
            {it.payload.map(p => <Fragment key={p.label}><div className="k">{p.label}</div><div className="applicant-text">{p.value}</div></Fragment>)}
          </div>
        </div>

        <div className="stack">
          <div className="card flush pop">
            <div className="card-h"><h3>Proposed record</h3><span className="small muted">Check before you accept</span></div>
            <div className="kv">
              <div className="k">Organisation</div>
              <div>{h.org ? <><span className="bold">{h.org.legalName}</span> <Tag tone="blue">Returning organisation</Tag><div className="small muted">Exact ABN match. {h.orgApps.length} earlier {h.orgApps.length === 1 ? 'application' : 'applications'}.</div></>
                : <><span className="applicant-text">{it.organisationNameGiven}</span> <Tag tone="soft">New organisation</Tag></>}</div>
              <div className="k">ABN</div>
              <div>{abn ? <span className="row" style={{ gap: 8 }}>{abn}{abnLink(abn) && <a className="link small row" style={{ gap: 4 }} href={abnLink(abn)} target="_blank" rel="noreferrer noopener">Check on ABN Lookup <ExternalLink size={13} /></a>}</span> : <Tag tone="hot">No ABN given</Tag>}</div>
              <div className="k">Primary contact</div><div className="applicant-text">{field('Contact name') ? `${field('Contact name')}\n${field('Contact email') ?? ''}` : <span className="muted">Not given</span>}</div>
              <div className="k">Stage</div>
              <div>{handled ? STAGE_NAME[it.stage] : <select value={stage} onChange={e => setStage(e.target.value as FundStage)} style={{ width: 'auto' }}>{STAGES.map(s => <option key={s} value={s}>{STAGE_NAME[s]}</option>)}</select>}</div>
              <div className="k">Amount</div>
              <div>{handled ? money(it.amountRequested) : <input type="number" value={amount} onChange={e => setAmount(Number(e.target.value))} style={{ width: 140 }} />}
                {!handled && outOfRange && <div className="small" style={{ color: '#a31a3e' }}>Outside the {STAGE_NAME[stage]} range of {money(st.minAmount)} to {money(st.maxAmount)}. Check with the applicant before accepting.</div>}</div>
              <div className="k">How the Board decides</div><div>{route === 'fast' ? 'Board vote between meetings' : 'Next Board meeting'}<div className="small muted">{route === 'fast' ? (stage === 'seed' ? 'Every Seed request is decided by a Board vote between meetings.' : `Up to ${money(st.fastRouteMaxAmount ?? 0)}, when it follows a Fund-supported Development grant.`) : stage === 'seed' ? '' : st.fastRouteEligible ? `Requests over ${money(st.fastRouteMaxAmount ?? 0)}, or not following a Fund-supported grant, go to the next Board meeting.` : `${STAGE_NAME[stage]} requests always go to the next Board meeting.`} <Link className="link" to="/fund/how">How a grant is decided</Link></div></div>
              <div className="k">Fixed on accept</div><div className="small">Criteria version {inForceCriteria(f).version} and {STAGE_NAME[stage]} stage settings version {st.version}. Reply due {st.replyTargetDays} business days after loading.</div>
            </div>
          </div>

          <div className="card pop stack tight">
            <h3 style={{ fontSize: 15 }}>Checks</h3>
            {h.dupIntake.length > 0 ? h.dupIntake.map(d => <div key={d.id} className="alert warn small">Possible duplicate: {d.reference} ({d.projectTitle}) received within 24 hours with the same contact email or a similar title.</div>)
              : <div className="small muted">No duplicate submissions within 24 hours.</div>}
            {h.sameTitleApps.map(a => <div key={a.id} className="alert warn small">An open application has a similar title: {a.reference}, {a.card.projectTitle} ({STATE_LABEL[a.state]}). Consider Merge.</div>)}
            {h.overdue ? <div className="alert warn small">This organisation has overdue reporting on an earlier grant.</div> : h.org && <div className="small muted">No overdue reporting on earlier grants.</div>}
            <div className="small muted">When you accept, and again when a panel is chosen, the Hub checks the names against the Council interests register. Any match is flagged for staff to confirm.</div>
          </div>
        </div>
      </div>

      {modal === 'merge' && (
        <Modal title="Merge into an existing application" onClose={() => setModal('')}
          footer={<><button className="btn ghost small" onClick={() => setModal('')}>Cancel</button><button className="btn small" disabled={!mergeInto} onClick={merge}>Merge</button></>}>
          <div className="stack">
            <p className="small">New key people or partners will be added to the existing application. Everyone who already declared is asked to declare again. Letter L3 is drafted.</p>
            {mergeTargets.length ? mergeTargets.map(a => {
              const open = canSeeApplication(me, a, f)
              return (
                <label key={a.id} className={`declopt ${mergeInto === a.id ? 'on' : ''}`}>
                  <input type="radio" name="merge" disabled={!open} checked={mergeInto === a.id} onChange={() => setMergeInto(a.id)} />
                  <span><span className="bold">{a.reference}: {a.card.projectTitle}</span><span className="small muted" style={{ display: 'block' }}>{a.card.organisationName} · {STATE_LABEL[a.state]}{!open && ' · declare on this application first'}</span></span>
                </label>
              )
            }) : <div className="small muted">No open application from this organisation or with a similar title.</div>}
          </div>
        </Modal>
      )}
      {modal === 'discard' && (
        <Modal title="Discard this submission" onClose={() => setModal('')}
          footer={<><button className="btn ghost small" onClick={() => setModal('')}>Cancel</button><button className="btn small" disabled={!reason} onClick={discard}>Discard</button></>}>
          <div className="stack">
            <p className="small">Discard only spam, tests and duplicates. A submission that may not meet the eligibility tests is accepted and screened, never discarded. You can restore a discard for 30 days.</p>
            <Field label="Reason">
              <select value={reason} onChange={e => setReason(e.target.value as IntakeSubmission['discardReason'])}>
                <option value="">Choose a reason</option><option value="spam">Spam</option><option value="test">Test</option><option value="duplicate">Duplicate</option>
              </select>
            </Field>
          </div>
        </Modal>
      )}
    </Page>
  )
}

const lines = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean)

/** Manual entry for phone, email or alternative-format expressions of interest. */
export function IntakeNew() {
  const f = useFund()
  const me = useMeId()
  const nav = useNavigate()
  const [card, setCard] = useState({ organisationName: '', projectTitle: '', keyPeople: '', partnerNames: '' })
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [intakeId, setIntakeId] = useState('')
  const [d, setD] = useState({ stage: 'seed' as FundStage, amount: 0, notice: '', contactName: '', contactEmail: '', contactPhone: '', abn: '', state: '', where: '', audience: '', about: '' })
  const cardFields = { organisationName: card.organisationName.trim(), projectTitle: card.projectTitle.trim(), keyPeople: lines(card.keyPeople), partnerNames: lines(card.partnerNames) }
  const onDeclare = (c: DeclChoice, cat?: ConflictCategory, desc?: string) => {
    const id = createManualIntake(cardFields, c, cat, desc)
    if (!id) return false
    setIntakeId(id)
    if (c === 'no_conflict') setStep(3); else nav('/fund/intake')
    return true
  }
  const save = () => {
    const payload = [['Contact name', d.contactName], ['Contact email', d.contactEmail], ['Contact phone', d.contactPhone], ['ABN', d.abn], ['State', d.state],
      ['Where the project will be made', d.where], ['Primary audience', d.audience], ['About the project', d.about]].map(([label, value]) => ({ label, value }))
    if (completeManualIntake(intakeId, { stage: d.stage, amount: d.amount, notice: d.notice, payload })) nav(`/fund/intake/${intakeId}`)
  }
  const ref = f.intake.find(i => i.id === intakeId)?.reference
  return (
    <Page title="Manual entry" sub="For expressions of interest received by phone, email or in another format. Enter the card first and declare before you record the rest.">
      <div className="steps" style={{ marginBottom: 20 }}>
        {['1. Card', '2. Declare', '3. Details'].map((s, i) => <div key={s} className={`st ${i + 1 < step ? 'done' : i + 1 === step ? 'now' : ''}`}>{s}</div>)}
      </div>
      {step === 1 && (
        <div className="card pop stack" style={{ maxWidth: 720 }}>
          <Field label="Organisation"><input type="text" value={card.organisationName} onChange={e => setCard({ ...card, organisationName: e.target.value })} /></Field>
          <Field label="Project title"><input type="text" value={card.projectTitle} onChange={e => setCard({ ...card, projectTitle: e.target.value })} /></Field>
          <Field label="Key people" hint="One per line, with their role. At least the lead creative."><textarea rows={3} value={card.keyPeople} onChange={e => setCard({ ...card, keyPeople: e.target.value })} /></Field>
          <Field label="Partners and co-producers" hint="One per line."><textarea rows={2} value={card.partnerNames} onChange={e => setCard({ ...card, partnerNames: e.target.value })} /></Field>
          <div className="row"><button className="btn" disabled={!cardFields.organisationName || !cardFields.projectTitle || !cardFields.keyPeople.length} onClick={() => setStep(2)}>Continue to declaration</button>
            <Link className="link small" to="/fund/intake">Cancel</Link></div>
        </div>
      )}
      {step === 2 && (
        <div className="gate">
          <DeclarationCardView card={cardFields} />
          <div className="card pop stack">
            <div className="small">Declare before recording the rest of the expression of interest. If you have a conflict, the card is saved and another Fund staff member completes the entry.</div>
            <DeclarationForm resolver={resolverFor(me)} onDeclare={onDeclare} />
            <button className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => setStep(1)}>Back to the card</button>
          </div>
        </div>
      )}
      {step === 3 && (
        <div className="card pop stack" style={{ maxWidth: 820 }}>
          <div className="small muted">Reference {ref}. You declared no conflict.</div>
          <div className="grid3">
            <Field label="Stage"><select value={d.stage} onChange={e => setD({ ...d, stage: e.target.value as FundStage })}>{STAGES.map(s => <option key={s} value={s}>{STAGE_NAME[s]}</option>)}</select></Field>
            <Field label="Amount requested"><input type="number" value={d.amount || ''} onChange={e => setD({ ...d, amount: Number(e.target.value) })} /></Field>
            <Field label="ABN"><input type="text" value={d.abn} onChange={e => setD({ ...d, abn: e.target.value })} /></Field>
            <Field label="Contact name"><input type="text" value={d.contactName} onChange={e => setD({ ...d, contactName: e.target.value })} /></Field>
            <Field label="Contact email"><input type="email" value={d.contactEmail} onChange={e => setD({ ...d, contactEmail: e.target.value })} /></Field>
            <Field label="Contact phone"><input type="text" value={d.contactPhone} onChange={e => setD({ ...d, contactPhone: e.target.value })} /></Field>
            <Field label="Organisation state"><input type="text" value={d.state} onChange={e => setD({ ...d, state: e.target.value })} /></Field>
            <Field label="Where the project will be made"><input type="text" value={d.where} onChange={e => setD({ ...d, where: e.target.value })} /></Field>
            <Field label="Primary audience"><input type="text" value={d.audience} onChange={e => setD({ ...d, audience: e.target.value })} /></Field>
          </div>
          <Field label="About the project" hint="Record what the applicant told you, in their words where possible."><textarea rows={4} value={d.about} onChange={e => setD({ ...d, about: e.target.value })} /></Field>
          <Field label="Collection notice" hint="Required. The applicant must be told who collects their information and why.">
            <select value={d.notice} onChange={e => setD({ ...d, notice: e.target.value })}>
              <option value="">How was the collection notice given?</option>
              <option>Collection notice read out by phone</option><option>Collection notice sent by email</option><option>Collection notice given in an alternative format</option>
            </select>
          </Field>
          <div className="row"><button className="btn" onClick={save}>Save to intake</button><span className="small muted">You then review it and accept it like any other submission.</span></div>
        </div>
      )}
    </Page>
  )
}
