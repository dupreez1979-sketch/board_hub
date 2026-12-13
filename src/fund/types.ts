// Types for the Children's Theatre Investment Fund module (the Fund) and the
// Children's Theatre Advisory Council (the Council). Kept apart from the board
// types so the Fund can move to its own entity later. See docs/investment-fund-plan.md.

export type Module = 'board' | 'fund'
export type FundRole = 'fund_manager' | 'fund_officer' | 'council_chair' | 'council_member' | 'board_liaison'

/** A person who uses the Fund module only. They have no board membership. */
export interface FundPerson {
  id: string
  firstName: string
  lastName: string
  email: string
  position: string
}

export interface ModuleGrant {
  personId: string
  module: Module
  startsOn: string
  endsOn?: string
  grantedBy?: string
  reason?: string
}

export interface FundRoleGrant {
  personId: string
  role: FundRole
  startsOn: string
  endsOn?: string
  /** Board appointment reference, required for Council roles and the Board liaison. */
  appointedByRef?: string
}

export type FundStage = 'seed' | 'development' | 'presentation'

export type AppState =
  | 'received' | 'screening' | 'on_hold' | 'invited' | 'in_assessment' | 'recommended'
  | 'with_board' | 'approved' | 'declined' | 'deferred' | 'withdrawn' | 'closed'

export type OrgType = 'not_for_profit' | 'statutory' | 'commercial'

export interface Organisation {
  id: string
  legalName: string
  abn?: string
  orgType: OrgType
  state: string
  principalPurposeArts: boolean
  allianceMember: boolean
  charityRegistered: boolean
  reportingOverdue?: boolean
}

export interface Contact { id: string; organisationId: string; fullName: string; email: string; phone: string }

/** What a person sees before declaring: organisation, project title, key people and partners. */
export interface DeclarationCard {
  organisationName: string
  projectTitle: string
  keyPeople: string[]
  partnerNames: string[]
  cardVersion: number
}

export interface AppEvent { id: string; at: string; actor: string; text: string; fromState?: AppState; toState?: AppState }

export type CheckResult = 'pass' | 'fail' | 'unclear' | 'not_applicable'
export interface EligibilityTest { code: string; label: string; stages: FundStage[] }
export interface EligibilityCheck { testCode: string; result: CheckResult; evidence: string; checkedBy: string }

export interface Conversation {
  type: 'seed_chat' | 'pitch'
  scheduledAt?: string
  heldAt?: string
  staffLeadId?: string
  /** Plain text. What was said, no merit opinion. */
  note?: string
}

export interface FundApplication {
  id: string
  reference: string
  organisationId: string
  primaryContactId?: string
  stage: FundStage
  projectTitle: string
  /** Applicant text. Always shown as plain text. */
  summary: string
  amountRequested: number
  state: AppState
  roundId?: string
  route: 'fast' | 'meeting'
  urgentReason?: string
  assignedOfficerId?: string
  previousApplicationId?: string
  /** A funded project this request follows, for Presentation after Development. */
  parentProjectId?: string
  /** Frozen when the application is received. */
  criteriaSetId: string
  stageSettingsId: string
  purposeFit?: string
  receivedAt: string
  fitReplyDueOn?: string
  clockPaused?: boolean
  closedReason?: 'ineligible' | 'withdrawn' | 'decided'
  card: DeclarationCard
  intakeId?: string
  conversation?: Conversation
  eligibility: EligibilityCheck[]
  events: AppEvent[]
}

export type DeclChoice = 'no_conflict' | 'step_out' | 'unsure'
export type ConflictCategory = 'employment' | 'board_seat' | 'contract' | 'close_relationship' | 'alliance_link' | 'other'

/** Append-only. A later declaration is a new row, never an edit. */
export interface ConflictDeclaration {
  id: string
  applicationId: string
  personId: string
  cardVersion: number
  choice: DeclChoice
  category?: ConflictCategory
  /** Seen only by the declarant, Council chair, company secretary and Fund manager. */
  description?: string
  attestedAt: string
  wordingVersion: string
  resolvedBy?: string
  resolvedAt?: string
  resolution?: 'no_conflict' | 'step_out'
  resolutionNote?: string
}

export interface IntakeDeclaration {
  id: string
  intakeId: string
  personId: string
  choice: DeclChoice
  category?: ConflictCategory
  description?: string
  attestedAt: string
}

export interface Exclusion {
  id: string
  applicationId: string
  personId: string
  source: 'declared' | 'register_match_confirmed' | 'staff_identified'
  /** A proposed exclusion from the interests pre-match, waiting for staff to confirm. */
  proposed?: boolean
  matchedOn?: string
  createdAt: string
  confirmedBy?: string
  liftProposedBy?: string
  liftedBy?: string
  liftedAt?: string
  liftReason?: string
}

export interface Assignment {
  id: string
  applicationId: string
  personId: string
  role: 'assessor' | 'panel_lead'
  dueOn: string
  assignedBy: string
}

export interface Criterion {
  id: string
  code: string
  label: string
  guidance: string
  weight: number
  stages: FundStage[]
  /** Descriptor for each score on the scale. */
  descriptors: Record<number, string>
}

export interface CriteriaSet {
  id: string
  version: number
  status: 'draft' | 'approved' | 'in_force' | 'superseded'
  effectiveFrom?: string
  effectiveTo?: string
  approvedByRef?: string
  changeNote: string
  scaleMin: number
  scaleMax: number
  criteria: Criterion[]
}

export interface RecommendationRule {
  kind: 'counts' | 'average' | 'unanimous'
  /** counts: how many "Recommend" views are needed. */
  minRecommend?: number
  /** average: lowest average score that recommends funding. */
  minAverage?: number
  /** average: no single criterion may average below this. */
  minCriterion?: number
}

export interface StageSettings {
  id: string
  version: number
  status: 'draft' | 'approved' | 'in_force' | 'superseded'
  effectiveFrom?: string
  stage: FundStage
  method: 'recommendation_only' | 'scored'
  assessorsAssigned: number
  minResponses: number
  recommendationRule: RecommendationRule
  splitHandling: 'council_chair' | 'council_meeting'
  responseDays: number
  seeOthersBeforeSubmit: boolean
  minAmount: number
  maxAmount: number
  conversationRequired: boolean
  pitchPrompts: string[]
  replyTargetDays: number
  fastRouteEligible: boolean
  fastRouteMaxAmount?: number
  /** Seed only: a batch for the Board is proposed at this many final recommendations... */
  batchTriggerCount?: number
  /** ...or this many business days after the oldest was finalised, whichever comes first. */
  batchTriggerDays?: number
  /** Development and Presentation: panel members who must be present for a pitch to count. Members who miss it may still assess. */
  pitchMinPanel?: number
  approvedByRef?: string
}

export interface SettingsChange { id: string; at: string; by: string; what: string; from: string; to: string }

export type SeedView = 'recommend' | 'do_not_recommend' | 'more_information'

export interface Assessment {
  id: string
  applicationId: string
  assessorId: string
  criteriaSetId: string
  stageSettingsId: string
  status: 'draft' | 'submitted' | 'reopened' | 'set_aside'
  seedView?: SeedView
  scores: Record<string, { score: number; comment: string }>
  overallView?: 'recommend' | 'do_not_recommend'
  comment: string
  applicantFeedback?: string
  submittedAt?: string
  /** A member who missed the pitch confirms they watched the recording or read the pitch note before submitting. */
  missedPitchAttestedAt?: string
}

export interface RuleResult {
  outcome: 'recommend' | 'do_not_recommend' | 'split' | 'more_information' | 'not_enough'
  summary: string
  recommend: number
  doNotRecommend: number
  moreInformation: number
  responses: number
  average?: number
}

export type RecommendationKind = 'fund' | 'fund_partial' | 'fund_with_conditions' | 'decline' | 'defer'

export interface Recommendation {
  id: string
  applicationId: string
  version: number
  ruleResult: RuleResult
  recommendation: RecommendationKind
  amount: number
  conditions: string
  reasons: string
  dissent: string
  differsFromRule: boolean
  moderationNote?: string
  declarationSummary: string
  status: 'draft' | 'final' | 'superseded'
  finalisedBy?: string
  finalisedAt?: string
}

export interface BoardSubmissionDraft {
  id: string
  applicationId: string
  recommendationId: string
  route: 'fast' | 'meeting'
  purposeFit: string
  staffComment: string
  envelopeNote: string
  status: 'draft' | 'ready' | 'submitted'
  markedReadyBy?: string
  markedReadyAt?: string
  submittedBy?: string
  submittedAt?: string
}

export interface DecisionBatch {
  id: string
  route: 'fast' | 'meeting'
  applicationIds: string[]
  status: 'ready' | 'sent' | 'open' | 'closed'
  closesAt?: string
  /** The Board's Fund decision resolution this batch was opened as (fast route). */
  boardResolutionId?: string
}

export type DecisionOutcome = 'approved' | 'declined' | 'deferred'

/** Only the Board decides. decidedBy is always 'board' and every row cites a Board record. */
export interface FundDecision {
  id: string
  applicationId: string
  outcome: DecisionOutcome
  approvalKind?: 'full' | 'conditional' | 'partial'
  amount: number
  conditions: string
  reasonsPublic: string
  boardAdoptedCouncilReasons: boolean
  decidedBy: 'board'
  decisionMethod: 'fund_resolution' | 'board_meeting'
  sourceRef: string
  decidedOn: string
  recordedBy: string
  differsFromRecommendation: boolean
  differenceReason?: string
  letterSentAt?: string
}

export interface RegisterEntry {
  id: string
  registerNo: string
  applicationId?: string
  /** Round the decision belonged to, for decisions with no application record here. */
  roundId?: string
  reference: string
  organisationName: string
  projectTitle: string
  stage: FundStage
  amountRequested: number
  councilRecommendation: string
  councilRecommendationDate?: string
  outcome: DecisionOutcome
  amountApproved: number
  conditionsSummary: string
  decisionMethod: 'fund_resolution' | 'board_meeting'
  decisionDate: string
  councilDeclarationsSummary: string
  differsFromRecommendation: boolean
  reasonsPublic: string
  applicantNotifiedAt?: string
  source: 'board_hub' | 'manual_record'
}

export type ProjectStatus = 'offer' | 'agreement' | 'active' | 'reporting' | 'acquitted' | 'impact_recorded' | 'closed' | 'lapsed' | 'terminated'

export interface FundedProject {
  id: string
  grantReference: string
  applicationId?: string
  registerNo: string
  organisationId: string
  projectTitle: string
  stage: FundStage
  previousGrantId?: string
  amountApproved: number
  amountPaid: number
  fundingSource: string
  status: ProjectStatus
  childrenReached?: number
  locations: ProjectLocation[]
  publicListing: 'off' | 'ready' | 'published'
  approvedOn: string
}

/** A place where a funded project was made or presented. Staff enter the Access Index score and its version. */
export interface ProjectLocation {
  place: string
  postcode: string
  state?: string
  /** Access Index score, 1 to 10. Higher means children there have less access to live theatre. */
  accessIndex?: number
  accessIndexVersion?: string
}

export interface Envelope { id: string; year: string; amount: number; approvedByRef: string }

export interface Round {
  id: string
  name: string
  stages: FundStage[]
  cutoffDate: string
  fitReplyBy: string
  pitchWindowStart: string
  pitchWindowEnd: string
  councilMeetingDate: string
  boardPaperDeadline: string
  boardMeetingDate: string
  applicantsToldBy: string
  status: 'planned' | 'open' | 'assessing' | 'with_board' | 'closed'
}

export interface IntakeSubmission {
  id: string
  reference: string
  source: 'tally_webhook' | 'manual_entry'
  receivedAt: string
  organisationNameGiven: string
  projectTitle: string
  keyPeople: string[]
  partnerNames: string[]
  stage: FundStage
  amountRequested: number
  status: 'received' | 'needs_attention' | 'accepted' | 'merged' | 'discarded'
  discardReason?: 'spam' | 'test' | 'duplicate'
  handledBy?: string
  handledAt?: string
  applicationId?: string
  /** Manual entry only: the collection notice was given by phone, email or in another format. */
  collectionNoticeGiven?: string
  /** Why the row needs attention (for example a field the mapping does not know). */
  attentionReason?: string
  /** The full submission. Readable only after the loading staff member declares clear. */
  payload: { label: string; value: string }[]
}

export type LetterCode = 'R1' | 'L1' | 'L2' | 'L3' | 'L4' | 'L5' | 'L6' | 'O1' | 'O2' | 'O3' | 'O4' | 'O5' | 'W1'

/** An applicant letter template. Plain text with merge fields in double braces. */
export interface LetterTemplate {
  code: LetterCode
  version: number
  name: string
  subject: string
  body: string
  /** O1 to O5 need the CEO's approval for any change. */
  approvedBy: string
}

/** One applicant letter. The exact body is kept once sent. */
export interface FundLetter {
  id: string
  applicationId: string
  templateCode: LetterCode
  templateVersion: number
  subject: string
  body: string
  status: 'draft' | 'sent'
  draftedBy: string
  draftedAt: string
  sentBy?: string
  sentAt?: string
  deliveryStatus?: 'delivered' | 'bounced'
}

export interface StandingInterest {
  id: string
  personId: string
  organisationName: string
  abn?: string
  category: ConflictCategory
  description: string
  fromDate: string
  /** Set when the interest ends. Ended interests are kept for the record. */
  toDate?: string
  reviewedAt: string
}

/** Annual eligibility declaration by a Council member (plan section 6.4). */
export interface EligibilityDeclaration {
  id: string
  personId: string
  /** Financial year, for example "2026-27". */
  year: string
  notAllianceEmployee: boolean
  notApplicantRole: boolean
  declaredAt: string
}

/** A request by the Fund manager for a new Council member account. Accounts are created only by the admin group. */
export interface AccessRequest {
  id: string
  fullName: string
  email: string
  role: 'council_member' | 'council_chair'
  appointedByRef: string
  termStart: string
  termEnd: string
  requestedBy: string
  requestedAt: string
  status: 'requested' | 'created' | 'withdrawn'
}

export interface InterestConfirmation { id: string; personId: string; context: 'round' | 'meeting' | 'annual'; contextId: string; confirmedAt: string; changesMade: boolean }

export interface LibraryDoc {
  id: string
  folder: 'Council governance' | 'Assessment' | 'Fund guidelines' | 'Staff only'
  name: string
  version: number
  pages: number
  visibility: 'council' | 'staff'
  requiresAck: boolean
  uploadedBy: string
  uploadedAt: string
}

export interface Acknowledgement { personId: string; docId: string; version: number; at: string }

export interface CouncilMeeting {
  id: string
  meetingDate: string
  roundId?: string
  attendees: string[]
  apologies: string[]
  applicationsDiscussed: string[]
  signedByChairAt?: string
  /** Short public-safe note of what the meeting covered. */
  notes?: string
  minutesFileName?: string
  /** Planned meetings: invitations, replies and an agenda built from the applications needing discussion. */
  status?: 'planned' | 'held'
  startTime?: string
  location?: string
  invitedAt?: string
  replies?: Record<string, InviteReply>
  agenda?: { applicationId: string; reason: string }[]
}

export type InviteReply = 'invited' | 'accepted' | 'declined'

/** One applicant's time in a pitch session. */
export interface PitchSlot {
  id: string
  applicationId: string
  startsAt: string
  applicantReply: 'not_sent' | 'sent' | 'confirmed' | 'change_requested'
  applicantNote?: string
  attendance?: { panelPresent: string[]; applicantAttended: boolean; adjustments?: string; belowMinimumReason?: string; recordedAt: string; recordedBy: string }
}

/** A group of pitches, usually in a round's pitch window. The Council meeting follows the pitch sessions. */
export interface PitchSession {
  id: string
  roundId?: string
  title: string
  date: string
  startTime: string
  slotMinutes: number
  format: 'online' | 'in_person'
  location: string
  recordingAvailable: boolean
  status: 'planning' | 'invited' | 'held'
  slots: PitchSlot[]
  replies: Record<string, InviteReply>
  invitedAt?: string
  heldAt?: string
}

export interface FundAuditEntry { id: string; at: string; actor: string; area: string; text: string; applicationId?: string }

export type TaskKind = 'declare' | 'assess' | 'confirm_interests' | 'acknowledge' | 'load' | 'letter' | 'finalise' | 'mark_ready' | 'resolve_unsure' | 'confirm_exclusion' | 'open_for_voting' | 'screen' | 'schedule_pitch' | 'reply_invite' | 'record_attendance' | 'plan_meeting'

/** Tasks are worked out from the data, so they are always in step with it. */
export interface FundTask {
  id: string
  kind: TaskKind
  title: string
  detail: string
  to: string
  dueOn?: string
  applicationId?: string
}

/** The Fund's own capabilities. None of them grants a board capability. */
export type FundCapName = 'fundSee' | 'fundStaff' | 'fundManager' | 'council' | 'councilChair' | 'boardLiaison' | 'boardBridge'

// ---------- Board side: Fund decision resolution (build step 4, plan section 5.2) ----------
// These rows live on the Board side (board.resolution_items and ballots). The Fund
// side never reads votes, voters or exclusions; it receives only the outcome.

export type FundBallotChoice = 'approve' | 'not_approve' | 'abstain' | 'take_to_meeting'

/** A director's declaration on one item. Append-only, like the Fund's own declarations. */
export interface FundItemDeclaration {
  id: string
  personId: string
  choice: DeclChoice
  category?: ConflictCategory
  description?: string
  at: string
  resolvedBy?: string
  resolvedAt?: string
  resolution?: 'no_conflict' | 'step_out'
  resolutionNote?: string
}

export interface FundItemBallot { personId: string; choice: FundBallotChoice; reason?: string; at: string; setAside?: string }

/**
 * One request in a Fund decision resolution. The fields up to "flags" are a fixed
 * snapshot copied from the Fund when the company secretary opened it for voting.
 */
export interface FundResolutionItem {
  id: string
  number: number
  fundApplicationId: string
  reference: string
  organisationName: string
  projectTitle: string
  keyPeople: string[]
  partnerNames: string[]
  stage: FundStage
  amountRequested: number
  amountRecommended: number
  recommendation: RecommendationKind
  ruleSummary: string
  dissent: string
  differsFromRule: boolean
  moderationNote?: string
  conditions: string
  reasons: string
  purposeFit: string
  staffComment: string
  declarationSummary: string
  envelopeYear: string
  envelopeBefore: number
  envelopeAfter: number
  flags: string[]
  /** Generated, never typed. */
  motion: string
  /** Frozen when voting opens. */
  eligibleVotersSnapshot: string[]
  declarations: FundItemDeclaration[]
  ballots: FundItemBallot[]
  status: 'open' | 'closed'
  outcome?: 'approved' | 'to_meeting'
  outcomeNote?: string
  closedAt?: string
  /** Set when a director declares a conflict after voting: the company secretary reviews it. */
  reviewNote?: string
}
