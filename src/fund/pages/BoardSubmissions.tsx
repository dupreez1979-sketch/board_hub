// Board submissions. Fund staff prepare drafts and mark them ready; they never
// write to the Board side. The company secretary (or a senior executive with
// both modules) sends them to the Board. Sent batches show status only: never
// votes, voters or exclusions.
import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { fmtDate } from '../../lib'
import { Check, Empty, Field, Modal, Page, Tag } from '../../ui'
import { useStore } from '../../store'
import type { BoardSubmissionDraft, DecisionBatch } from '../types'
import { stepUp } from '../StepUp'
import {
  RECOMMENDATION_LABEL, STAGE_NAME, batchName, canSeeApplication, envelopePosition, escalationFlags, finalRecommendation, findApp, markReady, money, seedBatchStatus,
  submitToBoard, useFund, useFundCan, useMeId,
} from '../store'
import { markSeedBatchReady, openBatchForVoting } from '../workflow'
import { ReviewSendModal } from '../board/ReviewSend'

const BATCH_STATUS: Record<DecisionBatch['status'], [string, string]> = { ready: ['yellow', 'Ready'], sent: ['blue', 'On the agenda'], open: ['blue', 'Open for voting'], closed: ['teal', 'Closed'] }

export default function BoardSubmissions() {
  const f = useFund()
  const me = useMeId()
  const board = useStore(s => s.people)
  const can = useFundCan()
  const nav = useNavigate()
  const staff = can('fundStaff'), bridge = can('boardBridge')
  const [prep, setPrep] = useState<BoardSubmissionDraft | null>(null)
  const [pick, setPick] = useState<string[]>([])
  const [batchModal, setBatchModal] = useState(false)
  const [review, setReview] = useState<{ title: string; ids: string[]; route: 'fast' | 'meeting'; send: () => void } | null>(null)
  const drafts = f.boardDrafts.filter(d => d.status === 'draft')
  const seedDrafts = drafts.filter(d => findApp(d.applicationId, f)?.stage === 'seed')
  const ready = f.boardDrafts.filter(d => d.status === 'ready')
  const readyBatches = f.batches.filter(b => b.status === 'ready')
  const readySingles = ready.filter(d => !readyBatches.some(b => b.applicationIds.includes(d.applicationId)))
  const sent = f.batches.filter(b => b.status !== 'ready').sort((a, b) => (b.closesAt ?? '9').localeCompare(a.closesAt ?? '9'))
  const sb = seedBatchStatus(f)
  const open = (appId: string) => { const a = findApp(appId, f); return !!a && canSeeApplication(me, a, f, board) }
  const env = envelopePosition(f)

  const send = async (appId: string, route: 'fast' | 'meeting') => { if (await stepUp()) submitToBoard(appId, route) }
  const sendBatch = async (id: string) => { if (await stepUp()) openBatchForVoting(id) }
  const nextDraft = drafts.find(d => open(d.applicationId))
  const batchOpen = (b: DecisionBatch) => b.applicationIds.every(open)
  const firstBatch = readyBatches.find(batchOpen)
  const reviewBatch = (b: DecisionBatch) => setReview({ title: `Review and open for voting: ${batchName(b, f)}`, ids: b.applicationIds, route: 'fast', send: () => sendBatch(b.id) })
  const reviewOne = (d: BoardSubmissionDraft) => setReview({ title: d.route === 'fast' ? 'Review and open for voting' : 'Review and place on agenda', ids: [d.applicationId], route: d.route, send: () => send(d.applicationId, d.route) })
  const main = bridge && firstBatch ? { label: `Review and open for voting: ${batchName(firstBatch, f)}`, run: () => reviewBatch(firstBatch) }
    : bridge && readySingles[0] ? { label: `Review and send: ${findApp(readySingles[0].applicationId, f)?.card.projectTitle}`, run: () => reviewOne(readySingles[0]) }
    : staff && nextDraft ? { label: `Prepare next: ${findApp(nextDraft.applicationId, f)?.card.projectTitle}`, run: () => setPrep(nextDraft) } : null

  const Row = ({ d, children }: { d: BoardSubmissionDraft; children?: ReactNode }) => {
    const a = findApp(d.applicationId, f)!
    const rec = finalRecommendation(a.id, f)
    const vis = open(a.id)
    const flags = vis ? escalationFlags(a, f) : []
    return (
      <div className="lrow">
        <div className="grow">
          <div className="title applicant-text">{a.card.projectTitle}</div>
          <div className="small muted">{a.card.organisationName}{vis && rec ? ` · ${STAGE_NAME[a.stage]} · Council: ${RECOMMENDATION_LABEL[rec.recommendation].toLowerCase()}${rec.amount ? ` ${money(rec.amount)}` : ''} · ${d.route === 'fast' ? 'Board vote between meetings' : 'next Board meeting'}` : ''}</div>
          {flags.length > 0 && <div className="flagrow" style={{ marginTop: 4 }}>{flags.map(x => <Tag key={x} tone="hot">{x}</Tag>)}</div>}
        </div>
        {vis ? children : <Link className="btn ghost small" to={`/fund/declare/${a.id}`}>Declare first</Link>}
      </div>
    )
  }

  return (
    <Page title="Board submissions" sub={<>The Board decides every grant. Fund staff prepare each recommendation and mark it ready; the company secretary sends it to the Board, as a vote between meetings or an item at the next meeting. <Link to="/fund/how">How a grant is decided</Link></>}
      actions={main && <button className="btn" onClick={main.run}>{main.label}</button>}>
      <div className="fund-cols">
        <div className="stack">
          {staff && (
            <div className="card flush pop">
              <div className="card-h"><h3>Drafts to prepare</h3><span className="small muted">The Council recommendation is final. Add how it serves the Initiative's purpose, then mark it ready.</span></div>
              {drafts.length ? drafts.map(d => <Row key={d.id} d={d}><button className="btn ghost small" onClick={() => setPrep(d)}>Prepare</button></Row>)
                : <Empty title="No drafts">A draft appears here when the Council chair finalises a recommendation.</Empty>}
            </div>
          )}

          <div className="card flush pop">
            <div className="card-h"><h3>Ready for the Board</h3><span className="small muted">{bridge ? 'Send to the Board' : 'Waiting for the company secretary'}</span></div>
            {readyBatches.map(b => (
              <div key={b.id}>
                <div className="lrow" style={{ background: 'var(--bg)' }}>
                  <div className="grow bold">{batchName(b, f)}: {b.applicationIds.length} {b.applicationIds.length === 1 ? 'request' : 'requests'}, one Board vote between meetings</div>
                  {bridge ? (batchOpen(b) ? <button className="btn ghost small" onClick={() => reviewBatch(b)}>Review and open for voting</button> : <span className="small muted">Declare on every item first</span>) : <Tag tone="yellow">Waiting for the company secretary</Tag>}
                </div>
                {b.applicationIds.map(id => { const d = ready.find(x => x.applicationId === id); return d ? <Row key={d.id} d={d} /> : null })}
              </div>
            ))}
            {readySingles.map(d => (
              <Row key={d.id} d={d}>
                {bridge ? <button className="btn ghost small" onClick={() => reviewOne(d)}>{d.route === 'fast' ? 'Review and open for voting' : 'Review and place on agenda'}</button>
                  : <span className="small muted nowrap">Marked ready {fmtDate(d.markedReadyAt)}</span>}
              </Row>
            ))}
            {!ready.length && <Empty title="Nothing waiting">Submissions marked ready appear here for the company secretary.</Empty>}
          </div>

          <div className="card flush pop">
            <div className="card-h"><h3>Sent to the Board</h3><span className="small muted">Status only</span></div>
            {sent.length ? (
              <table className="tbl">
                <thead><tr><th>Requests</th><th>Route</th><th>Status</th><th>Closes by</th></tr></thead>
                <tbody>
                  {sent.map(b => (
                    <tr key={b.id} className="click" onClick={() => b.applicationIds[0] && nav(`/fund/applications/${b.applicationIds[0]}/board`)}>
                      <td className="small">{b.applicationIds.map(id => findApp(id, f)?.card.projectTitle).join('; ')}</td>
                      <td className="small">{b.route === 'fast' ? 'Vote between meetings' : 'Board meeting'}</td>
                      <td><Tag tone={BATCH_STATUS[b.status][0]}>{BATCH_STATUS[b.status][1]}</Tag></td>
                      <td className="small nowrap">{b.status === 'open' && b.closesAt ? fmtDate(b.closesAt) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <Empty title="Nothing sent yet" />}
          </div>
        </div>

        <div className="stack">
          {staff && (
            <div className="card flush pop">
              <div className="card-h"><h3>Next Seed batch</h3>{sb.due ? <Tag tone="yellow">Batch due</Tag> : <Tag tone="soft">Not due yet</Tag>}</div>
              <div className="lrow small" style={{ display: 'block' }}>
                {sb.rule}. Set in the Seed settings.
                {sb.waiting.length > 0 && ` ${sb.waiting.length} waiting${sb.proposeBy ? `; propose by ${fmtDate(sb.proposeBy)}` : ''}.`}
              </div>
              {seedDrafts.length ? seedDrafts.map(d => {
                const a = findApp(d.applicationId, f)!
                const rec = finalRecommendation(a.id, f)
                return (
                  <div key={d.id} className="lrow">
                    <Check checked={pick.includes(a.id)} disabled={!open(a.id)} onChange={v => setPick(v ? [...pick, a.id] : pick.filter(x => x !== a.id))}>
                      <span><span className="bold applicant-text">{a.card.projectTitle}</span><span className="small muted" style={{ display: 'block' }}>{a.card.organisationName}{open(a.id) && rec ? ` · ${money(rec.amount)} · finalised ${fmtDate(rec.finalisedAt)}` : ' · declare to include'}</span></span>
                    </Check>
                  </div>
                )
              }) : <div className="lrow small muted">No Seed drafts waiting.</div>}
              <div className="lrow"><button className="btn ghost small" disabled={!pick.length} onClick={() => setBatchModal(true)}>Mark batch ready ({pick.length})</button></div>
            </div>
          )}
          <div className="card pop stack tight">
            <h3 style={{ fontSize: 15 }}>Fund budget, {env.year}</h3>
            <div className="row" style={{ alignItems: 'baseline' }}><span className="kpi">{money(env.remaining)}</span><span className="small muted">remaining of {money(env.amount)}</span></div>
            <div className="small">Recommended and waiting for the Board: {money(env.pending)}</div>
          </div>
          <div className="small muted">You see whether each vote is open or closed. How each director voted stays in the Board's records.</div>
        </div>
      </div>

      {prep && <PrepareModal d={prep} onClose={() => setPrep(null)} />}
      {review && <ReviewSendModal title={review.title} appIds={review.ids} route={review.route} onClose={() => setReview(null)} onSend={review.send} />}
      {batchModal && <BatchModal appIds={pick} onClose={() => setBatchModal(false)} onDone={() => { setBatchModal(false); setPick([]) }} />}
    </Page>
  )
}

function PrepareModal({ d, onClose }: { d: BoardSubmissionDraft; onClose: () => void }) {
  const f = useFund()
  const a = findApp(d.applicationId, f)!
  const rec = finalRecommendation(a.id, f)
  const env = envelopePosition(f)
  const flags = escalationFlags(a, f)
  const [purposeFit, setPurposeFit] = useState(d.purposeFit || a.purposeFit || '')
  const [staffComment, setStaffComment] = useState(d.staffComment)
  return (
    <Modal title={`Prepare for the Board: ${a.projectTitle}`} onClose={onClose} wide
      footer={<><button className="btn ghost small" onClick={onClose}>Cancel</button><button className="btn small" onClick={() => markReady(a.id, { purposeFit, staffComment }) && onClose()}>Mark ready for the Board</button></>}>
      <div className="stack">
        <div className="kv card flush">
          <div className="k">Council recommendation</div><div>{rec ? `${RECOMMENDATION_LABEL[rec.recommendation]}${rec.amount ? ` ${money(rec.amount)}` : ''}` : 'None'}</div>
          <div className="k">Council scoring</div><div>{rec?.ruleResult.summary}</div>
          {rec?.conditions && <><div className="k">Conditions</div><div>{rec.conditions}</div></>}
          <div className="k">Declarations</div><div className="small">{rec?.declarationSummary}</div>
          <div className="k">How the Board decides</div><div>{d.route === 'fast' ? 'Vote between meetings' : 'Item at the next Board meeting'}</div>
          <div className="k">Fund budget</div><div>{money(env.remaining)} left; {money(env.remaining - (rec?.amount ?? 0))} if approved</div>
          <div className="k">Needs a separate vote</div><div>{flags.length ? flags.map(x => <Tag key={x} tone="hot">{x}</Tag>) : 'None'}</div>
        </div>
        {flags.length > 0 && d.route === 'fast' && <div className="alert warn small">This request needs a separate vote. Directors cannot approve it together with other items; they vote on it on its own, or it goes to a meeting.</div>}
        <Field label="How it serves the Initiative's purpose" hint="Required. One line the Board reads, on how this grant serves the Initiative's charitable purpose."><input type="text" value={purposeFit} onChange={e => setPurposeFit(e.target.value)} maxLength={240} /></Field>
        <Field label="Staff comment (optional)" hint="Facts the Board should know, such as reporting on earlier grants. No merit opinion."><textarea rows={3} value={staffComment} onChange={e => setStaffComment(e.target.value)} maxLength={600} /></Field>
        <div className="small muted">Marking it ready tells the company secretary, who sends it to the Board.</div>
      </div>
    </Modal>
  )
}

function BatchModal({ appIds, onClose, onDone }: { appIds: string[]; onClose: () => void; onDone: () => void }) {
  const f = useFund()
  const [items, setItems] = useState(appIds.map(id => {
    const d = f.boardDrafts.find(x => x.applicationId === id && x.status === 'draft')!
    return { appId: id, purposeFit: d.purposeFit || findApp(id, f)?.purposeFit || '', staffComment: d.staffComment }
  }))
  const total = items.reduce((t, i) => t + (finalRecommendation(i.appId, f)?.amount ?? 0), 0)
  return (
    <Modal title="Mark the Seed batch ready for the Board" onClose={onClose} wide
      footer={<><button className="btn ghost small" onClick={onClose}>Cancel</button><button className="btn small" onClick={() => markSeedBatchReady(items) && onDone()}>Mark ready for the Board</button></>}>
      <div className="stack">
        <div className="small">{items.length} Seed {items.length === 1 ? 'request' : 'requests'}, {money(total)} in total. The company secretary sends them as one Board vote between meetings; directors vote on each item.</div>
        {items.map((i, n) => {
          const a = findApp(i.appId, f)!
          return (
            <div key={i.appId} className="card stack tight">
              <div className="bold">{a.projectTitle} <span className="small muted">{a.card.organisationName} · {money(finalRecommendation(a.id, f)?.amount ?? 0)}</span></div>
              <Field label="How it serves the Initiative's purpose"><input type="text" value={i.purposeFit} onChange={e => setItems(items.map((x, k) => k === n ? { ...x, purposeFit: e.target.value } : x))} /></Field>
              <Field label="Staff comment (optional)"><input type="text" value={i.staffComment} onChange={e => setItems(items.map((x, k) => k === n ? { ...x, staffComment: e.target.value } : x))} /></Field>
            </div>
          )
        })}
      </div>
    </Modal>
  )
}
