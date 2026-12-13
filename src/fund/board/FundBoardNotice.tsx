// Company secretary's notification on the board dashboard: "Fund recommendations
// ready". One click sends them to the Board: "Open for voting" (fast route, a Fund
// decision resolution) or "Place on agenda" (meeting route). Sending is not a
// decision; the Board decides. Shown only to the company secretary, or a senior
// executive with both modules.
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ReviewSendModal } from './ReviewSend'
import { useStore } from '../../store'
import { fmtDate } from '../../lib'
import { Tag } from '../../ui'
import { StepUpHost, stepUp } from '../StepUp'
import type { BoardSubmissionDraft } from '../types'
import { STAGE_NAME, batchName, declStatus, escalationFlags, finalRecommendation, findApp, money, submitToBoard, useFund, useFundCan, useMeId } from '../store'
import { openBatchForVoting } from '../workflow'
import './board.css'

export default function FundBoardNotice() {
  const f = useFund()
  const me = useMeId()
  const can = useFundCan()
  const nav = useNavigate()
  const resolutions = useStore(s => s.resolutions)
  const [review, setReview] = useState<{ title: string; ids: string[]; route: 'fast' | 'meeting'; send: () => void } | null>(null)
  if (!can('boardBridge')) return null
  const ready = f.boardDrafts.filter(d => d.status === 'ready')
  const readyBatches = f.batches.filter(b => b.status === 'ready')
  const singles = ready.filter(d => !readyBatches.some(b => b.applicationIds.includes(d.applicationId)))
  const open = resolutions.filter(r => r.kind === 'fund_decision' && r.status === 'voting')
  if (!ready.length && !open.length) return null

  const declared = (appId: string) => { const a = findApp(appId, f); return !!a && declStatus(me, a, f) === 'clear' }
  const firstUndeclared = (ids: string[]) => ids.find(id => !declared(id))
  const total = (ids: string[]) => ids.reduce((t, id) => t + (finalRecommendation(id, f)?.amount ?? 0), 0)
  const sendBatch = async (id: string, route: 'fast' | 'meeting') => {
    if (!(await stepUp())) return
    if (route === 'fast') openBatchForVoting(id)
    else f.batches.find(b => b.id === id)?.applicationIds.forEach(a => submitToBoard(a, 'meeting'))
  }
  const sendOne = async (d: BoardSubmissionDraft, route: 'fast' | 'meeting') => { if (await stepUp()) submitToBoard(d.applicationId, route) }
  let mainUsed = false
  const mainClass = () => { if (mainUsed) return 'btn ghost small'; mainUsed = true; return 'btn small' }

  const Item = ({ appId }: { appId: string }) => {
    const a = findApp(appId, f)!
    const rec = finalRecommendation(appId, f)
    const flags = declared(appId) ? escalationFlags(a, f) : []
    return (
      <li>
        <span className="bold">{a.card.organisationName}</span>, {a.card.projectTitle}
        <span className="small muted"> · {STAGE_NAME[a.stage]}{declared(appId) && rec ? ` · ${money(rec.amount)}` : ''}</span>
        {(rec?.dissent || flags.length > 0) && declared(appId) && <span className="small"> <Tag tone="hot">{flags[0] ?? 'Dissent'}</Tag></span>}
      </li>
    )
  }

  return (
    <div className="card pop fbn" role="region" aria-label="Fund recommendations ready">
      <div className="fbn-h">
        <div>
          <h3>Fund recommendations ready</h3>
          <div className="small muted">Children's Theatre Investment Fund. Recommended by the Children's Theatre Advisory Council and marked ready by Fund staff. The Board decides.</div>
        </div>
      </div>
      {readyBatches.map(b => {
        const missing = firstUndeclared(b.applicationIds)
        return (
          <div key={b.id} className="fbn-row">
            <div className="grow">
              <div className="bold">{batchName(b, f)}: {b.applicationIds.length} {b.applicationIds.length === 1 ? 'request' : 'requests'}{missing ? '' : `, ${money(total(b.applicationIds))}`}</div>
              <ul className="fbn-list">{b.applicationIds.map(id => <Item key={id} appId={id} />)}</ul>
              <div className="tiny muted">One Board vote between meetings, item by item, open for 5 business days.</div>
            </div>
            <div className="fbn-acts">
              {missing ? <><span className="small muted">Declare on {b.applicationIds.filter(id => !declared(id)).length} {b.applicationIds.filter(id => !declared(id)).length === 1 ? 'item' : 'items'}, then send</span><Link className="btn ghost small" to={`/fund/declare/${missing}`}>Declare</Link></> : <>
                <button className={mainClass()} onClick={() => setReview({ title: `Review and open for voting: ${batchName(b, f)}`, ids: b.applicationIds, route: 'fast', send: () => sendBatch(b.id, 'fast') })}>Review and open for voting</button>
                <button className="btn ghost small" onClick={() => setReview({ title: `Review and place on agenda: ${batchName(b, f)}`, ids: b.applicationIds, route: 'meeting', send: () => sendBatch(b.id, 'meeting') })}>Place on agenda</button>
              </>}
            </div>
          </div>
        )
      })}
      {singles.map(d => (
        <div key={d.id} className="fbn-row">
          <div className="grow">
            <ul className="fbn-list"><Item appId={d.applicationId} /></ul>
            <div className="tiny muted">{d.route === 'fast' ? 'Board vote between meetings.' : 'Agenda item at the next Board meeting.'} Marked ready {fmtDate(d.markedReadyAt)}.</div>
          </div>
          <div className="fbn-acts">
            {!declared(d.applicationId) ? <Link className="btn ghost small" to={`/fund/declare/${d.applicationId}`}>Declare first</Link> : <>
              {d.route === 'fast' && <button className={mainClass()} onClick={() => setReview({ title: 'Review and open for voting', ids: [d.applicationId], route: 'fast', send: () => sendOne(d, 'fast') })}>Review and open for voting</button>}
              <button className={d.route === 'fast' ? 'btn ghost small' : mainClass()} onClick={() => setReview({ title: 'Review and place on agenda', ids: [d.applicationId], route: 'meeting', send: () => sendOne(d, 'meeting') })}>Place on agenda</button>
            </>}
          </div>
        </div>
      ))}
      {open.map(r => {
        const items = r.fundItems ?? []
        const closed = items.filter(i => i.status === 'closed').length
        return (
          <div key={r.id} className="fbn-row click" onClick={() => nav(`/between/${r.id}`)}>
            <div className="grow">
              <div className="bold">{r.title}</div>
              <div className="small muted">Voting open · {closed} of {items.length} items closed · {r.voters.length} {r.voters.length === 1 ? 'director' : 'directors'} still to act · closes by {fmtDate(r.closes)}</div>
            </div>
            <Link className="btn ghost small" to={`/between/${r.id}`} onClick={e => e.stopPropagation()}>View resolution</Link>
          </div>
        )
      })}
      {review && <ReviewSendModal title={review.title} appIds={review.ids} route={review.route} onClose={() => setReview(null)} onSend={review.send} />}
      <StepUpHost />
    </div>
  )
}
