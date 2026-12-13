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
}

const initial = (): State => structuredClone({
  signedIn: false, userId: 'p_ceo', people: seed.people, locations: seed.locations, meetings: seed.meetings, interests: seed.interests,
  folders: seed.folders, files: seed.files, resolutions: seed.resolutions, emails: seed.emails, audit: seed.audit, topics: seed.topics,
  committees: seed.committees, settings: seed.settings, annotations: {}, packPos: {}, signatures: {}, toast: null,
})

export const useStore = create<State>()(persist(() => initial(), { name: 'board-hub-prototype-v1' }))

/** Apply a change to the store. All writes go through here. */
export const mutate = (fn: (s: State) => void) => useStore.setState(produce(fn) as (s: State) => State)
export const get = () => useStore.getState()
// Fund module addition: other modules (src/fund/store.ts) register their own sample data reset here.
export const resetHooks: (() => void)[] = []
export const resetDemo = () => { useStore.setState({ ...initial(), signedIn: true }); ensurePacks(); resetHooks.forEach(f => f()) }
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

// ---------- derived lists ----------
export interface ActionRow { meeting: Meeting; item: AgendaItem; minute: Minute; num: string }
export const allActions = (s: State): ActionRow[] =>
  s.meetings.flatMap(meeting => {
    const sch = schedule(meeting).map
    return meeting.sections.flatMap(sec => sec.items.flatMap(item => item.minutes.filter(m => m.kind === 'action').map(minute => ({ meeting, item, minute, num: sch[item.id].num }))))
  })
export const isOverdue = (m: Minute) => !!m.dueDate && m.dueDate < todayISO() && !['done', 'cancelled'].includes(m.status ?? '')

export interface DecisionRow { id: string; type: 'Meeting' | 'Circular resolution'; title: string; date: string; outcome: Outcome; meetingId?: string; itemId?: string; resolutionId?: string; body: string }
export const allDecisions = (s: State): DecisionRow[] => [
  ...s.meetings.flatMap(m => m.sections.flatMap(sec => sec.items.flatMap(it => it.minutes.filter(x => x.kind === 'decision' && x.outcome === 'approved').map(x =>
    ({ id: x.id, type: 'Meeting' as const, title: x.title, date: x.decisionDate ?? m.date, outcome: x.outcome ?? '', meetingId: m.id, itemId: it.id, body: x.body }))))),
  ...s.resolutions.filter(r => r.kind === 'resolution' && r.status === 'closed' && r.outcome === 'approved').map(r =>
    ({ id: r.id, type: 'Circular resolution' as const, title: r.title, date: r.decisionDate ?? r.closes.slice(0, 10), outcome: r.outcome, resolutionId: r.id, body: r.motion })),
  // Fund module addition: each approved item of a Fund decision resolution is its own decision, hidden from a director who stepped out of it.
  ...s.resolutions.filter(r => r.kind === 'fund_decision').flatMap(r => (r.fundItems ?? [])
    .filter(i => i.outcome === 'approved' && !i.declarations.some(d => d.personId === s.userId && (d.resolution ?? d.choice) !== 'no_conflict'))
    .map(i => ({ id: i.id, type: 'Circular resolution' as const, title: `Fund decision: ${i.projectTitle}`, date: (i.closedAt ?? r.closes).slice(0, 10), outcome: 'approved' as const, resolutionId: r.id, body: `<p>${i.motion}</p>` }))),
].sort((a, b) => b.date.localeCompare(a.date))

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
