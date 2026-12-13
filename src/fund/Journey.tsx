// The progress strip and "Next step" box shown on the application and assessment pages.
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { FundApplication } from './types'
import { useFund, useMeId } from './store'
import { isMine, journeyLabels, journeyStep, nextStep } from './journey'

export function JourneyStrip({ app }: { app: FundApplication }) {
  const f = useFund()
  const at = journeyStep(app, f)
  const ended = app.state === 'withdrawn' || app.state === 'closed'
  return (
    <ol className="journey" aria-label="Where this is up to">
      {journeyLabels(app).map((s, i) => {
        const cls = ended ? (i < at ? 'done' : '') : i < at ? 'done' : i === at ? 'now' : ''
        return <li key={s} className={cls} aria-current={cls === 'now' ? 'step' : undefined}>{s}</li>
      })}
    </ol>
  )
}

/** Who acts next, what they do, by when, and why it is waiting. `action` is the person's own button; `fixes` are ways to unblock it. */
export function NextStepBox({ app, action, fixes }: { app: FundApplication; action?: ReactNode; fixes?: ReactNode }) {
  const f = useFund()
  const me = useMeId()
  const step = nextStep(app, f)
  const mine = !step.done && isMine(step, me, f, app)
  return (
    <div className={`nextstep ${mine ? 'mine' : ''} ${step.done ? 'done' : ''}`} role="status">
      <div className="grow">
        <div className="nextstep-k">{step.done ? 'Finished' : mine ? 'Next step: you' : `Next step: ${step.who}`}</div>
        <div className="nextstep-what">{step.what}</div>
        {step.by && <div className="small">{step.by}</div>}
        {step.waiting && <div className="small nextstep-why">{step.waiting}</div>}
        {!step.done && <div className="tiny"><Link to="/fund/how" className="link">How a grant is decided</Link></div>}
      </div>
      {(action || fixes) && <div className="nextstep-act">{fixes}{action}</div>}
    </div>
  )
}
