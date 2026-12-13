// Fictional sample data for the Children's Theatre Investment Fund prototype.
// Every person, organisation and project below is invented. Names follow
// section 14 of docs/investment-fund-plan.md.
import type {
  Acknowledgement, Assessment, Assignment, BoardSubmissionDraft, ConflictDeclaration, Contact, CouncilMeeting, CriteriaSet, Criterion, DecisionBatch,
  EligibilityCheck, EligibilityTest, Envelope, Exclusion, FundApplication, FundAuditEntry, FundDecision, FundPerson, FundRoleGrant, FundedProject,
  IntakeDeclaration, IntakeSubmission, InterestConfirmation, LibraryDoc, ModuleGrant, Organisation, Recommendation, RegisterEntry, Round, SettingsChange,
  StageSettings, StandingInterest, PitchSession, PitchSlot, FundLetter, LetterCode, EligibilityDeclaration, AccessRequest,
} from './types'
import { conversationName, fillTemplate, templateFor } from './letters'
import { addDays, fmtDate } from '../lib'

// ---------- people ----------
const FP = (id: string, firstName: string, lastName: string, position: string): FundPerson =>
  ({ id, firstName, lastName, position, email: `${firstName}.${lastName}@example.org.au`.toLowerCase() })

/** People who use the Fund module only. They have no board membership and no board access. */
export const fundPeople: FundPerson[] = [
  FP('f_priya', 'Priya', 'Ellery', 'Fund Manager'),
  FP('f_tomas', 'Tomas', 'Wren', 'Council Chair'),
  FP('f_ada', 'Ada', 'Kowal', 'Council Member'),
  FP('f_lewis', 'Lewis', 'Marchetti', 'Council Member'),
  FP('f_hana', 'Hana', 'Brook', 'Council Member'),
]

const COUNCIL_REF = 'Board resolution of 20 May 2026, item 6.2'

/** Module access. Board people (in the board store) hold the board module already. */
export const moduleGrants: ModuleGrant[] = [
  ...fundPeople.map(p => ({ personId: p.id, module: 'fund' as const, startsOn: '2026-06-01', grantedBy: 'p_sec' })),
  { personId: 'p_sec', module: 'fund', startsOn: '2026-06-01', grantedBy: 'p_chair', reason: 'Company secretary, decides what goes to the Board' },
  { personId: 'p_gm', module: 'fund', startsOn: '2026-06-01', grantedBy: 'p_sec', reason: 'Senior executive with both modules' },
  { personId: 'p_d2', module: 'fund', startsOn: '2026-06-01', grantedBy: 'p_sec', reason: 'Board liaison to the Council' },
]

export const fundRoles: FundRoleGrant[] = [
  { personId: 'f_priya', role: 'fund_manager', startsOn: '2026-06-01' },
  { personId: 'p_sec', role: 'fund_manager', startsOn: '2026-06-01' },
  { personId: 'p_gm', role: 'fund_manager', startsOn: '2026-06-01' },
  { personId: 'f_tomas', role: 'council_chair', startsOn: '2026-06-01', endsOn: '2028-05-31', appointedByRef: COUNCIL_REF },
  { personId: 'f_ada', role: 'council_member', startsOn: '2026-06-01', endsOn: '2028-05-31', appointedByRef: COUNCIL_REF },
  { personId: 'f_lewis', role: 'council_member', startsOn: '2026-06-01', endsOn: '2027-05-31', appointedByRef: COUNCIL_REF },
  { personId: 'f_hana', role: 'council_member', startsOn: '2026-09-01', endsOn: '2028-08-31', appointedByRef: 'Board resolution of 19 August 2026, item 5.1' },
  { personId: 'p_d2', role: 'board_liaison', startsOn: '2026-06-01', endsOn: '2027-05-31', appointedByRef: COUNCIL_REF },
]

export const standingInterests: StandingInterest[] = [
  { id: 'si_hana1', personId: 'f_hana', organisationName: 'Riverbend Arts Centre', category: 'board_seat', description: 'Board member of Riverbend Arts Centre since 2024.', fromDate: '2024-03-01', reviewedAt: '2026-09-01' },
  { id: 'si_lewis1', personId: 'f_lewis', organisationName: 'Southern Lights Festival', category: 'contract', description: 'Contracted as programming consultant for the 2027 festival.', fromDate: '2026-07-01', reviewedAt: '2026-07-15' },
  { id: 'si_tomas1', personId: 'f_tomas', organisationName: 'Coastal Youth Theatre', category: 'employment', description: 'Former artistic director, left in 2023. No current role.', fromDate: '2018-01-01', reviewedAt: '2026-06-01' },
]

export const interestConfirmations: InterestConfirmation[] = [
  { id: 'ic1', personId: 'f_ada', context: 'round', contextId: 'r_2027_1', confirmedAt: '2026-12-01T10:12:00', changesMade: false },
  { id: 'ic2', personId: 'f_tomas', context: 'round', contextId: 'r_2027_1', confirmedAt: '2026-12-02T08:40:00', changesMade: false },
  { id: 'ic3', personId: 'f_ada', context: 'annual', contextId: '2026', confirmedAt: '2026-06-05T09:00:00', changesMade: false },
  { id: 'ic4', personId: 'f_lewis', context: 'annual', contextId: '2026', confirmedAt: '2026-06-06T09:00:00', changesMade: true },
  { id: 'ic5', personId: 'f_tomas', context: 'annual', contextId: '2026', confirmedAt: '2026-06-03T09:00:00', changesMade: false },
  { id: 'ic6', personId: 'f_hana', context: 'annual', contextId: '2026', confirmedAt: '2026-09-02T09:00:00', changesMade: false },
  // Confirmations at the start of Council meetings
  { id: 'ic7', personId: 'f_tomas', context: 'meeting', contextId: 'cm_2026_08', confirmedAt: '2026-08-06T09:55:00', changesMade: false },
  { id: 'ic8', personId: 'f_ada', context: 'meeting', contextId: 'cm_2026_08', confirmedAt: '2026-08-06T09:56:00', changesMade: false },
  { id: 'ic9', personId: 'f_lewis', context: 'meeting', contextId: 'cm_2026_08', confirmedAt: '2026-08-06T09:58:00', changesMade: false },
  { id: 'ic10', personId: 'p_d2', context: 'meeting', contextId: 'cm_2026_08', confirmedAt: '2026-08-06T09:58:00', changesMade: false },
  { id: 'ic11', personId: 'f_tomas', context: 'meeting', contextId: 'cm_2026_11', confirmedAt: '2026-11-26T15:52:00', changesMade: false },
  { id: 'ic12', personId: 'f_ada', context: 'meeting', contextId: 'cm_2026_11', confirmedAt: '2026-11-26T15:54:00', changesMade: false },
  { id: 'ic13', personId: 'f_lewis', context: 'meeting', contextId: 'cm_2026_11', confirmedAt: '2026-11-26T15:57:00', changesMade: true },
  { id: 'ic14', personId: 'p_d2', context: 'meeting', contextId: 'cm_2026_11', confirmedAt: '2026-11-26T15:58:00', changesMade: false },
]

/** Annual eligibility declarations (plan section 6.4). */
export const eligibilityDeclarations: EligibilityDeclaration[] = [
  { id: 'ed1', personId: 'f_tomas', year: '2026-27', notAllianceEmployee: true, notApplicantRole: true, declaredAt: '2026-06-03T09:02:00' },
  { id: 'ed2', personId: 'f_ada', year: '2026-27', notAllianceEmployee: true, notApplicantRole: true, declaredAt: '2026-06-05T09:01:00' },
  { id: 'ed3', personId: 'f_lewis', year: '2026-27', notAllianceEmployee: true, notApplicantRole: true, declaredAt: '2026-06-06T09:03:00' },
  { id: 'ed4', personId: 'f_hana', year: '2026-27', notAllianceEmployee: true, notApplicantRole: true, declaredAt: '2026-09-02T09:04:00' },
]

export const accessRequests: AccessRequest[] = []

// ---------- criteria and stage settings ----------
const scale = (one: string, three: string, five: string) =>
  ({ 1: one, 2: 'Between 1 and 3: some elements present, with significant gaps.', 3: three, 4: 'Between 3 and 5: strong, with minor gaps.', 5: five })

const criteriaV1: Criterion[] = [
  { id: 'c1_art', code: 'ART', label: 'Artistic quality and ambition', weight: 1, stages: ['development', 'presentation'], guidance: 'The idea, the creative team and how the work will be made. Judge the proposal, not the size of the company.',
    descriptors: scale('The idea is unclear or the team has not shown how it will be realised.', 'A clear idea with a capable team and a credible way of making it.', 'A distinctive idea with an outstanding team and a well developed process.') },
  { id: 'c1_kids', code: 'CHILD', label: 'Made for children aged 0 to 12', weight: 1, stages: ['development', 'presentation'], guidance: 'Children are the primary audience, and the work respects how they see and take part.',
    descriptors: scale('Children are not the primary audience, or the work is pitched at adults.', 'Children aged 0 to 12 are the primary audience, with some input from children or educators.', 'Built with and for children, with input from children, families or educators throughout.') },
  { id: 'c1_reach', code: 'REACH', label: 'Reach and access', weight: 1, stages: ['development', 'presentation'], guidance: 'Who will see the work, especially children with less access to theatre.',
    descriptors: scale('No clear plan for audiences beyond the usual venues.', 'A plan that reaches some children with less access to theatre.', 'A strong plan that reaches children in regional, remote or low-access communities.') },
  { id: 'c1_cap', code: 'CAP', label: 'Capacity to deliver', weight: 1, stages: ['development', 'presentation'], guidance: 'People, partners, timeline and child safety arrangements.',
    descriptors: scale('Key people, partners or child safety arrangements are missing.', 'A realistic plan with the people and partners in place.', 'A detailed, realistic plan with confirmed partners and strong child safety arrangements.') },
  { id: 'c1_value', code: 'VALUE', label: 'Budget and value', weight: 1, stages: ['development', 'presentation'], guidance: 'The budget is realistic and the Fund contribution makes a difference.',
    descriptors: scale('The budget is unclear or the Fund contribution would make little difference.', 'A realistic budget where the Fund contribution clearly helps.', 'A well tested budget where the Fund contribution is decisive and well leveraged.') },
]

export const criteriaSets: CriteriaSet[] = [
  { id: 'cs_v1', version: 1, status: 'in_force', effectiveFrom: '2026-07-01', approvedByRef: 'Board meeting of 20 May 2026, item 6.3', changeNote: 'First criteria for the pilot year.', scaleMin: 1, scaleMax: 5, criteria: criteriaV1 },
  { id: 'cs_v2', version: 2, status: 'draft', changeNote: 'Adds a First Nations involvement criterion and splits reach from access. Waiting for Board approval.', scaleMin: 1, scaleMax: 5,
    criteria: [
      ...criteriaV1.map(c => ({ ...c, id: c.id.replace('c1_', 'c2_') })),
      { id: 'c2_fn', code: 'FN', label: 'First Nations involvement', weight: 1, stages: ['development', 'presentation'], guidance: 'How First Nations artists, communities or stories are involved, with cultural authority.',
        descriptors: scale('No involvement, or stories used without cultural authority.', 'Some involvement with appropriate consultation.', 'First Nations artists lead or co-lead, with clear cultural authority.') },
    ] },
]

const settingsBase = { status: 'in_force' as const, version: 1, effectiveFrom: '2026-07-01', seeOthersBeforeSubmit: false, approvedByRef: 'Board meeting of 20 May 2026, item 6.3' }
export const stageSettings: StageSettings[] = [
  { ...settingsBase, id: 'ss_seed_v1', status: 'superseded', stage: 'seed', method: 'recommendation_only', assessorsAssigned: 3, minResponses: 2, recommendationRule: { kind: 'counts', minRecommend: 2 }, splitHandling: 'council_chair',
    responseDays: 10, minAmount: 10000, maxAmount: 20000, conversationRequired: true, pitchPrompts: ['What is the idea and who is it for?', 'What will the Seed grant let you find out?'], replyTargetDays: 15,
    fastRouteEligible: true, fastRouteMaxAmount: 20000, batchTriggerCount: 3, batchTriggerDays: 10 },
  // Build step 4: Seed settings version 2 shortened the assessment deadline. Applications received before 1 December keep version 1.
  { ...settingsBase, id: 'ss_seed_v2', version: 2, effectiveFrom: '2026-12-01', approvedByRef: 'Board meeting of 2 December 2026, item 8.2', stage: 'seed', method: 'recommendation_only',
    assessorsAssigned: 3, minResponses: 2, recommendationRule: { kind: 'counts', minRecommend: 2 }, splitHandling: 'council_chair', responseDays: 7, minAmount: 10000, maxAmount: 20000,
    conversationRequired: true, pitchPrompts: ['What is the idea and who is it for?', 'What will the Seed grant let you find out?'], replyTargetDays: 15, fastRouteEligible: true, fastRouteMaxAmount: 20000, batchTriggerCount: 3, batchTriggerDays: 10 },
  { ...settingsBase, id: 'ss_dev_v1', stage: 'development', method: 'scored', assessorsAssigned: 3, minResponses: 3, recommendationRule: { kind: 'average', minAverage: 3.5, minCriterion: 2 }, splitHandling: 'council_meeting',
    responseDays: 15, minAmount: 20000, maxAmount: 80000, conversationRequired: true, pitchPrompts: ['Show us where the work is now.', 'What will development change?', 'Who are your partners?'], replyTargetDays: 15,
    fastRouteEligible: false, pitchMinPanel: 2 },
  { ...settingsBase, id: 'ss_pres_v1', stage: 'presentation', method: 'scored', assessorsAssigned: 3, minResponses: 2, recommendationRule: { kind: 'average', minAverage: 3.5, minCriterion: 2 }, splitHandling: 'council_meeting',
    responseDays: 15, minAmount: 10000, maxAmount: 100000, conversationRequired: true, pitchPrompts: ['Where will the work be presented and for whom?', 'How will children with less access get to see it?'], replyTargetDays: 15,
    fastRouteEligible: true, fastRouteMaxAmount: 20000, pitchMinPanel: 2 },
]

export const settingsChanges: SettingsChange[] = [
  { id: 'sc1', at: '2026-05-21T10:00:00', by: 'p_sec', what: 'Criteria set version 1', from: 'Approved', to: 'In force from 1 Jul 2026' },
  { id: 'sc2', at: '2026-05-21T10:05:00', by: 'p_sec', what: 'Stage settings version 1 (Seed, Development, Presentation)', from: 'Approved', to: 'In force from 1 Jul 2026' },
  { id: 'sc4', at: '2026-11-18T11:00:00', by: 'f_priya', what: 'Seed settings version 2', from: 'None', to: 'Draft created from version 1' },
  { id: 'sc5', at: '2026-11-18T11:04:00', by: 'f_priya', what: 'Seed settings v2: assessment deadline (business days)', from: '10', to: '7' },
  { id: 'sc3', at: '2026-11-30T15:20:00', by: 'f_priya', what: 'Criteria set version 2', from: 'None', to: 'Draft created' },
  { id: 'sc6', at: '2026-11-30T15:31:00', by: 'f_priya', what: 'Criteria v2: criterion added', from: 'None', to: 'FN First Nations involvement' },
  { id: 'sc7', at: '2026-12-03T09:10:00', by: 'p_sec', what: 'Seed settings version 2', from: 'Draft', to: 'In force from 1 Dec 2026 (Board meeting of 2 December 2026, item 8.2)' },
  { id: 'sc8', at: '2026-12-03T09:10:00', by: 'p_sec', what: 'Seed settings version 1', from: 'In force', to: 'Superseded from 1 Dec 2026' },
]

export const eligibilityTests: EligibilityTest[] = [
  { code: 'ABN', label: 'Holds an Australian Business Number', stages: ['seed', 'development', 'presentation'] },
  { code: 'ORG', label: 'Incorporated organisation or statutory body', stages: ['seed', 'development', 'presentation'] },
  { code: 'AUD', label: 'Primary audience is children aged 0 to 12', stages: ['seed', 'development', 'presentation'] },
  { code: 'AUS', label: 'Project is made or presented in Australia', stages: ['seed', 'development', 'presentation'] },
  { code: 'COST', label: 'No excluded cost types requested', stages: ['seed', 'development', 'presentation'] },
  { code: 'REPORT', label: 'No overdue reporting on an earlier grant', stages: ['seed', 'development', 'presentation'] },
]
const allPass = (by: string): EligibilityCheck[] => eligibilityTests.map(t => ({ testCode: t.code, result: 'pass', evidence: '', checkedBy: by }))

// ---------- organisations ----------
export const organisations: Organisation[] = [
  { id: 'o_lantern', legalName: 'Little Lantern Theatre Inc', abn: '41 824 557 190', orgType: 'not_for_profit', state: 'NSW', principalPurposeArts: true, allianceMember: false, charityRegistered: true },
  { id: 'o_saltbush', legalName: 'Saltbush Puppetry Ltd', abn: '62 318 904 775', orgType: 'not_for_profit', state: 'SA', principalPurposeArts: true, allianceMember: false, charityRegistered: true },
  { id: 'o_paperboat', legalName: 'Paper Boat Collective Inc', abn: '17 509 263 841', orgType: 'not_for_profit', state: 'VIC', principalPurposeArts: true, allianceMember: false, charityRegistered: true },
  { id: 'o_bright', legalName: 'Bright Hollow Productions Pty Ltd', abn: '88 146 720 309', orgType: 'commercial', state: 'QLD', principalPurposeArts: true, allianceMember: false, charityRegistered: false },
  { id: 'o_tindrum', legalName: 'Tin Drum Stories', orgType: 'not_for_profit', state: 'WA', principalPurposeArts: true, allianceMember: false, charityRegistered: false },
  { id: 'o_wattle', legalName: 'Wattle Street Players Inc', abn: '36 455 802 917', orgType: 'not_for_profit', state: 'QLD', principalPurposeArts: true, allianceMember: false, charityRegistered: true },
  { id: 'o_firefly', legalName: 'Firefly Stage Company Inc', abn: '29 671 340 556', orgType: 'not_for_profit', state: 'TAS', principalPurposeArts: true, allianceMember: false, charityRegistered: true },
  { id: 'o_mallee', legalName: 'Mallee Moon Theatre Inc', abn: '74 210 563 918', orgType: 'not_for_profit', state: 'VIC', principalPurposeArts: true, allianceMember: false, charityRegistered: true },
  { id: 'o_harbour', legalName: 'Harbourlight Puppet Company Inc', abn: '93 602 118 457', orgType: 'not_for_profit', state: 'NSW', principalPurposeArts: true, allianceMember: false, charityRegistered: true },
  { id: 'o_quoll', legalName: 'Quoll Hill Theatre Company Inc', abn: '58 731 220 694', orgType: 'not_for_profit', state: 'WA', principalPurposeArts: true, allianceMember: false, charityRegistered: true },
  { id: 'o_gecko', legalName: 'Gecko Lane Productions Inc', abn: '45 118 903 372', orgType: 'not_for_profit', state: 'NT', principalPurposeArts: true, allianceMember: false, charityRegistered: true },
  { id: 'o_kookaburra', legalName: 'Kookaburra Creek Players Inc', abn: '67 402 559 813', orgType: 'not_for_profit', state: 'QLD', principalPurposeArts: true, allianceMember: false, charityRegistered: true },
  { id: 'o_brolga', legalName: 'Brolga Bay Theatre Inc', abn: '32 865 014 279', orgType: 'not_for_profit', state: 'NSW', principalPurposeArts: true, allianceMember: false, charityRegistered: true },
  { id: 'o_tidal', legalName: 'Tidal Flats Ensemble Inc', abn: '51 389 027 446', orgType: 'not_for_profit', state: 'NT', principalPurposeArts: true, allianceMember: false, charityRegistered: true },
]

export const contacts: Contact[] = [
  { id: 'ct_lantern', organisationId: 'o_lantern', fullName: 'Mei Lin Harper', email: 'meilin@littlelantern.example.org.au', phone: '0400 000 101' },
  { id: 'ct_saltbush', organisationId: 'o_saltbush', fullName: 'Callum Rees', email: 'callum@saltbush.example.org.au', phone: '0400 000 102' },
  { id: 'ct_paperboat', organisationId: 'o_paperboat', fullName: 'Ines Okonkwo', email: 'ines@paperboat.example.org.au', phone: '0400 000 103' },
  { id: 'ct_bright', organisationId: 'o_bright', fullName: 'Sam Trevelyan', email: 'sam@brighthollow.example.com.au', phone: '0400 000 104' },
  { id: 'ct_tindrum', organisationId: 'o_tindrum', fullName: 'Ruby Castellano', email: 'ruby@tindrum.example.org.au', phone: '0400 000 105' },
  { id: 'ct_wattle', organisationId: 'o_wattle', fullName: 'Priscilla Moana', email: 'priscilla@wattlestreet.example.org.au', phone: '0400 000 107' },
  { id: 'ct_harbour', organisationId: 'o_harbour', fullName: 'Rosa Delacroix', email: 'rosa@harbourlight.example.org.au', phone: '0400 000 108' },
  { id: 'ct_mallee', organisationId: 'o_mallee', fullName: 'Grace Tonkin', email: 'grace@malleemoon.example.org.au', phone: '0400 000 109' },
  { id: 'ct_tidal', organisationId: 'o_tidal', fullName: 'Jarrah Wilson', email: 'jarrah@tidalflats.example.org.au', phone: '0400 000 110' },
  { id: 'ct_quoll', organisationId: 'o_quoll', fullName: 'Hamish Ostrowski', email: 'hamish@quollhill.example.org.au', phone: '0400 000 111' },
  { id: 'ct_gecko', organisationId: 'o_gecko', fullName: 'Lani Fernandes', email: 'lani@geckolane.example.org.au', phone: '0400 000 112' },
  { id: 'ct_kookaburra', organisationId: 'o_kookaburra', fullName: 'Bea Hollingsworth', email: 'bea@kookaburracreek.example.org.au', phone: '0400 000 113' },
  { id: 'ct_brolga', organisationId: 'o_brolga', fullName: 'Oscar Nakamura', email: 'oscar@brolgabay.example.org.au', phone: '0400 000 114' },
  { id: 'ct_firefly', organisationId: 'o_firefly', fullName: 'Noah Pemberton', email: 'noah@firefly.example.org.au', phone: '0400 000 106' },
]

// ---------- rounds and money ----------
export const rounds: Round[] = [
  { id: 'r_2026_p', name: 'Pilot round, 2026', stages: ['development', 'presentation'], cutoffDate: '2026-06-26', fitReplyBy: '2026-07-17', pitchWindowStart: '2026-07-20', pitchWindowEnd: '2026-07-31',
    councilMeetingDate: '2026-08-06', boardPaperDeadline: '2026-08-12', boardMeetingDate: '2026-08-19', applicantsToldBy: '2026-08-26', status: 'closed' },
  { id: 'r_2027_1', name: 'Round 1, 2027', stages: ['development', 'presentation'], cutoffDate: '2027-02-12', fitReplyBy: '2027-03-05', pitchWindowStart: '2027-03-15', pitchWindowEnd: '2027-03-26',
    councilMeetingDate: '2027-04-08', boardPaperDeadline: '2027-04-14', boardMeetingDate: '2027-04-28', applicantsToldBy: '2027-05-05', status: 'open' },
]

export const envelopes: Envelope[] = [
  { id: 'env_2627', year: '2026-27', amount: 250000, approvedByRef: 'Board meeting of 20 May 2026, item 6.4' },
]

// ---------- applications ----------
const ev = (at: string, actor: string, text: string, toState?: FundApplication['state']) => ({ id: `${at}-${text.length}`, at, actor, text, toState })

export const applications: FundApplication[] = [
  {
    id: 'a_lantern', reference: 'EOI-2026-0007', organisationId: 'o_lantern', primaryContactId: 'ct_lantern', stage: 'seed', projectTitle: 'The Moon Who Lost Her Shoes',
    summary: 'A wordless shadow puppet piece for children aged 3 to 6 and their families. The Moon has lost her shoes and the audience helps her search the night sky.\nThe Seed grant would pay for two weeks of creative development and a sharing with a preschool group in Penrith.',
    amountRequested: 15000, state: 'in_assessment', route: 'fast', criteriaSetId: 'cs_v1', stageSettingsId: 'ss_seed_v1', receivedAt: '2026-11-03', fitReplyDueOn: '2026-11-24',
    assignedOfficerId: 'f_priya', purposeFit: 'Supports new theatre for children aged 3 to 6, in line with the Initiative\'s purpose of theatre for every child.',
    card: { organisationName: 'Little Lantern Theatre Inc', projectTitle: 'The Moon Who Lost Her Shoes', keyPeople: ['Mei Lin Harper (writer and director)', 'Jonah Brightwater (puppet designer)'], partnerNames: ['Northside Community Library'], cardVersion: 1 },
    conversation: { type: 'seed_chat', scheduledAt: '2026-11-17T10:00:00', heldAt: '2026-11-17T10:00:00', staffLeadId: 'f_priya', note: 'Mei Lin described the shadow puppetry approach and the preschool sharing. The library has offered its community room for the sharing.' },
    eligibility: allPass('f_priya'),
    events: [ev('2026-11-03T09:14:00', 'system', 'Expression of interest received through the online form', 'received'), ev('2026-11-04T11:02:00', 'f_priya', 'Loaded and moved to screening', 'screening'),
      ev('2026-11-10T14:30:00', 'f_priya', 'Passed screening. Fit reply sent and Seed chat booked. Panel assigned.', 'invited'), ev('2026-11-18T09:00:00', 'f_priya', 'Conversation note recorded. Assessment opened.', 'in_assessment')],
  },
  {
    id: 'a_saltbush', reference: 'EOI-2026-0009', organisationId: 'o_saltbush', primaryContactId: 'ct_saltbush', stage: 'development', projectTitle: 'Under the Red Gum',
    summary: 'A puppetry and live music work for children aged 5 to 10, made with Ngarrindjeri artists, about a red gum that has stood beside the river for three hundred years.\nDevelopment over 12 weeks in Murray Bridge and a showing for local schools.',
    amountRequested: 60000, state: 'invited', roundId: 'r_2027_1', route: 'meeting', criteriaSetId: 'cs_v1', stageSettingsId: 'ss_dev_v1', receivedAt: '2026-11-20', fitReplyDueOn: '2026-12-11',
    assignedOfficerId: 'f_priya',
    card: { organisationName: 'Saltbush Puppetry Ltd', projectTitle: 'Under the Red Gum', keyPeople: ['Callum Rees (artistic director)', 'Aunty June Marlow (cultural adviser)'], partnerNames: ['Riverbend Arts Centre', 'Murray Bridge Primary School'], cardVersion: 1 },
    conversation: { type: 'pitch', scheduledAt: '2027-03-15T10:00:00', staffLeadId: 'f_priya' },
    eligibility: allPass('f_priya'),
    events: [ev('2026-11-20T16:40:00', 'system', 'Expression of interest received through the online form', 'received'), ev('2026-11-23T10:15:00', 'f_priya', 'Loaded and moved to screening', 'screening'),
      ev('2026-12-08T13:00:00', 'f_priya', 'Passed screening. Fit reply sent and pitch booked for Round 1, 2027. Panel assigned.', 'invited'),
      ev('2026-12-08T13:01:00', 'system', 'Interests pre-match proposed an exclusion for Hana Brook (Riverbend Arts Centre)')],
  },
  {
    id: 'a_paperboat', reference: 'EOI-2026-0005', organisationId: 'o_paperboat', primaryContactId: 'ct_paperboat', stage: 'presentation', projectTitle: 'The Lighthouse Keeper\'s Cat: regional tour',
    summary: 'A four week regional Victorian tour of The Lighthouse Keeper\'s Cat, developed with a Fund Development grant in 2026. Twelve performances in libraries and community halls for children aged 4 to 8.',
    amountRequested: 18000, state: 'recommended', route: 'fast', parentProjectId: 'fp_paperboat_dev', criteriaSetId: 'cs_v1', stageSettingsId: 'ss_pres_v1', receivedAt: '2026-10-14', fitReplyDueOn: '2026-11-04',
    assignedOfficerId: 'f_priya', purposeFit: 'Takes a Fund-supported work to regional children with less access to theatre, in line with the Initiative\'s purpose.',
    card: { organisationName: 'Paper Boat Collective Inc', projectTitle: 'The Lighthouse Keeper\'s Cat: regional tour', keyPeople: ['Ines Okonkwo (producer)', 'Felix Arden (director)'], partnerNames: ['Goldfields Regional Libraries'], cardVersion: 1 },
    conversation: { type: 'pitch', scheduledAt: '2026-11-05T11:00:00', heldAt: '2026-11-05T11:00:00', staffLeadId: 'f_priya', note: 'Ines and Felix presented the tour plan and venue letters. Libraries have confirmed nine of twelve dates.' },
    eligibility: allPass('f_priya'),
    events: [ev('2026-10-14T08:20:00', 'system', 'Expression of interest received through the online form', 'received'), ev('2026-10-15T09:00:00', 'f_priya', 'Loaded and moved to screening', 'screening'),
      ev('2026-10-22T10:00:00', 'f_priya', 'Passed screening. Pitch booked. Panel assigned.', 'invited'), ev('2026-11-06T09:00:00', 'f_priya', 'Conversation note recorded. Assessment opened.', 'in_assessment'),
      ev('2026-12-04T16:00:00', 'f_tomas', 'Council chair finalised the recommendation: fund $18,000', 'recommended')],
  },
  {
    id: 'a_bright', reference: 'EOI-2026-0006', organisationId: 'o_bright', primaryContactId: 'ct_bright', stage: 'development', projectTitle: 'Clockwork Garden',
    summary: 'An interactive installation and performance for children aged 6 to 12 in which audiences wind up a mechanical garden. Development of the mechanisms and a test season in a Brisbane shopping centre.',
    amountRequested: 45000, state: 'in_assessment', roundId: 'r_2027_1', route: 'meeting', criteriaSetId: 'cs_v1', stageSettingsId: 'ss_dev_v1', receivedAt: '2026-10-21', fitReplyDueOn: '2026-11-11',
    assignedOfficerId: 'f_priya',
    card: { organisationName: 'Bright Hollow Productions Pty Ltd', projectTitle: 'Clockwork Garden', keyPeople: ['Sam Trevelyan (creative producer)', 'Odette Vance (engineer and designer)'], partnerNames: ['Southern Lights Festival'], cardVersion: 1 },
    conversation: { type: 'pitch', scheduledAt: '2026-11-24T13:30:00', heldAt: '2026-11-24T13:30:00', staffLeadId: 'f_priya', note: 'Sam showed prototypes of two mechanisms. The test season venue is not confirmed. Commercial company: profits from later seasons go to shareholders.' },
    eligibility: allPass('f_priya'),
    events: [ev('2026-10-21T12:00:00', 'system', 'Expression of interest received through the online form', 'received'), ev('2026-10-22T09:30:00', 'f_priya', 'Loaded and moved to screening', 'screening'),
      ev('2026-11-05T11:00:00', 'f_priya', 'Passed screening. Pitch booked. Panel assigned.', 'invited'), ev('2026-11-27T09:00:00', 'f_priya', 'Conversation note recorded. Assessment opened.', 'in_assessment')],
  },
  {
    id: 'a_wattle', reference: 'EOI-2026-0008', organisationId: 'o_wattle', primaryContactId: 'ct_wattle', stage: 'seed', projectTitle: 'The Boy Who Collected Echoes',
    summary: 'A storytelling and sound piece for children aged 6 to 9, made in Rockhampton. A boy keeps the echoes of his town in jars and has to decide which ones to set free.\nSeed funding for a three week development with a local primary school choir.',
    amountRequested: 18000, state: 'recommended', route: 'fast', criteriaSetId: 'cs_v1', stageSettingsId: 'ss_seed_v1', receivedAt: '2026-11-09', fitReplyDueOn: '2026-11-30',
    assignedOfficerId: 'f_priya', purposeFit: 'Supports new theatre for children aged 6 to 9 in regional Queensland, in line with the Initiative\'s purpose of theatre for every child.',
    card: { organisationName: 'Wattle Street Players Inc', projectTitle: 'The Boy Who Collected Echoes', keyPeople: ['Priscilla Moana (writer and director)', 'Declan Ashby (sound designer)'], partnerNames: ['Fitzroy River Primary School'], cardVersion: 1 },
    conversation: { type: 'seed_chat', scheduledAt: '2026-11-19T13:00:00', heldAt: '2026-11-19T13:00:00', staffLeadId: 'f_priya', note: 'Priscilla explained the sound collecting approach and the school choir partnership. The school has confirmed rehearsal space.' },
    eligibility: allPass('f_priya'),
    events: [ev('2026-11-09T10:20:00', 'system', 'Expression of interest received through the online form', 'received'), ev('2026-11-10T09:00:00', 'f_priya', 'Loaded and moved to screening', 'screening'),
      ev('2026-11-13T15:00:00', 'f_priya', 'Passed screening. Fit reply sent and Seed chat booked. Panel assigned.', 'invited'), ev('2026-11-20T09:00:00', 'f_priya', 'Conversation note recorded. Assessment opened.', 'in_assessment'),
      ev('2026-12-09T11:00:00', 'f_tomas', 'Council chair finalised the recommendation: fund $18,000', 'recommended')],
  },
  // Build step 4: a third Seed request in the batch, with a dissenting member, so "Approve all" leaves it out.
  {
    id: 'a_harbour', reference: 'EOI-2026-0010', organisationId: 'o_harbour', primaryContactId: 'ct_harbour', stage: 'seed', projectTitle: 'Gulls on the Jetty',
    summary: 'A puppetry and object theatre piece for children aged 4 to 7 about three gulls who argue over one chip on a jetty, and learn to share.\nSeed funding for a two week development and a sharing at Riverside Performing Arts Centre for local preschools.',
    amountRequested: 16000, state: 'recommended', route: 'fast', criteriaSetId: 'cs_v1', stageSettingsId: 'ss_seed_v1', receivedAt: '2026-11-12', fitReplyDueOn: '2026-12-03',
    assignedOfficerId: 'f_priya', purposeFit: 'Supports new theatre for children aged 4 to 7 in western Sydney, in line with the Initiative\'s purpose of theatre for every child.',
    card: { organisationName: 'Harbourlight Puppet Company Inc', projectTitle: 'Gulls on the Jetty', keyPeople: ['Rosa Delacroix (director)', 'Kit Amberley (puppet maker)'], partnerNames: ['Riverside Performing Arts Centre'], cardVersion: 1 },
    conversation: { type: 'seed_chat', scheduledAt: '2026-11-20T10:00:00', heldAt: '2026-11-20T10:00:00', staffLeadId: 'f_priya', note: 'Rosa described the object theatre approach. The venue has offered a studio for the sharing, dates to be confirmed.' },
    eligibility: allPass('f_priya'),
    events: [ev('2026-11-12T13:05:00', 'system', 'Expression of interest received through the online form', 'received'), ev('2026-11-13T09:30:00', 'f_priya', 'Loaded and moved to screening', 'screening'),
      ev('2026-11-16T11:00:00', 'f_priya', 'Passed screening. Fit reply sent and Seed chat booked. Panel assigned.', 'invited'), ev('2026-11-21T09:00:00', 'f_priya', 'Conversation note recorded. Assessment opened.', 'in_assessment'),
      ev('2026-12-10T10:00:00', 'f_tomas', 'Council chair finalised the recommendation: fund $16,000', 'recommended'),
      ev('2026-12-11T15:00:00', 'f_priya', 'Marked ready for the Board in a Seed batch')],
  },
  // Full applications (Development and Presentation), one at each step, for testing the meeting route end to end.
  // 1. Screening: staff check eligibility, send the fit reply, assign a panel and book the pitch.
  {
    id: 'a_brolga', reference: 'EOI-2026-0013', organisationId: 'o_brolga', primaryContactId: 'ct_brolga', stage: 'development', projectTitle: 'The Night Library',
    summary: 'A promenade theatre work for children aged 7 to 12, set in a regional library after closing time, where the books come out to play.\nDevelopment over 10 weeks in Port Macquarie with two library branches and a test showing for school holiday groups.',
    amountRequested: 52000, state: 'screening', roundId: 'r_2027_1', route: 'meeting', criteriaSetId: 'cs_v1', stageSettingsId: 'ss_dev_v1', receivedAt: '2026-12-07', fitReplyDueOn: '2026-12-29',
    assignedOfficerId: 'f_priya',
    card: { organisationName: 'Brolga Bay Theatre Inc', projectTitle: 'The Night Library', keyPeople: ['Oscar Nakamura (director)', 'Freya Lindqvist (designer)'], partnerNames: ['Mid North Coast Libraries'], cardVersion: 1 },
    eligibility: eligibilityTests.map(t => ({ testCode: t.code, result: t.code === 'COST' ? 'unclear' as const : 'pass' as const, evidence: t.code === 'COST' ? 'The budget includes $6,000 for a van. Check whether this is a vehicle purchase or hire.' : '', checkedBy: 'f_priya' })),
    events: [ev('2026-12-07T15:20:00', 'system', 'Expression of interest received through the online form', 'received'), ev('2026-12-08T09:40:00', 'f_priya', 'Loaded and moved to screening', 'screening')],
  },
  // 2. Pitch held, no conversation note yet: staff record the note to open assessment.
  {
    id: 'a_tidal', reference: 'EOI-2026-0017', organisationId: 'o_tidal', primaryContactId: 'ct_tidal', stage: 'presentation', projectTitle: 'Stories of the Saltwater Kids: Top End tour',
    summary: 'A three week tour of the work developed in 2026, to remote communities around Darwin and Katherine. Ten performances in school halls and community centres for children aged 5 to 10, with workshops led by local artists.',
    amountRequested: 48000, state: 'invited', roundId: 'r_2027_1', route: 'meeting', parentProjectId: 'fp_tidal', criteriaSetId: 'cs_v1', stageSettingsId: 'ss_pres_v1', receivedAt: '2026-11-25', fitReplyDueOn: '2026-12-16',
    assignedOfficerId: 'f_priya',
    card: { organisationName: 'Tidal Flats Ensemble Inc', projectTitle: 'Stories of the Saltwater Kids: Top End tour', keyPeople: ['Jarrah Wilson (artistic director)', 'Maddie Crowe (producer)'], partnerNames: ['Katherine Regional Arts', 'Top End Schools Network'], cardVersion: 1 },
    conversation: { type: 'pitch', scheduledAt: '2026-12-09T10:00:00', heldAt: '2026-12-09T10:00:00', staffLeadId: 'f_priya' },
    eligibility: allPass('f_priya'),
    events: [ev('2026-11-25T11:30:00', 'system', 'Expression of interest received through the online form', 'received'), ev('2026-11-26T09:15:00', 'f_priya', 'Loaded and moved to screening', 'screening'),
      ev('2026-12-02T14:00:00', 'f_priya', 'Passed screening. Fit reply sent and pitch booked. Panel assigned.', 'invited'), ev('2026-12-09T11:05:00', 'f_priya', 'Pitch held. Conversation note to be recorded.')],
  },
  // 3. In assessment: Tomas and Lewis have scored. Ada has not declared or scored yet.
  {
    id: 'a_mallee', reference: 'EOI-2026-0018', organisationId: 'o_mallee', primaryContactId: 'ct_mallee', stage: 'development', projectTitle: 'Dust and Feathers',
    summary: 'A physical theatre and puppetry work for children aged 6 to 11 about an emu chick who gets lost in a dust storm. Made with three Mallee primary schools.\nDevelopment over 14 weeks in Ouyen and a work in progress showing at the Ouyen Festival.',
    amountRequested: 70000, state: 'in_assessment', roundId: 'r_2027_1', route: 'meeting', criteriaSetId: 'cs_v1', stageSettingsId: 'ss_dev_v1', receivedAt: '2026-10-28', fitReplyDueOn: '2026-11-18',
    assignedOfficerId: 'f_priya',
    card: { organisationName: 'Mallee Moon Theatre Inc', projectTitle: 'Dust and Feathers', keyPeople: ['Grace Tonkin (artistic director)', 'Wes Barlow (puppet maker)'], partnerNames: ['Ouyen Festival', 'Mallee Schools Cluster'], cardVersion: 1 },
    conversation: { type: 'pitch', scheduledAt: '2026-11-24T13:00:00', heldAt: '2026-11-24T13:00:00', staffLeadId: 'f_priya', note: 'Grace presented the development plan and letters from all three schools. The festival has offered a slot for the showing in October 2027.' },
    eligibility: allPass('f_priya'),
    events: [ev('2026-10-28T10:00:00', 'system', 'Expression of interest received through the online form', 'received'), ev('2026-10-29T09:00:00', 'f_priya', 'Loaded and moved to screening', 'screening'),
      ev('2026-11-06T12:00:00', 'f_priya', 'Passed screening. Pitch booked. Panel assigned.', 'invited'), ev('2026-11-25T09:00:00', 'f_priya', 'Conversation note recorded. Assessment opened.', 'in_assessment')],
  },
  // 4. All three scores in, rule result is Recommend: the Council chair finalises.
  {
    id: 'a_quoll', reference: 'EOI-2026-0015', organisationId: 'o_quoll', primaryContactId: 'ct_quoll', stage: 'presentation', projectTitle: 'The Quiet Room',
    summary: 'A relaxed sensory performance for neurodivergent children aged 4 to 10 and their families. A season of 16 performances in Perth and Bunbury, with smaller audiences, a chill-out space and a visual story sent to families before they come.',
    amountRequested: 65000, state: 'in_assessment', roundId: 'r_2027_1', route: 'meeting', criteriaSetId: 'cs_v1', stageSettingsId: 'ss_pres_v1', receivedAt: '2026-10-08', fitReplyDueOn: '2026-10-29',
    assignedOfficerId: 'f_priya',
    card: { organisationName: 'Quoll Hill Theatre Company Inc', projectTitle: 'The Quiet Room', keyPeople: ['Hamish Ostrowski (artistic director)', 'Dr Amira Saleh (access consultant)'], partnerNames: ['Bunbury Regional Entertainment Centre'], cardVersion: 1 },
    conversation: { type: 'pitch', scheduledAt: '2026-11-12T13:00:00', heldAt: '2026-11-12T13:00:00', staffLeadId: 'f_priya', note: 'Hamish and Dr Saleh described the relaxed format and the family preparation pack. Bunbury has confirmed eight dates; Perth venue in negotiation.' },
    eligibility: allPass('f_priya'),
    events: [ev('2026-10-08T14:00:00', 'system', 'Expression of interest received through the online form', 'received'), ev('2026-10-09T09:30:00', 'f_priya', 'Loaded and moved to screening', 'screening'),
      ev('2026-10-20T11:00:00', 'f_priya', 'Passed screening. Pitch booked. Panel assigned.', 'invited'), ev('2026-11-13T09:00:00', 'f_priya', 'Conversation note recorded. Assessment opened.', 'in_assessment')],
  },
  // 5. All three scores in, rule result is Do not recommend (low reach), but two members recommend: tests a chair recommendation that differs from the rule.
  {
    id: 'a_gecko', reference: 'EOI-2026-0016', organisationId: 'o_gecko', primaryContactId: 'ct_gecko', stage: 'development', projectTitle: 'Night Market',
    summary: 'A music theatre work for children aged 8 to 12 set in a Darwin night market, written with young people from three cultural communities.\nDevelopment over eight weeks and a showing at a community centre in Palmerston.',
    amountRequested: 40000, state: 'in_assessment', roundId: 'r_2027_1', route: 'meeting', criteriaSetId: 'cs_v1', stageSettingsId: 'ss_dev_v1', receivedAt: '2026-10-02', fitReplyDueOn: '2026-10-23',
    assignedOfficerId: 'f_priya',
    card: { organisationName: 'Gecko Lane Productions Inc', projectTitle: 'Night Market', keyPeople: ['Lani Fernandes (writer and composer)', 'Tom Haddad (director)'], partnerNames: ['Palmerston Youth Hub'], cardVersion: 1 },
    conversation: { type: 'pitch', scheduledAt: '2026-11-12T13:30:00', heldAt: '2026-11-12T13:30:00', staffLeadId: 'f_priya', note: 'Lani played two songs from the work. The showing is planned for one community centre only; touring is not yet planned.' },
    eligibility: allPass('f_priya'),
    events: [ev('2026-10-02T16:10:00', 'system', 'Expression of interest received through the online form', 'received'), ev('2026-10-05T10:00:00', 'f_priya', 'Loaded and moved to screening', 'screening'),
      ev('2026-10-14T13:00:00', 'f_priya', 'Passed screening. Pitch booked. Panel assigned.', 'invited'), ev('2026-11-11T09:00:00', 'f_priya', 'Conversation note recorded. Assessment opened.', 'in_assessment')],
  },
  // 6. Recommended and final: staff prepare it for the Board, the company secretary places it on the February Board agenda.
  {
    id: 'a_kookaburra', reference: 'EOI-2026-0014', organisationId: 'o_kookaburra', primaryContactId: 'ct_kookaburra', stage: 'development', projectTitle: 'The Upside-Down River',
    summary: 'A theatre and shadow work for children aged 5 to 9 about a river in central Queensland that flows backwards for one night each year. Made with Darumbal artists.\nDevelopment over 12 weeks in Rockhampton and two school showings.',
    amountRequested: 55000, state: 'recommended', roundId: 'r_2027_1', route: 'meeting', criteriaSetId: 'cs_v1', stageSettingsId: 'ss_dev_v1', receivedAt: '2026-09-30', fitReplyDueOn: '2026-10-21',
    assignedOfficerId: 'f_priya',
    card: { organisationName: 'Kookaburra Creek Players Inc', projectTitle: 'The Upside-Down River', keyPeople: ['Bea Hollingsworth (director)', 'Uncle Ray Saunders (cultural adviser)'], partnerNames: ['Rockhampton Regional Gallery'], cardVersion: 1 },
    conversation: { type: 'pitch', scheduledAt: '2026-10-29T10:00:00', heldAt: '2026-10-29T10:00:00', staffLeadId: 'f_priya', note: 'Bea and Uncle Ray presented the development plan and the cultural protocols agreed with Darumbal elders. The gallery will host the showings.' },
    eligibility: allPass('f_priya'),
    events: [ev('2026-09-30T09:45:00', 'system', 'Expression of interest received through the online form', 'received'), ev('2026-10-01T10:00:00', 'f_priya', 'Loaded and moved to screening', 'screening'),
      ev('2026-10-09T11:00:00', 'f_priya', 'Passed screening. Pitch booked. Panel assigned.', 'invited'), ev('2026-10-30T09:00:00', 'f_priya', 'Conversation note recorded. Assessment opened.', 'in_assessment'),
      ev('2026-12-07T15:00:00', 'f_tomas', 'Council chair finalised the recommendation: fund $55,000', 'recommended')],
  },
  {
    id: 'a_tindrum', reference: 'EOI-2026-0003', organisationId: 'o_tindrum', primaryContactId: 'ct_tindrum', stage: 'seed', projectTitle: 'Songs from the Back Paddock',
    summary: 'A singing and storytelling show for children in the Wheatbelt.', amountRequested: 12000, state: 'closed', closedReason: 'ineligible', route: 'fast',
    criteriaSetId: 'cs_v1', stageSettingsId: 'ss_seed_v1', receivedAt: '2026-09-29', assignedOfficerId: 'f_priya',
    card: { organisationName: 'Tin Drum Stories', projectTitle: 'Songs from the Back Paddock', keyPeople: ['Ruby Castellano (writer and performer)'], partnerNames: [], cardVersion: 1 },
    eligibility: eligibilityTests.map(t => ({ testCode: t.code, result: t.code === 'ABN' || t.code === 'ORG' ? 'fail' as const : 'pass' as const, evidence: t.code === 'ABN' ? 'No ABN given. ABN Lookup shows no match for the name.' : t.code === 'ORG' ? 'Unincorporated group.' : '', checkedBy: 'f_priya' })),
    events: [ev('2026-09-29T19:45:00', 'system', 'Expression of interest received through the online form', 'received'), ev('2026-09-30T10:00:00', 'f_priya', 'Loaded and moved to screening', 'screening'),
      ev('2026-10-02T15:00:00', 'f_priya', 'Closed: failed the published ABN and incorporation tests. Letter L2 sent with the failed tests. Self-approved, one person runs the Fund.', 'closed')],
  },
  {
    id: 'a_firefly', reference: 'EOI-2026-0002', organisationId: 'o_firefly', primaryContactId: 'ct_firefly', stage: 'seed', projectTitle: 'Small Hands, Big Sky',
    summary: 'A Seed project exploring kite making and outdoor performance with children aged 7 to 11 in the Huon Valley.', amountRequested: 14000, state: 'closed', closedReason: 'decided', route: 'fast',
    criteriaSetId: 'cs_v1', stageSettingsId: 'ss_seed_v1', receivedAt: '2026-08-11', assignedOfficerId: 'f_priya',
    card: { organisationName: 'Firefly Stage Company Inc', projectTitle: 'Small Hands, Big Sky', keyPeople: ['Noah Pemberton (artistic director)'], partnerNames: ['Huon Valley Council'], cardVersion: 1 },
    eligibility: allPass('f_priya'),
    events: [ev('2026-08-11T09:00:00', 'system', 'Expression of interest received through the online form', 'received'), ev('2026-10-09T10:00:00', 'p_sec', 'Board decision recorded: approved $14,000', 'approved'),
      ev('2026-10-12T10:00:00', 'f_priya', 'Outcome letter sent', 'closed')],
  },
]

// ---------- intake ----------
export const intake: IntakeSubmission[] = [
  {
    id: 'in_gumnut', reference: 'EOI-2026-0011', source: 'tally_webhook', receivedAt: '2026-12-10T21:18:00', organisationNameGiven: 'Gumnut Lane Theatre Inc', projectTitle: 'Puddles',
    keyPeople: ['Tilly Okafor-Shaw (director)', 'Ben Laidlaw (composer)'], partnerNames: ['Ballarat Early Learning Centre'], stage: 'seed', amountRequested: 12000, status: 'received',
    payload: [
      { label: 'Contact name', value: 'Tilly Okafor-Shaw' }, { label: 'Contact email', value: 'tilly@gumnutlane.example.org.au' }, { label: 'Contact phone', value: '0400 000 111' },
      { label: 'ABN', value: '53 902 118 664' }, { label: 'Organisation type', value: 'Incorporated association, not for profit' }, { label: 'State', value: 'VIC' },
      { label: 'Where the project will be made', value: 'Ballarat, Victoria' }, { label: 'Primary audience', value: 'Children aged 2 to 5 and their carers' },
      { label: 'About the project', value: 'A splashy, sensory show about a rainy day, made with an early learning centre. Seed funding for a two week development and a sharing.' },
      { label: 'Known relationships with the Council, Board or staff', value: 'None' }, { label: 'Collection notice acknowledged', value: 'Yes' },
    ],
  },
  {
    id: 'in_lantern2', reference: 'EOI-2026-0012', source: 'tally_webhook', receivedAt: '2026-12-11T08:05:00', organisationNameGiven: 'Little Lantern Theatre Inc', projectTitle: 'The Moon Who Lost Her Shoes',
    keyPeople: ['Mei Lin Harper (writer and director)', 'Jonah Brightwater (puppet designer)'], partnerNames: ['Northside Community Library', 'Penrith Early Learning Co-op'], stage: 'seed', amountRequested: 15000,
    status: 'needs_attention', attentionReason: 'This form has an extra field ("Second partner letter"). It may be an update to an existing application: consider Merge.',
    payload: [
      { label: 'Contact name', value: 'Mei Lin Harper' }, { label: 'Contact email', value: 'meilin@littlelantern.example.org.au' }, { label: 'Contact phone', value: '0400 000 101' },
      { label: 'ABN', value: '41 824 557 190' }, { label: 'Organisation type', value: 'Incorporated association, not for profit' }, { label: 'State', value: 'NSW' },
      { label: 'Where the project will be made', value: 'Penrith, New South Wales' }, { label: 'Primary audience', value: 'Children aged 3 to 6 and their families' },
      { label: 'About the project', value: 'Update to our earlier expression of interest. Penrith Early Learning Co-op has agreed to host a second sharing.' },
      { label: 'Second partner letter', value: 'Letter of support from Penrith Early Learning Co-op, dated 9 December 2026.' },
      { label: 'Known relationships with the Council, Board or staff', value: 'None' }, { label: 'Collection notice acknowledged', value: 'Yes' },
    ],
  },
  {
    id: 'in_test', reference: 'EOI-2026-0010', source: 'tally_webhook', receivedAt: '2026-12-02T14:30:00', organisationNameGiven: 'Test Organisation', projectTitle: 'Form test, please ignore',
    keyPeople: ['Test Person'], partnerNames: [], stage: 'seed', amountRequested: 10000, status: 'discarded', discardReason: 'test', handledBy: 'f_priya', handledAt: '2026-12-02T15:00:00',
    payload: [{ label: 'About the project', value: 'Testing the embedded form after the website update.' }],
  },
  {
    id: 'in_tindrum', reference: 'EOI-2026-0003', source: 'tally_webhook', receivedAt: '2026-09-29T19:45:00', organisationNameGiven: 'Tin Drum Stories', projectTitle: 'Songs from the Back Paddock',
    keyPeople: ['Ruby Castellano (writer and performer)'], partnerNames: [], stage: 'seed', amountRequested: 12000, status: 'accepted', handledBy: 'f_priya', handledAt: '2026-09-30T10:00:00', applicationId: 'a_tindrum',
    payload: [{ label: 'ABN', value: 'Not given' }],
  },
]

export const intakeDeclarations: IntakeDeclaration[] = [
  { id: 'idl1', intakeId: 'in_tindrum', personId: 'f_priya', choice: 'no_conflict', attestedAt: '2026-09-30T09:58:00' },
  { id: 'idl2', intakeId: 'in_test', personId: 'f_priya', choice: 'no_conflict', attestedAt: '2026-12-02T14:58:00' },
]

// ---------- panels, declarations and assessments ----------
const asg = (applicationId: string, personId: string, dueOn: string, role: Assignment['role'] = 'assessor'): Assignment =>
  ({ id: `as_${applicationId}_${personId}`, applicationId, personId, role, dueOn, assignedBy: 'f_priya' })

export const assignments: Assignment[] = [
  asg('a_lantern', 'f_ada', '2026-12-16'), asg('a_lantern', 'f_lewis', '2026-12-16'), asg('a_lantern', 'f_hana', '2026-12-16'),
  asg('a_saltbush', 'f_tomas', '2027-04-01', 'panel_lead'), asg('a_saltbush', 'f_ada', '2027-04-01'), asg('a_saltbush', 'f_hana', '2027-04-01'),
  asg('a_paperboat', 'f_tomas', '2026-11-27', 'panel_lead'), asg('a_paperboat', 'f_ada', '2026-11-27'), asg('a_paperboat', 'f_lewis', '2026-11-27'),
  asg('a_firefly', 'f_tomas', '2026-09-24', 'panel_lead'), asg('a_firefly', 'f_ada', '2026-09-24'), asg('a_firefly', 'f_lewis', '2026-09-24'),
  asg('a_wattle', 'f_ada', '2026-12-04'), asg('a_wattle', 'f_lewis', '2026-12-04'), asg('a_wattle', 'f_hana', '2026-12-04'),
  asg('a_harbour', 'f_ada', '2026-12-05'), asg('a_harbour', 'f_lewis', '2026-12-05'), asg('a_harbour', 'f_hana', '2026-12-05'),
  asg('a_bright', 'f_tomas', '2026-12-18', 'panel_lead'), asg('a_bright', 'f_ada', '2026-12-18'), asg('a_bright', 'f_lewis', '2026-12-18'),
  asg('a_tidal', 'f_tomas', '2026-12-30', 'panel_lead'), asg('a_tidal', 'f_ada', '2026-12-30'), asg('a_tidal', 'f_lewis', '2026-12-30'),
  asg('a_mallee', 'f_tomas', '2026-12-16', 'panel_lead'), asg('a_mallee', 'f_ada', '2026-12-16'), asg('a_mallee', 'f_lewis', '2026-12-16'),
  asg('a_quoll', 'f_tomas', '2026-12-04', 'panel_lead'), asg('a_quoll', 'f_ada', '2026-12-04'), asg('a_quoll', 'f_lewis', '2026-12-04'),
  asg('a_gecko', 'f_tomas', '2026-12-02', 'panel_lead'), asg('a_gecko', 'f_ada', '2026-12-02'), asg('a_gecko', 'f_lewis', '2026-12-02'),
  asg('a_kookaburra', 'f_tomas', '2026-11-20', 'panel_lead'), asg('a_kookaburra', 'f_ada', '2026-11-20'), asg('a_kookaburra', 'f_hana', '2026-11-20'),
]

const W = 'v1'
const dec = (applicationId: string, personId: string, at: string, choice: ConflictDeclaration['choice'] = 'no_conflict', extra: Partial<ConflictDeclaration> = {}): ConflictDeclaration =>
  ({ id: `cd_${applicationId}_${personId}_${at.slice(0, 10)}`, applicationId, personId, cardVersion: 1, choice, attestedAt: at, wordingVersion: W, ...extra })

export const declarations: ConflictDeclaration[] = [
  // staff
  dec('a_lantern', 'f_priya', '2026-11-04T11:00:00'), dec('a_saltbush', 'f_priya', '2026-11-23T10:10:00'), dec('a_paperboat', 'f_priya', '2026-10-15T08:58:00'),
  dec('a_bright', 'f_priya', '2026-10-22T09:28:00'), dec('a_tindrum', 'f_priya', '2026-09-30T09:58:00'), dec('a_firefly', 'f_priya', '2026-08-12T09:00:00'),
  dec('a_paperboat', 'p_sec', '2026-12-05T09:00:00'),
  dec('a_firefly', 'f_tomas', '2026-09-10T09:00:00'), dec('a_firefly', 'f_ada', '2026-09-10T18:00:00'), dec('a_firefly', 'f_lewis', '2026-09-11T08:00:00'),
  // Council
  dec('a_lantern', 'f_ada', '2026-11-18T19:02:00'), dec('a_lantern', 'f_lewis', '2026-11-19T08:15:00'), dec('a_lantern', 'f_tomas', '2026-11-18T09:30:00'),
  dec('a_paperboat', 'f_tomas', '2026-11-06T10:00:00'), dec('a_paperboat', 'f_ada', '2026-11-06T18:40:00'), dec('a_paperboat', 'f_lewis', '2026-11-07T07:55:00'),
  dec('a_wattle', 'f_priya', '2026-11-10T08:58:00'), dec('a_wattle', 'f_ada', '2026-11-20T19:00:00'), dec('a_wattle', 'f_lewis', '2026-11-21T08:00:00'),
  dec('a_wattle', 'f_hana', '2026-11-21T12:00:00'), dec('a_wattle', 'f_tomas', '2026-11-20T09:30:00'),
  dec('a_harbour', 'f_priya', '2026-11-13T09:28:00'), dec('a_harbour', 'f_ada', '2026-11-21T18:00:00'), dec('a_harbour', 'f_lewis', '2026-11-22T08:10:00'),
  dec('a_harbour', 'f_hana', '2026-11-22T12:30:00'), dec('a_harbour', 'f_tomas', '2026-11-21T09:30:00'),
  // The company secretary declared on the Seed batch before sending it to the Board.
  dec('a_wattle', 'p_sec', '2026-12-11T16:00:00'), dec('a_harbour', 'p_sec', '2026-12-11T16:01:00'),
  dec('a_bright', 'f_tomas', '2026-11-27T10:00:00'), dec('a_bright', 'f_ada', '2026-11-28T09:12:00'),
  dec('a_bright', 'f_lewis', '2026-11-28T11:40:00', 'unsure', { category: 'contract', description: 'Southern Lights Festival is listed as a partner. I am contracted to the festival as a programming consultant for 2027.' }),
  // full applications
  dec('a_brolga', 'f_priya', '2026-12-08T09:38:00'), dec('a_tidal', 'f_priya', '2026-11-26T09:10:00'), dec('a_mallee', 'f_priya', '2026-10-29T08:55:00'),
  dec('a_quoll', 'f_priya', '2026-10-09T09:25:00'), dec('a_gecko', 'f_priya', '2026-10-05T09:55:00'), dec('a_kookaburra', 'f_priya', '2026-10-01T09:55:00'),
  dec('a_mallee', 'f_tomas', '2026-11-25T10:00:00'), dec('a_mallee', 'f_lewis', '2026-11-26T08:20:00'),
  dec('a_quoll', 'f_tomas', '2026-11-13T10:00:00'), dec('a_quoll', 'f_ada', '2026-11-13T19:30:00'), dec('a_quoll', 'f_lewis', '2026-11-14T08:00:00'),
  dec('a_gecko', 'f_tomas', '2026-11-11T10:00:00'), dec('a_gecko', 'f_ada', '2026-11-11T18:45:00'), dec('a_gecko', 'f_lewis', '2026-11-12T07:50:00'),
  dec('a_kookaburra', 'f_tomas', '2026-10-30T10:00:00'), dec('a_kookaburra', 'f_ada', '2026-10-30T19:00:00'), dec('a_kookaburra', 'f_hana', '2026-10-31T12:00:00'),
]

export const exclusions: Exclusion[] = [
  { id: 'ex_hana_saltbush', applicationId: 'a_saltbush', personId: 'f_hana', source: 'register_match_confirmed', proposed: true, matchedOn: 'Partner "Riverbend Arts Centre" matches a standing interest (board seat)', createdAt: '2026-12-08T13:01:00' },
]

const v1Scores = (art: number, kids: number, reach: number, cap: number, value: number) => ({
  c1_art: { score: art, comment: '' }, c1_kids: { score: kids, comment: '' }, c1_reach: { score: reach, comment: '' }, c1_cap: { score: cap, comment: '' }, c1_value: { score: value, comment: '' },
})

export const assessments: Assessment[] = [
  { id: 'asm_l_ada', applicationId: 'a_lantern', assessorId: 'f_ada', criteriaSetId: 'cs_v1', stageSettingsId: 'ss_seed_v1', status: 'submitted', seedView: 'recommend', scores: {},
    comment: 'A clear, simple idea with a strong early childhood focus. The library partnership is a good start for reaching families.', applicantFeedback: 'Consider how the sharing will gather feedback from carers.', submittedAt: '2026-12-01T20:10:00' },
  { id: 'asm_l_lewis', applicationId: 'a_lantern', assessorId: 'f_lewis', criteriaSetId: 'cs_v1', stageSettingsId: 'ss_seed_v1', status: 'draft', seedView: 'recommend', scores: {},
    comment: 'Promising. I would like to see' },
  ...(['f_tomas', 'f_ada', 'f_lewis'] as const).map((who, i): Assessment => ({
    id: `asm_pb_${who}`, applicationId: 'a_paperboat', assessorId: who, criteriaSetId: 'cs_v1', stageSettingsId: 'ss_pres_v1', status: 'submitted', overallView: 'recommend',
    scores: [v1Scores(4, 5, 5, 4, 4), v1Scores(4, 4, 5, 4, 4), v1Scores(3, 4, 4, 4, 4)][i],
    comment: ['Proven work with a sound regional plan.', 'Strong reach into communities with little access to live theatre.', 'Good value. The remaining three venues should be confirmed before the offer.'][i],
    submittedAt: ['2026-11-24T10:00:00', '2026-11-25T19:30:00', '2026-11-26T08:00:00'][i],
  })),
  ...(['f_tomas', 'f_ada', 'f_lewis'] as const).map((who): Assessment => ({
    id: `asm_ff_${who}`, applicationId: 'a_firefly', assessorId: who, criteriaSetId: 'cs_v1', stageSettingsId: 'ss_seed_v1', status: 'submitted', seedView: 'recommend', scores: {},
    comment: 'Strong community partnership and a clear question for the Seed stage.', submittedAt: '2026-09-22T10:00:00',
  })),
  ...(['f_ada', 'f_lewis', 'f_hana'] as const).map((who, i): Assessment => ({
    id: `asm_w_${who}`, applicationId: 'a_wattle', assessorId: who, criteriaSetId: 'cs_v1', stageSettingsId: 'ss_seed_v1', status: 'submitted', seedView: 'recommend', scores: {},
    comment: ['A fresh idea with a strong school partnership.', 'Clear Seed question and a realistic plan for three weeks.', 'Good regional reach. The choir partnership makes it real.'][i],
    submittedAt: ['2026-12-01T18:00:00', '2026-12-02T09:30:00', '2026-12-03T20:15:00'][i],
  })),
  ...(['f_ada', 'f_lewis', 'f_hana'] as const).map((who, i): Assessment => ({
    id: `asm_h_${who}`, applicationId: 'a_harbour', assessorId: who, criteriaSetId: 'cs_v1', stageSettingsId: 'ss_seed_v1', status: 'submitted', seedView: i === 1 ? 'do_not_recommend' : 'recommend', scores: {},
    comment: ['A warm, simple idea for preschoolers with a good venue partner.', 'The idea is charming but the sharing depends on venue dates that are not confirmed. I would wait for a firmer plan.', 'Strong puppetry team and a clear Seed question.'][i],
    submittedAt: ['2026-12-02T19:00:00', '2026-12-03T08:30:00', '2026-12-04T21:00:00'][i],
  })),
  { id: 'asm_b_ada', applicationId: 'a_bright', assessorId: 'f_ada', criteriaSetId: 'cs_v1', stageSettingsId: 'ss_dev_v1', status: 'submitted', overallView: 'recommend', scores: v1Scores(5, 4, 2, 3, 3),
    comment: 'Highly original. Reach is limited to a single shopping centre season.', submittedAt: '2026-12-06T14:00:00', missedPitchAttestedAt: '2026-12-06T13:55:00' },
  // full applications
  ...([['a_mallee', 'f_tomas', [4, 4, 5, 3, 3], 'recommend', 'A strong idea with real school partnerships. The budget for puppet making looks light.', '2026-12-03T10:00:00'],
    ['a_mallee', 'f_lewis', [4, 5, 5, 4, 3], 'recommend', 'Reaches children in small towns with little access to theatre. Clear plan.', '2026-12-05T08:30:00'],
    ['a_quoll', 'f_tomas', [4, 5, 4, 4, 4], 'recommend', 'An important access model, well planned with an expert adviser.', '2026-11-30T10:00:00'],
    ['a_quoll', 'f_ada', [5, 5, 4, 4, 4], 'recommend', 'Exactly the kind of access work the Fund should support.', '2026-12-01T19:20:00'],
    ['a_quoll', 'f_lewis', [4, 4, 5, 3, 4], 'recommend', 'Strong reach. The Perth venue should be confirmed before the offer.', '2026-12-02T08:10:00'],
    ['a_gecko', 'f_tomas', [4, 4, 2, 3, 3], 'recommend', 'Exciting new voices. Reach is limited to one showing at this stage, which is normal for development.', '2026-11-27T10:00:00'],
    ['a_gecko', 'f_ada', [3, 3, 1, 3, 3], 'do_not_recommend', 'Good songs, but one showing in one venue reaches very few children.', '2026-11-28T20:00:00'],
    ['a_gecko', 'f_lewis', [4, 3, 2, 4, 3], 'recommend', 'A capable team. I would fund it with a condition about a second showing.', '2026-11-29T08:00:00'],
    ['a_kookaburra', 'f_tomas', [4, 4, 4, 4, 4], 'recommend', 'Thoughtful cultural process and a good gallery partner.', '2026-11-16T10:00:00'],
    ['a_kookaburra', 'f_ada', [5, 4, 3, 4, 4], 'recommend', 'A beautiful idea, strongly led.', '2026-11-17T19:00:00'],
    ['a_kookaburra', 'f_hana', [4, 5, 4, 3, 4], 'recommend', 'Strong for younger children. Capacity is fine with the gallery on board.', '2026-11-18T12:30:00'],
  ] as const).map(([app, who, sc, view, comment, at]): Assessment => ({
    id: `asm_${app}_${who}`, applicationId: app, assessorId: who, criteriaSetId: 'cs_v1', stageSettingsId: app === 'a_quoll' ? 'ss_pres_v1' : 'ss_dev_v1', status: 'submitted',
    overallView: view, scores: v1Scores(sc[0], sc[1], sc[2], sc[3], sc[4]), comment, submittedAt: at,
  })),
]

export const recommendations: Recommendation[] = [
  { id: 'rec_pb_1', applicationId: 'a_paperboat', version: 1, status: 'final', recommendation: 'fund_with_conditions', amount: 18000,
    ruleResult: { outcome: 'recommend', summary: '3 of 3 recommend. Average 4.1 of 5.', recommend: 3, doNotRecommend: 0, moreInformation: 0, responses: 3, average: 4.1 },
    conditions: 'The remaining three venues are confirmed in writing before the funding agreement is signed.',
    reasons: 'A proven Fund-supported work with a strong plan to reach regional children aged 4 to 8. Realistic budget and confirmed library partner.', dissent: '', differsFromRule: false,
    declarationSummary: 'Tomas Wren, Ada Kowal and Lewis Marchetti declared no conflict.', finalisedBy: 'f_tomas', finalisedAt: '2026-12-04T16:00:00' },
  { id: 'rec_w_1', applicationId: 'a_wattle', version: 1, status: 'final', recommendation: 'fund', amount: 18000,
    ruleResult: { outcome: 'recommend', summary: '3 of 3 recommend.', recommend: 3, doNotRecommend: 0, moreInformation: 0, responses: 3 },
    conditions: '', reasons: 'A fresh idea for children aged 6 to 9 with a confirmed school partner and a clear question for the Seed stage.', dissent: '', differsFromRule: false,
    declarationSummary: 'Ada Kowal, Lewis Marchetti and Hana Brook declared no conflict.', finalisedBy: 'f_tomas', finalisedAt: '2026-12-09T11:00:00' },
  { id: 'rec_h_1', applicationId: 'a_harbour', version: 1, status: 'final', recommendation: 'fund', amount: 16000,
    ruleResult: { outcome: 'recommend', summary: '2 of 3 recommend.', recommend: 2, doNotRecommend: 1, moreInformation: 0, responses: 3 },
    conditions: '', reasons: 'A warm, simple idea for children aged 4 to 7 with a strong puppetry team and a venue partner in western Sydney.',
    dissent: 'Lewis Marchetti did not recommend: the sharing depends on venue dates that are not yet confirmed.', differsFromRule: false,
    declarationSummary: 'Ada Kowal, Lewis Marchetti and Hana Brook declared no conflict.', finalisedBy: 'f_tomas', finalisedAt: '2026-12-10T10:00:00' },
  { id: 'rec_ff_1', applicationId: 'a_firefly', version: 1, status: 'final', recommendation: 'fund', amount: 14000,
    ruleResult: { outcome: 'recommend', summary: '3 of 3 recommend.', recommend: 3, doNotRecommend: 0, moreInformation: 0, responses: 3 },
    conditions: '', reasons: 'Strong community partnership and a clear question for the Seed stage.', dissent: '', differsFromRule: false,
    declarationSummary: 'Tomas Wren, Ada Kowal and Lewis Marchetti declared no conflict.', finalisedBy: 'f_tomas', finalisedAt: '2026-09-25T12:00:00' },
  { id: 'rec_kb_1', applicationId: 'a_kookaburra', version: 1, status: 'final', recommendation: 'fund', amount: 55000,
    ruleResult: { outcome: 'recommend', summary: '3 of 3 recommend. Average 4.0 of 5.', recommend: 3, doNotRecommend: 0, moreInformation: 0, responses: 3, average: 4.0 },
    conditions: '', reasons: 'A strong development process for children aged 5 to 9, led with Darumbal artists under agreed cultural protocols, with a confirmed gallery partner.', dissent: '', differsFromRule: false,
    declarationSummary: 'Tomas Wren, Ada Kowal and Hana Brook declared no conflict.', finalisedBy: 'f_tomas', finalisedAt: '2026-12-07T15:00:00' },
]

export const boardDrafts: BoardSubmissionDraft[] = [
  { id: 'bd_pb', applicationId: 'a_paperboat', recommendationId: 'rec_pb_1', route: 'fast', status: 'draft',
    purposeFit: 'Takes a Fund-supported work to regional children with less access to theatre, in line with the Initiative\'s purpose.',
    staffComment: 'Follows the 2026 Development grant, which was acquitted on time.', envelopeNote: '' },
  { id: 'bd_kb', applicationId: 'a_kookaburra', recommendationId: 'rec_kb_1', route: 'meeting', status: 'draft', purposeFit: '', staffComment: '', envelopeNote: '' },
]

// Build step 4: a Seed batch of two, marked ready by Fund staff, waiting for the company secretary.
boardDrafts.push({ id: 'bd_w', applicationId: 'a_wattle', recommendationId: 'rec_w_1', route: 'fast', status: 'ready', markedReadyBy: 'f_priya', markedReadyAt: '2026-12-11T15:00:00',
  purposeFit: 'Supports new theatre for children aged 6 to 9 in regional Queensland, in line with the Initiative\'s purpose of theatre for every child.', staffComment: '',
  envelopeNote: '$181,000 remaining in the 2026-27 envelope before this request; $163,000 after approval.' })
boardDrafts.push({ id: 'bd_h', applicationId: 'a_harbour', recommendationId: 'rec_h_1', route: 'fast', status: 'ready', markedReadyBy: 'f_priya', markedReadyAt: '2026-12-11T15:00:00',
  purposeFit: 'Supports new theatre for children aged 4 to 7 in western Sydney, in line with the Initiative\'s purpose of theatre for every child.', staffComment: 'First application from this company.',
  envelopeNote: '$163,000 remaining in the 2026-27 envelope before this request; $147,000 after approval.' })

export const batches: DecisionBatch[] = [
  { id: 'batch_2026_03', route: 'fast', applicationIds: ['a_firefly'], status: 'closed', closesAt: '2026-10-09T17:00:00' },
  { id: 'batch_2026_04', route: 'fast', applicationIds: ['a_wattle', 'a_harbour'], status: 'ready' },
]

// ---------- decisions, register and funded projects ----------
export const decisions: FundDecision[] = [
  { id: 'd_pb_dev', applicationId: 'a_pb_dev', outcome: 'approved', approvalKind: 'full', amount: 55000, conditions: '', reasonsPublic: 'The Board adopted the Council\'s reasons: a distinctive new work with a capable team and strong appeal to children aged 4 to 8.',
    boardAdoptedCouncilReasons: true, decidedBy: 'board', decisionMethod: 'board_meeting', sourceRef: 'Board meeting of 19 August 2026, minute 7.1 (certified)', decidedOn: '2026-08-19', recordedBy: 'p_sec',
    differsFromRecommendation: false, letterSentAt: '2026-08-21T10:00:00' },
  { id: 'd_ff', applicationId: 'a_firefly', outcome: 'approved', approvalKind: 'full', amount: 14000, conditions: '', reasonsPublic: 'The Board adopted the Council\'s reasons: strong community partnership and a clear question for the Seed stage.',
    boardAdoptedCouncilReasons: true, decidedBy: 'board', decisionMethod: 'fund_resolution', sourceRef: 'Fund decision resolution closed 9 October 2026, item 1', decidedOn: '2026-10-09', recordedBy: 'p_sec',
    differsFromRecommendation: false, letterSentAt: '2026-10-12T10:00:00' },
]

export const register: RegisterEntry[] = [
  { id: 're1', roundId: 'r_2026_p', registerNo: 'FD-2026-001', reference: 'EOI-2026-0001', organisationName: 'Paper Boat Collective Inc', projectTitle: 'The Lighthouse Keeper\'s Cat', stage: 'development', amountRequested: 60000,
    councilRecommendation: 'Fund $55,000 (partial)', councilRecommendationDate: '2026-08-06', outcome: 'approved', amountApproved: 55000, conditionsSummary: 'None', decisionMethod: 'board_meeting', decisionDate: '2026-08-19',
    councilDeclarationsSummary: 'Three members declared no conflict.', differsFromRecommendation: false, reasonsPublic: decisions[0].reasonsPublic, applicantNotifiedAt: '2026-08-21T10:00:00', source: 'board_hub' },
  { id: 're2', roundId: 'r_2026_p', registerNo: 'FD-2026-002', reference: 'EOI-2026-0004', organisationName: 'Coorong Sky Players Inc', projectTitle: 'Pelican Song', stage: 'presentation', amountRequested: 40000,
    councilRecommendation: 'Do not fund', councilRecommendationDate: '2026-08-06', outcome: 'declined', amountApproved: 0, conditionsSummary: '', decisionMethod: 'board_meeting', decisionDate: '2026-08-19',
    councilDeclarationsSummary: 'Three members declared no conflict. One member stepped out (close relationship).', differsFromRecommendation: false,
    reasonsPublic: 'The Board adopted the Council\'s reasons: venues and touring partners were not yet in place.', applicantNotifiedAt: '2026-08-22T10:00:00', source: 'board_hub' },
  // Grants the Board made before the Initiative Hub, recorded by hand from the certified minutes.
  { id: 're_m1', registerNo: 'MR-2026-01', reference: 'Manual record', organisationName: 'Mallee Moon Theatre Inc', projectTitle: 'The Night the Silos Sang', stage: 'presentation', amountRequested: 45000,
    councilRecommendation: 'Fund $42,000 (partial)', councilRecommendationDate: '2026-04-02', outcome: 'approved', amountApproved: 42000, conditionsSummary: 'Touring dates confirmed before payment', decisionMethod: 'board_meeting', decisionDate: '2026-04-15',
    councilDeclarationsSummary: 'Recorded by hand from the certified minute. Council declarations held on the paper file.', differsFromRecommendation: false,
    reasonsPublic: 'The Board adopted the Council\'s reasons: a proven work that reaches children in small Mallee towns with little access to live theatre.', applicantNotifiedAt: '2026-04-20T10:00:00', source: 'manual_record' },
  { id: 're_m2', registerNo: 'MR-2026-02', reference: 'Manual record', organisationName: 'Tidal Flats Ensemble Inc', projectTitle: 'Stories of the Saltwater Kids', stage: 'development', amountRequested: 30000,
    councilRecommendation: 'Fund $30,000', councilRecommendationDate: '2026-04-02', outcome: 'approved', amountApproved: 30000, conditionsSummary: 'None', decisionMethod: 'board_meeting', decisionDate: '2026-04-15',
    councilDeclarationsSummary: 'Recorded by hand from the certified minute. Council declarations held on the paper file.', differsFromRecommendation: false,
    reasonsPublic: 'The Board adopted the Council\'s reasons: a strong, community-led development process with children in Darwin and Katherine.', applicantNotifiedAt: '2026-04-21T10:00:00', source: 'manual_record' },
  { id: 're3', registerNo: 'FD-2026-003', applicationId: 'a_firefly', reference: 'EOI-2026-0002', organisationName: 'Firefly Stage Company Inc', projectTitle: 'Small Hands, Big Sky', stage: 'seed', amountRequested: 14000,
    councilRecommendation: 'Fund $14,000', councilRecommendationDate: '2026-09-25', outcome: 'approved', amountApproved: 14000, conditionsSummary: 'None', decisionMethod: 'fund_resolution', decisionDate: '2026-10-09',
    councilDeclarationsSummary: 'Three members declared no conflict.', differsFromRecommendation: false, reasonsPublic: decisions[1].reasonsPublic, applicantNotifiedAt: '2026-10-12T10:00:00', source: 'board_hub' },
]

export const fundedProjects: FundedProject[] = [
  { id: 'fp_paperboat_dev', grantReference: 'GRANT-2026-001', registerNo: 'FD-2026-001', organisationId: 'o_paperboat', projectTitle: 'The Lighthouse Keeper\'s Cat', stage: 'development',
    amountApproved: 55000, amountPaid: 55000, fundingSource: 'Fund envelope 2026-27', status: 'acquitted', childrenReached: 640, approvedOn: '2026-08-19',
    locations: [{ place: 'Castlemaine', postcode: '3450', state: 'VIC', accessIndex: 5, accessIndexVersion: '2026.1' }, { place: 'Bendigo', postcode: '3550', state: 'VIC', accessIndex: 4, accessIndexVersion: '2026.1' }], publicListing: 'published' },
  { id: 'fp_firefly', grantReference: 'GRANT-2026-002', applicationId: 'a_firefly', registerNo: 'FD-2026-003', organisationId: 'o_firefly', projectTitle: 'Small Hands, Big Sky', stage: 'seed',
    amountApproved: 14000, amountPaid: 7000, fundingSource: 'Fund envelope 2026-27', status: 'active', approvedOn: '2026-10-09',
    locations: [{ place: 'Huonville', postcode: '7109', state: 'TAS', accessIndex: 7, accessIndexVersion: '2026.1' }], publicListing: 'ready' },
  { id: 'fp_mallee', grantReference: 'GRANT-2026-M01', registerNo: 'MR-2026-01', organisationId: 'o_mallee', projectTitle: 'The Night the Silos Sang', stage: 'presentation',
    amountApproved: 42000, amountPaid: 42000, fundingSource: 'Initiative reserves 2025-26', status: 'impact_recorded', childrenReached: 2140, approvedOn: '2026-04-15',
    locations: [{ place: 'Ouyen', postcode: '3490', state: 'VIC', accessIndex: 9, accessIndexVersion: '2026.1' }, { place: 'Sea Lake', postcode: '3533', state: 'VIC', accessIndex: 9, accessIndexVersion: '2026.1' }, { place: 'Swan Hill', postcode: '3585', state: 'VIC', accessIndex: 6, accessIndexVersion: '2026.1' }],
    publicListing: 'published' },
  { id: 'fp_tidal', grantReference: 'GRANT-2026-M02', registerNo: 'MR-2026-02', organisationId: 'o_tidal', projectTitle: 'Stories of the Saltwater Kids', stage: 'development',
    amountApproved: 30000, amountPaid: 30000, fundingSource: 'Initiative reserves 2025-26', status: 'reporting', approvedOn: '2026-04-15',
    locations: [{ place: 'Darwin', postcode: '0800', state: 'NT', accessIndex: 6, accessIndexVersion: '2026.1' }, { place: 'Katherine', postcode: '0850', state: 'NT', accessIndex: 8, accessIndexVersion: '2026.1' }], publicListing: 'off' },
]

// ---------- Council library and meetings ----------
export const library: LibraryDoc[] = [
  { id: 'lib_charter', folder: 'Council governance', name: 'Children\'s Theatre Advisory Council Charter', version: 2, pages: 6, visibility: 'council', requiresAck: true, uploadedBy: 'p_sec', uploadedAt: '2026-05-21T09:00:00' },
  { id: 'lib_coi', folder: 'Council governance', name: 'Conflict of interest policy', version: 1, pages: 4, visibility: 'council', requiresAck: true, uploadedBy: 'p_sec', uploadedAt: '2026-05-21T09:05:00' },
  { id: 'lib_conf', folder: 'Council governance', name: 'Confidentiality undertaking', version: 1, pages: 2, visibility: 'council', requiresAck: true, uploadedBy: 'p_sec', uploadedAt: '2026-05-21T09:10:00' },
  { id: 'lib_tor', folder: 'Council governance', name: 'Terms of reference', version: 1, pages: 3, visibility: 'council', requiresAck: true, uploadedBy: 'p_sec', uploadedAt: '2026-05-21T09:12:00' },
  { id: 'lib_code', folder: 'Council governance', name: 'Code of conduct', version: 1, pages: 3, visibility: 'council', requiresAck: true, uploadedBy: 'p_sec', uploadedAt: '2026-05-21T09:14:00' },
  { id: 'lib_guide', folder: 'Assessment', name: 'Assessment guide, criteria version 1', version: 1, pages: 12, visibility: 'council', requiresAck: true, uploadedBy: 'f_priya', uploadedAt: '2026-06-30T12:00:00' },
  { id: 'lib_guidelines', folder: 'Fund guidelines', name: 'Fund guidelines for applicants 2026-27', version: 1, pages: 10, visibility: 'council', requiresAck: false, uploadedBy: 'f_priya', uploadedAt: '2026-06-30T12:30:00' },
  { id: 'lib_screening', folder: 'Staff only', name: 'Screening checklist', version: 3, pages: 3, visibility: 'staff', requiresAck: false, uploadedBy: 'f_priya', uploadedAt: '2026-10-01T09:00:00' },
]

const ackAll = (personId: string, at: string, except: string[] = []): Acknowledgement[] =>
  // Nobody acknowledges a document before it was uploaded: take the later of the two, plus a day.
  library.filter(d => d.requiresAck && !except.includes(d.id)).map(d => ({ personId, docId: d.id, version: d.version, at: at > d.uploadedAt ? at : `${addDays(d.uploadedAt.slice(0, 10), 1)}T10:00:00` }))
export const acknowledgements: Acknowledgement[] = [
  ...ackAll('f_tomas', '2026-06-02T10:00:00'), ...ackAll('f_ada', '2026-06-04T10:00:00'), ...ackAll('f_lewis', '2026-06-05T10:00:00'),
  ...ackAll('f_hana', '2026-09-02T10:00:00', ['lib_guide']), ...ackAll('p_d2', '2026-06-10T10:00:00'),
]

export const councilMeetings: CouncilMeeting[] = [
  { id: 'cm_2026_08', meetingDate: '2026-08-06', roundId: 'r_2026_p', attendees: ['f_tomas', 'f_ada', 'f_lewis', 'p_d2'], apologies: [], applicationsDiscussed: [], signedByChairAt: '2026-08-10T09:00:00',
    notes: 'Moderation meeting for the pilot round. Two requests moderated and sent to the Board for its meeting of 19 August 2026.', minutesFileName: 'Council minutes 6 August 2026 (signed).pdf' },
  { id: 'cm_2026_11', meetingDate: '2026-11-26', attendees: ['f_tomas', 'f_ada', 'f_lewis', 'p_d2'], apologies: ['f_hana'], applicationsDiscussed: ['a_paperboat'], signedByChairAt: '2026-12-01T10:00:00',
    notes: 'Ordinary meeting. Moderated one Presentation request. Noted the criteria version 2 draft for the Board.', minutesFileName: 'Council minutes 26 November 2026 (signed).pdf' },
  { id: 'cm_2027_04', meetingDate: '2027-04-08', roundId: 'r_2027_1', attendees: ['f_tomas', 'f_ada', 'f_lewis', 'f_hana', 'p_d2'], apologies: [], applicationsDiscussed: ['a_gecko', 'a_bright'],
    notes: 'Moderation meeting for Round 1, 2027, after the pitch sessions.', status: 'planned', startTime: '17:30', location: 'Online (video link in the calendar invitation)',
    invitedAt: '2026-12-10T09:00:00', replies: { f_tomas: 'accepted', f_ada: 'invited', f_lewis: 'accepted', f_hana: 'declined', p_d2: 'accepted' },
    agenda: [{ applicationId: 'a_gecko', reason: 'Split result: the panel did not agree' }, { applicationId: 'a_bright', reason: 'A panel member is unsure about a conflict' }] },
]

// ---------- pitch sessions ----------
const slot = (id: string, applicationId: string, startsAt: string, applicantReply: PitchSlot['applicantReply'], attendance?: PitchSlot['attendance']): PitchSlot => ({ id, applicationId, startsAt, applicantReply, attendance })
const att = (panelPresent: string[], at: string, adjustments?: string): PitchSlot['attendance'] => ({ panelPresent, applicantAttended: true, adjustments, recordedAt: at, recordedBy: 'f_priya' })
export const pitchSessions: PitchSession[] = [
  { id: 'ps_2026_10', roundId: 'r_2027_1', title: 'Pitch session, 29 October 2026', date: '2026-10-29', startTime: '10:00', slotMinutes: 30, format: 'online', location: 'Video call', recordingAvailable: true,
    status: 'held', invitedAt: '2026-10-12T10:00:00', heldAt: '2026-10-29T11:00:00', replies: { f_tomas: 'accepted', f_ada: 'accepted', f_hana: 'accepted' },
    slots: [slot('sl_kb', 'a_kookaburra', '2026-10-29T10:00:00', 'confirmed', att(['f_tomas', 'f_ada', 'f_hana'], '2026-10-29T12:00:00'))] },
  { id: 'ps_2026_11a', roundId: 'r_2027_1', title: 'Pitch session, 12 November 2026', date: '2026-11-12', startTime: '13:00', slotMinutes: 30, format: 'in_person', location: 'Initiative office, Level 2, 1 Harbour Street, Sydney', recordingAvailable: true,
    status: 'held', invitedAt: '2026-10-21T10:00:00', heldAt: '2026-11-12T14:00:00', replies: { f_tomas: 'accepted', f_ada: 'accepted', f_lewis: 'accepted' },
    slots: [slot('sl_quoll', 'a_quoll', '2026-11-12T13:00:00', 'confirmed', att(['f_tomas', 'f_ada', 'f_lewis'], '2026-11-12T15:00:00', 'Applicant joined by video; access consultant attended.')),
      slot('sl_gecko', 'a_gecko', '2026-11-12T13:30:00', 'confirmed', att(['f_tomas', 'f_ada', 'f_lewis'], '2026-11-12T15:00:00'))] },
  { id: 'ps_2026_11b', roundId: 'r_2027_1', title: 'Pitch session, 24 November 2026', date: '2026-11-24', startTime: '13:00', slotMinutes: 30, format: 'online', location: 'Video call', recordingAvailable: true,
    status: 'held', invitedAt: '2026-11-07T10:00:00', heldAt: '2026-11-24T14:00:00', replies: { f_tomas: 'accepted', f_ada: 'declined', f_lewis: 'accepted' },
    // Ada missed both pitches. She can still assess once she confirms she has watched the recording or read the note.
    slots: [slot('sl_mallee', 'a_mallee', '2026-11-24T13:00:00', 'confirmed', att(['f_tomas', 'f_lewis'], '2026-11-24T15:00:00')),
      slot('sl_bright', 'a_bright', '2026-11-24T13:30:00', 'confirmed', att(['f_tomas', 'f_lewis'], '2026-11-24T15:00:00'))] },
  { id: 'ps_2026_12', roundId: 'r_2027_1', title: 'Pitch session, 9 December 2026', date: '2026-12-09', startTime: '10:00', slotMinutes: 30, format: 'online', location: 'Video call', recordingAvailable: true,
    status: 'invited', invitedAt: '2026-12-02T14:30:00', replies: { f_tomas: 'accepted', f_ada: 'accepted', f_lewis: 'accepted' },
    slots: [slot('sl_tidal', 'a_tidal', '2026-12-09T10:00:00', 'confirmed')] },
  { id: 'ps_2027_03', roundId: 'r_2027_1', title: 'Pitch session 1, Round 1 2027', date: '2027-03-15', startTime: '10:00', slotMinutes: 30, format: 'online', location: 'Video call', recordingAvailable: true,
    status: 'invited', invitedAt: '2026-12-10T10:00:00', replies: { f_tomas: 'accepted', f_ada: 'invited', f_hana: 'accepted' },
    slots: [slot('sl_saltbush', 'a_saltbush', '2027-03-15T10:00:00', 'sent')] },
]

export const audit: FundAuditEntry[] = [
  { id: 'fa1', at: '2026-12-08T13:01:00', actor: 'system', area: 'Conflicts', text: 'Proposed exclusion for Hana Brook on EOI-2026-0009 (standing interest match)', applicationId: 'a_saltbush' },
  { id: 'fa2', at: '2026-12-04T16:00:00', actor: 'f_tomas', area: 'Recommendations', text: 'Finalised the recommendation on EOI-2026-0005', applicationId: 'a_paperboat' },
  { id: 'fa3', at: '2026-11-28T11:40:00', actor: 'f_lewis', area: 'Conflicts', text: 'Declared "Unsure" on EOI-2026-0006', applicationId: 'a_bright' },
]

// ---------- applicant letters already sent ----------
const firstName = (full: string) => full.split(' ')[0]
function seedLetter(appId: string, code: LetterCode, at: string, extra: Record<string, string> = {}): FundLetter {
  const a = applications.find(x => x.id === appId)!
  const c = contacts.find(x => x.id === a.primaryContactId)
  const t = templateFor(code)
  const fields = { contact_first_name: c ? firstName(c.fullName) : 'there', project_title: a.projectTitle, reference: a.reference, stage: a.stage[0].toUpperCase() + a.stage.slice(1),
    conversation: conversationName(a.stage), staff_name: 'Priya Ellery', reply_by: fmtDate(a.fitReplyDueOn), ...extra }
  return { id: `lt_${appId}_${code}`, applicationId: appId, templateCode: code, templateVersion: t.version, subject: fillTemplate(t.subject, fields), body: fillTemplate(t.body, fields),
    status: 'sent', draftedBy: code === 'R1' ? 'system' : 'f_priya', draftedAt: at, sentBy: code === 'R1' ? 'system' : 'f_priya', sentAt: at, deliveryStatus: 'delivered' }
}

export const letters: FundLetter[] = [
  ...applications.map(a => seedLetter(a.id, 'R1', a.events[0].at)),
  ...applications.filter(a => a.events.some(e => e.toState === 'invited')).map(a => seedLetter(a.id, 'L1', a.events.find(e => e.toState === 'invited')!.at)),
  seedLetter('a_tindrum', 'L2', '2026-10-02T15:00:00', { failed_tests: '- Holds an Australian Business Number\n- Incorporated organisation or statutory body' }),
  seedLetter('a_firefly', 'O1', '2026-10-12T10:00:00', { amount: '$14,000', reasons: decisions[1].reasonsPublic }),
]
