// Fund module addition: a 'fund_decision' resolution holds one item per Fund request.
import type { FundResolutionItem } from './fund/types'

export type AccessLevel = 'administrator' | 'chair' | 'secretary' | 'director' | 'senior_executive' | 'guest'

export interface Person {
  id: string
  firstName: string
  lastName: string
  email: string
  position: string
  access: AccessLevel
  boardMember: boolean
  accountOwner?: boolean
  invited: 'active' | 'invited' | 'not_invited'
  mfa: boolean
  tenureStart?: string
  tenureEnd?: string
  removed?: boolean
  lastSignIn?: string
}

export interface Location {
  id: string
  name: string
  detail: string
  timeZone: string
  isDefault?: boolean
}

export type Stage = 'none' | 'draft_agenda' | 'published' | 'draft_minutes' | 'review' | 'confirmed'
export type Purpose = '' | 'noting' | 'decision' | 'discussion' | 'information'
export type ItemType = 'standard' | 'confirm_minutes' | 'interests' | 'action_list' | 'vote'
export type Choice = 'support' | 'oppose' | 'abstain'
export type Outcome = '' | 'approved' | 'not_approved'
export type ActionStatus = 'not_started' | 'in_progress' | 'on_hold' | 'done' | 'cancelled'

export interface Doc {
  id: string
  name: string
  size: string
  pages: number
  source: 'upload' | 'governance' | 'generated'
  /** The document in Documents that a governance document was linked from. */
  fileId?: string
  by: string
  at: string
}

export interface ActionUpdate { id: string; by: string; at: string; text: string }

export interface Minute {
  id: string
  kind: 'note' | 'decision' | 'action'
  title: string
  body: string
  // decision
  decisionDate?: string
  outcome?: Outcome
  mover?: string
  seconder?: string
  auto?: boolean
  // action
  dueDate?: string
  owners?: string[]
  status?: ActionStatus
  completedAt?: string
  updates?: ActionUpdate[]
  /** Automatic reminders already sent, as "due date:days before", so each goes once. */
  reminded?: string[]
}

export interface Ballot { person: string; choice: Choice; comment?: string; enteredBy?: string; at: string }

export interface VoteData {
  motion: string
  sponsor: string
  voters: string[]
  anonymous: boolean
  status: 'not_started' | 'open' | 'closed'
  ballots: Ballot[]
}

export interface AgendaItem {
  id: string
  type: ItemType
  title: string
  description: string
  purpose: Purpose
  presenters: string[]
  duration: number
  docs: Doc[]
  minutes: Minute[]
  tip?: string
  confirmIds?: string[]
  confirmResults?: Record<string, { result: 'confirmed' | 'confirmed_changes' | 'postponed'; note?: string; signers?: string[]; fileId?: string }>
  actionFilter?: { overdue: boolean; completedSince: string; dueBefore: string }
  vote?: VoteData
}

export interface Section { id: string; title: string; items: AgendaItem[] }

export interface PackPage {
  kind: 'cover' | 'index' | 'agenda' | 'doc'
  title: string
  label?: string
  itemId?: string
  docId?: string
  docPage?: number
  generated?: 'minutes' | 'interests' | 'actions'
  refId?: string
}

/** An action as it stood when a board pack was built. */
export interface PackAction { id: string; title: string; body: string; from: string; owners: string[]; dueDate?: string; completedAt?: string; status?: Minute['status'] }
/**
 * The content of a board pack, frozen when the pack is built: the agenda as it was, the minutes it carries,
 * the register of interests and the action lists. Later edits change the next version, never this one.
 */
export interface PackSnapshot {
  meeting: Omit<Meeting, 'pack' | 'packHistory' | 'agendaLog'>
  refs: Record<string, Omit<Meeting, 'pack' | 'packHistory' | 'agendaLog'>>
  interests: Interest[]
  actions: Record<string, PackAction[]>
}
/** A spreadsheet is not merged into the pack. The pack lists it with a download link. */
export interface PackLink { label: string; title: string; itemId: string; docId: string }
/** staleAt is the time of the last agenda change since the pack was built; the pack rebuilds itself 30 minutes after it. */
export interface Pack { version: number; generatedAt: string; pages: PackPage[]; stale?: boolean; staleAt?: string; snap?: PackSnapshot; links?: PackLink[]; supersededAt?: string }

export interface Meeting {
  id: string
  title: string
  committeeId?: string
  date: string
  start: string
  close: string
  locationId: string
  videoUrl: string
  remoteOnly: boolean
  adminId: string
  attendees: string[]
  apologies: string[]
  guests: string
  notes: string
  stage: Stage
  sections: Section[]
  closeItem: { nextMeetingId: string; includeActions: boolean; note: string }
  pack?: Pack
  /** Earlier versions of the board pack, newest first. Empty when superseded versions are deleted. */
  packHistory?: Pack[]
  /** key groups repeated edits to the same field, such as typing a title, into one entry. */
  agendaLog: { at: string; by: string; text: string; key?: string }[]
  confirmAtId?: string
  confirmedOn?: string
  confirmedInId?: string
  correction?: string
  viewedBy: string[]
  createdBy: string
  /** Automatic attendee reminders already sent, as "meeting date:days before", so each goes once. */
  remindersSent?: string[]
}

export interface Interest {
  id: string
  personId?: string
  personName?: string
  organisation: string
  nature: string
  notified: string
  closed?: string
}

export interface Folder { id: string; parentId: string | null; name: string; boardOnly: boolean }

/** A field placed on a document for one signer. x, y, w and h are percentages of the page; page counts from 1. */
export interface SignField { id: string; signer: string; type: 'signature' | 'date' | 'name'; x: number; y: number; page?: number; w?: number; h?: number; value?: string }
export interface SignRequest { status: 'pending' | 'complete'; fields: SignField[]; signers: string[]; signed: string[]; requestedBy: string; at: string; remindedAt?: string; completedAt?: string }

export interface FileDoc {
  id: string
  folderId: string | null
  name: string
  size: string
  pages: number
  by: string
  at: string
  versions: { at: string; by: string; label?: string }[]
  sign?: SignRequest
}

export interface Comment { id: string; by: string; at: string; text: string }

export interface Resolution {
  id: string
  kind: 'resolution' | 'report' | 'fund_decision'
  title: string
  organiser: string
  motion: string
  opens: string
  closes: string
  reminderHours: number
  voters: string[]
  docs: Doc[]
  status: 'draft' | 'discussion' | 'voting' | 'pending' | 'closed'
  outcome: Outcome
  auto?: boolean
  ballots: Ballot[]
  comments: Comment[]
  decisionDate?: string
  /** When voting actually closed, which can be before the scheduled close time. */
  closedAt?: string
  /** Why the outcome was reached, written when it is worked out automatically. */
  reason?: string
  /** The thresholds that applied when voting closed. */
  rule?: { participation: number; pass: number }
  // Fund module addition: items of a Fund decision resolution. For this kind, voters lists the directors who still have an item to act on.
  fundItems?: FundResolutionItem[]
}

export interface EmailLog {
  id: string
  meetingId?: string
  resolutionId?: string
  type: string
  at: string
  sender: string
  message: string
  recipients: { person: string; status: 'Delivered' | 'Opened' | 'Clicked' | 'Bounced' }[]
}

export interface AuditEntry { id: string; at: string; actor: string; area: string; text: string; person?: string }

/** meetingIds lists every meeting the topic was added to. meetingId is the older single link, still read for saved data. */
export interface Topic { id: string; month: number; title: string; notes: string; meetingId?: string; meetingIds?: string[] }
export interface Committee { id: string; name: string; purpose: string; members: string[]; chair?: string }

export interface Annotation { id: string; tool: 'pen' | 'highlight' | 'comment'; colour: string; path?: string; x?: number; y?: number; text?: string }

export interface Settings {
  orgName: string
  shortName: string
  country: string
  pdfLanguage: string
  quorumPct: number
  voteAuto: boolean
  votePassPct: number
  nonVotesSupport: boolean
  resParticipationPct: number
  resAuto: boolean
  resPassPct: number
  allowDownload: boolean
  watermark: boolean
  destroyNotes: boolean
  deleteOldVersions: boolean
  actionReminderDays: number
  meetingReminderDays: number
  sessionTimeoutMins: number
  requireMfa: boolean
}

export interface Signature { id: string; kind: 'draw' | 'type' | 'image'; data: string }
