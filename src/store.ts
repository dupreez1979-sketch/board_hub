import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { current, isDraft, produce } from 'immer'
import * as seed from './seed'
import type {
  AgendaItem, Annotation, AuditEntry, Ballot, Choice, Committee, EmailLog, FileDoc, Folder, Interest, Location, Meeting, Minute, Outcome,
  Pack, PackLink, PackPage, PackSnapshot, Person, Resolution, Section, Settings, Signature, Stage, Topic,
} from './types'
import { OUTCOME_LABEL, STAGES, STAGE_LABEL, daysUntil, docLabel, fmtDate, fmtDateTime, fmtTime, fullName, nowISO, pct, schedule, stripHtml, timeOf, todayISO, uid } from './lib'

export interface PackPos { page: number; version: number; key?: string }
export interface ReaderPrefs { mode: 'single' | 'double' | 'continuous'; zoom: number; fit?: boolean }

export interface State {
  signedIn: boolean
  userId: string
  people: Person[]
  locations: Location[]
  meetings: Meeting[]
  interests: Interest[]
  folders: Folder[]
  files: FileDoc[]
  resolutions: Resolution[]
  emails: EmailLog[]
  audit: AuditEntry[]
  topics: Topic[]
  committees: Committee[]
  settings: Settings
  /** Private notes, by meeting and person, then by page content (see pageKey), so notes stay with their paper when the pack is rebuilt. */
  annotations: Record<string, Record<string, Annotation[]>>
  /** Where each person stopped reading each board pack. Older saved positions are a bare page index. */
  packPos: Record<string, PackPos | number>
  /** Each person's board pack layout and zoom. */
  readerPrefs: Record<string, ReaderPrefs>
  signatures: Record<string, Signature[]>
  toast: { id: string; text: string } | null
  /** People confirmed so far in an access review that has not been recorded yet. */
  accessReview: string[]
}

const initial = (): State => structuredClone({
  signedIn: false, userId: 'p_ceo', people: seed.people, locations: seed.locations, meetings: seed.meetings, interests: seed.interests,
  folders: seed.folders, files: seed.files, resolutions: seed.resolutions, emails: seed.emails, audit: seed.audit, topics: seed.topics,
  committees: seed.committees, settings: seed.settings, annotations: {}, packPos: {}, readerPrefs: {}, signatures: {}, toast: null, accessReview: [],
})

// the toast is not saved: its timer is lost on reload, so a saved toast would stay on screen for good
export const useStore = create<State>()(persist(() => initial(), {
  name: 'board-hub-prototype-v1',
  partialize: ({ toast: _toast, ...rest }) => rest as State,
  merge: (saved, current) => ({ ...current, ...(saved as Partial<State>), toast: null }),
}))

/** Apply a change to the store. All writes go through here. */
export const mutate = (fn: (s: State) => void) => useStore.setState(produce(fn) as (s: State) => State)
export const get = () => useStore.getState()
// Fund module addition: other modules (src/fund/store.ts) register their own sample data reset here.
export const resetHooks: (() => void)[] = []
export const resetDemo = () => { useStore.setState({ ...initial(), signedIn: true }); ensurePacks(); resetHooks.forEach(f => f()) }
// sample meetings that are already published get their pack built on first load
// The sample packs were built at 9 am on the meeting day, so their frozen content leaves out what happened later.
// A pack saved before packs kept their content gets its content frozen now.
function ensurePacks() {
  mutate(s => s.meetings.forEach(m => {
    if (!m.pack && STAGES.indexOf(m.stage) >= 2) { const at = `${m.date}T09:00:00`; m.pack = buildPack(m, s, at); m.pack.generatedAt = at }
    else if (m.pack && !m.pack.snap) { const b = buildPack(m, s, m.pack.generatedAt); m.pack.snap = b.snap; m.pack.links = b.links }
  }))
}
queueMicrotask(ensurePacks)

export const toast = (text: string) => {
  const id = uid()
  mutate(s => { s.toast = { id, text } })
  setTimeout(() => mutate(s => { if (s.toast?.id === id) s.toast = null }), 3200)
}
export const log = (area: string, text: string, person?: string) =>
  mutate(s => { s.audit.unshift({ id: uid(), at: nowISO(), actor: s.userId, area, text, person }) })

// ---------- lookups ----------
export const useMe = () => useStore(s => s.people.find(p => p.id === s.userId)!)
export const usePerson = () => {
  const people = useStore(s => s.people)
  return (id?: string) => people.find(p => p.id === id)
}
export const personName = (id?: string) => (id === 'system' ? 'The Initiative Hub' : fullName(get().people.find(p => p.id === id)))
export const findMeeting = (s: State, id?: string) => s.meetings.find(m => m.id === id)
export const findItem = (m: Meeting, itemId: string) => m.sections.flatMap(x => x.items).find(i => i.id === itemId)

// ---------- permissions ----------
export type Cap = 'manage' | 'admin' | 'boardOnly' | 'anyAction' | 'ownInterests' | 'vote'
export const can = (p: Person | undefined, cap: Cap): boolean => {
  if (!p) return false
  switch (cap) {
    case 'manage': return ['chair', 'administrator', 'secretary', 'senior_executive'].includes(p.access)
    case 'admin': return ['chair', 'administrator', 'secretary'].includes(p.access)
    case 'boardOnly': return p.boardMember || p.access === 'chair' || p.access === 'secretary'
    case 'anyAction': return ['chair', 'administrator', 'secretary'].includes(p.access)
    case 'ownInterests': return p.access !== 'guest'
    case 'vote': return p.boardMember
  }
}
export const canSeeMeeting = (p: Person, m: Meeting) =>
  can(p, 'manage') || ((m.attendees.includes(p.id) || m.apologies.includes(p.id)) && (m.stage !== 'none' && m.stage !== 'draft_agenda'))
/** Minutes, and the decisions and actions recorded in them, are readable once minute taking starts. */
export const canSeeMinutes = (p: Person, m: Meeting) => canSeeMeeting(p, m) && (can(p, 'manage') || STAGES.indexOf(m.stage) >= 3)
/** A folder is hidden when it, or any folder above it, is board only and the person may not see board-only material. */
export const canSeeFolder = (folders: Folder[], p: Person, fid: string | null, seen = new Set<string>()): boolean => {
  const f = folders.find(x => x.id === fid)
  if (!f) return true
  if (seen.has(f.id)) return false // a broken folder loop is never shown
  seen.add(f.id)
  return (!f.boardOnly || can(p, 'boardOnly')) && canSeeFolder(folders, p, f.parentId, seen)
}
/** The folder and every folder inside it, at any depth. */
export const folderBranch = (folders: Folder[], id: string): Set<string> => {
  const out = new Set([id])
  for (let grew = true; grew;) { grew = false; folders.forEach(f => { if (f.parentId && out.has(f.parentId) && !out.has(f.id)) { out.add(f.id); grew = true } }) }
  return out
}
/** Signed documents are locked: they cannot be renamed, replaced or deleted. */
export const isLocked = (f: FileDoc) => f.sign?.status === 'complete'
export const canSeeFile = (folders: Folder[], p: Person, f: FileDoc) => canSeeFolder(folders, p, f.folderId)
/** Circular resolutions and reports are for the people they were sent to and for the people who run them. */
export const canSeeResolution = (p: Person, r: Resolution) => can(p, 'manage') || (r.status !== 'draft' && r.voters.includes(p.id))

// ---------- derived lists ----------
export interface ActionRow { meeting: Meeting; item: AgendaItem; minute: Minute; num: string }
export const allActions = (s: State): ActionRow[] =>
  s.meetings.flatMap(meeting => {
    const sch = schedule(meeting).map
    return meeting.sections.flatMap(sec => sec.items.flatMap(item => item.minutes.filter(m => m.kind === 'action').map(minute => ({ meeting, item, minute, num: sch[item.id].num }))))
  })
/** Actions a person may see: their own, and those in minutes they can read. */
export const visibleActions = (s: State, p: Person) => allActions(s).filter(a => a.minute.owners?.includes(p.id) || canSeeMinutes(p, a.meeting))
export const isOverdue = (m: Minute) => !!m.dueDate && m.dueDate < todayISO() && !['done', 'cancelled'].includes(m.status ?? '')

export interface DecisionRow { id: string; type: 'Meeting' | 'Circular resolution'; title: string; date: string; outcome: Outcome; meetingId?: string; itemId?: string; resolutionId?: string; body: string; source: string; mover?: string; seconder?: string }
export const allDecisions = (s: State): DecisionRow[] => [
  ...s.meetings.flatMap(m => m.sections.flatMap(sec => sec.items.flatMap(it => it.minutes.filter(x => x.kind === 'decision' && x.outcome === 'approved').map(x =>
    ({ id: x.id, type: 'Meeting' as const, title: x.title, date: x.decisionDate ?? m.date, outcome: x.outcome ?? '', meetingId: m.id, itemId: it.id, body: x.body, source: `${m.title}, ${schedule(m).map[it.id]?.num ?? ''} ${it.title}`, mover: x.mover, seconder: x.seconder }))))),
  ...s.resolutions.filter(r => r.kind === 'resolution' && r.status === 'closed' && r.outcome === 'approved').map(r =>
    ({ id: r.id, type: 'Circular resolution' as const, title: r.title, date: r.decisionDate ?? r.closes.slice(0, 10), outcome: r.outcome, resolutionId: r.id, body: r.motion, source: 'Circular resolution' })),
  // Fund module addition: each approved item of a Fund decision resolution is its own decision, hidden from a director who stepped out of it.
  ...s.resolutions.filter(r => r.kind === 'fund_decision').flatMap(r => (r.fundItems ?? [])
    .filter(i => i.outcome === 'approved' && !i.declarations.some(d => d.personId === s.userId && (d.resolution ?? d.choice) !== 'no_conflict'))
    .map(i => ({ id: i.id, type: 'Circular resolution' as const, title: `Fund decision: ${i.projectTitle}`, date: (i.closedAt ?? r.closes).slice(0, 10), outcome: 'approved' as const, resolutionId: r.id, body: `<p>${i.motion}</p>`, source: 'Circular resolution' }))),
].sort((a, b) => b.date.localeCompare(a.date))
/** Decisions a person may see: from minutes they can read and resolutions sent to them. */
export const visibleDecisions = (s: State, p: Person) => allDecisions(s).filter(d => {
  if (d.resolutionId) { const r = s.resolutions.find(x => x.id === d.resolutionId); return !!r && canSeeResolution(p, r) }
  const m = findMeeting(s, d.meetingId)
  return !!m && canSeeMinutes(p, m)
})

/**
 * Earlier meetings of the same board or committee whose minutes are in review and can be put up for confirmation here.
 * Minutes already scheduled for confirmation at another meeting are left out.
 */
export const confirmable = (s: State, m: Meeting) => s.meetings.filter(x => x.id !== m.id && x.stage === 'review' && x.date <= m.date &&
  (x.committeeId ?? '') === (m.committeeId ?? '') && (!x.confirmAtId || x.confirmAtId === m.id || !findMeeting(s, x.confirmAtId)))
/** Minutes listed on this agenda for confirmation that have not been dealt with yet. */
export const pendingConfirmations = (m: Meeting) =>
  m.sections.flatMap(x => x.items).filter(i => i.type === 'confirm_minutes').flatMap(i => (i.confirmIds ?? []).filter(c => !i.confirmResults?.[c]))
const confirmItem = (m: Meeting) => m.sections.flatMap(x => x.items).find(i => i.type === 'confirm_minutes')
/** Tick, on a newly built agenda, the minutes that were already scheduled for confirmation at this meeting. */
function attachScheduled(s: State, t: Meeting) {
  const it = confirmItem(t)
  if (!it) return
  const ids = s.meetings.filter(x => x.confirmAtId === t.id && x.stage === 'review').map(x => x.id)
  it.confirmIds = [...new Set([...(it.confirmIds ?? []), ...ids])]
}
/**
 * Schedule a meeting's minutes for confirmation at another meeting, or clear the schedule (atId empty).
 * The minutes come off every other agenda, so they are never listed at two meetings at once.
 */
export function scheduleConfirmation(minutesId: string, atId?: string) {
  mutate(s => {
    const mm = findMeeting(s, minutesId)
    if (!mm) return
    s.meetings.forEach(x => x.sections.forEach(sec => sec.items.forEach(it => {
      if (it.type === 'confirm_minutes' && it.confirmIds?.includes(minutesId) && !it.confirmResults?.[minutesId]) {
        it.confirmIds = it.confirmIds.filter(c => c !== minutesId); touchAgenda(x)
      }
    })))
    const target = findMeeting(s, atId)
    mm.confirmAtId = target ? target.id : undefined
    const item = target && confirmItem(target)
    if (target && item) { item.confirmIds = [...(item.confirmIds ?? []), minutesId]; touchAgenda(target) }
  })
}

// ---------- meetings ----------
export function addMeeting(o: Pick<Meeting, 'title' | 'date' | 'start' | 'close' | 'locationId' | 'committeeId'>) {
  const id = uid()
  mutate(s => {
    const committee = s.committees.find(c => c.id === o.committeeId)
    s.meetings.push({
      ...o, id, videoUrl: '', remoteOnly: false, adminId: s.userId, guests: '', notes: '', stage: 'none', sections: [],
      attendees: committee ? [...committee.members] : s.people.filter(p => !p.removed).map(p => p.id), apologies: [],
      closeItem: { nextMeetingId: '', includeActions: true, note: '' }, agendaLog: [], viewedBy: [], createdBy: s.userId,
    })
  })
  log('Meetings', `Created meeting ${o.title}`)
  return id
}

// the source item is an Immer draft inside mutate(), which structuredClone cannot copy, so take a plain snapshot first
const freshItem = (it: AgendaItem): AgendaItem => ({
  ...structuredClone(isDraft(it) ? current(it) : it), id: uid(), docs: [], minutes: [], confirmIds: it.type === 'confirm_minutes' ? [] : undefined, confirmResults: undefined,
  vote: it.vote ? { ...it.vote, status: 'not_started', ballots: [] } : undefined,
})

export function cloneAgenda(targetId: string, sourceId: string, cloneAttendees: boolean) {
  mutate(s => {
    const t = findMeeting(s, targetId)!, src = findMeeting(s, sourceId)!
    t.sections = src.sections.map(sec => ({ id: uid(), title: sec.title, items: sec.items.map(freshItem) }))
    t.closeItem = { ...src.closeItem, nextMeetingId: '' }
    if (cloneAttendees) { t.attendees = [...src.attendees, ...src.apologies]; t.apologies = [] }
    t.stage = 'draft_agenda'
    attachScheduled(s, t)
    t.agendaLog.unshift({ at: nowISO(), by: s.userId, text: `Agenda cloned from ${src.title}` })
  })
  log('Meetings', `Cloned agenda into ${findMeeting(get(), targetId)!.title}`)
}

export function applyTemplate(targetId: string, key: string) {
  mutate(s => {
    const t = findMeeting(s, targetId)!
    t.sections = seed.TEMPLATES[key].build()
    t.stage = 'draft_agenda'
    attachScheduled(s, t)
    t.agendaLog.unshift({ at: nowISO(), by: s.userId, text: `Agenda started from the "${seed.TEMPLATES[key].name}" template` })
  })
  log('Meetings', `Started the agenda for ${findMeeting(get(), targetId)!.title} from the "${seed.TEMPLATES[key].name}" template`)
}

export function blankAgenda(targetId: string) {
  mutate(s => {
    const t = findMeeting(s, targetId)!
    t.sections = [seed.section('Opening', [seed.item('Welcome', { duration: 5 })])]
    t.stage = 'draft_agenda'
    t.agendaLog.unshift({ at: nowISO(), by: s.userId, text: 'Agenda started from blank' })
  })
  log('Meetings', `Started a blank agenda for ${findMeeting(get(), targetId)!.title}`)
}

/**
 * Why a meeting cannot be deleted, or an empty string when it can. Confirmed minutes are a permanent record,
 * and a meeting that confirmed other minutes holds the decision that locks them.
 */
export function deleteBlock(s: State, m: Meeting) {
  if (m.stage === 'confirmed') return 'Confirmed meetings are locked and cannot be deleted'
  const confirmed = s.meetings.filter(x => x.confirmedInId === m.id)
  if (confirmed.length) return `This meeting confirmed the minutes of ${confirmed.map(x => x.title).join(', ')}`
  return ''
}
/** Delete a meeting and clear every reference to it from other meetings and the annual work plan. */
export function deleteMeeting(id: string) {
  const m = findMeeting(get(), id)
  if (!m || deleteBlock(get(), m)) return
  mutate(s => {
    s.meetings = s.meetings.filter(x => x.id !== id)
    s.meetings.forEach(x => {
      if (x.confirmAtId === id) x.confirmAtId = undefined
      if (x.closeItem.nextMeetingId === id) x.closeItem.nextMeetingId = ''
      x.sections.forEach(sec => sec.items.forEach(it => {
        if (it.type === 'confirm_minutes' && it.confirmIds?.includes(id)) { it.confirmIds = it.confirmIds.filter(c => c !== id); touchAgenda(x) }
      }))
      if (x.pack?.pages.some(p => p.refId === id)) x.pack.stale = true
    })
    s.topics.forEach(t => { if (t.meetingId === id) t.meetingId = undefined; if (t.meetingIds) t.meetingIds = t.meetingIds.filter(x => x !== id) })
  })
  log('Meetings', `Deleted meeting ${m.title}`)
}

/** Spreadsheets are linked from the agenda, not merged into the board pack. */
export const isSpreadsheet = (name: string) => /\.(xlsx?|csv)$/i.test(name)

export interface Paper { label: string; title: string; doc?: AgendaItem['docs'][number]; generated?: 'minutes' | 'interests' | 'actions'; refId?: string; linked?: boolean }
/**
 * The papers of one agenda item, lettered the same way everywhere (editor, agenda, meeting page and board pack):
 * generated papers first, then uploaded papers in order, then spreadsheets, which are linked rather than merged.
 */
export function itemPapers(it: AgendaItem, num: string, meetings: Pick<Meeting, 'id' | 'title'>[] = get().meetings): Paper[] {
  const out: Omit<Paper, 'label'>[] = []
  if (it.type === 'confirm_minutes') (it.confirmIds ?? []).forEach(id => {
    const src = meetings.find(x => x.id === id)
    if (src) out.push({ title: `Minutes: ${src.title}`, generated: 'minutes', refId: id }) // a deleted meeting has no paper
  })
  if (it.type === 'interests') out.push({ title: 'Register of interests', generated: 'interests' })
  if (it.type === 'action_list') out.push({ title: 'Action list', generated: 'actions' })
  it.docs.filter(d => !isSpreadsheet(d.name)).forEach(doc => out.push({ title: doc.name, doc }))
  it.docs.filter(d => isSpreadsheet(d.name)).forEach(doc => out.push({ title: doc.name, doc, linked: true }))
  return out.map((p, i) => ({ ...p, label: docLabel(num, i) }))
}
/** Paper labels for every uploaded or linked document in a meeting, by document id. */
export const docLabels = (m: Meeting, meetings?: Meeting[]) => {
  const sch = schedule(m).map, out: Record<string, string> = {}
  m.sections.forEach(sec => sec.items.forEach(it => itemPapers(it, sch[it.id].num, meetings).forEach(p => { if (p.doc) out[p.doc.id] = p.label })))
  return out
}

/** A plain copy of store data, safe to keep in a pack while the store goes on changing. */
// JSON round trip: the store is JSON already (it is saved to local storage), and this reads through immer drafts at any depth
const frozen = <T,>(x: T): T => JSON.parse(JSON.stringify(x))
type MeetingContent = PackSnapshot['meeting']
const content = (m: Meeting): MeetingContent => { const { pack: _p, packHistory: _h, agendaLog: _l, ...rest } = frozen(m); return rest }

/**
 * Build a board pack and freeze its content. asOf, used for the sample packs, leaves out what happened after that time:
 * minutes confirmed later read as minutes in review, actions raised at later meetings are left out, and actions completed later read as open.
 */
export function buildPack(m: Meeting, s: State = get(), asOf?: string): Pack {
  const sch = schedule(m).map
  const pages: PackPage[] = [{ kind: 'cover', title: 'Cover page' }, { kind: 'index', title: 'Index' }, { kind: 'agenda', title: 'Agenda' }]
  const links: PackLink[] = []
  const snap: PackSnapshot = { meeting: content(m), refs: {}, interests: [], actions: {} }
  const day = asOf?.slice(0, 10)
  m.sections.forEach(sec => sec.items.forEach(it => itemPapers(it, sch[it.id].num, s.meetings).forEach(p => {
    if (p.linked) { if (p.doc) links.push({ label: p.label, title: p.doc.name, itemId: it.id, docId: p.doc.id }); return }
    if (p.generated) {
      pages.push({ kind: 'doc', title: p.title, label: p.label, itemId: it.id, generated: p.generated, refId: p.refId })
      if (p.generated === 'minutes' && p.refId) {
        const src = s.meetings.find(x => x.id === p.refId)
        if (src) {
          const c = content(src)
          if (day && c.stage === 'confirmed' && (c.confirmedOn ?? '') >= day) { c.stage = 'review'; c.confirmedOn = undefined; c.correction = undefined }
          snap.refs[p.refId] = c
        }
      }
      if (p.generated === 'interests') snap.interests = frozen(s.interests.filter(i => !i.closed && (!day || (i.notified ?? '') <= day)))
      if (p.generated === 'actions') snap.actions[it.id] = actionsForItem(s, it.actionFilter)
        .filter(a => !day || a.meeting.date < day)
        .map(a => {
          const later = !!day && a.minute.status === 'done' && (a.minute.completedAt ?? '') >= day
          return { id: a.minute.id, title: a.minute.title, body: a.minute.body, from: `${a.num} ${a.item.title}, ${a.meeting.title}`, owners: [...(a.minute.owners ?? [])],
            dueDate: a.minute.dueDate, completedAt: later ? undefined : a.minute.completedAt, status: later ? 'in_progress' : a.minute.status }
        })
    }
    else if (p.doc) for (let n = 1; n <= p.doc.pages; n++) pages.push({ kind: 'doc', title: p.doc.name, label: p.label, itemId: it.id, docId: p.doc.id, docPage: n })
  })))
  return { version: (m.pack?.version ?? 0) + 1, generatedAt: nowISO(), pages, snap, links }
}

/** A key for what a pack page shows, the same in every version of the pack. Notes and reading positions use it. */
export const pageKey = (p?: PackPage) => !p ? '' : p.kind !== 'doc' ? p.kind : p.docId ? `doc:${p.docId}:${p.docPage}` : `gen:${p.generated}:${p.refId ?? ''}:${p.itemId}`

/**
 * Download, or print, a document. Both are blocked when downloads are turned off in Settings, and both are written to the audit log.
 * Returns false when blocked.
 */
export function download(what: string, opts: { print?: boolean; notes?: boolean; spreadsheet?: boolean } = {}): boolean {
  const s = get()
  // spreadsheets are shared for people to work with, so they can always be downloaded
  if (!s.settings.allowDownload && !opts.spreadsheet) { toast(`${opts.print ? 'Printing is' : 'Downloads are'} turned off in Settings`); return false }
  const me = s.people.find(p => p.id === s.userId)
  log('Documents', `${opts.print ? 'Printed' : 'Downloaded'} ${what}${opts.notes ? ' with private notes' : ''}`)
  if (!opts.print) toast(`${what.charAt(0).toUpperCase()}${what.slice(1)} downloaded${opts.notes ? ' with your notes' : ''}${s.settings.watermark && me ? `, watermarked for ${fullName(me)}` : ''}`)
  return true
}

/** Publish the agenda and build the board pack. With rebuild set, only the pack is rebuilt and the log says so. */
export function publishAgenda(id: string, how: 'publish' | 'rebuild' | 'auto' = 'publish') {
  mutate(s => {
    const m = findMeeting(s, id)!
    // the previous version stays readable unless Settings says to delete superseded versions
    const prev = m.pack
    m.pack = buildPack(m, s)
    if (s.settings.deleteOldVersions) m.packHistory = []
    else if (prev) m.packHistory = [{ ...prev, stale: false, supersededAt: m.pack.generatedAt }, ...(m.packHistory ?? [])]
    if (m.stage === 'draft_agenda') m.stage = 'published'
    m.agendaLog.unshift({ at: nowISO(), by: how === 'auto' ? 'system' : s.userId, text: how === 'publish' ? `Agenda published. Board pack version ${m.pack.version} built.`
      : how === 'rebuild' ? `Board pack rebuilt as version ${m.pack.version}.` : `Board pack rebuilt automatically as version ${m.pack.version}.` })
  })
  const t = findMeeting(get(), id)!.title
  log('Meetings', how === 'publish' ? `Published agenda for ${t}` : `Rebuilt the board pack for ${t}${how === 'auto' ? ' automatically' : ''}`)
}

/** Minutes before a stale board pack rebuilds itself. */
export const AUTO_REBUILD_MINS = 30
/** Rebuild every published board pack whose agenda last changed more than 30 minutes ago. */
export function rebuildStalePacks() {
  const due = get().meetings.filter(m => m.stage === 'published' && m.pack?.stale && m.pack.staleAt && Date.now() - Date.parse(m.pack.staleAt) >= AUTO_REBUILD_MINS * 60000)
  due.forEach(m => publishAgenda(m.id, 'auto'))
}

/** Mark the pack as out of date after an agenda edit. */
export const touchAgenda = (m: Meeting) => { if (m.pack && m.stage !== 'draft_agenda') { m.pack.stale = true; m.pack.staleAt = nowISO() } }

export function setStage(id: string, stage: Stage) {
  mutate(s => { findMeeting(s, id)!.stage = stage })
  log('Meetings', `Moved ${findMeeting(get(), id)!.title} to ${STAGE_LABEL[stage]}`)
}
export const stepStage = (m: Meeting, dir: 1 | -1) => STAGES[STAGES.indexOf(m.stage) + dir]

/** Folder for confirmed minutes sent for signature: the board only folder when it exists, otherwise the top level. */
const minutesFolder = (s: State) => s.folders.find(f => f.id === 'f2')?.id ?? null

/** Confirm, or postpone, earlier minutes at a meeting. Returns false when the minutes can no longer be confirmed. */
export function confirmMinutes(inMeetingId: string, itemId: string, targetId: string, result: 'confirmed' | 'confirmed_changes' | 'postponed', noteText: string, signers: string[]): boolean {
  let ok = false
  mutate(s => {
    const inM = findMeeting(s, inMeetingId), it = inM && findItem(inM, itemId), target = findMeeting(s, targetId)
    // minutes are confirmed once only, at one meeting
    if (!inM || !it || !target || target.stage !== 'review' || it.confirmResults?.[targetId]) return
    ok = true
    if (result === 'postponed') {
      it.confirmIds = (it.confirmIds ?? []).filter(x => x !== targetId)
      if (target.confirmAtId === inM.id) target.confirmAtId = undefined
      return
    }
    let fileId: string | undefined
    if (signers.length) {
      // the confirmed minutes go to Documents with a signing request, so they reach each signer's To sign list
      fileId = uid()
      const at = nowISO(), pages = 3
      s.files.push({
        id: fileId, folderId: minutesFolder(s), name: `Confirmed minutes, ${target.title}.pdf`, pages, size: `${(pages * 0.18 + 0.1).toFixed(1)} MB`, by: s.userId, at,
        versions: [{ at, by: s.userId }],
        sign: { status: 'pending', signers, signed: [], requestedBy: s.userId, at, fields: signers.flatMap((p, i) => [
          { id: uid(), signer: p, type: 'signature' as const, x: 12 + i * 44, y: 62, page: pages }, { id: uid(), signer: p, type: 'date' as const, x: 12 + i * 44, y: 74, page: pages },
        ]) },
      })
    }
    it.confirmResults = { ...(it.confirmResults ?? {}), [targetId]: { result, note: noteText, signers, fileId } }
    target.stage = 'confirmed'
    target.confirmedOn = inM.date
    target.confirmedInId = inM.id
    if (result === 'confirmed_changes') target.correction = noteText
    it.minutes.push({
      id: uid(), kind: 'decision', title: `Minutes of the ${target.title}`, decisionDate: inM.date, outcome: 'approved', auto: true,
      body: result === 'confirmed' ? '<p>The minutes were confirmed as presented.</p>' : `<p>The minutes were confirmed with the following changes:</p><p>${noteText}</p>`,
    })
    if (s.settings.destroyNotes) Object.keys(s.annotations).filter(k => k.startsWith(targetId + ':')).forEach(k => delete s.annotations[k])
  })
  if (!ok) return false
  const title = findMeeting(get(), targetId)!.title, at = findMeeting(get(), inMeetingId)!.title
  if (result === 'postponed') log('Meetings', `Postponed confirmation of the minutes of ${title} at ${at}`)
  else {
    log('Meetings', `Confirmed minutes of ${title} at ${at}`)
    if (signers.length) {
      log('Documents', `Requested signatures on the confirmed minutes of ${title} from ${signers.map(personName).join(', ')}`)
      sendEmail('Signature request', signers, `You have been asked to sign the confirmed minutes of ${title}. Sign in to the Initiative Hub and open To sign.`, { meetingId: inMeetingId })
    }
  }
  return true
}

// ---------- voting ----------
export function tally(ballots: Ballot[], voters: string[]) {
  const n = (c: Choice) => ballots.filter(b => b.choice === c).length
  return { support: n('support'), oppose: n('oppose'), abstain: n('abstain'), pending: voters.filter(v => !ballots.some(b => b.person === v)).length }
}
export function voteOutcome(ballots: Ballot[], voters: string[], passPct: number, nonVotesSupport: boolean): Outcome {
  const t = tally(ballots, voters)
  const support = t.support + (nonVotesSupport ? t.pending : 0)
  const counted = support + t.oppose // abstentions are not counted
  return counted > 0 && pct(support, counted) > passPct ? 'approved' : 'not_approved'
}
const names = (ids: string[]) => ids.map(personName).join(', ') || 'None'

export function closeVote(meetingId: string, itemId: string) {
  mutate(s => {
    const m = findMeeting(s, meetingId)!, it = findItem(m, itemId)!, v = it.vote!
    v.status = 'closed'
    const t = tally(v.ballots, v.voters)
    const outcome = s.settings.voteAuto ? voteOutcome(v.ballots, v.voters, s.settings.votePassPct, s.settings.nonVotesSupport) : ''
    const by = (c: Choice) => v.ballots.filter(b => b.choice === c).map(b => b.person)
    const detail = v.anonymous
      ? `<p>Supported: ${t.support}. Opposed: ${t.oppose}. Abstained: ${t.abstain}.</p>`
      : `<p>Supported (${t.support}): ${names(by('support'))}</p><p>Opposed (${t.oppose}): ${names(by('oppose'))}</p><p>Abstained (${t.abstain}): ${names(by('abstain'))}</p>`
    it.minutes = it.minutes.filter(x => !(x.kind === 'decision' && x.auto))
    // a vote item left with the default title is named after its motion, so the minutes never read "Vote: Vote"
    const name = it.title.trim() && !/^vote$/i.test(it.title.trim()) ? it.title.trim() : stripHtml(v.motion).slice(0, 80) || 'Untitled motion'
    it.minutes.push({ id: uid(), kind: 'decision', auto: true, title: `Vote: ${name}`, body: `${v.motion}${detail}`, decisionDate: m.date, outcome, mover: v.sponsor })
  })
  log('Voting', `Closed the vote on ${findItem(findMeeting(get(), meetingId)!, itemId)!.title}`)
}

/**
 * Close voting on a resolution (inside a mutate). The thresholds that applied and, when the outcome is
 * worked out automatically, the reason for it are kept with the resolution.
 */
export function evaluateResolution(r: Resolution, st: Settings) {
  const t = tally(r.ballots, r.voters)
  const participated = r.voters.length - t.pending
  const part = pct(participated, r.voters.length)
  const valid = part >= st.resParticipationPct
  r.closedAt = nowISO()
  r.rule = { participation: st.resParticipationPct, pass: st.resPassPct }
  if (st.resAuto) {
    r.status = 'closed'
    r.auto = true
    r.outcome = valid ? voteOutcome(r.ballots, r.voters, st.resPassPct, false) : 'not_approved'
    r.decisionDate = todayISO()
    const counted = t.support + t.oppose
    r.reason = !valid
      ? `${participated} of ${r.voters.length} voters took part (${part}%), below the ${st.resParticipationPct}% needed for a valid result.`
      : !counted
        ? 'Nobody voted for or against, so the motion did not have the support it needed.'
        : `${t.support} supported and ${t.oppose} opposed, so support was ${pct(t.support, counted)}% of the votes for or against (abstentions are not counted). It needed to be above ${st.resPassPct}%.`
  } else { r.status = 'pending'; r.reason = undefined }
}

const OUTCOME_TEXT: Record<Outcome, string> = { '': 'no outcome', approved: 'approved', not_approved: 'not approved' }
/** Tell the voters the outcome of a resolution (simulated email). */
function outcomeEmail(r: Resolution, sender?: string) {
  sendEmail('Resolution outcome', r.voters, `The circular resolution "${r.title}" was ${OUTCOME_TEXT[r.outcome]}.${r.reason ? ` ${r.reason}` : ''} Sign in to the Initiative Hub to see the details.`, { resolutionId: r.id, sender })
}

/** Close voting now. why says what closed it, for the audit log. */
export function closeResolution(id: string, why: 'manual' | 'time' | 'all_voted') {
  let closed = false
  mutate(s => {
    const r = s.resolutions.find(x => x.id === id)
    if (!r || r.status !== 'voting') return
    evaluateResolution(r, s.settings)
    closed = true
  })
  if (!closed) return
  const r = get().resolutions.find(x => x.id === id)!
  const how = why === 'manual' ? 'Closed voting' : why === 'time' ? 'Voting closed automatically at the close time' : 'Voting closed automatically once every voter had voted'
  log('Between meetings', `${how} on circular resolution: ${r.title}. ${r.status === 'closed' ? `Outcome worked out automatically: ${OUTCOME_LABEL[r.outcome]}.` : 'The outcome is waiting for an administrator.'}`)
  if (r.status === 'closed') outcomeEmail(r, why === 'manual' ? undefined : 'system')
}

/** An administrator records the outcome of a resolution whose outcome is pending. */
export function setResolutionOutcome(id: string, o: Outcome) {
  mutate(s => { const x = s.resolutions.find(y => y.id === id)!; x.outcome = o; x.status = 'closed'; x.auto = false; x.reason = undefined; x.decisionDate = todayISO() })
  const r = get().resolutions.find(x => x.id === id)!
  log('Between meetings', `Set the outcome of circular resolution ${r.title} to ${OUTCOME_LABEL[o]}`)
  outcomeEmail(r)
}

/** Open voting on a resolution in discussion: now (by a host) or at its scheduled opening time. */
export function openResolutionVoting(id: string, scheduled = false) {
  let opened = false
  mutate(s => {
    const r = s.resolutions.find(x => x.id === id)
    if (!r || r.status !== 'discussion') return
    r.status = 'voting'
    if (!scheduled) r.opens = nowISO()
    opened = true
  })
  if (!opened) return
  const r = get().resolutions.find(x => x.id === id)!
  log('Between meetings', `${scheduled ? 'Voting opened at the scheduled time' : 'Opened voting early'} on circular resolution: ${r.title}`)
  sendEmail('Voting open notice', r.voters, `Voting is now open on ${r.title}. Voting closes ${fmtDateTime(r.closes)}.`, { resolutionId: r.id, sender: scheduled ? 'system' : undefined })
}

/** Move the close time of a resolution in voting. The caller checks that the new time is in the future. */
export function changeResolutionClose(id: string, closes: string) {
  const before = get().resolutions.find(x => x.id === id)!
  if (before.closes === closes) return
  mutate(s => { s.resolutions.find(x => x.id === id)!.closes = closes })
  log('Between meetings', `Changed the close time of circular resolution ${before.title} from ${fmtDateTime(before.closes) || 'not set'} to ${fmtDateTime(closes)}`)
  sendEmail('Voting close time changed', before.voters, `Voting on ${before.title} now closes ${fmtDateTime(closes)}.`, { resolutionId: id })
}

/** Reopen a closed resolution for the voters who have not voted. The earlier outcome is withdrawn. */
export function reopenResolution(id: string, closes: string) {
  const before = get().resolutions.find(x => x.id === id)!
  const pending = before.voters.filter(v => !before.ballots.some(b => b.person === v))
  mutate(s => {
    const r = s.resolutions.find(x => x.id === id)!
    r.status = 'voting'; r.outcome = ''; r.closes = closes
    r.auto = undefined; r.decisionDate = undefined; r.closedAt = undefined; r.reason = undefined; r.rule = undefined
  })
  log('Between meetings', `Reopened voting on circular resolution ${before.title} for ${pending.map(personName).join(', ')} until ${fmtDateTime(closes)}. The earlier outcome (${OUTCOME_LABEL[before.outcome]}) was withdrawn.`)
  sendEmail('Voting reopened notice', pending, `Voting on ${before.title} has reopened for you. Voting closes ${fmtDateTime(closes)}.`, { resolutionId: id })
}

/** Move resolutions on when their scheduled times pass: discussion to voting at the opening time, voting to closed at the close time. */
export function syncResolutions() {
  const now = Date.now()
  get().resolutions.forEach(r => {
    if (r.kind !== 'resolution') return
    if (r.status === 'discussion' && timeOf(r.opens) <= now) openResolutionVoting(r.id, true)
    const cur = get().resolutions.find(x => x.id === r.id)!
    if (cur.status === 'voting' && timeOf(cur.closes) <= now) closeResolution(r.id, 'time')
  })
}

export function castResolutionBallot(id: string, person: string, choice: Choice, comment: string, enteredBy?: string) {
  syncResolutions()
  let cast = false
  mutate(s => {
    const r = s.resolutions.find(x => x.id === id)
    if (!r || r.status !== 'voting' || !r.voters.includes(person) || r.ballots.some(b => b.person === person)) return
    cast = true
    r.ballots.push({ person, choice, comment, enteredBy, at: nowISO() })
  })
  if (!cast) { toast('Voting on this resolution is not open'); return }
  const r = get().resolutions.find(x => x.id === id)!
  log('Voting', `${enteredBy ? `Entered a vote for ${personName(person)}` : 'Voted'} on circular resolution: ${r.title}`)
  if (enteredBy) voteConfirmation(person, enteredBy, r.title, choice, { resolutionId: id })
  if (r.voters.every(v => r.ballots.some(b => b.person === v))) closeResolution(id, 'all_voted')
}

/** Approved circular resolutions carried into the minutes of a board meeting: those decided since the board meeting before it. */
export const resolutionsCarriedInto = (s: Pick<State, 'meetings' | 'resolutions'>, m: Pick<Meeting, 'id' | 'date' | 'committeeId'>) => {
  if (m.committeeId) return []
  const prev = s.meetings.filter(x => !x.committeeId && x.id !== m.id && x.date < m.date).map(x => x.date).sort().pop() ?? ''
  return s.resolutions.filter(r => r.kind === 'resolution' && r.status === 'closed' && r.outcome === 'approved' && !!r.decisionDate && r.decisionDate > prev && r.decisionDate <= m.date)
}

const CHOICE_TEXT: Record<Choice, string> = { support: 'Support', oppose: 'Oppose', abstain: 'Abstain' }
/** A vote entered for someone else is confirmed to them by email (simulated). */
function voteConfirmation(person: string, enteredBy: string, title: string, choice: Choice, ctx: { meetingId?: string; resolutionId?: string }) {
  sendEmail('Vote confirmation', [person], `${personName(enteredBy)} entered your vote on "${title}" in the Initiative Hub. Your vote: ${CHOICE_TEXT[choice]}. If this is not how you voted, contact the Company Secretary.`, ctx)
}

export function castMeetingBallot(meetingId: string, itemId: string, person: string, choice: Choice, comment: string, enteredBy?: string) {
  let cast = false
  mutate(s => {
    const v = findItem(findMeeting(s, meetingId)!, itemId)?.vote
    if (!v || v.status !== 'open' || !v.voters.includes(person) || v.ballots.some(b => b.person === person)) return
    v.ballots.push({ person, choice, comment, at: nowISO(), enteredBy })
    cast = true
  })
  if (!cast) return
  const title = findItem(findMeeting(get(), meetingId)!, itemId)!.title
  log('Voting', enteredBy ? `Entered a vote for ${personName(person)} on ${title}` : `Voted on ${title}`)
  if (enteredBy) voteConfirmation(person, enteredBy, title, choice, { meetingId })
}

/** Votes in this meeting that are open now. */
export const openVotesIn = (m: Meeting) => m.sections.flatMap(x => x.items).filter(it => it.vote?.status === 'open')

/** Meeting votes that are open now and still waiting for this person's vote. */
export const openMeetingVotes = (s: State, p: Person) =>
  s.meetings.filter(m => canSeeMeeting(p, m)).flatMap(meeting => meeting.sections.flatMap(sec => sec.items
    .filter(it => it.vote?.status === 'open' && it.vote.voters.includes(p.id) && !it.vote.ballots.some(b => b.person === p.id))
    .map(item => ({ meeting, item }))))

// ---------- people ----------
const openResolution = (r: Resolution) => r.status === 'discussion' || r.status === 'voting'
/** Open circular resolutions and meeting votes where this person is a voter. */
export const openVotesFor = (s: State, id: string) => ({
  resolutions: s.resolutions.filter(r => r.kind === 'resolution' && openResolution(r) && r.voters.includes(id)),
  items: s.meetings.flatMap(m => m.sections.flatMap(sec => sec.items.filter(it => it.vote && it.vote.status !== 'closed' && it.vote.voters.includes(id)))),
})
/**
 * Take a person off every open vote. A vote they have already cast is kept unless withdraw is set
 * (used when board membership, and with it the right to vote, is taken away).
 */
function dropFromOpenVotes(s: State, id: string, withdraw: boolean) {
  s.resolutions.filter(r => r.kind === 'resolution' && openResolution(r) && r.voters.includes(id)).forEach(r => {
    const voted = r.ballots.some(b => b.person === id)
    if (voted && !withdraw) return
    r.voters = r.voters.filter(v => v !== id)
    r.ballots = r.ballots.filter(b => b.person !== id)
    if (r.status === 'voting' && r.voters.length && r.voters.every(v => r.ballots.some(b => b.person === v))) evaluateResolution(r, s.settings)
  })
  s.meetings.forEach(m => m.sections.forEach(sec => sec.items.forEach(it => {
    const v = it.vote
    if (!v || v.status === 'closed' || !v.voters.includes(id)) return
    if (v.ballots.some(b => b.person === id) && !withdraw) return
    v.voters = v.voters.filter(x => x !== id)
    v.ballots = v.ballots.filter(b => b.person !== id)
  })))
}

/** End a person's access. Interests are closed and kept; they come off upcoming meetings, open votes and committees. */
export function removePerson(id: string) {
  const name = personName(id)
  mutate(s => {
    const p = s.people.find(x => x.id === id)!
    p.removed = true
    s.interests.forEach(i => { if (i.personId === id && !i.closed) i.closed = todayISO() })
    s.meetings.filter(m => m.date >= todayISO() && STAGES.indexOf(m.stage) < 3).forEach(m => {
      m.attendees = m.attendees.filter(x => x !== id)
      m.apologies = m.apologies.filter(x => x !== id)
    })
    dropFromOpenVotes(s, id, false)
    s.committees.forEach(c => { c.members = c.members.filter(x => x !== id); if (c.chair === id) c.chair = undefined })
  })
  log('People', `Removed access for ${name}. Their interests were closed, and they were taken off upcoming meetings, open votes they had not cast and committees.`, id)
}

/** Take away voting rights on open votes, including any vote already cast. Used when board membership ends. */
export function withdrawVotingRights(id: string) {
  mutate(s => dropFromOpenVotes(s, id, true))
}

// ---------- email (simulated) ----------
/** ctx.sender 'system' marks an email the Initiative Hub sent by itself. */
export function sendEmail(type: string, recipients: string[], message: string, opts: { meetingId?: string; resolutionId?: string; sender?: string; quiet?: boolean } = {}) {
  const { quiet, ...ctx } = opts
  if (!ctx.sender) delete ctx.sender
  mutate(s => { s.emails.unshift({ id: uid(), type, at: nowISO(), sender: s.userId, message, recipients: recipients.map(person => ({ person, status: 'Delivered' })), ...ctx }) })
  if (!quiet) toast(`${type} sent to ${recipients.length} ${recipients.length === 1 ? 'person' : 'people'}`)
}

export const newDoc = (name: string, source: 'upload' | 'governance' = 'upload', pages = 2 + Math.floor(Math.random() * 5)) =>
  ({ id: uid(), name, pages, size: `${(pages * 0.2 + 0.1).toFixed(1)} MB`, source, by: get().userId, at: nowISO() })

export type { Section }

/** Actions shown by an "action list" agenda item, by its three filters. */
export const actionsForItem = (s: State, f?: { overdue: boolean; completedSince: string; dueBefore: string }) =>
  allActions(s).filter(a => {
    const m = a.minute
    if (!f || m.status === 'cancelled') return false
    const open = m.status !== 'done'
    return (f.overdue && isOverdue(m)) || (!!f.completedSince && !open && (m.completedAt ?? '') >= f.completedSince) ||
      (!!f.dueBefore && open && !!m.dueDate && m.dueDate >= todayISO() && m.dueDate <= f.dueBefore)
  })

/** Every meeting a work plan topic was added to. */
export const topicMeetings = (t: Topic) => t.meetingIds ?? (t.meetingId ? [t.meetingId] : [])

// ---------- action notifications and reminders (simulated email) ----------
const actionLine = (mi: Pick<Minute, 'title' | 'dueDate'>) => `"${mi.title}"${mi.dueDate ? `, due ${fmtDate(mi.dueDate)}` : ''}`
/** Tell people an action has been assigned to them. */
export function notifyActionOwners(mi: Pick<Minute, 'title' | 'dueDate'>, owners: string[], meetingTitle: string) {
  if (!owners.length) return
  sendEmail('Action assigned', owners, `You have been given the action ${actionLine(mi)}, from the ${meetingTitle}. Sign in to the Initiative Hub to see it and add updates.`)
}
/** An administrator reminds the owners of an open action straight away. */
export function sendActionReminder(meetingId: string, itemId: string, minuteId: string) {
  const m = findMeeting(get(), meetingId), mi = m && findItem(m, itemId)?.minutes.find(x => x.id === minuteId)
  if (!m || !mi || !mi.owners?.length) return
  sendEmail('Action reminder', mi.owners, `A reminder about your action ${actionLine(mi)}, from the ${m.title}. Sign in to the Initiative Hub to update it.`, { meetingId })
  log('Actions', `Sent a reminder about "${mi.title}" to ${mi.owners.map(personName).join(', ')}`)
}
/**
 * Send the automatic reminders that are due: action owners the set number of days before the due date and on the due date,
 * and attendees of a published meeting the set number of days before it and the day before. Each reminder goes once.
 */
export function sendDueReminders() {
  const s = get(), today = todayISO()
  const days = s.settings.actionReminderDays, meetDays = s.settings.meetingReminderDays
  const jobs: { kind: 'action' | 'meeting'; meetingId: string; itemId?: string; minuteId?: string; key: string; to: string[]; text: string }[] = []
  s.meetings.forEach(m => m.sections.forEach(sec => sec.items.forEach(it => it.minutes.forEach(mi => {
    if (mi.kind !== 'action' || !mi.dueDate || !mi.owners?.length || ['done', 'cancelled'].includes(mi.status ?? '')) return
    const left = daysUntil(mi.dueDate)
    const which = left === 0 ? 0 : left === days ? days : -1
    if (which < 0) return
    const key = `${mi.dueDate}:${which}`
    if (mi.reminded?.includes(key)) return
    jobs.push({ kind: 'action', meetingId: m.id, itemId: it.id, minuteId: mi.id, key, to: mi.owners,
      text: which === 0 ? `Your action ${actionLine(mi)}, from the ${m.title}, is due today.` : `Your action ${actionLine(mi)}, from the ${m.title}, is due in ${which} ${which === 1 ? 'day' : 'days'}.` })
  }))))
  s.meetings.forEach(m => {
    const left = daysUntil(m.date)
    if (m.date < today || STAGES.indexOf(m.stage) !== 2 || (left !== meetDays && left !== 1)) return
    const key = `${m.date}:${left}`
    if (m.remindersSent?.includes(key)) return
    jobs.push({ kind: 'meeting', meetingId: m.id, key, to: m.attendees.filter(id => !m.apologies.includes(id)),
      text: `Reminder: the ${m.title} is ${left === 1 ? 'tomorrow' : `on ${fmtDate(m.date)}`} at ${fmtTime(m.start)}. The board pack is in the Initiative Hub.` })
  })
  if (!jobs.length) return
  mutate(st => jobs.forEach(j => {
    const m = findMeeting(st, j.meetingId)
    if (!m) return
    if (j.kind === 'meeting') { m.remindersSent = [...(m.remindersSent ?? []), j.key]; return }
    const mi = findItem(m, j.itemId!)?.minutes.find(x => x.id === j.minuteId)
    if (mi) mi.reminded = [...(mi.reminded ?? []), j.key]
  }))
  jobs.filter(j => j.to.length).forEach(j => sendEmail(j.kind === 'action' ? 'Automatic action reminder' : 'Automatic meeting reminder', j.to, j.text, { meetingId: j.meetingId, sender: 'system', quiet: true }))
}
