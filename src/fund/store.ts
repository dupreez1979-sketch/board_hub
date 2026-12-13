// Store for the Children's Theatre Investment Fund module. It is its own zustand
// store with its own persist key, kept apart from the board store so the two can
// be split later. The current user comes from the board store's userId.
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { produce } from 'immer'
import * as seed from './seed'
import { eligibilityTests } from './seed'
import { OUTCOME_CODES, conversationName, fillTemplate, templateFor } from './letters'
import { get as getBoard, resetHooks, toast, useStore } from '../store'
import { fmtDate, fmtTime, fullName, nowISO, todayISO, uid } from '../lib'
import { missedPitch, needsPitchSlot, sessionNeedsAttendance, suggestedAgenda } from './pitch'
import type { Person } from '../types'
import type {
  Acknowledgement, Assessment, Assignment, BoardSubmissionDraft, ConflictCategory, ConflictDeclaration, Contact, CouncilMeeting, PitchSession, CriteriaSet, DecisionBatch,
  DecisionOutcome, DeclChoice, Envelope, Exclusion, FundApplication, FundAuditEntry, FundCapName, FundDecision, FundPerson, FundRole, FundRoleGrant, FundStage,
  FundTask, FundedProject, IntakeDeclaration, IntakeSubmission, InterestConfirmation, LibraryDoc, Module, ModuleGrant, Organisation, Recommendation,
  RecommendationKind, RegisterEntry, Round, RuleResult, SettingsChange, StageSettings, StandingInterest, FundLetter, LetterCode,
  EligibilityDeclaration, AccessRequest, ProjectLocation, ProjectStatus,
} from './types'

export interface FundState {
  people: FundPerson[]
  moduleGrants: ModuleGrant[]
  roles: FundRoleGrant[]
  standingInterests: StandingInterest[]
  interestConfirmations: InterestConfirmation[]
  criteriaSets: CriteriaSet[]
  stageSettings: StageSettings[]
  settingsChanges: SettingsChange[]
  organisations: Organisation[]
  contacts: Contact[]
  rounds: Round[]
  envelopes: Envelope[]
  applications: FundApplication[]
  intake: IntakeSubmission[]
  intakeDeclarations: IntakeDeclaration[]
  assignments: Assignment[]
  declarations: ConflictDeclaration[]
  exclusions: Exclusion[]
  assessments: Assessment[]
  recommendations: Recommendation[]
  boardDrafts: BoardSubmissionDraft[]
  batches: DecisionBatch[]
  decisions: FundDecision[]
  register: RegisterEntry[]
  fundedProjects: FundedProject[]
  library: LibraryDoc[]
  acknowledgements: Acknowledgement[]
  councilMeetings: CouncilMeeting[]
  pitchSessions: PitchSession[]
  audit: FundAuditEntry[]
  letters: FundLetter[]
  eligibilityDeclarations: EligibilityDeclaration[]
  accessRequests: AccessRequest[]
}

const initialFund = (): FundState => structuredClone({
  people: seed.fundPeople, moduleGrants: seed.moduleGrants, roles: seed.fundRoles, standingInterests: seed.standingInterests,
  interestConfirmations: seed.interestConfirmations, criteriaSets: seed.criteriaSets, stageSettings: seed.stageSettings, settingsChanges: seed.settingsChanges,
  organisations: seed.organisations, contacts: seed.contacts, rounds: seed.rounds, envelopes: seed.envelopes, applications: seed.applications,
  intake: seed.intake, intakeDeclarations: seed.intakeDeclarations, assignments: seed.assignments, declarations: seed.declarations, exclusions: seed.exclusions,
  assessments: seed.assessments, recommendations: seed.recommendations, boardDrafts: seed.boardDrafts, batches: seed.batches, decisions: seed.decisions,
  register: seed.register, fundedProjects: seed.fundedProjects, library: seed.library, acknowledgements: seed.acknowledgements,
  councilMeetings: seed.councilMeetings, pitchSessions: seed.pitchSessions, audit: seed.audit, letters: seed.letters,
  eligibilityDeclarations: seed.eligibilityDeclarations, accessRequests: seed.accessRequests,
})

export const useFund = create<FundState>()(persist(() => initialFund(), { name: 'board-hub-fund-prototype-v6' }))
export const mutateFund = (fn: (s: FundState) => void) => useFund.setState(produce(fn) as (s: FundState) => FundState)
export const getFund = () => useFund.getState()
export const resetFund = () => useFund.setState(initialFund())
resetHooks.push(resetFund)

export const meId = () => getBoard().userId
export const useMeId = () => useStore(s => s.userId)

export const logFund = (area: string, text: string, applicationId?: string) =>
  mutateFund(s => { s.audit.unshift({ id: uid(), at: nowISO(), actor: meId(), area, text, applicationId }) })

// ---------- people ----------
/** One shape for anyone the Fund shows: board people with a Fund grant and Fund-only people. */
export interface AnyPerson { id: string; firstName: string; lastName: string; position: string; email: string; board?: Person }

export function lookupPerson(id?: string, board = getBoard().people, fundPeople = getFund().people): AnyPerson | undefined {
  if (!id) return undefined
  const b = board.find(p => p.id === id)
  if (b) return { id: b.id, firstName: b.firstName, lastName: b.lastName, position: b.position, email: b.email, board: b }
  return fundPeople.find(p => p.id === id)
}
export const nameOf = (id?: string) => (id === 'system' ? 'The Initiative Hub' : fullName(lookupPerson(id) as Person | undefined))

/** Hook that returns a lookup kept in step with both stores. */
export function usePeople() {
  const board = useStore(s => s.people)
  const fundPeople = useFund(s => s.people)
  return (id?: string) => lookupPerson(id, board, fundPeople)
}

// ---------- permissions ----------
// Module access is a separate fact from a board access level. None of the Fund
// capabilities below grants a board capability ('manage', 'admin', 'boardOnly', 'vote').

const active = (g: { startsOn: string; endsOn?: string }, today = todayISO()) => g.startsOn <= today && (!g.endsOn || g.endsOn >= today)

export function hasModule(id: string | undefined, m: Module, f: FundState = getFund(), board: Person[] = getBoard().people): boolean {
  if (!id) return false
  if (m === 'board') {
    const p = board.find(x => x.id === id)
    return !!p && !p.removed
  }
  return f.moduleGrants.some(g => g.personId === id && g.module === 'fund' && active(g))
}

export const fundRolesOf = (id: string | undefined, f: FundState = getFund()): FundRole[] =>
  id ? f.roles.filter(r => r.personId === id && active(r)).map(r => r.role) : []

export const ROLE_LABEL: Record<FundRole, string> = {
  fund_manager: 'Fund manager', fund_officer: 'Fund officer', council_chair: 'Council chair', council_member: 'Council member', board_liaison: 'Board liaison',
}

/** The Fund's own capabilities. */
export function fundCan(id: string | undefined, cap: FundCapName, f: FundState = getFund(), board: Person[] = getBoard().people): boolean {
  if (!id || !hasModule(id, 'fund', f, board)) return false
  const roles = fundRolesOf(id, f)
  switch (cap) {
    case 'fundSee': return true
    case 'fundStaff': return roles.includes('fund_manager') || roles.includes('fund_officer')
    case 'fundManager': return roles.includes('fund_manager')
    case 'council': return roles.includes('council_member') || roles.includes('council_chair')
    case 'councilChair': return roles.includes('council_chair')
    case 'boardLiaison': return roles.includes('board_liaison')
    // The company secretary, or a senior executive with both modules, is the only
    // bridge from the Fund to the Board. They send to the Board; the Board decides.
    case 'boardBridge': {
      const p = board.find(x => x.id === id)
      return !!p && hasModule(id, 'board', f, board) && (p.access === 'secretary' || p.access === 'senior_executive')
    }
  }
}

/** Hook form: re-renders when either store changes. */
export function useFundCan() {
  const f = useFund()
  const board = useStore(s => s.people)
  const id = useStore(s => s.userId)
  return (cap: FundCapName) => fundCan(id, cap, f, board)
}

export type DeclStatus = 'none' | 'clear' | 'step_out' | 'unsure' | 'excluded' | 'redeclare'

/** Where a person stands on one application. Only "clear" opens anything beyond the card. */
export function declStatus(personId: string, app: FundApplication, f: FundState = getFund()): DeclStatus {
  if (f.exclusions.some(e => e.applicationId === app.id && e.personId === personId && !e.proposed && !e.liftedAt)) return 'excluded'
  const mine = f.declarations.filter(d => d.applicationId === app.id && d.personId === personId)
  if (!mine.length) return 'none'
  const effective = (d: ConflictDeclaration) => d.resolution ?? d.choice
  if (mine.some(d => effective(d) === 'step_out')) return 'step_out'
  if (mine.some(d => d.choice === 'unsure' && !d.resolution)) return 'unsure'
  const clear = mine.filter(d => effective(d) === 'no_conflict')
  if (!clear.length) return 'none'
  if (!clear.some(d => d.cardVersion === app.card.cardVersion)) return 'redeclare'
  return 'clear'
}

export const isAssigned = (personId: string, appId: string, f: FundState = getFund()) => f.assignments.some(a => a.applicationId === appId && a.personId === personId)

/** Outstanding required acknowledgements (Charter, policy, undertaking, guide) for a person. */
export const missingAcks = (personId: string, f: FundState = getFund()) =>
  f.library.filter(d => d.requiresAck && !f.acknowledgements.some(a => a.personId === personId && a.docId === d.id && a.version === d.version))

const STATE_ORDER: FundApplication['state'][] = ['received', 'screening', 'on_hold', 'invited', 'in_assessment', 'recommended', 'with_board', 'approved', 'declined', 'deferred', 'withdrawn', 'closed']
export const stateAtLeast = (s: FundApplication['state'], min: FundApplication['state']) => STATE_ORDER.indexOf(s) >= STATE_ORDER.indexOf(min)

/** Can this person see an application beyond its declaration card? Mirrors private.can_see_application. */
export function canSeeApplication(personId: string, app: FundApplication, f: FundState = getFund(), board: Person[] = getBoard().people): boolean {
  if (!hasModule(personId, 'fund', f, board)) return false
  const staff = fundCan(personId, 'fundStaff', f, board)
  if (!staff && !isAssigned(personId, app.id, f) && !chairOversees(personId, app, f, board)) return false
  if (declStatus(personId, app, f) !== 'clear') return false
  if (!staff && (missingAcks(personId, f).length > 0 || !stateAtLeast(app.state, 'invited'))) return false
  return true
}

/** Can this person see the declaration card (organisation, title, key people, partners)? */
export function canSeeCard(personId: string, app: FundApplication, f: FundState = getFund(), board: Person[] = getBoard().people): boolean {
  if (!hasModule(personId, 'fund', f, board)) return false
  return fundCan(personId, 'fundStaff', f, board) || (isAssigned(personId, app.id, f) && stateAtLeast(app.state, 'invited')) || chairOversees(personId, app, f, board)
}

/**
 * The Council chair finalises every recommendation, so the chair sees the card of
 * any application from assessment onwards, even when not on its panel. The chair
 * still declares before anything else opens.
 */
export function chairOversees(personId: string, app: FundApplication, f: FundState = getFund(), board: Person[] = getBoard().people) {
  return fundCan(personId, 'councilChair', f, board) && stateAtLeast(app.state, 'in_assessment') && app.state !== 'withdrawn'
}

/**
 * A Council member must confirm their standing interests at the start of each
 * round before they can declare on that round's applications (plan section 6.4).
 */
export function roundConfirmationNeeded(personId: string, app: FundApplication, f: FundState = getFund()): Round | undefined {
  if (!app.roundId || !fundCan(personId, 'council', f) || fundCan(personId, 'fundStaff', f)) return undefined
  const r = f.rounds.find(x => x.id === app.roundId)
  if (!r || r.status === 'closed') return undefined
  return f.interestConfirmations.some(c => c.personId === personId && c.context === 'round' && c.contextId === r.id) ? undefined : r
}

// ---------- lookups and figures ----------
export const findApp = (id?: string, f: FundState = getFund()) => f.applications.find(a => a.id === id)
export const orgOf = (app: FundApplication, f: FundState = getFund()) => f.organisations.find(o => o.id === app.organisationId)
export const settingsFor = (app: FundApplication, f: FundState = getFund()) => f.stageSettings.find(x => x.id === app.stageSettingsId)!
export const criteriaFor = (app: FundApplication, f: FundState = getFund()) => f.criteriaSets.find(x => x.id === app.criteriaSetId)!
/**
 * The version in force today: the highest version that is in force, or approved by
 * the Board with an effective date that has arrived (build step 4: settings versions).
 */
const liveVersion = <T extends { version: number; status: string; effectiveFrom?: string }>(rows: T[]): T | undefined => {
  const today = todayISO()
  return rows.filter(r => (r.status === 'in_force' || r.status === 'approved') && (r.effectiveFrom ?? '') <= today).sort((a, b) => b.version - a.version)[0]
    ?? rows.find(r => r.status === 'in_force')
}
export const inForceCriteria = (f: FundState = getFund()) => liveVersion(f.criteriaSets)!
export const inForceSettings = (stage: FundStage, f: FundState = getFund()) => liveVersion(f.stageSettings.filter(x => x.stage === stage))!
export const finalRecommendation = (appId: string, f: FundState = getFund()) => f.recommendations.find(r => r.applicationId === appId && r.status === 'final')

export const STAGE_NAME: Record<FundStage, string> = { seed: 'Seed', development: 'Development', presentation: 'Presentation' }
export const STATE_LABEL: Record<FundApplication['state'], string> = {
  received: 'Received', screening: 'Screening', on_hold: 'On hold', invited: 'Invited', in_assessment: 'In assessment', recommended: 'Recommended',
  with_board: 'With the Board', approved: 'Approved', declined: 'Declined', deferred: 'Deferred', withdrawn: 'Withdrawn', closed: 'Closed',
}
// One meaning per colour: amber waiting, blue in progress, green done, red a problem.
export const STATE_TONE: Record<FundApplication['state'], string> = {
  received: 'yellow', screening: 'blue', on_hold: 'yellow', invited: 'blue', in_assessment: 'blue', recommended: 'yellow',
  with_board: 'yellow', approved: 'teal', declined: 'outline', deferred: 'yellow', withdrawn: 'outline', closed: 'outline',
}
export const DECL_LABEL: Record<DeclChoice, string> = { no_conflict: 'No conflict', step_out: 'Conflict: I will step out', unsure: 'Unsure' }
export const CATEGORY_LABEL: Record<ConflictCategory, string> = {
  employment: 'Employment', board_seat: 'Board seat', contract: 'Contract', close_relationship: 'Close relationship', alliance_link: 'Alliance link', other: 'Other',
}
export const RECOMMENDATION_LABEL: Record<RecommendationKind, string> = {
  fund: 'Fund', fund_partial: 'Fund in part', fund_with_conditions: 'Fund with conditions', decline: 'Do not fund', defer: 'Defer',
}

export const money = (n: number) => n.toLocaleString('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 })

/** Financial year (1 July to 30 June) that a date falls in, as "2026-27". */
export const finYear = (iso: string) => {
  const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7))
  const start = m >= 7 ? y : y - 1
  return `${start}-${String(start + 1).slice(2)}`
}

export function envelopePosition(f: FundState = getFund(), year = finYear(todayISO())) {
  const env = f.envelopes.find(e => e.year === year)
  const committed = f.decisions.filter(d => d.outcome === 'approved' && finYear(d.decidedOn) === year).reduce((t, d) => t + d.amount, 0)
  const pending = f.applications.filter(a => a.state === 'recommended' || a.state === 'with_board')
    .reduce((t, a) => t + (finalRecommendation(a.id, f)?.amount ?? 0), 0)
  const amount = env?.amount ?? 0
  return { year, amount, committed, pending, remaining: amount - committed, env }
}

export const addBusinessDays = (iso: string, n: number) => {
  const d = new Date(iso.slice(0, 10) + 'T00:00:00')
  let left = n
  while (left > 0) { d.setDate(d.getDate() + 1); if (d.getDay() !== 0 && d.getDay() !== 6) left-- }
  return d.toISOString().slice(0, 10)
}

/** The rule result from the stage settings frozen on the application. */
export function ruleResult(app: FundApplication, f: FundState = getFund()): RuleResult {
  const st = settingsFor(app, f)
  const done = f.assessments.filter(a => a.applicationId === app.id && a.status === 'submitted')
  const view = (a: Assessment) => a.seedView ?? a.overallView
  const recommend = done.filter(a => view(a) === 'recommend').length
  const doNotRecommend = done.filter(a => view(a) === 'do_not_recommend').length
  const moreInformation = done.filter(a => a.seedView === 'more_information').length
  const base = { recommend, doNotRecommend, moreInformation, responses: done.length }
  if (done.length < st.minResponses) return { ...base, outcome: 'not_enough', summary: `${done.length} of ${st.minResponses} required responses submitted.` }
  const rule = st.recommendationRule
  if (rule.kind === 'counts') {
    const need = rule.minRecommend ?? st.minResponses
    const outcome = moreInformation > 0 && recommend < need ? 'more_information' : recommend >= need ? 'recommend' : doNotRecommend >= need ? 'do_not_recommend' : 'split'
    return { ...base, outcome, summary: `${recommend} of ${done.length} recommend.` }
  }
  if (rule.kind === 'unanimous') {
    const outcome = recommend === done.length ? 'recommend' : doNotRecommend === done.length ? 'do_not_recommend' : 'split'
    return { ...base, outcome, summary: `${recommend} of ${done.length} recommend.` }
  }
  const crit = criteriaFor(app, f).criteria.filter(c => c.stages.includes(app.stage))
  const critAvg = crit.map(c => done.reduce((t, a) => t + (a.scores[c.id]?.score ?? 0), 0) / done.length)
  const average = Math.round((critAvg.reduce((t, n) => t + n, 0) / (critAvg.length || 1)) * 10) / 10
  const pass = average >= (rule.minAverage ?? 3.5) && critAvg.every(n => n >= (rule.minCriterion ?? 0))
  const outcome = pass && recommend > doNotRecommend ? 'recommend' : !pass && doNotRecommend >= recommend ? 'do_not_recommend' : 'split'
  return { ...base, average, outcome, summary: `${recommend} of ${done.length} recommend. Average ${average} of ${criteriaFor(app, f).scaleMax}.` }
}

/** Escalation flags fixed in code for version one (plan section 5.1). */
export function escalationFlags(app: FundApplication, f: FundState = getFund()): string[] {
  const flags: string[] = []
  const org = orgOf(app, f)
  if (org?.orgType === 'commercial') flags.push('Commercial applicant')
  const rec = finalRecommendation(app.id, f)
  if (rec?.differsFromRule) flags.push('Council chair\'s recommendation differs from the scoring result')
  const yearAgo = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10)
  const recent = f.decisions.filter(d => d.outcome === 'approved' && d.decidedOn >= yearAgo && findApp(d.applicationId, f)?.organisationId === app.organisationId)
    .reduce((t, d) => t + d.amount, 0) + f.fundedProjects.filter(p => p.organisationId === app.organisationId && !p.applicationId && p.approvedOn >= yearAgo).reduce((t, p) => t + p.amountApproved, 0)
  const env = envelopePosition(f)
  // F26: $120,000 or 20 percent of the envelope. Until the Board settles it, the prototype uses the higher of the two.
  if (recent + (rec?.amount ?? app.amountRequested) > Math.max(120000, env.amount * 0.2) && app.amountRequested > 0 && recent > 0) flags.push('Organisation would receive more than the Board\'s limit for one organisation in a year')
  return flags
}

/** Fast route for Seed and small Presentation grants that follow a Fund-supported Development grant. */
export function routeFor(app: Pick<FundApplication, 'stage' | 'amountRequested' | 'parentProjectId'>, st: StageSettings): 'fast' | 'meeting' {
  if (!st.fastRouteEligible) return 'meeting'
  if (app.stage === 'seed') return 'fast'
  if (app.stage === 'presentation' && app.parentProjectId && app.amountRequested <= (st.fastRouteMaxAmount ?? 0)) return 'fast'
  return 'meeting'
}

// ---------- actions ----------
export const refuse = (text: string): false => { toast(text); return false }
export const event = (app: FundApplication, text: string, toState?: FundApplication['state']) => {
  app.events.push({ id: uid(), at: nowISO(), actor: meId(), text, fromState: app.state, toState })
  if (toState) app.state = toState
}

/**
 * Record the current user's declaration on one application. Append-only: a new
 * row is added, never an edit. "Conflict: I will step out" excludes the person.
 */
export function declare(appId: string, choice: DeclChoice, category?: ConflictCategory, description?: string): boolean {
  const f = getFund(), me = meId(), app = findApp(appId, f)
  if (!app) return refuse('Application not found.')
  if (!canSeeCard(me, app, f)) return refuse('You are not assigned to this application.')
  const status = declStatus(me, app, f)
  if (status === 'step_out' || status === 'excluded') return refuse('You have stepped out of this application. Only the Fund manager and company secretary together can change that.')
  if (status === 'unsure') return refuse('Your "Unsure" declaration is waiting for a resolver. You cannot change it yourself.')
  if (status === 'clear' && choice === 'no_conflict') return true
  const round = roundConfirmationNeeded(me, app, f)
  if (round) return refuse(`Confirm your standing interests for ${round.name} first, on My details.`)
  if (choice === 'step_out' && !category) return refuse('Choose a category for the conflict.')
  mutateFund(s => {
    s.declarations.push({ id: uid(), applicationId: appId, personId: me, cardVersion: app.card.cardVersion, choice, category, description: description?.trim() || undefined, attestedAt: nowISO(), wordingVersion: 'v1' })
    if (choice === 'step_out') {
      const proposed = s.exclusions.find(e => e.applicationId === appId && e.personId === me && e.proposed && !e.liftedAt)
      if (proposed) { proposed.proposed = false; proposed.source = 'declared' }
      else s.exclusions.push({ id: uid(), applicationId: appId, personId: me, source: 'declared', createdAt: nowISO() })
    }
  })
  logFund('Conflicts', `Declared "${DECL_LABEL[choice]}" on ${app.reference}`, appId)
  const after = getFund(), opened = canSeeApplication(me, findApp(appId, after)!, after)
  toast(choice === 'no_conflict' ? (opened ? 'Declaration recorded. The application is open to you.' : missingAcks(me, after).length ? 'Declaration recorded. Acknowledge the Council documents in the library to open it.' : 'Declaration recorded. It opens to you when the applicant is invited to pitch.') : choice === 'step_out' ? 'Declaration recorded. You have stepped out of this application.' : 'Declaration recorded. A resolver has been asked to review it.')
  return true
}

/** Resolve an "Unsure" declaration. The resolver cannot be the declarant. */
export function resolveUnsure(declarationId: string, resolution: 'no_conflict' | 'step_out', note: string): boolean {
  const f = getFund(), me = meId(), d = f.declarations.find(x => x.id === declarationId)
  if (!d || d.choice !== 'unsure' || d.resolution) return refuse('Nothing to resolve.')
  if (d.personId === me) return refuse('You cannot resolve your own declaration.')
  const declarantIsChair = fundCan(d.personId, 'councilChair', f)
  const allowed = declarantIsChair ? fundCan(me, 'boardBridge', f) : fundCan(me, 'councilChair', f) || fundCan(me, 'boardBridge', f)
  if (!allowed) return refuse('Only the Council chair or the company secretary can resolve this.')
  if (!note.trim()) return refuse('Add a resolution note.')
  mutateFund(s => {
    const x = s.declarations.find(y => y.id === declarationId)!
    x.resolution = resolution; x.resolvedBy = me; x.resolvedAt = nowISO(); x.resolutionNote = note.trim()
    if (resolution === 'step_out') s.exclusions.push({ id: uid(), applicationId: d.applicationId, personId: d.personId, source: 'declared', createdAt: nowISO() })
  })
  logFund('Conflicts', `Resolved an "Unsure" declaration by ${nameOf(d.personId)} as "${DECL_LABEL[resolution]}"`, d.applicationId)
  toast('Declaration resolved.')
  return true
}

/** Staff confirm (or dismiss) an exclusion proposed by the interests pre-match. */
export function confirmExclusion(exclusionId: string, confirm: boolean): boolean {
  const me = meId(), f = getFund()
  if (!fundCan(me, 'fundStaff', f)) return refuse('Only Fund staff can confirm a proposed exclusion.')
  const ex = f.exclusions.find(e => e.id === exclusionId)
  if (!ex || !ex.proposed) return false
  if (ex.personId === me) return refuse('You cannot confirm an exclusion about yourself.')
  mutateFund(s => {
    const x = s.exclusions.find(e => e.id === exclusionId)!
    if (confirm) { x.proposed = false; x.confirmedBy = me }
    else { x.liftedAt = nowISO(); x.liftedBy = me; x.liftReason = 'Proposed match dismissed by staff' }
  })
  logFund('Conflicts', `${confirm ? 'Confirmed' : 'Dismissed'} a proposed exclusion for ${nameOf(ex.personId)}`, ex.applicationId)
  toast(confirm ? 'Exclusion confirmed.' : 'Possible conflict dismissed. The member still declares as usual.')
  return true
}

export const intakeStatus = (intakeId: string, personId: string, f: FundState = getFund()): DeclStatus => {
  const mine = f.intakeDeclarations.filter(d => d.intakeId === intakeId && d.personId === personId)
  if (!mine.length) return 'none'
  if (mine.some(d => d.choice === 'step_out')) return 'step_out'
  if (mine.some(d => d.choice === 'unsure')) return 'unsure'
  return 'clear'
}

/** Staff declare on an intake row before its full submission opens. */
export function declareIntake(intakeId: string, choice: DeclChoice, category?: ConflictCategory, description?: string): boolean {
  const me = meId(), f = getFund()
  if (!fundCan(me, 'fundStaff', f)) return refuse('Only Fund staff load expressions of interest.')
  if (intakeStatus(intakeId, me, f) !== 'none') return refuse('You have already declared on this submission.')
  if (choice === 'step_out' && !category) return refuse('Choose a category for the conflict.')
  mutateFund(s => { s.intakeDeclarations.push({ id: uid(), intakeId, personId: me, choice, category, description: description?.trim() || undefined, attestedAt: nowISO() }) })
  toast(choice === 'no_conflict' ? 'Declaration recorded. The full submission is open to you.' : choice === 'step_out' ? 'Declaration recorded. Another staff member will load this submission.' : 'Declaration recorded. The CEO has been asked to review it.')
  logFund('Intake', `Declared "${DECL_LABEL[choice]}" on intake ${f.intake.find(i => i.id === intakeId)?.reference}`)
  return true
}

export const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

/** Compare the card against Council standing interests. Matches become proposed exclusions. */
export function matchInterests(s: FundState, app: FundApplication) {
  const names = [app.card.organisationName, ...app.card.keyPeople, ...app.card.partnerNames].map(norm)
  s.standingInterests.forEach(si => {
    if (!names.includes(norm(si.organisationName))) return
    if (s.exclusions.some(e => e.applicationId === app.id && e.personId === si.personId)) return
    s.exclusions.push({ id: uid(), applicationId: app.id, personId: si.personId, source: 'register_match_confirmed', proposed: true, createdAt: nowISO(),
      matchedOn: `"${si.organisationName}" matches a standing interest (${CATEGORY_LABEL[si.category].toLowerCase()})` })
  })
}

/** Load an intake row: accept it as an application or discard it. Never "reject": that is not a staff call. */
export function loadIntake(intakeId: string, action: 'accept' | 'discard', opts: { stage?: FundStage; amount?: number; discardReason?: IntakeSubmission['discardReason'] } = {}): string | false {
  const me = meId(), f = getFund()
  const it = f.intake.find(i => i.id === intakeId)
  if (!it || (it.status !== 'received' && it.status !== 'needs_attention')) return refuse('This submission has already been handled.')
  if (!fundCan(me, 'fundStaff', f)) return refuse('Only Fund staff load expressions of interest.')
  if (intakeStatus(intakeId, me, f) !== 'clear') return refuse('Declare "No conflict" before loading. Another staff member must load it if you have a conflict.')
  if (action === 'discard') {
    if (!opts.discardReason) return refuse('Choose a reason: spam, test or duplicate.')
    mutateFund(s => { const x = s.intake.find(i => i.id === intakeId)!; x.status = 'discarded'; x.discardReason = opts.discardReason; x.handledBy = me; x.handledAt = nowISO() })
    logFund('Intake', `Discarded intake ${it.reference} (${opts.discardReason})`)
    toast('Submission discarded. You can restore it for 30 days.')
    return intakeId
  }
  const stage = opts.stage ?? it.stage
  const amount = opts.amount ?? it.amountRequested
  const st = inForceSettings(stage, f)
  const id = uid()
  mutateFund(s => {
    const field = (label: string) => it.payload.find(p => p.label === label)?.value
    const abn = field('ABN')
    let org = s.organisations.find(o => (abn && o.abn === abn) || norm(o.legalName) === norm(it.organisationNameGiven))
    if (!org) {
      org = { id: uid(), legalName: it.organisationNameGiven, abn: abn && /\d/.test(abn) ? abn : undefined, orgType: 'not_for_profit', state: it.payload.find(p => p.label === 'State')?.value ?? '',
        principalPurposeArts: true, allianceMember: false, charityRegistered: false }
      s.organisations.push(org)
    }
    const orgId = org.id
    let contact = s.contacts.find(c => c.organisationId === orgId && field('Contact email') && c.email.toLowerCase() === field('Contact email')!.toLowerCase())
    if (!contact && field('Contact name')) {
      contact = { id: uid(), organisationId: orgId, fullName: field('Contact name')!, email: field('Contact email') ?? '', phone: field('Contact phone') ?? '' }
      s.contacts.push(contact)
    }
    const app: FundApplication = {
      id, reference: it.reference, organisationId: org.id, primaryContactId: contact?.id, stage, projectTitle: it.projectTitle, summary: it.payload.find(p => p.label === 'About the project')?.value ?? '',
      amountRequested: amount, state: 'received', route: routeFor({ stage, amountRequested: amount }, st),
      criteriaSetId: inForceCriteria(s).id, stageSettingsId: st.id, receivedAt: it.receivedAt.slice(0, 10), fitReplyDueOn: addBusinessDays(todayISO(), st.replyTargetDays),
      assignedOfficerId: me, intakeId, eligibility: [],
      card: { organisationName: it.organisationNameGiven, projectTitle: it.projectTitle, keyPeople: [...it.keyPeople], partnerNames: [...it.partnerNames], cardVersion: 1 },
      events: [{ id: uid(), at: it.receivedAt, actor: it.source === 'manual_entry' ? (it.handledBy ?? me) : 'system', text: it.source === 'manual_entry' ? `Expression of interest taken by manual entry (${it.collectionNoticeGiven ?? 'collection notice given'})` : 'Expression of interest received through the online form', toState: 'received' }],
    }
    if (stage !== 'seed') app.roundId = [...s.rounds].filter(r => r.cutoffDate >= todayISO() && r.stages.includes(stage)).sort((a, b) => a.cutoffDate.localeCompare(b.cutoffDate))[0]?.id
    app.events.push({ id: uid(), at: nowISO(), actor: me, text: 'Loaded from intake and accepted', toState: 'received' })
    s.applications.push(app)
    // The loading staff member's intake declaration carries over to the application.
    s.declarations.push({ id: uid(), applicationId: id, personId: me, cardVersion: 1, choice: 'no_conflict', attestedAt: nowISO(), wordingVersion: 'v1' })
    matchInterests(s, app)
    const x = s.intake.find(i => i.id === intakeId)!
    x.status = 'accepted'; x.applicationId = id; x.handledBy = me; x.handledAt = nowISO()
  })
  logFund('Intake', `Accepted intake ${it.reference} as an application`, id)
  toast(`${it.reference} loaded. Criteria version ${inForceCriteria(f).version} and ${STAGE_NAME[stage]} settings version ${st.version} are now fixed for it.`)
  return id
}

/** Save or submit the current user's assessment. Submitted assessments are locked. */
export function assess(appId: string, patch: Partial<Pick<Assessment, 'seedView' | 'scores' | 'overallView' | 'comment' | 'applicantFeedback' | 'missedPitchAttestedAt'>>, submit = false): boolean {
  const me = meId(), f = getFund(), app = findApp(appId, f)
  if (!app) return false
  if (!fundCan(me, 'council', f) || !isAssigned(me, appId, f)) return refuse('Only assigned Council members assess.')
  if (!canSeeApplication(me, app, f)) return refuse('Declare "No conflict" before assessing.')
  if (app.state !== 'in_assessment') return refuse('This application is not open for assessment.')
  const existing = f.assessments.find(a => a.applicationId === appId && a.assessorId === me)
  if (existing?.status === 'submitted') return refuse('You have already submitted. Ask the Council chair to reopen it.')
  const st = settingsFor(app, f)
  const next: Assessment = { id: existing?.id ?? uid(), applicationId: appId, assessorId: me, criteriaSetId: app.criteriaSetId, stageSettingsId: app.stageSettingsId,
    status: 'draft', scores: {}, comment: '', ...existing, ...patch }
  if (submit) {
    if (st.method === 'recommendation_only' && !next.seedView) return refuse('Choose Recommend, Do not recommend or More information needed.')
    if (st.method === 'scored') {
      const crit = criteriaFor(app, f).criteria.filter(c => c.stages.includes(app.stage))
      if (crit.some(c => !next.scores[c.id]?.score)) return refuse('Score every criterion before submitting.')
      if (!next.overallView) return refuse('Give your overall recommendation.')
    }
    if (!next.comment.trim()) return refuse('Add a comment with your reasons.')
    if (missedPitch(me, appId, f) && !next.missedPitchAttestedAt) return refuse('You missed the pitch. Confirm you have watched the recording or read the pitch note before submitting.')
    next.status = 'submitted'; next.submittedAt = nowISO()
  }
  mutateFund(s => {
    const i = s.assessments.findIndex(a => a.id === next.id)
    if (i >= 0) s.assessments[i] = next; else s.assessments.push(next)
  })
  if (submit) { logFund('Assessments', `Submitted an assessment on ${app.reference}`, appId); toast('Assessment submitted. You can now see the panel\'s views.') }
  return true
}

/** The Council chair finalises the recommendation. Every assignee must have declared. */
export function finaliseRecommendation(appId: string, o: { recommendation: RecommendationKind; amount: number; conditions: string; reasons: string; dissent?: string; moderationNote?: string }): boolean {
  const me = meId(), f = getFund(), app = findApp(appId, f)
  if (!app) return false
  if (!fundCan(me, 'councilChair', f)) return refuse('Only the Council chair finalises a recommendation.')
  if (declStatus(me, app, f) !== 'clear') return refuse('Declare "No conflict" on this application first.')
  if (app.state !== 'in_assessment') return refuse('This application is not in assessment.')
  const undeclared = f.assignments.filter(a => a.applicationId === appId && f.declarations.every(d => !(d.applicationId === appId && d.personId === a.personId)))
  if (undeclared.length) return refuse(`Waiting for a declaration from ${undeclared.map(a => nameOf(a.personId)).join(', ')}.`)
  const rr = ruleResult(app, f)
  if (rr.outcome === 'not_enough') return refuse(rr.summary)
  const ruleSays = rr.outcome === 'recommend' ? 'fund' : rr.outcome === 'do_not_recommend' ? 'decline' : ''
  const isFund = o.recommendation.startsWith('fund')
  const differs = ruleSays !== '' && (ruleSays === 'fund') !== isFund
  if ((differs || rr.outcome === 'split') && !o.moderationNote?.trim()) return refuse('Your recommendation differs from the scoring result, or there is no clear result. Add a reason and moderation note.')
  if (!o.reasons.trim()) return refuse('Add the reasons for the recommendation.')
  const summary = declarationSummary(appId, f)
  mutateFund(s => {
    s.recommendations.filter(r => r.applicationId === appId && r.status !== 'superseded').forEach(r => { r.status = 'superseded' })
    const version = s.recommendations.filter(r => r.applicationId === appId).length + 1
    const rec: Recommendation = { id: uid(), applicationId: appId, version, ruleResult: rr, recommendation: o.recommendation, amount: isFund ? o.amount : 0, conditions: o.conditions,
      reasons: o.reasons, dissent: o.dissent ?? '', differsFromRule: differs, moderationNote: o.moderationNote, declarationSummary: summary, status: 'final', finalisedBy: me, finalisedAt: nowISO() }
    s.recommendations.push(rec)
    const a = s.applications.find(x => x.id === appId)!
    event(a, `Council chair finalised the recommendation: ${RECOMMENDATION_LABEL[o.recommendation].toLowerCase()}${isFund ? ` ${money(o.amount)}` : ''}`, 'recommended')
    s.boardDrafts = s.boardDrafts.filter(d => d.applicationId !== appId || d.status === 'submitted')
    s.boardDrafts.push({ id: uid(), applicationId: appId, recommendationId: rec.id, route: a.route, purposeFit: a.purposeFit ?? '', staffComment: '', envelopeNote: '', status: 'draft' })
  })
  logFund('Recommendations', `Finalised the recommendation on ${app.reference}`, appId)
  toast('Recommendation finalised. Fund staff will prepare it for the Board.')
  return true
}

/** Names, category and how each conflict was managed. Never the free text. */
export function declarationSummary(appId: string, f: FundState = getFund()) {
  const app = findApp(appId, f)!
  const people = [...new Set(f.assignments.filter(a => a.applicationId === appId).map(a => a.personId))]
  const clear = people.filter(p => declStatus(p, app, f) === 'clear')
  const out = people.filter(p => ['step_out', 'excluded'].includes(declStatus(p, app, f)))
  const parts = [clear.length ? `${clear.map(nameOf).join(', ')} declared no conflict.` : '']
  out.forEach(p => {
    const d = f.declarations.find(x => x.applicationId === appId && x.personId === p && (x.resolution ?? x.choice) === 'step_out')
    parts.push(`${nameOf(p)} stepped out${d?.category ? ` (${CATEGORY_LABEL[d.category].toLowerCase()})` : ''} and took no part.`)
  })
  return parts.filter(Boolean).join(' ')
}

/** Fund staff mark the Board submission ready. They never write to the Board side. */
export function markReady(appId: string, o: { purposeFit: string; staffComment: string }): boolean {
  const me = meId(), f = getFund(), app = findApp(appId, f)
  if (!app) return false
  if (!fundCan(me, 'fundStaff', f)) return refuse('Only Fund staff prepare Board submissions.')
  if (!canSeeApplication(me, app, f)) return refuse('Declare "No conflict" on this application first.')
  if (app.state !== 'recommended' || !finalRecommendation(appId, f)) return refuse('The Council recommendation must be final first.')
  if (!o.purposeFit.trim()) return refuse('Add how it serves the Initiative\'s purpose. The Board reads this for every grant.')
  const env = envelopePosition(f)
  const amount = finalRecommendation(appId, f)!.amount
  mutateFund(s => {
    const d = s.boardDrafts.find(x => x.applicationId === appId && x.status !== 'submitted')!
    d.purposeFit = o.purposeFit.trim(); d.staffComment = o.staffComment.trim(); d.status = 'ready'; d.markedReadyBy = me; d.markedReadyAt = nowISO()
    d.envelopeNote = `${money(env.remaining)} remaining in the ${env.year} envelope before this request; ${money(env.remaining - amount)} after approval.`
  })
  logFund('Board submissions', `Marked ${app.reference} ready for the Board`, appId)
  toast('Marked ready. The company secretary has been notified.')
  return true
}

/**
 * Company secretary (or a senior executive with both modules) sends a ready
 * submission to the Board: "Open for voting" (fast route) or "Place on agenda".
 * This is not a decision. Only the Board decides.
 */
/** Called after a submission is sent, so the Board side can open its own record (src/fund/board.ts). */
export const afterSubmitHooks: ((appId: string, route: 'fast' | 'meeting') => void)[] = []

export function submitToBoard(appId: string, route: 'fast' | 'meeting'): boolean {
  const me = meId(), f = getFund(), app = findApp(appId, f)
  if (!app) return false
  if (!fundCan(me, 'boardBridge', f)) return refuse('Only the company secretary, or a senior executive with both modules, sends a submission to the Board.')
  if (declStatus(me, app, f) !== 'clear') return refuse('Declare "No conflict" on this application first.')
  const d = f.boardDrafts.find(x => x.applicationId === appId && x.status === 'ready')
  if (!d) return refuse('Fund staff have not marked this submission ready.')
  const env = envelopePosition(f)
  if ((finalRecommendation(appId, f)?.amount ?? 0) > env.remaining) return refuse('This request is more than the Fund budget left for the year.')
  mutateFund(s => {
    const x = s.boardDrafts.find(y => y.id === d.id)!
    x.status = 'submitted'; x.submittedBy = me; x.submittedAt = nowISO(); x.route = route
    const a = s.applications.find(y => y.id === appId)!
    a.route = route
    event(a, route === 'fast' ? 'Sent to the Board as a Fund decision resolution' : 'Placed on the agenda of the next Board meeting', 'with_board')
    // A Seed batch marked ready by staff opens as one resolution; otherwise the item joins the open batch.
    const closesAt = addBusinessDays(todayISO(), 5) + 'T17:00:00'
    const mine = s.batches.find(b => b.applicationIds.includes(appId) && b.status !== 'closed')
    if (mine) { if (mine.status === 'ready') { mine.status = route === 'fast' ? 'open' : 'sent'; if (route === 'fast') mine.closesAt = closesAt }; mine.route = route }
    else if (route === 'fast') {
      const open = s.batches.find(b => b.route === 'fast' && b.status === 'open')
      if (open) open.applicationIds.push(appId)
      else s.batches.push({ id: uid(), route: 'fast', applicationIds: [appId], status: 'open', closesAt })
    } else s.batches.push({ id: uid(), route: 'meeting', applicationIds: [appId], status: 'sent' })
  })
  afterSubmitHooks.forEach(h => h(appId, route))
  logFund('Board submissions', `${route === 'fast' ? 'Opened for voting' : 'Placed on the agenda'}: ${app.reference}`, appId)
  toast(route === 'fast' ? 'Opened for voting. Directors will declare and vote item by item.' : 'Placed on the agenda of the next Board meeting.')
  return true
}

/**
 * Record the Board's decision, copied from a closed Fund decision resolution or a
 * certified Board minute. decidedBy is always 'board'. Nobody else can approve.
 */
export function recordBoardDecision(appId: string, o: { outcome: DecisionOutcome; amount: number; conditions: string; reasons: string; method: FundDecision['decisionMethod']; sourceRef: string; differenceReason?: string }): boolean {
  const me = meId(), f = getFund(), app = findApp(appId, f)
  if (!app) return false
  if (!fundCan(me, 'boardBridge', f)) return refuse('A Board decision is recorded only from the Board record, by the company secretary.')
  if (app.state !== 'with_board') return refuse('This application is not with the Board.')
  if (!o.sourceRef.trim()) return refuse('Cite the closed resolution or certified minute.')
  const rec = finalRecommendation(appId, f)
  const differs = !!rec && ((o.outcome === 'approved') !== rec.recommendation.startsWith('fund') || (o.outcome === 'approved' && o.amount !== rec.amount))
  if (differs && !o.differenceReason?.trim()) return refuse('The Board differed from the Council. Record the Board\'s reason.')
  writeBoardDecision(appId, o, me)
  logFund('Decisions', `Recorded the Board's decision on ${app.reference}: ${o.outcome}`, appId)
  toast('Board decision recorded. A draft outcome letter is ready for Fund staff to check and send.')
  return true
}

/**
 * Write the Board's decision into the Fund: decision, register entry, funded project
 * (if approved) and a draft outcome letter. Called only from a Board record: a
 * certified minute recorded by the company secretary, or a closed Fund decision
 * resolution item (recordedBy 'system'). Mirrors record-fund-decision.
 */
export function writeBoardDecision(appId: string, o: { outcome: DecisionOutcome; amount: number; conditions: string; reasons: string; method: FundDecision['decisionMethod']; sourceRef: string; differenceReason?: string }, recordedBy: string) {
  const f = getFund(), app = findApp(appId, f)
  if (!app || app.state !== 'with_board') return
  const me = recordedBy
  const rec = finalRecommendation(appId, f)
  const differs = !!rec && ((o.outcome === 'approved') !== rec.recommendation.startsWith('fund') || (o.outcome === 'approved' && o.amount !== rec.amount))
  const reasonsPublic = differs ? o.reasons || o.differenceReason || '' : `The Board adopted the Council's reasons: ${rec?.reasons ?? o.reasons}`
  const org = orgOf(app, f)
  mutateFund(s => {
    const dec: FundDecision = { id: uid(), applicationId: appId, outcome: o.outcome, approvalKind: o.outcome === 'approved' ? (o.conditions ? 'conditional' : o.amount < app.amountRequested ? 'partial' : 'full') : undefined,
      amount: o.outcome === 'approved' ? o.amount : 0, conditions: o.conditions, reasonsPublic, boardAdoptedCouncilReasons: !differs, decidedBy: 'board', decisionMethod: o.method,
      sourceRef: o.sourceRef.trim(), decidedOn: todayISO(), recordedBy: me, differsFromRecommendation: differs, differenceReason: o.differenceReason }
    s.decisions.push(dec)
    const year = todayISO().slice(0, 4)
    const n = s.register.filter(r => r.registerNo.startsWith(`FD-${year}`)).length + 1
    const registerNo = `FD-${year}-${String(n).padStart(3, '0')}`
    s.register.push({ id: uid(), registerNo, applicationId: appId, reference: app.reference, organisationName: org?.legalName ?? app.card.organisationName, projectTitle: app.projectTitle, stage: app.stage,
      amountRequested: app.amountRequested, councilRecommendation: rec ? `${RECOMMENDATION_LABEL[rec.recommendation]}${rec.amount ? ` ${money(rec.amount)}` : ''}` : 'No Council recommendation',
      councilRecommendationDate: rec?.finalisedAt?.slice(0, 10), outcome: o.outcome, amountApproved: dec.amount, conditionsSummary: o.conditions || 'None', decisionMethod: o.method,
      decisionDate: dec.decidedOn, councilDeclarationsSummary: rec?.declarationSummary ?? '', differsFromRecommendation: differs, reasonsPublic, source: 'board_hub' })
    if (o.outcome === 'approved') {
      const g = s.fundedProjects.length + 1
      s.fundedProjects.push({ id: uid(), grantReference: `GRANT-${year}-${String(g).padStart(3, '0')}`, applicationId: appId, registerNo, organisationId: app.organisationId, projectTitle: app.projectTitle,
        stage: app.stage, previousGrantId: app.parentProjectId, amountApproved: dec.amount, amountPaid: 0, fundingSource: `Fund envelope ${finYear(todayISO())}`, status: 'offer', locations: [], publicListing: 'off', approvedOn: dec.decidedOn })
    }
    s.letters.push(outcomeLetterDraft(app, dec, s))
    const a = s.applications.find(x => x.id === appId)!
    event(a, `Board decision recorded from ${o.sourceRef.trim()}: ${o.outcome}${o.outcome === 'approved' ? ` ${money(dec.amount)}` : ''}`, o.outcome)
    a.events[a.events.length - 1].actor = me
    s.batches.forEach(b => { if (b.applicationIds.includes(appId) && b.applicationIds.every(id => id === appId || ['approved', 'declined', 'deferred', 'closed'].includes(s.applications.find(x => x.id === id)?.state ?? ''))) b.status = 'closed' })
  })
}

/** The outcome letter, drafted from the Board's decision so nothing is retyped. */
function outcomeLetterDraft(app: FundApplication, dec: FundDecision, s: FundState): FundLetter {
  const code: LetterCode = dec.outcome === 'declined' ? 'O4' : dec.outcome === 'deferred' ? 'O5' : dec.approvalKind === 'conditional' ? 'O2' : dec.approvalKind === 'partial' ? 'O3' : 'O1'
  const fromBoardRecord = dec.recordedBy === 'system'
  // A letter drafted from a closed resolution is signed by the officer, never by a director.
  const letter = draftLetterFor(app, code, s, { amount: money(dec.amount), conditions: dec.conditions, reasons: dec.reasonsPublic,
    ...(fromBoardRecord && app.assignedOfficerId ? { staff_name: nameOf(app.assignedOfficerId) } : {}) })
  return fromBoardRecord ? { ...letter, draftedBy: 'system' } : letter
}

/** Merge fields for an application. Letters never carry assessor names, scores or discussion. */
export function letterFields(app: FundApplication, s: FundState = getFund()): Record<string, string> {
  const c = s.contacts.find(x => x.id === app.primaryContactId)
  const me = lookupPerson(meId())
  const dec = s.decisions.find(d => d.applicationId === app.id)
  const failed = app.eligibility.filter(e => e.result === 'fail').map(e => `- ${eligibilityTests.find(t => t.code === e.testCode)?.label ?? e.testCode}`).join('\n')
  return {
    contact_first_name: c ? c.fullName.split(' ')[0] : 'there', project_title: app.projectTitle, reference: app.reference, stage: STAGE_NAME[app.stage],
    conversation: conversationName(app.stage), conversation_time: app.conversation?.scheduledAt ? fmtDate(app.conversation.scheduledAt) : '', reply_by: fmtDate(app.fitReplyDueOn),
    amount_requested: money(app.amountRequested), criteria_version: String(criteriaFor(app, s).version), failed_tests: failed, staff_name: me ? `${me.firstName} ${me.lastName}` : 'Fund staff',
    ...(dec ? { amount: money(dec.amount), conditions: dec.conditions, reasons: dec.reasonsPublic } : {}),
  }
}

export function draftLetterFor(app: FundApplication, code: LetterCode, s: FundState, extra: Record<string, string> = {}): FundLetter {
  const t = templateFor(code)
  const fields = { ...letterFields(app, s), ...extra }
  return { id: uid(), applicationId: app.id, templateCode: code, templateVersion: t.version, subject: fillTemplate(t.subject, fields), body: fillTemplate(t.body, fields),
    status: 'draft', draftedBy: meId(), draftedAt: nowISO() }
}

/** Fund staff send the outcome letter, which closes the application. */
export function sendOutcomeLetter(appId: string): boolean {
  const me = meId(), f = getFund(), app = findApp(appId, f)
  if (!app || !fundCan(me, 'fundStaff', f)) return refuse('Only Fund staff send outcome letters.')
  const d = f.decisions.find(x => x.applicationId === appId && !x.letterSentAt)
  if (!d) return refuse('There is no outcome letter waiting.')
  mutateFund(s => {
    s.decisions.find(x => x.id === d.id)!.letterSentAt = nowISO()
    const r = s.register.find(x => x.applicationId === appId && !x.applicantNotifiedAt)
    if (r) r.applicantNotifiedAt = nowISO()
    const l = s.letters.find(x => x.applicationId === appId && x.status === 'draft' && OUTCOME_CODES.includes(x.templateCode))
    if (l) { l.status = 'sent'; l.sentAt = nowISO(); l.sentBy = me; l.deliveryStatus = 'delivered' }
    const a = s.applications.find(x => x.id === appId)!
    if (a.state !== 'deferred') event(a, 'Outcome letter sent', 'closed')
    else event(a, 'Deferral letter sent')
    if (a.state === 'closed') a.closedReason = 'decided'
  })
  logFund('Letters', `Sent the outcome letter for ${app.reference}`, appId)
  toast('Outcome letter sent (simulated).')
  return true
}

export function acknowledge(docId: string) {
  const me = meId(), d = getFund().library.find(x => x.id === docId)
  if (!d) return
  mutateFund(s => { s.acknowledgements.push({ personId: me, docId, version: d.version, at: nowISO() }) })
  logFund('Library', `Acknowledged ${d.name} version ${d.version}`)
  toast('Acknowledged.')
}

export function confirmInterests(context: InterestConfirmation['context'], contextId: string, changesMade: boolean) {
  const me = meId()
  mutateFund(s => { s.interestConfirmations.push({ id: uid(), personId: me, context, contextId, confirmedAt: nowISO(), changesMade }) })
  logFund('Interests', `Confirmed standing interests for ${context} ${contextId}`)
  toast('Interests confirmed.')
}

// ---------- rounds, pipeline and tasks ----------
export const nextRound = (f: FundState = getFund()) =>
  [...f.rounds].filter(r => r.status !== 'closed' && r.applicantsToldBy >= todayISO()).sort((a, b) => a.cutoffDate.localeCompare(b.cutoffDate))[0]

export const isCouncil = (id: string, f: FundState = getFund()) => fundCan(id, 'council', f) || fundCan(id, 'boardLiaison', f)

/** Everything waiting on a person in the Fund, worked out from the data. */
export function tasksFor(personId: string, f: FundState = getFund(), board: Person[] = getBoard().people): FundTask[] {
  const out: FundTask[] = []
  if (!hasModule(personId, 'fund', f, board)) return out
  const can = (c: FundCapName) => fundCan(personId, c, f, board)
  const app = (id: string) => f.applications.find(a => a.id === id)!
  const live = (a: FundApplication) => ['invited', 'in_assessment', 'recommended', 'with_board'].includes(a.state)

  // Council and liaison: acknowledgements, interests, declarations, assessments
  if (isCouncil(personId, f)) {
    missingAcks(personId, f).forEach(d => out.push({ id: `ack_${d.id}`, kind: 'acknowledge', title: `Acknowledge: ${d.name}`, detail: `Version ${d.version}. Needed before you can open any application.`, to: '/fund/library' }))
    const r = nextRound(f)
    if (r && can('council') && !f.interestConfirmations.some(c => c.personId === personId && c.context === 'round' && c.contextId === r.id))
      out.push({ id: `ci_${r.id}`, kind: 'confirm_interests', title: `Confirm your interests for ${r.name}`, detail: 'Check your standing interests are up to date before the round.', to: '/fund/me', dueOn: r.cutoffDate })
  }
  f.assignments.filter(a => a.personId === personId).forEach(a => {
    const ap = app(a.applicationId)
    if (!ap || !live(ap)) return
    const st = declStatus(personId, ap, f)
    if (st === 'none' || st === 'redeclare') out.push({ id: `decl_${ap.id}`, kind: 'declare', applicationId: ap.id, title: `Declare your interests: ${ap.card.projectTitle}`,
      detail: `${ap.card.organisationName}. ${st === 'redeclare' ? 'The card has changed. Please declare again.' : 'Declare before you can see the application.'}`, to: `/fund/declare/${ap.id}`, dueOn: a.dueOn })
    if (st === 'clear' && ap.state === 'in_assessment' && can('council') && !f.assessments.some(x => x.applicationId === ap.id && x.assessorId === personId && x.status === 'submitted'))
      out.push({ id: `asm_${ap.id}`, kind: 'assess', applicationId: ap.id, title: `Assess: ${ap.projectTitle}`,
        detail: `${ap.card.organisationName}. ${STAGE_NAME[ap.stage]}, ${money(ap.amountRequested)}.`, to: `/fund/assess/${ap.id}`, dueOn: a.dueOn })
  })

  // Invitations to pitch sessions and Council meetings
  if (isCouncil(personId, f)) {
    f.pitchSessions.filter(s => s.replies[personId] === 'invited' && s.date >= todayISO()).forEach(s => out.push({ id: `rsvp_${s.id}`, kind: 'reply_invite', title: `Reply to the invitation: ${s.title}`,
      detail: `${fmtDate(s.date)} at ${fmtTime(s.startTime)}. ${s.slots.length} ${s.slots.length === 1 ? 'pitch' : 'pitches'}.`, to: `/fund/pitches/${s.id}`, dueOn: s.date }))
    f.councilMeetings.filter(m => m.status === 'planned' && m.replies?.[personId] === 'invited' && m.meetingDate >= todayISO()).forEach(m => out.push({ id: `rsvpm_${m.id}`, kind: 'reply_invite',
      title: `Reply to the invitation: Council meeting, ${fmtDate(m.meetingDate)}`, detail: `${m.startTime ? fmtTime(m.startTime) + '. ' : ''}${m.agenda?.length ?? 0} agenda ${m.agenda?.length === 1 ? 'item' : 'items'}.`, to: '/fund/meetings', dueOn: m.meetingDate }))
  }

  // Council chair: resolve "Unsure" and finalise recommendations
  if (can('councilChair')) {
    f.declarations.filter(d => d.choice === 'unsure' && !d.resolution && d.personId !== personId && !fundCan(d.personId, 'councilChair', f, board)).forEach(d => {
      const ap = app(d.applicationId)
      out.push({ id: `uns_${d.id}`, kind: 'resolve_unsure', applicationId: ap.id, title: `Resolve an "Unsure" declaration: ${ap.card.projectTitle}`, detail: `${nameOf(d.personId)} is unsure whether they have a conflict.`, to: `/fund/applications/${ap.id}` })
    })
    f.applications.filter(a => a.state === 'in_assessment').forEach(a => {
      const rr = ruleResult(a, f)
      if (rr.outcome !== 'not_enough') out.push({ id: `fin_${a.id}`, kind: 'finalise', applicationId: a.id, title: `Finalise the recommendation: ${a.card.projectTitle}`, detail: rr.summary, to: `/fund/applications/${a.id}/recommendation` })
    })
  }

  // Fund staff
  if (can('fundStaff')) {
    f.intake.filter(i => i.status === 'received' || i.status === 'needs_attention').forEach(i => out.push({ id: `load_${i.id}`, kind: 'load', title: `Load expression of interest ${i.reference}`,
      detail: `${i.organisationNameGiven}: ${i.projectTitle}. Received ${fmtDate(i.receivedAt.slice(0, 10))}.`, to: `/fund/intake/${i.id}`, dueOn: addBusinessDays(i.receivedAt, 2) }))
    f.applications.filter(a => a.state === 'received' || a.state === 'screening').forEach(a => out.push({ id: `scr_${a.id}`, kind: 'screen', applicationId: a.id, title: `Screen: ${a.card.projectTitle}`,
      detail: `${a.card.organisationName}. Check against the published eligibility tests.`, to: `/fund/applications/${a.id}`, dueOn: a.fitReplyDueOn }))
    needsPitchSlot(f).forEach(a => out.push({ id: `pitch_${a.id}`, kind: 'schedule_pitch', applicationId: a.id, title: `Give a pitch time: ${a.card.projectTitle}`,
      detail: `${a.card.organisationName}. Add it to a pitch session so the applicant and panel can be invited.`, to: '/fund/pitches', dueOn: f.rounds.find(r => r.id === a.roundId)?.pitchWindowStart }))
    f.pitchSessions.filter(sessionNeedsAttendance).forEach(s => out.push({ id: `att_${s.id}`, kind: 'record_attendance', title: `Record who attended: ${s.title}`,
      detail: `${s.slots.filter(x => !x.attendance).length} ${s.slots.filter(x => !x.attendance).length === 1 ? 'pitch needs' : 'pitches need'} attendance before assessment can open.`, to: `/fund/pitches/${s.id}`, dueOn: s.date }))
    if (suggestedAgenda(f).length && !f.councilMeetings.some(m => m.status === 'planned' && m.meetingDate >= todayISO()))
      out.push({ id: 'plan_cm', kind: 'plan_meeting', title: 'Plan a Council meeting', detail: `${suggestedAgenda(f).length} ${suggestedAgenda(f).length === 1 ? 'application needs' : 'applications need'} discussion by the Council.`, to: '/fund/meetings' })
    f.exclusions.filter(e => e.proposed && !e.liftedAt && e.personId !== personId).forEach(e => {
      const ap = app(e.applicationId)
      out.push({ id: `ex_${e.id}`, kind: 'confirm_exclusion', applicationId: ap.id, title: `Confirm a proposed exclusion: ${nameOf(e.personId)}`, detail: `${ap.card.projectTitle}. ${e.matchedOn ?? ''}`, to: `/fund/applications/${ap.id}` })
    })
    f.boardDrafts.filter(d => d.status === 'draft').forEach(d => {
      const ap = app(d.applicationId)
      out.push({ id: `mr_${d.id}`, kind: 'mark_ready', applicationId: ap.id, title: `Prepare for the Board: ${ap.card.projectTitle}`, detail: 'Council recommendation is final. Add the purpose fit line and mark it ready.', to: '/fund/board' })
    })
    f.letters.filter(l => l.status === 'draft' && !OUTCOME_CODES.includes(l.templateCode)).forEach(l => {
      const ap = app(l.applicationId)
      if (ap) out.push({ id: `ltr_${l.id}`, kind: 'letter', applicationId: ap.id, title: `Check and send letter ${l.templateCode}: ${ap.card.projectTitle}`, detail: l.subject, to: `/fund/applications/${ap.id}/letters`, dueOn: addBusinessDays(l.draftedAt, 2) })
    })
    f.decisions.filter(d => !d.letterSentAt).forEach(d => {
      const ap = app(d.applicationId)
      if (ap) out.push({ id: `let_${d.id}`, kind: 'letter', applicationId: ap.id, title: `Send the outcome letter: ${ap.card.projectTitle}`, detail: `Board decision: ${d.outcome}. Send within 3 business days.`, to: `/fund/applications/${ap.id}/letters`, dueOn: addBusinessDays(d.decidedOn, 3) })
    })
  }

  // Company secretary or senior executive with both modules
  if (can('boardBridge')) {
    f.boardDrafts.filter(d => d.status === 'ready').forEach(d => {
      const ap = app(d.applicationId)
      out.push({ id: `ov_${d.id}`, kind: 'open_for_voting', applicationId: ap.id, title: `Fund recommendations ready: ${ap.card.projectTitle}`, detail: d.route === 'fast' ? 'Fast route. Open for voting as a Fund decision resolution.' : 'Meeting route. Place on the agenda of the next Board meeting.', to: '/fund/board' })
    })
  }
  return out.sort((a, b) => (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999'))
}

export function useTasks() {
  const f = useFund()
  const board = useStore(s => s.people)
  const id = useStore(s => s.userId)
  return tasksFor(id, f, board)
}

/** One name for a Seed batch everywhere: "Seed batch, December 2026". */
export function batchName(b: { applicationIds: string[] }, f: FundState = getFund()): string {
  const at = f.boardDrafts.filter(d => b.applicationIds.includes(d.applicationId) && d.markedReadyAt).map(d => d.markedReadyAt!).sort()[0]
  return `Seed batch, ${new Date(at ?? Date.now()).toLocaleDateString('en-AU', { month: 'long', year: 'numeric', timeZone: 'Australia/Sydney' })}`
}

/** Status of the next Seed batch. The trigger (how many final recommendations, or how many business days after the oldest) comes from the Seed settings in force. */
export function seedBatchStatus(f: FundState = getFund()) {
  const st = inForceSettings('seed', f)
  const count = st?.batchTriggerCount ?? 3, days = st?.batchTriggerDays ?? 10
  // Only recommendations not yet marked ready (a ready batch is already waiting for the company secretary).
  const waiting = f.applications.filter(a => a.stage === 'seed' && a.state === 'recommended' && finalRecommendation(a.id, f) && f.boardDrafts.some(d => d.applicationId === a.id && d.status === 'draft'))
  const oldest = waiting.map(a => finalRecommendation(a.id, f)!.finalisedAt!.slice(0, 10)).sort()[0]
  const proposeBy = oldest ? addBusinessDays(oldest, days) : undefined
  return { waiting, proposeBy, count, days, rule: batchRuleWords(count, days), due: waiting.length >= count || (!!proposeBy && proposeBy <= todayISO()) }
}

export const batchRuleWords = (count: number, days: number) =>
  `A batch is proposed at ${count} final Seed ${count === 1 ? 'recommendation' : 'recommendations'} or ${days} business ${days === 1 ? 'day' : 'days'} after the oldest, whichever comes first`

export const PIPELINE_STATES: FundApplication['state'][] = ['received', 'screening', 'on_hold', 'invited', 'in_assessment', 'recommended', 'with_board', 'deferred']

// ---------- Council screens (build step 3) ----------

/** The recommendation rule in words, from the stage settings frozen on the application. */
export function ruleText(st: StageSettings, scaleMax = 5): string {
  const r = st.recommendationRule
  const split = st.splitHandling === 'council_chair' ? 'A split goes to the Council chair.' : 'A split goes to a Council meeting.'
  const need = `${st.minResponses} of ${st.assessorsAssigned} assessments needed.`
  if (r.kind === 'counts') return `Recommend when at least ${r.minRecommend ?? st.minResponses} members recommend. ${need} ${split}`
  if (r.kind === 'unanimous') return `Recommend only when every member who responds recommends. ${need} ${split}`
  return `Recommend when the average score is at least ${r.minAverage ?? 3.5} of ${scaleMax}, no criterion averages below ${r.minCriterion ?? 0}, and more members recommend than not. ${need} ${split}`
}

export const VIEW_LABEL: Record<string, string> = { recommend: 'Recommend', do_not_recommend: 'Do not recommend', more_information: 'More information needed' }

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  offer: 'Offer made', agreement: 'Agreement signed', active: 'Active', reporting: 'Reporting due', acquitted: 'Acquitted', impact_recorded: 'Impact recorded',
  closed: 'Closed', lapsed: 'Lapsed', terminated: 'Terminated',
}
// amber waiting, blue in progress, green done, red a problem
export const PROJECT_STATUS_TONE: Record<ProjectStatus, string> = {
  offer: 'yellow', agreement: 'blue', active: 'blue', reporting: 'yellow', acquitted: 'teal', impact_recorded: 'teal', closed: 'outline', lapsed: 'hot', terminated: 'hot',
}

/** Highest Access Index score across a project's locations (the least access to theatre). */
export const projectAccessIndex = (p: FundedProject) => Math.max(0, ...p.locations.map(l => l.accessIndex ?? 0)) || undefined

export const isStaff = (id: string, f: FundState = getFund()) => fundCan(id, 'fundStaff', f)
const isExcludedFrom = (personId: string, appId: string | undefined, f: FundState) => {
  if (!appId) return false
  const app = findApp(appId, f)
  if (!app) return false
  const st = declStatus(personId, app, f)
  return st === 'step_out' || st === 'excluded' || st === 'unsure'
}

/**
 * How much of a register row a person sees. A person excluded from the
 * application sees the row only after the applicant is told, and then only the
 * organisation, project title, outcome and amount (plan section 10.5).
 */
export function registerAccess(personId: string, r: RegisterEntry, f: FundState = getFund()): 'full' | 'limited' | 'hidden' {
  if (!isExcludedFrom(personId, r.applicationId, f)) return 'full'
  return r.applicantNotifiedAt ? 'limited' : 'hidden'
}

/** Add or update a standing interest. Staff and Council members keep their own. */
export function saveStandingInterest(si: Omit<StandingInterest, 'id' | 'personId' | 'reviewedAt'> & { id?: string }): boolean {
  const me = meId(), f = getFund()
  if (!fundCan(me, 'council', f) && !fundCan(me, 'fundStaff', f) && !fundCan(me, 'boardLiaison', f)) return refuse('Only Council members and Fund staff keep a Council interests register entry.')
  if (!si.organisationName.trim()) return refuse('Name the organisation.')
  if (!si.description.trim()) return refuse('Describe the interest.')
  mutateFund(s => {
    const existing = si.id ? s.standingInterests.find(x => x.id === si.id && x.personId === me) : undefined
    if (existing) Object.assign(existing, { ...si, organisationName: si.organisationName.trim(), description: si.description.trim(), reviewedAt: todayISO() })
    else s.standingInterests.push({ ...si, id: uid(), personId: me, organisationName: si.organisationName.trim(), description: si.description.trim(), reviewedAt: todayISO() })
    // Re-run the pre-match on live applications this person is assigned to. Matches are proposals for staff to confirm.
    s.assignments.filter(a => a.personId === me).forEach(a => {
      const app = s.applications.find(x => x.id === a.applicationId)
      if (app && ['invited', 'in_assessment'].includes(app.state)) matchInterests(s, app)
    })
  })
  logFund('Interests', `${si.id ? 'Updated' : 'Added'} a standing interest: ${si.organisationName.trim()}`)
  toast('Interest saved. Fund staff will check it against your assigned applications.')
  return true
}

export function endStandingInterest(id: string) {
  const me = meId()
  mutateFund(s => { const x = s.standingInterests.find(y => y.id === id && y.personId === me); if (x) { x.toDate = todayISO(); x.reviewedAt = todayISO() } })
  logFund('Interests', 'Marked a standing interest as ended')
  toast('Interest marked as ended. It stays on the record.')
}

export function declareEligibility(year: string, notAllianceEmployee: boolean, notApplicantRole: boolean): boolean {
  const me = meId()
  if (!fundCan(me, 'council', getFund())) return refuse('The annual eligibility declaration is for Council members.')
  if (!notAllianceEmployee || !notApplicantRole) return refuse('If either statement is not true, tell the Council chair and the company secretary. They will decide what happens next.')
  mutateFund(s => { s.eligibilityDeclarations.push({ id: uid(), personId: me, year, notAllianceEmployee, notApplicantRole, declaredAt: nowISO() }) })
  logFund('Interests', `Made the annual eligibility declaration for ${year}`)
  toast('Annual eligibility declaration recorded.')
  return true
}

/** Upload a new version of a library document (simulated). A new version re-asks for acknowledgement. */
export function uploadLibraryVersion(docId: string): boolean {
  const me = meId(), f = getFund(), d = f.library.find(x => x.id === docId)
  if (!d) return false
  const staff = fundCan(me, 'fundStaff', f)
  if (!staff && !(fundCan(me, 'councilChair', f) && d.visibility === 'council')) return refuse('Only Fund staff, or the Council chair for Council folders, upload documents.')
  mutateFund(s => { const x = s.library.find(y => y.id === docId)!; x.version += 1; x.uploadedBy = me; x.uploadedAt = nowISO() })
  logFund('Library', `Uploaded version ${d.version + 1} of ${d.name}`)
  toast(d.requiresAck ? `Version ${d.version + 1} uploaded (simulated). Council members must acknowledge it again before opening applications.` : `Version ${d.version + 1} uploaded (simulated).`)
  return true
}

export function recordCouncilMeeting(o: { meetingDate: string; roundId?: string; attendees: string[]; apologies: string[]; applicationsDiscussed: string[]; notes: string }): boolean {
  const me = meId(), f = getFund()
  if (!fundCan(me, 'fundStaff', f) && !fundCan(me, 'councilChair', f)) return refuse('Only Fund staff and the Council chair record Council meetings.')
  if (!o.meetingDate) return refuse('Choose the meeting date.')
  mutateFund(s => { s.councilMeetings.push({ id: uid(), ...o, roundId: o.roundId || undefined }) })
  logFund('Council meetings', `Recorded the Council meeting of ${fmtDate(o.meetingDate)}`)
  toast('Meeting recorded.')
  return true
}

export function signCouncilMinutes(id: string): boolean {
  const me = meId(), f = getFund(), m = f.councilMeetings.find(x => x.id === id)
  if (!m) return false
  if (!fundCan(me, 'councilChair', f)) return refuse('Only the Council chair signs the minutes.')
  if (m.meetingDate > todayISO()) return refuse('The meeting has not been held yet.')
  mutateFund(s => { const x = s.councilMeetings.find(y => y.id === id)!; x.signedByChairAt = nowISO(); x.minutesFileName = `Council minutes ${fmtDate(x.meetingDate)} (signed).pdf` })
  logFund('Council meetings', `Signed the minutes of the Council meeting of ${fmtDate(m.meetingDate)}`)
  toast('Minutes signed.')
  return true
}

/** The Fund manager raises the request. Only the admin group creates the account (plan section 3.1). */
export function requestCouncilMember(o: Omit<AccessRequest, 'id' | 'requestedBy' | 'requestedAt' | 'status'>): boolean {
  const me = meId(), f = getFund()
  if (!fundCan(me, 'fundManager', f)) return refuse('Only the Fund manager requests a new Council member.')
  if (!o.fullName.trim() || !o.email.trim()) return refuse('Add the name and email.')
  if (!o.appointedByRef.trim()) return refuse('Add the Board appointment reference. The Board appoints every Council member.')
  mutateFund(s => { s.accessRequests.push({ ...o, id: uid(), requestedBy: me, requestedAt: nowISO(), status: 'requested' }) })
  logFund('People', `Requested a Council account for ${o.fullName.trim()}`)
  toast('Request sent. The company secretary creates the account.')
  return true
}

/** A funded project the Board approved before the Initiative Hub, recorded by hand from the Board record. */
export function addProjectRecord(o: { organisationId: string; projectTitle: string; stage: FundStage; amountApproved: number; approvedOn: string; boardRef: string; fundingSource: string }): string | false {
  const me = meId(), f = getFund()
  if (!fundCan(me, 'fundStaff', f)) return refuse('Only Fund staff add project records.')
  if (!o.organisationId || !o.projectTitle.trim() || !o.amountApproved || !o.approvedOn) return refuse('Fill in the organisation, project, amount and date.')
  if (!o.boardRef.trim()) return refuse('Cite the Board record that approved this grant. Only the Board decides.')
  const org = f.organisations.find(x => x.id === o.organisationId)!
  const id = uid()
  mutateFund(s => {
    const year = o.approvedOn.slice(0, 4)
    const n = s.register.filter(r => r.registerNo.startsWith(`MR-${year}`)).length + 1
    const registerNo = `MR-${year}-${String(n).padStart(2, '0')}`
    s.register.push({ id: uid(), registerNo, reference: 'Manual record', organisationName: org.legalName, projectTitle: o.projectTitle.trim(), stage: o.stage, amountRequested: o.amountApproved,
      councilRecommendation: 'Recorded by hand', outcome: 'approved', amountApproved: o.amountApproved, conditionsSummary: 'None', decisionMethod: 'board_meeting', decisionDate: o.approvedOn,
      councilDeclarationsSummary: `Recorded by hand from ${o.boardRef.trim()}.`, differsFromRecommendation: false, reasonsPublic: '', applicantNotifiedAt: o.approvedOn, source: 'manual_record' })
    s.fundedProjects.push({ id, grantReference: `GRANT-${year}-M${String(n).padStart(2, '0')}`, registerNo, organisationId: o.organisationId, projectTitle: o.projectTitle.trim(), stage: o.stage,
      amountApproved: o.amountApproved, amountPaid: 0, fundingSource: o.fundingSource.trim() || 'Not recorded', status: 'agreement', locations: [], publicListing: 'off', approvedOn: o.approvedOn })
  })
  logFund('Funded projects', `Added a project record by hand: ${o.projectTitle.trim()} (${o.boardRef.trim()})`)
  toast('Project record added, with a manual register entry citing the Board record.')
  return id
}

export function updateProject(id: string, patch: Partial<Pick<FundedProject, 'status' | 'amountPaid' | 'childrenReached' | 'publicListing'>>): boolean {
  const me = meId(), f = getFund()
  if (!fundCan(me, 'fundStaff', f)) return refuse('Only Fund staff update project records.')
  const p = f.fundedProjects.find(x => x.id === id)
  if (!p) return false
  if (patch.amountPaid !== undefined && patch.amountPaid > p.amountApproved) return refuse('Payments cannot exceed the amount the Board approved.')
  mutateFund(s => { Object.assign(s.fundedProjects.find(x => x.id === id)!, patch) })
  logFund('Funded projects', `Updated ${p.grantReference}`)
  toast('Project record updated.')
  return true
}

export function addProjectLocation(id: string, loc: ProjectLocation): boolean {
  const me = meId(), f = getFund()
  if (!fundCan(me, 'fundStaff', f)) return refuse('Only Fund staff add locations.')
  if (!loc.place.trim() || !/^\d{4}$/.test(loc.postcode)) return refuse('Add the place and a four-digit postcode.')
  if (loc.accessIndex !== undefined && (loc.accessIndex < 1 || loc.accessIndex > 10)) return refuse('The Access Index score runs from 1 to 10.')
  mutateFund(s => { s.fundedProjects.find(x => x.id === id)!.locations.push({ ...loc, place: loc.place.trim() }) })
  logFund('Funded projects', `Added a location to a project: ${loc.place.trim()}`)
  toast('Location added.')
  return true
}
