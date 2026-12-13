// Where an application is up to, and what happens next, in plain words. Used by the
// progress strip and the "Next step" box on the application and assessment pages,
// so every person sees who acts next, what they do, by when, and why it is waiting.
import { fmtDate, todayISO } from '../lib'
import type { FundApplication } from './types'
import { eligibilityTests } from './seed'
import {
  STAGE_NAME, criteriaFor, declStatus, escalationFlags, fundCan, money, nameOf, ruleResult, settingsFor, type FundState,
} from './store'
import { slotFor } from './pitch'
import { OUTCOME_CODES } from './letters'

export const JOURNEY = ['Received', 'Screening', 'Pitch', 'Council assessment', 'Council recommendation', 'Board decision', 'Letter'] as const

/** The step an application is on (0 to 6), or 7 when everything is done. */
export function journeyStep(app: FundApplication, f: FundState): number {
  switch (app.state) {
    case 'received': return 0
    case 'screening': case 'on_hold': return 1
    case 'invited': return 2
    case 'in_assessment': return 3
    case 'recommended': return 4
    case 'with_board': return 5
    case 'approved': case 'declined': case 'deferred': return f.letters.some(l => l.applicationId === app.id && l.status === 'sent' && OUTCOME_CODES.includes(l.templateCode)) ? 7 : 6
    default: return 7
  }
}
/** The step labels, with "Seed chat" in place of "Pitch" for Seed. */
export const journeyLabels = (app: FundApplication) => JOURNEY.map(s => (s === 'Pitch' && app.stage === 'seed' ? 'Seed chat' : s))

export type Actor = 'staff' | 'manager' | 'panel' | 'chair' | 'secretary' | 'board' | 'applicant' | 'nobody'
export interface NextStep {
  actor: Actor
  /** Who acts, in words. */
  who: string
  /** What they do. */
  what: string
  by?: string
  /** Why it cannot move yet, when something is blocking it. */
  waiting?: string
  /** People the step is waiting on, for a reminder. */
  waitingOn?: string[]
  done?: boolean
}

const WHO: Record<Actor, string> = {
  staff: 'Fund staff', manager: 'The Fund manager', panel: 'The Council panel', chair: 'The Council chair', secretary: 'The company secretary',
  board: 'The Board', applicant: 'The applicant', nobody: 'Nobody',
}

/** Is this person the one who acts on the step? */
export function isMine(step: NextStep, me: string, f: FundState, app: FundApplication): boolean {
  switch (step.actor) {
    case 'staff': return fundCan(me, 'fundStaff', f)
    case 'manager': return fundCan(me, 'fundManager', f)
    case 'chair': return fundCan(me, 'councilChair', f)
    case 'secretary': return fundCan(me, 'boardBridge', f)
    case 'panel': return step.waitingOn ? step.waitingOn.includes(me) : f.assignments.some(a => a.applicationId === app.id && a.personId === me)
    default: return false
  }
}

/** Why the application goes to the Board the way it does. */
export function routeReason(app: FundApplication, f: FundState): string {
  const st = settingsFor(app, f)
  const flags = escalationFlags(app, f)
  if (app.route === 'fast') return app.stage === 'seed'
    ? 'Board vote between meetings, as for every Seed request.'
    : `Board vote between meetings, because ${money(app.amountRequested)} is within the ${money(st.fastRouteMaxAmount ?? 0)} limit and it follows a Fund-supported Development grant.`
  if (flags.length) return `Next Board meeting, because: ${flags.join('; ').toLowerCase()}.`
  if (!st.fastRouteEligible) return `Next Board meeting. ${STAGE_NAME[app.stage]} requests always go to a Board meeting.`
  if (app.stage === 'presentation' && !app.parentProjectId) return 'Next Board meeting. A vote between meetings is only for a Presentation request that follows a Fund-supported Development grant.'
  return `Next Board meeting, because ${money(app.amountRequested)} is over the ${money(st.fastRouteMaxAmount ?? 0)} limit for a vote between meetings.`
}

/** The Council scoring result in plain words, with the reason when there is no clear answer. */
export function scoringInWords(app: FundApplication, f: FundState): string {
  const rr = ruleResult(app, f)
  const st = settingsFor(app, f)
  if (rr.outcome === 'not_enough') return `${rr.responses} of the ${st.minResponses} assessments needed are in.`
  const head = `${rr.recommend} of ${rr.responses} recommend${rr.average !== undefined ? `, average score ${rr.average}` : ''}.`
  const rule = st.recommendationRule
  if (rr.outcome === 'recommend') return `${head} That meets the rule, so the result is to recommend.`
  if (rr.outcome === 'do_not_recommend') return `${head} The result is not to recommend.`
  if (rr.outcome === 'more_information') return `${head} A member asked for more information.`
  // no clear result: say exactly why
  const why: string[] = []
  if (rule.kind === 'average') {
    if ((rr.average ?? 0) < (rule.minAverage ?? 3.5)) why.push(`the average ${rr.average} is below ${rule.minAverage ?? 3.5}`)
    const done = f.assessments.filter(a => a.applicationId === app.id && a.status === 'submitted')
    criteriaFor(app, f).criteria.filter(c => c.stages.includes(app.stage)).forEach(c => {
      const avg = Math.round((done.reduce((t, a) => t + (a.scores[c.id]?.score ?? 0), 0) / (done.length || 1)) * 10) / 10
      if (avg < (rule.minCriterion ?? 0)) why.push(`${c.label} averages ${avg}, below ${rule.minCriterion}`)
    })
    if (!why.length) why.push('the scores pass but members are divided on whether to recommend')
  } else why.push('members are divided')
  return `${head} No clear result: ${why.join(', and ')}.`
}

const testsLeft = (app: FundApplication) => eligibilityTests.filter(t => t.stages.includes(app.stage))
  .filter(t => !['pass', 'not_applicable', 'fail'].includes(app.eligibility.find(e => e.testCode === t.code)?.result ?? ''))

export function nextStep(app: FundApplication, f: FundState): NextStep {
  const st = settingsFor(app, f)
  const round = f.rounds.find(r => r.id === app.roundId)
  const mk = (actor: Actor, what: string, extra: Partial<NextStep> = {}): NextStep => ({ actor, who: WHO[actor], what, ...extra })
  const panel = f.assignments.filter(a => a.applicationId === app.id)
  const conv = app.stage === 'seed' ? 'Seed chat' : 'pitch'
  switch (app.state) {
    case 'received': return mk('staff', 'Start screening: check it against the published eligibility tests.', { by: app.fitReplyDueOn && `First reply to the applicant due ${fmtDate(app.fitReplyDueOn)}` })
    case 'screening': {
      const failed = app.eligibility.filter(e => e.result === 'fail')
      if (failed.length) return mk('manager', 'A published test failed. The Fund manager decides whether to close it as ineligible. Doubts about fit or quality are not a reason to close.')
      const left = testsLeft(app)
      if (left.length) return mk('staff', `Check the published eligibility tests. ${left.length} still to check: ${left.map(t => t.label).join('; ')}.`, { by: app.fitReplyDueOn && `First reply to the applicant due ${fmtDate(app.fitReplyDueOn)}` })
      return mk('staff', `Every test passed. Invite the applicant to a ${conv} and choose the Council panel.`, { by: app.fitReplyDueOn && `First reply to the applicant due ${fmtDate(app.fitReplyDueOn)}` })
    }
    case 'on_hold': return mk('applicant', 'Send the information Fund staff asked for. The reply clock is paused until it arrives.')
    case 'invited': {
      const ps = slotFor(app.id, f)
      if (ps && !ps.slot.attendance) return ps.session.date > todayISO()
        ? mk('applicant', `Pitch to the Council panel in ${ps.session.title}.`, { by: `On ${fmtDate(ps.session.date)}`, waiting: 'After the session, Fund staff record who attended. Assessment opens after that.' })
        : mk('staff', `Record who attended the pitch in ${ps.session.title}.`)
      if (st.conversationRequired && !app.conversation?.note) return mk('staff', `Write the ${conv} note: what was said, with no merit opinion.`, { by: 'Due within 2 business days of the conversation' })
      const undeclared = panel.filter(p => ['none', 'redeclare', 'unsure'].includes(declStatus(p.personId, app, f)))
      const clear = panel.filter(p => declStatus(p.personId, app, f) === 'clear')
      if (undeclared.length || clear.length < st.minResponses) return mk('panel', 'Declare on this application.', {
        waiting: `Assessment opens when ${st.minResponses} panel members have declared no conflict (${clear.length} of ${panel.length} so far).${undeclared.length ? ` Waiting for ${undeclared.map(p => nameOf(p.personId)).join(', ')}.` : ' Everyone has declared, so add another panel member.'}`,
        waitingOn: undeclared.map(p => p.personId),
      })
      return mk('staff', 'Open assessment. The panel will be asked to assess.')
    }
    case 'in_assessment': {
      const rr = ruleResult(app, f)
      const due = panel.map(p => p.dueOn).sort().pop()
      if (rr.outcome === 'not_enough') {
        const left = panel.filter(p => !['step_out', 'excluded'].includes(declStatus(p.personId, app, f)) && !f.assessments.some(a => a.applicationId === app.id && a.assessorId === p.personId && a.status === 'submitted'))
        return mk('panel', 'Assess the application and give a recommendation.', { by: due && `Due ${fmtDate(due)}`, waiting: `${rr.responses} of the ${st.minResponses} assessments needed are in.${left.length ? ` Waiting for ${left.map(p => nameOf(p.personId)).join(', ')}.` : ''}`, waitingOn: left.map(p => p.personId) })
      }
      if (rr.outcome === 'split') return mk('chair', st.splitHandling === 'council_meeting'
        ? `Decide the recommendation, or take it to the Council meeting${round ? ` on ${fmtDate(round.councilMeetingDate)}` : ''}.` : 'Decide the recommendation, with reasons.', { waiting: scoringInWords(app, f) })
      return mk('chair', 'Finalise the recommendation.', { waiting: scoringInWords(app, f) })
    }
    case 'recommended': {
      const d = f.boardDrafts.find(x => x.applicationId === app.id && x.status !== 'submitted')
      if (d?.status === 'ready') return mk('secretary', app.route === 'fast' ? 'Open the Board vote between meetings.' : 'Place it on the Board meeting agenda.', { by: app.route === 'meeting' && round ? `Board papers due ${fmtDate(round.boardPaperDeadline)}` : undefined })
      return mk('staff', app.stage === 'seed' && app.route === 'fast' ? 'Prepare it for the Board. Seed requests go to the Board together as a Seed batch.' : 'Prepare it for the Board: write how it serves the Initiative\'s purpose, then mark it ready.', { by: app.route === 'meeting' && round ? `Board papers due ${fmtDate(round.boardPaperDeadline)}` : undefined })
    }
    case 'with_board': return app.route === 'fast'
      ? mk('board', 'Directors vote between meetings. The decision is copied here when the vote closes.')
      : mk('board', `The Board decides at its meeting${round ? ` on ${fmtDate(round.boardMeetingDate)}` : ''}. The company secretary then records the decision here.`)
    case 'approved': case 'declined': case 'deferred': {
      if (journeyStep(app, f) === 6) return mk('staff', 'Check and send the outcome letter.', { by: round ? `Applicants told by ${fmtDate(round.applicantsToldBy)}` : undefined })
      if (app.state === 'deferred') return mk('staff', 'When the applicant is ready, return it to assessment.')
      return { actor: 'nobody', who: '', what: app.state === 'approved' ? 'Approved and the applicant has been told. It is now a funded project.' : 'Decided and the applicant has been told.', done: true }
    }
    case 'withdrawn': return { actor: 'nobody', who: '', what: 'The applicant withdrew. Nothing more to do.', done: true }
    default: return { actor: 'nobody', who: '', what: app.closedReason === 'ineligible' ? 'Closed: it failed a published eligibility test.' : 'Closed. Nothing more to do.', done: true }
  }
}
