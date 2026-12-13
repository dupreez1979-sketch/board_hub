// The director's Fund decision resolution at /between/:id (plan section 5.2),
// designed for a phone first. One card per request. Each card shows the
// organisation, project title, key people and partners until the director
// declares; "No conflict" opens the paper and the vote, "Conflict: I will step
// out" removes them from that item, "Unsure" goes to the Chair. "Approve all" is
// offered only for items with no dissent or flags.
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, FileText, Lock } from 'lucide-react'
import { personName, useMe, useStore } from '../../store'
import { fmtDate, fmtDateTime } from '../../lib'
import { Empty, Field, Modal, Tag, confirmDialog } from '../../ui'
import { StepUpHost, stepUp } from '../StepUp'
import type { ConflictCategory, DeclChoice, FundBallotChoice, FundResolutionItem } from '../types'
import { CATEGORY_LABEL, RECOMMENDATION_LABEL, STAGE_NAME, declStatus, findApp, money, useFund, useFundCan } from '../store'
import {
  BALLOT_LABEL, castFundVotes, countedBallots, declareOnItem, directorStatus, eligibleNow, isClean, quorumCount, remindDirectors, resolveDirectorUnsure,
} from '../board'
import './board.css'

type Pending = Record<string, { choice: FundBallotChoice; reason: string }>

export default function FundResolution() {
  const { id } = useParams()
  const nav = useNavigate()
  const me = useMe()
  const s = useStore()
  useFund() // re-render when the Fund side changes (exclusions from the Fund side apply here too)
  const fundCan = useFundCan()
  const [pending, setPending] = useState<Pending>({})
  const [summary, setSummary] = useState<FundResolutionItem | null>(null)
  const r = s.resolutions.find(x => x.id === id)
  if (!r || r.kind !== 'fund_decision') return <Empty title="Not found" action={<button className="btn small" onClick={() => nav('/between')}>Back</button>} />
  const items = r.fundItems ?? []
  const bridge = fundCan('boardBridge')
  const voter = items.some(i => i.eligibleVotersSnapshot.includes(me.id))
  const isChair = me.access === 'chair'
  const isDeputy = me.position === 'Deputy Chair'
  /** Who may read an item's paper: a director who declared clear, or the company secretary who declared clear on the Fund side. */
  const canRead = (i: FundResolutionItem) => directorStatus(i, me.id) === 'clear' || (bridge && !voter && (() => { const a = findApp(i.fundApplicationId); return !!a && declStatus(me.id, a) === 'clear' })())
  const myBallot = (i: FundResolutionItem) => i.ballots.find(b => b.personId === me.id && !b.setAside)
  const canVote = (i: FundResolutionItem) => i.status === 'open' && directorStatus(i, me.id) === 'clear' && !myBallot(i)
  const toDeclare = items.filter(i => i.status === 'open' && directorStatus(i, me.id) === 'none')
  const toVote = items.filter(canVote)
  const cleanToVote = toVote.filter(isClean)
  const chosen = Object.entries(pending).filter(([iid]) => toVote.some(i => i.id === iid))
  const closedCount = items.filter(i => i.status === 'closed').length
  const quorum = quorumCount(s.people, s.settings.quorumPct)

  const submit = async (approveAllClean: boolean) => {
    const votes = new Map<string, { itemId: string; choice: FundBallotChoice; reason?: string }>()
    chosen.forEach(([itemId, v]) => votes.set(itemId, { itemId, choice: v.choice, reason: v.reason }))
    if (approveAllClean) cleanToVote.forEach(i => { if (!votes.has(i.id)) votes.set(i.id, { itemId: i.id, choice: 'approve' }) })
    if (!votes.size) return
    if (approveAllClean && !(await confirmDialog('Approve all items you have no conflict on?', `You will approve ${cleanToVote.map(i => `item ${i.number}`).join(', ')}.${chosen.length ? ' Your other choices are submitted too.' : ''} Items with dissent or a flag are not included.`, 'Approve'))) return
    if (!(await stepUp())) return
    if (castFundVotes(r.id, [...votes.values()])) setPending({})
  }

  const head = r.status === 'closed' ? <Tag tone="soft">Closed</Tag> : <Tag tone="blue">Voting open</Tag>
  // Pink for one main action only: "Approve all" when it is offered, otherwise "Submit my votes".
  const approveAllMain = cleanToVote.length > 0

  return (
    <div className="fr">
      <button className="link small row" style={{ gap: 4, marginBottom: 12, textDecoration: 'none' }} onClick={() => nav('/between')}><ArrowLeft size={14} />Between meetings</button>
      <header className="fr-head">
        <div className="row wrap" style={{ gap: 8 }}>{head}<Tag tone="outline">Fund decision resolution</Tag></div>
        <h1>{r.title}</h1>
        <p className="sub">{items.length} {items.length === 1 ? 'request' : 'requests'} to the Children's Theatre Investment Fund, recommended by the Children's Theatre Advisory Council. Each request is a separate resolution of the Board.
          {r.status === 'voting' ? ` Each item closes as soon as the last eligible director votes, and by ${fmtDateTime(r.closes)} at the latest.` : ` Closed ${fmtDate(r.decisionDate)}.`}</p>
      </header>

      {voter && r.status === 'voting' && (
        <div className="fr-progress" aria-live="polite">
          <div><b>{toDeclare.length}</b><span>to declare</span></div>
          <div><b>{toVote.length}</b><span>to vote</span></div>
          <div><b>{closedCount}</b><span>of {items.length} closed</span></div>
        </div>
      )}
      {!voter && !bridge && <div className="alert info small" style={{ marginBottom: 14 }}>You are not a voter on this resolution. You see each item's organisation, title and status only.</div>}
      {bridge && !voter && r.status === 'voting' && (
        <div className="card fr-sec">
          <div className="grow small"><b>Company secretary.</b> {r.voters.length} {r.voters.length === 1 ? 'director has' : 'directors have'} something to act on{r.voters.length ? `: ${r.voters.map(personName).join(', ')}` : ''}. Reminders go only to eligible directors who have not voted; excluded directors get none.</div>
          <button className="btn ghost small" disabled={!r.voters.length} onClick={() => remindDirectors(r.id)}>Send reminder</button>
        </div>
      )}

      <div className="fr-list">
        {items.map(i => {
          const st = directorStatus(i, me.id)
          const readable = canRead(i)
          const ballot = myBallot(i)
          const p = pending[i.id]
          const counted = countedBallots(i)
          const elig = eligibleNow(i)
          const unsureOthers = i.declarations.filter(d => d.choice === 'unsure' && !d.resolution && d.personId !== me.id &&
            (s.people.find(x => x.id === d.personId)?.access === 'chair' ? isDeputy : isChair))
          const regMatch = st === 'none' ? s.interests.filter(x => x.personId === me.id && !x.closed && [i.organisationName, ...i.partnerNames].some(n => similar(n, x.organisation))) : []
          return (
            <article key={i.id} className={`fr-item ${i.status === 'closed' ? 'done' : ''}`} aria-label={`Item ${i.number}: ${i.projectTitle}`}>
              <div className="fr-item-h">
                <span className="tiny muted">Item {i.number}</span>
                <ItemStatus i={i} st={st} voted={!!ballot} />
              </div>
              <div>
                <div className="fr-org">{i.organisationName}</div>
                <div className="fr-title">{i.projectTitle}</div>
                <div className="small muted">{STAGE_NAME[i.stage]}{readable && st !== 'excluded' ? ` · requested ${money(i.amountRequested)}` : ''}</div>
              </div>

              {st === 'excluded' && <div className="alert small"><Lock size={15} /><span>You stepped out of this item. You do not see its paper, amount or recommendation and you do not vote on it. The item closes without you.</span></div>}
              {st === 'unsure' && <div className="alert warn small"><span>Your "Unsure" declaration is with the {isChair ? 'Deputy Chair' : 'Chair'}. The paper stays closed until it is resolved.</span></div>}

              {(st === 'none' || (!voter && !readable)) && st !== 'excluded' && (
                <dl className="fr-card">
                  <div><dt>Key people</dt><dd>{i.keyPeople.join('; ') || 'None listed'}</dd></div>
                  <div><dt>Partners</dt><dd>{i.partnerNames.join('; ') || 'None listed'}</dd></div>
                </dl>
              )}
              {st === 'none' && i.status === 'open' && (
                <>
                  {regMatch.map(x => <div key={x.id} className="alert warn small"><span>Your register of interests lists <b>{x.organisation}</b> ({x.nature.replace(/\.$/, '')}). The register does not replace this declaration.</span></div>)}
                  <DeclareBox name={`decl_${i.id}`} onDeclare={(c, cat, d) => declareOnItem(r.id, i.id, c, cat, d)} />
                </>
              )}

              {readable && st !== 'excluded' && (
                <>
                  <dl className="fr-facts">
                    <div><dt>Council recommendation</dt><dd>{RECOMMENDATION_LABEL[i.recommendation]}{i.amountRecommended ? ` ${money(i.amountRecommended)}` : ''}</dd></div>
                    <div><dt>Council scoring</dt><dd>{i.ruleSummary}</dd></div>
                    <div><dt>Fund budget left if approved</dt><dd>{money(i.envelopeAfter)} <span className="tiny muted">of {money(i.envelopeBefore)} left in {i.envelopeYear}</span></dd></div>
                    <div className="wide"><dt>Conditions</dt><dd>{i.conditions || 'None'}</dd></div>
                    <div className="wide"><dt>How it serves our purpose</dt><dd>{i.purposeFit}</dd></div>
                    <div className="wide"><dt>Council conflicts managed</dt><dd className="small">{i.declarationSummary}</dd></div>
                  </dl>
                  {(i.dissent || i.differsFromRule || i.flags.length > 0) && (
                    <div className="fr-flags">
                      {i.dissent && <div className="alert warn small"><span><b>Dissent.</b> {i.dissent}</span></div>}
                      {i.differsFromRule && <div className="alert warn small"><span><b>Differs from the Council scoring result.</b> {i.moderationNote}</span></div>}
                      {i.flags.map(fl => <Tag key={fl} tone="hot">{fl}</Tag>)}
                    </div>
                  )}
                  <div className="fr-motion"><span className="tiny muted">Motion</span><div>{i.motion}</div></div>
                  <button className="link small row" style={{ gap: 6, alignSelf: 'flex-start' }} onClick={() => setSummary(i)}><FileText size={14} />Read one-page summary</button>
                </>
              )}

              {canVote(i) && (
                <div className="fr-voting">
                  {!isClean(i) && <div className="tiny muted">Vote on this item individually. It is not included in "Approve all".</div>}
                  <div className="fr-vote" role="radiogroup" aria-label={`Your vote on item ${i.number}`}>
                    {(Object.keys(BALLOT_LABEL) as FundBallotChoice[]).map(c => (
                      <button key={c} type="button" role="radio" aria-checked={p?.choice === c} className={p?.choice === c ? 'on' : ''}
                        onClick={() => setPending({ ...pending, [i.id]: { choice: c, reason: p?.reason ?? '' } })}>{BALLOT_LABEL[c]}</button>
                    ))}
                  </div>
                  {(p?.choice === 'not_approve' || p?.choice === 'take_to_meeting') && (
                    <Field label="Reason" hint="Goes with the request to the next Board meeting. A split circular is not treated as a decline.">
                      <textarea rows={2} value={p.reason} onChange={e => setPending({ ...pending, [i.id]: { ...p, reason: e.target.value } })} />
                    </Field>
                  )}
                </div>
              )}
              {ballot && <div className="small"><b>Your vote:</b> {BALLOT_LABEL[ballot.choice]}, {fmtDateTime(ballot.at)}{ballot.reason ? `. ${ballot.reason}` : ''}</div>}
              {st === 'clear' && i.status === 'open' && (
                <button className="link tiny" style={{ alignSelf: 'flex-start' }} onClick={async () => {
                  if (await confirmDialog('Declare a conflict on this item?', 'You will step out of this item. Any vote you cast on it is set aside and the company secretary reviews the item.', 'Step out')) declareOnItem(r.id, i.id, 'step_out', 'other', 'Declared after opening the paper')
                }}>I need to declare a conflict on this item</button>
              )}

              {(readable || bridge) && i.status === 'open' && st !== 'excluded' && <div className="tiny muted">{counted.length} of {elig.length} eligible directors have voted. Quorum is {quorum}.</div>}
              {i.status === 'closed' && st !== 'excluded' && <div className={`alert small ${i.outcome === 'approved' ? '' : 'warn'}`}><span><b>{i.outcome === 'approved' ? 'Approved.' : 'Moved to the next Board meeting.'}</b> {i.outcomeNote} {i.outcome === 'approved' ? 'Sent to the Fund: register entry, funded project and a draft letter for Fund staff to check.' : ''}</span></div>}
              {bridge && i.reviewNote && <div className="alert warn small"><span><b>For review.</b> {i.reviewNote}</span></div>}

              {unsureOthers.map(d => <ResolveUnsure key={d.id} name={personName(d.personId)} note={d.description} onResolve={(res, n) => resolveDirectorUnsure(r.id, i.id, d.id, res, n)} />)}
            </article>
          )
        })}
      </div>

      {voter && r.status === 'voting' && (toVote.length > 0 || toDeclare.length > 0) && (
        <div className="fr-bar">
          {cleanToVote.length > 0 && <button className="btn" onClick={() => submit(true)}>Approve all items with no conflict ({cleanToVote.length})</button>}
          <button className={approveAllMain ? 'btn ink' : 'btn'} disabled={!chosen.length} onClick={() => submit(false)}>Submit my votes{chosen.length ? ` (${chosen.length})` : ''}</button>
          <span className="tiny muted fr-bar-note">{toDeclare.length ? `Declare on ${toDeclare.length} more ${toDeclare.length === 1 ? 'item' : 'items'} to see ${toDeclare.length === 1 ? 'its' : 'their'} paper.` : toVote.length > cleanToVote.length ? 'Items with dissent or a flag need an individual vote.' : ''}</span>
        </div>
      )}
      {summary && <SummaryModal i={summary} onClose={() => setSummary(null)} />}
      <StepUpHost />
    </div>
  )
}

const norm = (x: string) => x.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\b(inc|ltd|pty|the)\b/g, '').trim()
const similar = (a: string, b: string) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || x.includes(y) || y.includes(x)) }

function ItemStatus({ i, st, voted }: { i: FundResolutionItem; st: string; voted: boolean }) {
  if (st === 'excluded') return <Tag tone="outline">Stepped out</Tag>
  if (i.status === 'closed') return i.outcome === 'approved' ? <Tag tone="teal">Approved</Tag> : <Tag tone="yellow">To a meeting</Tag>
  if (st === 'unsure') return <Tag tone="yellow">With the Chair</Tag>
  if (st === 'none') return <Tag tone="yellow">Declare first</Tag>
  if (voted) return <Tag tone="blue">Voted, waiting for others</Tag>
  if (st === 'clear') return <Tag tone="blue">Ready to vote</Tag>
  return <Tag tone="blue">Open</Tag>
}

function DeclareBox({ name, onDeclare }: { name: string; onDeclare: (c: DeclChoice, cat?: ConflictCategory, d?: string) => boolean }) {
  const [choice, setChoice] = useState<DeclChoice | ''>('')
  const [cat, setCat] = useState<ConflictCategory | ''>('')
  const [desc, setDesc] = useState('')
  const opts: [DeclChoice, string, string][] = [
    ['no_conflict', 'No conflict', 'I have no interest in this organisation, its people or partners. The paper opens.'],
    ['step_out', 'Conflict: I will step out', 'I will not see the paper or vote on this item.'],
    ['unsure', 'Unsure', 'Ask the Chair. The paper stays closed until it is resolved.'],
  ]
  return (
    <div className="fr-declare">
      <div className="small bold">Declare before the paper opens</div>
      {opts.map(([v, label, hint]) => (
        <label key={v} className={`declopt ${choice === v ? 'on' : ''}`}>
          <input type="radio" name={name} checked={choice === v} onChange={() => setChoice(v)} />
          <span><span className="bold">{label}</span><span className="small muted" style={{ display: 'block' }}>{hint}</span></span>
        </label>
      ))}
      {(choice === 'step_out' || choice === 'unsure') && (
        <>
          <Field label="Category"><select value={cat} onChange={e => setCat(e.target.value as ConflictCategory)}><option value="">Choose a category</option>{Object.entries(CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Short description" hint="Seen by you, the Chair and the company secretary only."><textarea rows={2} value={desc} onChange={e => setDesc(e.target.value)} maxLength={300} /></Field>
        </>
      )}
      <button className="btn ghost small" style={{ alignSelf: 'flex-start' }} disabled={!choice} onClick={() => choice && onDeclare(choice, cat || undefined, desc)}>Submit declaration</button>
    </div>
  )
}

function ResolveUnsure({ name, note, onResolve }: { name: string; note?: string; onResolve: (r: 'no_conflict' | 'step_out', note: string) => boolean }) {
  const [text, setText] = useState('')
  return (
    <div className="fr-declare">
      <div className="small"><b>{name} is unsure</b> whether they have a conflict on this item.{note ? ` "${note}"` : ''}</div>
      <Field label="Resolution note"><input type="text" value={text} onChange={e => setText(e.target.value)} /></Field>
      <div className="row wrap"><button className="btn ghost small" onClick={() => onResolve('no_conflict', text)}>No conflict</button><button className="btn ghost small" onClick={() => onResolve('step_out', text)}>Step out</button></div>
    </div>
  )
}

/** The one-page summary. In the real build this is a server-generated PDF of the same snapshot. */
function SummaryModal({ i, onClose }: { i: FundResolutionItem; onClose: () => void }) {
  return (
    <Modal title={`One-page summary: item ${i.number}`} onClose={onClose} wide>
      <div className="fr-summary">
        <div className="tiny muted">Children's Theatre Investment Fund · {i.reference} · prepared for the Board of the National Children's Theatre Initiative</div>
        <h3>{i.projectTitle}</h3>
        <div className="bold">{i.organisationName}</div>
        <dl className="fr-facts">
          <div><dt>Stage</dt><dd>{STAGE_NAME[i.stage]}</dd></div>
          <div><dt>Requested</dt><dd>{money(i.amountRequested)}</dd></div>
          <div><dt>Recommended</dt><dd>{RECOMMENDATION_LABEL[i.recommendation]}{i.amountRecommended ? ` ${money(i.amountRecommended)}` : ''}</dd></div>
          <div className="wide"><dt>Key people</dt><dd>{i.keyPeople.join('; ')}</dd></div>
          <div className="wide"><dt>Partners</dt><dd>{i.partnerNames.join('; ') || 'None'}</dd></div>
          <div className="wide"><dt>Council scoring</dt><dd>{i.ruleSummary}</dd></div>
          <div className="wide"><dt>Council's reasons</dt><dd>{i.reasons}</dd></div>
          {i.dissent && <div className="wide"><dt>Dissent</dt><dd>{i.dissent}</dd></div>}
          <div className="wide"><dt>Conditions</dt><dd>{i.conditions || 'None'}</dd></div>
          <div className="wide"><dt>How it serves our purpose</dt><dd>{i.purposeFit}</dd></div>
          {i.staffComment && <div className="wide"><dt>Staff comment</dt><dd>{i.staffComment}</dd></div>}
          <div className="wide"><dt>Council declarations</dt><dd>{i.declarationSummary}</dd></div>
          <div className="wide"><dt>Fund budget</dt><dd>{money(i.envelopeBefore)} remaining in {i.envelopeYear} before this request; {money(i.envelopeAfter)} after approval.</dd></div>
          <div className="wide"><dt>Escalation flags</dt><dd>{i.flags.join('; ') || 'None'}</dd></div>
        </dl>
      </div>
    </Modal>
  )
}
