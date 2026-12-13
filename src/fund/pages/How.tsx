import { Link } from 'react-router-dom'
import { Page } from '../../ui'
import { STAGE_NAME, money, useFund } from '../store'
import type { FundStage } from '../types'

const STAGES: FundStage[] = ['seed', 'development', 'presentation']

/** Plain explainer of how a grant moves from expression of interest to the Board's decision. */
export default function HowPage() {
  const f = useFund()
  const inForce = (s: FundStage) => f.stageSettings.find(x => x.stage === s && x.status === 'in_force')

  const steps: [string, string, string][] = [
    ['Received', 'Fund staff', 'An organisation sends an expression of interest. Fund staff load it within 2 business days and check whether it is an update to one already in.'],
    ['Screening', 'Fund staff', 'Fund staff check eligibility against the published guidelines. An application that fails a check is told why.'],
    ['Pitch or Seed chat', 'Applicant, Council panel', 'Development and Presentation applicants pitch to a Council panel. Seed applicants have a short chat with Fund staff. Panel members who miss the pitch can still assess.'],
    ['Council assessment', 'Council members', 'Each assigned member first declares any interest. If they have a conflict they step out. Those who are clear score the application against the criteria and say whether they recommend it.'],
    ['Council recommendation', 'Council chair', 'Once enough assessments are in, the chair finalises the Council\'s recommendation. A split result goes to the chair or to a Council meeting, as the settings say.'],
    ['Board decision', 'The Board', 'Only the Board decides a grant. Some requests are decided by a vote between meetings; the rest go to the next Board meeting.'],
    ['Letter', 'Fund staff', 'Fund staff send the outcome letter, drafted only from the Board\'s recorded decision. Letters never name assessors or show scores.'],
  ]

  return (
    <Page title="How a grant is decided" sub="Every step from an expression of interest to the outcome letter, and who does it.">
      <div className="fund-cols">
        <div className="stack">
          <div className="card pop">
            <ol className="howsteps">
              {steps.map(([t, who, what], i) => (
                <li key={t}><span className="n">{i + 1}</span><div><div className="bold">{t} <span className="small muted">· {who}</span></div><div className="small">{what}</div></div></li>
              ))}
            </ol>
          </div>
        </div>
        <div className="stack">
          <div className="card flush pop">
            <div className="card-h"><h3>How the Board decides</h3></div>
            <table className="tbl">
              <thead><tr><th>Stage</th><th>Grant range</th><th>Board route</th></tr></thead>
              <tbody>
                {STAGES.map(s => {
                  const st = inForce(s)
                  if (!st) return null
                  const route = s === 'seed' ? 'Vote between meetings, in batches'
                    : st.fastRouteEligible ? `Vote between meetings up to ${money(st.fastRouteMaxAmount ?? 0)}, if it follows a Fund-supported Development grant; otherwise the next Board meeting`
                    : s === 'presentation' ? 'Vote between meetings only if it follows a Fund-supported Development grant; otherwise the next Board meeting'
                    : 'Next Board meeting'
                  return <tr key={s}><td className="bold">{STAGE_NAME[s]}</td><td>{money(st.minAmount)} to {money(st.maxAmount)}</td><td className="small">{route}</td></tr>
                })}
              </tbody>
            </table>
            <div className="lrow small muted">Anything with an escalation flag, such as a conflict on the Board or a request over budget, always goes to a Board meeting.</div>
          </div>
          <div className="card pop stack tight">
            <h3 style={{ fontSize: 15 }}>Words you will see</h3>
            <dl className="glossary small">
              <dt>Expression of interest</dt><dd>The short first application an organisation sends.</dd>
              <dt>Declaration</dt><dd>A Council member's statement, before seeing an application, of whether they have an interest in it.</dd>
              <dt>Stepped out</dt><dd>A member with a conflict takes no part in that application.</dd>
              <dt>Panel</dt><dd>The Council members assigned to an application.</dd>
              <dt>Fund decision resolution</dt><dd>A Board vote held between meetings on one or more Fund items.</dd>
              <dt>Fund budget</dt><dd>The money the Board has set aside for grants this financial year.</dd>
              <dt>Board liaison</dt><dd>A director who attends Council meetings as a link to the Board, without assessing.</dd>
            </dl>
          </div>
          <div className="small"><Link to="/fund/library">Council library</Link> holds the Charter, the guidelines and the assessment guide.</div>
        </div>
      </div>
    </Page>
  )
}
