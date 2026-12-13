// "Review and send to the Board": before the company secretary opens a vote or places
// items on an agenda, they see exactly what directors will see. Sending cannot be undone.
import { Modal, Tag } from '../../ui'
import { RECOMMENDATION_LABEL, STAGE_NAME, envelopePosition, escalationFlags, finalRecommendation, findApp, money, useFund } from '../store'

export function ReviewSendModal({ title, appIds, route, onClose, onSend }: { title: string; appIds: string[]; route: 'fast' | 'meeting'; onClose: () => void; onSend: () => void }) {
  const f = useFund()
  const env = envelopePosition(f)
  const total = appIds.reduce((t, id) => t + (finalRecommendation(id, f)?.amount ?? 0), 0)
  return (
    <Modal title={title} onClose={onClose} wide
      footer={<><button className="btn ghost small" onClick={onClose}>Cancel</button><button className="btn small" onClick={() => { onClose(); onSend() }}>{route === 'fast' ? 'Open for voting' : 'Place on agenda'}</button></>}>
      <div className="stack">
        <div className="small">{route === 'fast'
          ? `Directors vote on each item between meetings, within 5 business days. Fund budget left if every item is approved: ${money(env.remaining - total)} of ${money(env.amount)}.`
          : 'Each item goes on the agenda of the next Board meeting.'} This is what directors will see. Once sent, it cannot be withdrawn from here.</div>
        {appIds.map(id => {
          const a = findApp(id, f)!
          const rec = finalRecommendation(id, f)
          const flags = escalationFlags(a, f)
          return (
            <div key={id} className="card flush">
              <div className="card-h"><h3 className="applicant-text">{a.card.projectTitle}</h3><span className="small muted">{a.card.organisationName} · {STAGE_NAME[a.stage]}</span></div>
              <div className="kv">
                <div className="k">Council recommends</div><div className="bold">{rec ? `${RECOMMENDATION_LABEL[rec.recommendation]}${rec.amount ? ` ${money(rec.amount)}` : ''}` : 'None'}</div>
                {rec?.conditions && <><div className="k">Conditions</div><div>{rec.conditions}</div></>}
                <div className="k">Council scoring</div><div>{rec?.ruleResult.summary}</div>
                <div className="k">Reasons</div><div className="applicant-text small">{rec?.reasons}</div>
                {rec?.dissent && <><div className="k">A member disagreed</div><div className="small">{rec.dissent}</div></>}
                {rec?.differsFromRule && <><div className="k">Differs from scoring</div><div className="small">{rec.moderationNote}</div></>}
                <div className="k">How it serves our purpose</div><div className="small">{f.boardDrafts.find(d => d.applicationId === id && d.status !== 'submitted')?.purposeFit || a.purposeFit}</div>
                {flags.length > 0 && <><div className="k">Needs a separate vote</div><div>{flags.map(x => <Tag key={x} tone="hot">{x}</Tag>)}</div></>}
              </div>
            </div>
          )
        })}
      </div>
    </Modal>
  )
}
