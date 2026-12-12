import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { produce } from 'immer'
import * as seed from './seed'
import type {
  AgendaItem, Annotation, AuditEntry, Ballot, Choice, Committee, EmailLog, FileDoc, Folder, Interest, Location, Meeting, Minute, Outcome,
  Pack, PackPage, Person, Resolution, Section, Settings, Signature, Stage, Topic,
} from './types'
import { STAGES, STAGE_LABEL, docLabel, fullName, nowISO, pct, schedule, todayISO, uid } from './lib'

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
  annotations: Record<string, Record<number, Annotation[]>>
  packPos: Record<string, number>
  signatures: Record<string, Signature[]>
  toast: { id: string; text: string } | null
  /** People confirmed so far in an access review that has not been recorded yet. */
  accessReview: string[]
}

const initial = (): State => structuredClone({
  signedIn: false, userId: 'p_ceo', people: seed.people, locations: seed.locations, meetings: seed.meetings, interests: seed.interests,
  folders: seed.folders, files: seed.files, resolutions: seed.resolutions, emails: seed.emails, audit: seed.audit, topics: seed.topics,
  committees: seed.committees, settings: seed.settings, annotations: {}, packPos: {}, signatures: {}, toast: null, accessReview: [],
})

export const useStore = create<State>()(persist(() => initial(), { name: 'board-hub-prototype-v1' }))

/** Apply a change to the store. All writes go through here. */
export const mutate = (fn: (s: State) => void) => useStore.setState(produce(fn) as (s: State) => State)
export const get = () => useStore.getState()
export const resetDemo = () => { useStore.setState({ ...initial(), signedIn: true }); ensurePacks() }
// sample meetings that are already published get their pack built on first load
function ensurePacks() {
  mutate(s => s.meetings.forEach(m => { if (!m.pack && STAGES.indexOf(m.stage) >= 2) { m.pack = buildPack(m); m.pack.generatedAt = `${m.date}T09:00:00` } }))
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
export const personName = (id?: string) => (id === 'system' ? 'Board Hub' : fullName(get().people.find(p => p.id === id)))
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

export interface DecisionRow { id: string; type: 'Meeting' | 'Circular resolution'; title: string; date: string; outcome: Outcome; meetingId?: string; itemId?: string; resolutionId?: string; body: string }
export const allDecisions = (s: State): DecisionRow[] => [
  ...s.meetings.flatMap(m => m.sections.flatMap(sec => sec.items.flatMap(it => it.minutes.filter(x => x.kind === 'decision' && x.outcome === 'approved').map(x =>
    ({ id: x.id, type: 'Meeting' as const, title: x.title, date: x.decisionDate ?? m.date, outcome: x.outcome ?? '', meetingId: m.id, itemId: it.id, body: x.body }))))),
  ...s.resolutions.filter(r => r.kind === 'resolution' && r.status === 'closed' && r.outcome === 'approved').map(r =>
    ({ id: r.id, type: 'Circular resolution' as const, title: r.title, date: r.decisionDate ?? r.closes.slice(0, 10), outcome: r.outcome, resolutionId: r.id, body: r.motion })),
].sort((a, b) => b.date.localeCompare(a.date))
/** Decisions a person may see: from minutes they can read and resolutions sent to them. */
export const visibleDecisions = (s: State, p: Person) => allDecisions(s).filter(d => {
  if (d.resolutionId) { const r = s.resolutions.find(x => x.id === d.resolutionId); return !!r && canSeeResolution(p, r) }
  const m = findMeeting(s, d.meetingId)
  return !!m && canSeeMinutes(p, m)
})

/** Earlier meetings whose minutes are in review and can be put up for confirmation. */
export const confirmable = (s: State, m: Meeting) => s.meetings.filter(x => x.id !== m.id && x.stage === 'review' && x.date <= m.date)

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

const freshItem = (it: AgendaItem): AgendaItem => ({
  ...structuredClone(it), id: uid(), docs: [], minutes: [], confirmIds: it.type === 'confirm_minutes' ? [] : undefined, confirmResults: undefined,
  vote: it.vote ? { ...it.vote, status: 'not_started', ballots: [] } : undefined,
})

export function cloneAgenda(targetId: string, sourceId: string, cloneAttendees: boolean) {
  mutate(s => {
    const t = findMeeting(s, targetId)!, src = findMeeting(s, sourceId)!
    t.sections = src.sections.map(sec => ({ id: uid(), title: sec.title, items: sec.items.map(freshItem) }))
    t.closeItem = { ...src.closeItem, nextMeetingId: '' }
    if (cloneAttendees) { t.attendees = [...src.attendees, ...src.apologies]; t.apologies = [] }
    t.stage = 'draft_agenda'
    t.agendaLog.unshift({ at: nowISO(), by: s.userId, text: `Agenda cloned from ${src.title}` })
  })
  log('Meetings', `Cloned agenda into ${findMeeting(get(), targetId)!.title}`)
}

export function applyTemplate(targetId: string, key: string) {
  mutate(s => {
    const t = findMeeting(s, targetId)!
    t.sections = seed.TEMPLATES[key].build()
    t.stage = 'draft_agenda'
    t.agendaLog.unshift({ at: nowISO(), by: s.userId, text: `Agenda started from the "${seed.TEMPLATES[key].name}" template` })
  })
}

export function blankAgenda(targetId: string) {
  mutate(s => {
    const t = findMeeting(s, targetId)!
    t.sections = [seed.section('Opening', [seed.item('Welcome', { duration: 5 })])]
    t.stage = 'draft_agenda'
  })
}

export function buildPack(m: Meeting): Pack {
  const sch = schedule(m).map
  const pages: PackPage[] = [{ kind: 'cover', title: 'Cover page' }, { kind: 'index', title: 'Index' }, { kind: 'agenda', title: 'Agenda' }]
  m.sections.forEach(sec => sec.items.forEach(it => {
    const num = sch[it.id].num
    let n = 0
    if (it.type === 'confirm_minutes') (it.confirmIds ?? []).forEach(id => {
      const src = findMeeting(get(), id)
      pages.push({ kind: 'doc', title: `Minutes: ${src?.title ?? ''}`, label: docLabel(num, n++), itemId: it.id, generated: 'minutes', refId: id })
    })
    if (it.type === 'interests') pages.push({ kind: 'doc', title: 'Register of interests', label: docLabel(num, n++), itemId: it.id, generated: 'interests' })
    if (it.type === 'action_list') pages.push({ kind: 'doc', title: 'Action list', label: docLabel(num, n++), itemId: it.id, generated: 'actions' })
    it.docs.forEach(d => {
      if (/\.xlsx?$|\.csv$/i.test(d.name)) return // spreadsheets are linked from the agenda, not merged
      const label = docLabel(num, n++)
      for (let p = 1; p <= d.pages; p++) pages.push({ kind: 'doc', title: d.name, label, itemId: it.id, docId: d.id, docPage: p })
    })
  }))
  return { version: (m.pack?.version ?? 0) + 1, generatedAt: nowISO(), pages }
}

export function publishAgenda(id: string) {
  mutate(s => {
    const m = findMeeting(s, id)!
    m.pack = buildPack(m)
    if (m.stage === 'draft_agenda') m.stage = 'published'
    m.agendaLog.unshift({ at: nowISO(), by: s.userId, text: `Agenda published. Board pack version ${m.pack.version} built.` })
  })
  log('Meetings', `Published agenda for ${findMeeting(get(), id)!.title}`)
}

/** Mark the pack as out of date after an agenda edit. */
export const touchAgenda = (m: Meeting) => { if (m.pack && m.stage !== 'draft_agenda') m.pack.stale = true }

export function setStage(id: string, stage: Stage) {
  mutate(s => { findMeeting(s, id)!.stage = stage })
  log('Meetings', `Moved ${findMeeting(get(), id)!.title} to ${STAGE_LABEL[stage]}`)
}
export const stepStage = (m: Meeting, dir: 1 | -1) => STAGES[STAGES.indexOf(m.stage) + dir]

export function confirmMinutes(inMeetingId: string, itemId: string, targetId: string, result: 'confirmed' | 'confirmed_changes' | 'postponed', noteText: string, signers: string[]) {
  mutate(s => {
    const inM = findMeeting(s, inMeetingId)!, it = findItem(inM, itemId)!, target = findMeeting(s, targetId)!
    if (result === 'postponed') {
      it.confirmIds = (it.confirmIds ?? []).filter(x => x !== targetId)
      target.confirmAtId = undefined
      return
    }
    it.confirmResults = { ...(it.confirmResults ?? {}), [targetId]: { result, note: noteText, signers } }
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
  if (result !== 'postponed') log('Meetings', `Confirmed minutes of ${findMeeting(get(), targetId)!.title}`)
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
    it.minutes.push({ id: uid(), kind: 'decision', auto: true, title: `Vote: ${it.title}`, body: `${v.motion}${detail}`, decisionDate: m.date, outcome, mover: v.sponsor })
  })
  log('Voting', `Closed the vote on ${findItem(findMeeting(get(), meetingId)!, itemId)!.title}`)
}

export function evaluateResolution(r: Resolution, st: Settings) {
  const t = tally(r.ballots, r.voters)
  const participated = r.voters.length - t.pending
  const valid = pct(participated, r.voters.length) >= st.resParticipationPct
  if (st.resAuto) {
    r.status = 'closed'
    r.auto = true
    r.outcome = valid ? voteOutcome(r.ballots, r.voters, st.resPassPct, false) : 'not_approved'
    r.decisionDate = todayISO()
  } else r.status = 'pending'
}

export function castResolutionBallot(id: string, person: string, choice: Choice, comment: string, enteredBy?: string) {
  mutate(s => {
    const r = s.resolutions.find(x => x.id === id)!
    if (r.ballots.some(b => b.person === person)) return
    r.ballots.push({ person, choice, comment, enteredBy, at: nowISO() })
    if (r.voters.every(v => r.ballots.some(b => b.person === v))) evaluateResolution(r, s.settings)
  })
  log('Voting', `${enteredBy ? `Entered a vote for ${personName(person)}` : 'Voted'} on circular resolution: ${get().resolutions.find(x => x.id === id)!.title}`)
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
}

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
export function sendEmail(type: string, recipients: string[], message: string, ctx: { meetingId?: string; resolutionId?: string } = {}) {
  mutate(s => { s.emails.unshift({ id: uid(), type, at: nowISO(), sender: s.userId, message, recipients: recipients.map(person => ({ person, status: 'Delivered' })), ...ctx }) })
  toast(`${type} sent to ${recipients.length} ${recipients.length === 1 ? 'person' : 'people'}`)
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
