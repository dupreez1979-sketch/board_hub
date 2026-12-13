// The declaration gate. Shared by every screen that opens an application or an
// intake submission. Before declaring, a person sees only the organisation,
// project title, key people and partners, and must choose one of three options:
// No conflict; Conflict: I will step out; Unsure. A conflict, or an unresolved
// "Unsure", locks them out (plan section 6.1).
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Lock, ShieldAlert, ShieldCheck } from 'lucide-react'
import { fmtDateTime } from '../lib'
import { Empty, Field, Page, Tag } from '../ui'
import type { ConflictCategory, DeclChoice, FundApplication } from './types'
import {
  CATEGORY_LABEL, canSeeApplication, canSeeCard, declStatus, declare, fundCan, getFund, intakeStatus, declareIntake, missingAcks, stateAtLeast, useFund, useMeId,
  roundConfirmationNeeded, type DeclStatus,
} from './store'
import { useStore } from '../store'

export interface CardFields { organisationName: string; projectTitle: string; keyPeople: string[]; partnerNames: string[] }

export const WORDING_V1 = 'I have no conflict of interest with this organisation, this project, its key people or its partners. If that changes, I will declare it straight away and step out.'

/** Who resolves an "Unsure" declaration for this person (plan section 6.2). */
export function resolverFor(personId: string) {
  const f = getFund()
  if (fundCan(personId, 'councilChair', f)) return 'the company secretary'
  if (fundCan(personId, 'council', f) || fundCan(personId, 'boardLiaison', f)) return 'the Council chair'
  return 'the CEO (or another senior executive if the CEO is declaring)'
}

/** The card itself: the only thing visible before declaring. Applicant text is plain text. */
export function DeclarationCardView({ card, reference, version }: { card: CardFields; reference?: string; version?: number }) {
  const list = (xs: string[]) => (xs.length ? xs.join('\n') : 'None given')
  return (
    <div className="declcard">
      <div className="spread"><span className="tiny muted bold">What you see before declaring{reference ? ` · ${reference}` : ''}</span>{version && version > 1 ? <Tag tone="yellow">Updated (version {version})</Tag> : null}</div>
      <dl>
        <dt>Organisation</dt><dd className="applicant-text">{card.organisationName}</dd>
        <dt>Project title</dt><dd className="applicant-text">{card.projectTitle}</dd>
        <dt>Key people</dt><dd className="applicant-text">{list(card.keyPeople)}</dd>
        <dt>Partners</dt><dd className="applicant-text">{list(card.partnerNames)}</dd>
      </dl>
    </div>
  )
}

/** The three-option form. Returns true from onDeclare when recorded. */
export function DeclarationForm({ resolver, onDeclare, submitLabel = 'Submit declaration' }: {
  resolver: string; onDeclare: (choice: DeclChoice, category?: ConflictCategory, description?: string) => boolean | void; submitLabel?: string
}) {
  const [choice, setChoice] = useState<DeclChoice | ''>('')
  const [category, setCategory] = useState<ConflictCategory | ''>('')
  const [text, setText] = useState('')
  const opt = (v: DeclChoice, title: string, sub: string) => (
    <label className={`declopt ${choice === v ? 'on' : ''}`}>
      <input type="radio" name="decl" checked={choice === v} onChange={() => setChoice(v)} />
      <span><span className="bold">{title}</span><span className="small muted" style={{ display: 'block' }}>{sub}</span></span>
    </label>
  )
  const ready = choice === 'no_conflict' ? true : choice === 'step_out' ? !!category : choice === 'unsure' ? !!text.trim() : false
  const why = !choice ? 'Choose one of the three options.' : choice === 'step_out' && !category ? 'Choose a category for the conflict.' : choice === 'unsure' && !text.trim() ? 'Say what makes you unsure.' : ''
  return (
    <div className="stack">
      <div className="stack tight" role="radiogroup" aria-label="Your declaration">
        {opt('no_conflict', 'No conflict', WORDING_V1)}
        {opt('step_out', 'Conflict: I will step out', 'You will take no part in this application and will not see anything more about it.')}
        {opt('unsure', 'Unsure', `Ask ${resolver} to decide. You will not see anything more until they do.`)}
      </div>
      {choice === 'step_out' && (
        <div className="grid2">
          <Field label="Category">
            <select value={category} onChange={e => setCategory(e.target.value as ConflictCategory)}>
              <option value="">Choose a category</option>
              {(Object.keys(CATEGORY_LABEL) as ConflictCategory[]).map(c => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
            </select>
          </Field>
          <Field label="Short description (optional)" hint="Seen only by you, the Council chair, the company secretary and the Fund manager.">
            <input type="text" value={text} onChange={e => setText(e.target.value)} maxLength={300} />
          </Field>
        </div>
      )}
      {choice === 'unsure' && (
        <Field label="What makes you unsure?" hint={`Seen only by you, ${resolver}, the company secretary and the Fund manager.`}>
          <textarea rows={3} value={text} onChange={e => setText(e.target.value)} maxLength={500} />
        </Field>
      )}
      <div className="row">
        <button className="btn" disabled={!ready} onClick={() => choice && onDeclare(choice, category || (choice === 'unsure' ? 'other' : undefined), text)}>{submitLabel}</button>
        <span className="small muted">{why || 'Your declaration is signed and time-stamped, and cannot be edited afterwards.'}</span>
      </div>
    </div>
  )
}

/** Shown when a declaration locks the person out. */
export function LockedOut({ status, resolver, title }: { status: DeclStatus; resolver: string; title: string }) {
  const unsure = status === 'unsure'
  return (
    <div className="card pop gate-locked">
      {unsure ? <ShieldAlert size={22} /> : <Lock size={22} />}
      <div className="stack tight">
        <h3 style={{ fontSize: 16 }}>{unsure ? 'Waiting for your "Unsure" declaration to be resolved' : status === 'excluded' ? 'You are excluded from this application' : 'You have stepped out of this application'}</h3>
        <div className="small">
          {unsure ? `You declared "Unsure" on ${title}. ${resolver[0].toUpperCase() + resolver.slice(1)} will decide. Until then you see only the organisation, project title, key people and partners.`
            : `You will not see anything more about ${title}, and you take no part in it. Only the Fund manager and the company secretary together can change this.`}
        </div>
        <div><Link className="link small" to="/fund/tasks">Back to my tasks</Link></div>
      </div>
    </div>
  )
}

function GateFrame({ title, sub, card, reference, version, children }: { title: string; sub: ReactNode; card: CardFields; reference?: string; version?: number; children: ReactNode }) {
  return (
    <Page title={title} sub={sub}>
      <div className="gate">
        <DeclarationCardView card={card} reference={reference} version={version} />
        <div className="card pop">{children}</div>
      </div>
    </Page>
  )
}

/** Not assigned, or no such application: the same message, so nothing leaks. */
export function NotAvailable() {
  return <div className="card pop"><Empty title="Not available" action={<Link className="btn ghost small" to="/fund">Back to Fund home</Link>}>Either the link is wrong or this record is not open to you. For privacy, the Hub does not say which. If you expected to see it, ask Fund staff.</Empty></div>
}

/**
 * Wrap anything that shows an application. Children render only once the
 * current user has declared "No conflict" on the current card version and may see it.
 */
export function ApplicationGate({ app, children }: { app?: FundApplication; children: ReactNode }) {
  const f = useFund()
  const id = useMeId()
  const board = useStore(s => s.people)
  if (!app || !canSeeCard(id, app, f, board)) return <NotAvailable />
  const raw = declStatus(id, app, f)
  // A person who declared "Conflict: I will step out" is told so, not just "excluded".
  const status: DeclStatus = raw === 'excluded' && f.declarations.some(d => d.applicationId === app.id && d.personId === id && (d.resolution ?? d.choice) === 'step_out') ? 'step_out' : raw
  const resolver = resolverFor(id)
  if (status === 'clear') {
    if (canSeeApplication(id, app, f, board)) return <>{children}</>
    const acks = missingAcks(id, f)
    return (
      <GateFrame title="Declaration recorded" sub="You have declared no conflict." card={app.card} version={app.card.cardVersion}>
        <div className="row top"><ShieldCheck size={20} />
          <div className="stack tight">
            {acks.length ? <><div className="bold">Acknowledge the Council documents first</div><div className="small">{acks.map(a => a.name).join(', ')}. You need to acknowledge these before any application opens.</div><Link className="link small" to="/fund/library">Go to the Council library</Link></>
              : !stateAtLeast(app.state, 'invited') ? <div className="small">This application is not open to the panel yet.</div> : <div className="small">This application is not open to you.</div>}
          </div>
        </div>
      </GateFrame>
    )
  }
  if (status === 'step_out' || status === 'excluded' || status === 'unsure') {
    return <GateFrame title="Declare your interests" sub="Declare before you see more than the organisation, project, key people and partners." card={app.card} version={app.card.cardVersion}><LockedOut status={status} resolver={resolver} title={`"${app.card.projectTitle}"`} /></GateFrame>
  }
  // Before declaring, a Council member clears the one-off steps in order: acknowledge the Council documents, then confirm interests for the round.
  const acksFirst = fundCan(id, 'council', f) && !fundCan(id, 'fundStaff', f) ? missingAcks(id, f) : []
  const round = roundConfirmationNeeded(id, app, f)
  if (acksFirst.length || round) {
    return (
      <GateFrame title="Before you can declare" sub="Two one-off steps come first. Then you declare on each application." card={app.card} version={app.card.cardVersion}>
        <ol className="checklist">
          <li className={acksFirst.length ? 'now' : 'done'}>
            <div className="bold">Acknowledge the Council documents</div>
            {acksFirst.length ? <><div className="small">{acksFirst.map(a => a.name).join(', ')}.</div><Link className="btn small" to="/fund/library">Go to the Council library</Link></> : <div className="small muted">Done.</div>}
          </li>
          {round && <li className={acksFirst.length ? '' : 'now'}>
            <div className="bold">Confirm your interests for {round.name}</div>
            <div className="small">Check that your entries in the Council interests register are up to date.</div>
            {!acksFirst.length && <Link className="btn small" to={`/fund/me?back=${encodeURIComponent(location.pathname)}#confirm`}>Confirm my interests</Link>}
          </li>}
          <li><div className="bold">Declare on this application</div><div className="small muted">No conflict, conflict, or unsure.</div></li>
        </ol>
      </GateFrame>
    )
  }
  const proposed = f.exclusions.find(e => e.applicationId === app.id && e.personId === id && e.proposed && !e.liftedAt)
  const names = [app.card.organisationName, ...app.card.keyPeople, ...app.card.partnerNames].map(x => x.toLowerCase())
  const match = f.standingInterests.find(si => si.personId === id && !si.toDate && names.some(n => n.includes(si.organisationName.toLowerCase())))
  const lastClear = f.declarations.filter(d => d.applicationId === app.id && d.personId === id).sort((a, b) => b.attestedAt.localeCompare(a.attestedAt))[0]
  return (
    <GateFrame title="Declare your interests" card={app.card} version={app.card.cardVersion}
      sub="Before you see anything else about this application, declare whether you have a conflict of interest. You see only the organisation, project title, key people and partners until you do.">
      <div className="stack">
        {status === 'redeclare' && <div className="alert warn small">The names on this application have changed since you declared on {fmtDateTime(lastClear?.attestedAt)} (for example a new partner was added). Please declare again.</div>}
        {match ? <div className="alert warn small"><span><b>{match.organisationName}</b> is in your interests register ({CATEGORY_LABEL[match.category].toLowerCase()}{match.description ? `: ${match.description}` : ''}). It appears on this application, so this is likely a conflict. If it is, choose "Conflict: I will step out".</span></div>
          : proposed && <div className="alert warn small">Your interests register may match this application: {proposed.matchedOn}. If it is a conflict, choose "Conflict: I will step out".</div>}
        <DeclarationForm resolver={resolver} onDeclare={(c, cat, d) => declare(app.id, c, cat, d)} />
      </div>
    </GateFrame>
  )
}

/** The same gate for an intake submission, before its full payload opens. */
export function IntakeGate({ intakeId, card, reference, children }: { intakeId: string; card: CardFields; reference: string; children: ReactNode }) {
  const f = useFund()
  const id = useMeId()
  const status = intakeStatus(intakeId, id, f)
  const resolver = resolverFor(id)
  if (status === 'clear') return <>{children}</>
  if (status !== 'none') {
    return <GateFrame title="Load expression of interest" sub="Declare before the full submission opens." card={card} reference={reference}>
      <LockedOut status={status} resolver={resolver} title={`"${card.projectTitle}"`} />
      <div className="small muted" style={{ marginTop: 10 }}>Another Fund staff member will load this submission.</div>
    </GateFrame>
  }
  return (
    <GateFrame title="Load expression of interest" card={card} reference={reference}
      sub="Declare before the full submission opens. The intake list shows only the organisation, project title, key people and partners.">
      <DeclarationForm resolver={resolver} onDeclare={(c, cat, d) => declareIntake(intakeId, c, cat, d)} />
    </GateFrame>
  )
}
