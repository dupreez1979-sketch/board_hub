// Pitch sessions and planned Council meetings.
// Development and Presentation applicants pitch to a Council panel. Staff group
// pitches into sessions, send invitations (a letter to each applicant and a
// calendar invitation to each panel member), track replies and record who was
// present at each pitch. A pitch counts once the stage setting's minimum number
// of panel members is present; a member who missed it may still assess after
// confirming they watched the recording or read the pitch note.
// The Council meeting follows the pitch sessions, with an agenda built from the
// applications that need discussion.
import { fmtDate, fmtDateTime, fmtTime, nowISO, todayISO, uid } from '../lib'
import { toast } from '../store'
import type { CouncilMeeting, FundApplication, InviteReply, PitchSession, PitchSlot } from './types'
import {
  draftLetterFor, event, findApp, fundCan, getFund, isCouncil, logFund, meId, mutateFund, nameOf, refuse, ruleResult, settingsFor, type FundState,
} from './store'

const staffOnly = (): boolean => fundCan(meId(), 'fundStaff') || refuse('Only Fund staff can do this.')

const addMins = (date: string, hm: string, mins: number) => {
  const [h, m] = hm.split(':').map(Number)
  const t = h * 60 + m + mins
  return `${date}T${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}:00`
}
/** Slot times run back to back from the session start. */
const retime = (s: PitchSession) => { s.slots.forEach((x, i) => { x.startsAt = addMins(s.date, s.startTime, i * s.slotMinutes) }) }

export const sessionWhere = (s: PitchSession) => (s.format === 'online' ? `${s.location}. The link is in the calendar invitation.` : s.location)
export const minPanelFor = (app: FundApplication, f: FundState = getFund()) => settingsFor(app, f).pitchMinPanel ?? 2

/** The Council members on the panels of the applications in a session. */
export function sessionPanel(s: PitchSession, f: FundState = getFund()): string[] {
  const ids = s.slots.map(x => x.applicationId)
  return [...new Set(f.assignments.filter(a => ids.includes(a.applicationId)).map(a => a.personId))].filter(p => isCouncil(p, f))
}
export const panelOf = (appId: string, f: FundState = getFund()) => f.assignments.filter(a => a.applicationId === appId).map(a => a.personId)

/** The session and slot an application pitches in, if any. */
export function slotFor(appId: string, f: FundState = getFund()): { session: PitchSession; slot: PitchSlot } | undefined {
  for (const session of f.pitchSessions) { const slot = session.slots.find(x => x.applicationId === appId); if (slot) return { session, slot } }
  return undefined
}

/** A panel member who was not present at the pitch, after attendance is recorded. */
export function missedPitch(personId: string, appId: string, f: FundState = getFund()) {
  const s = slotFor(appId, f)
  if (!s?.slot.attendance || s.slot.attendance.panelPresent.includes(personId)) return undefined
  return s
}

/** Invited Development and Presentation applications that are not yet in a pitch session. */
export const needsPitchSlot = (f: FundState = getFund()) =>
  f.applications.filter(a => a.stage !== 'seed' && a.state === 'invited' && !a.conversation?.heldAt && !slotFor(a.id, f))

export const sessionNeedsAttendance = (s: PitchSession) => s.date <= todayISO() && s.status !== 'planning' && s.slots.some(x => !x.attendance)

// ---------- sessions ----------
export function createPitchSession(o: Pick<PitchSession, 'roundId' | 'title' | 'date' | 'startTime' | 'slotMinutes' | 'format' | 'location' | 'recordingAvailable'>): string | false {
  if (!staffOnly()) return false
  if (!o.date || !o.startTime) return refuse('Choose the date and start time.')
  if (!o.title.trim()) return refuse('Give the session a name.')
  if (o.slotMinutes < 10) return refuse('Each pitch needs at least 10 minutes.')
  const id = uid()
  mutateFund(s => { s.pitchSessions.push({ id, ...o, roundId: o.roundId || undefined, title: o.title.trim(), status: 'planning', slots: [], replies: {} }) })
  logFund('Pitch sessions', `Created ${o.title.trim()} on ${fmtDate(o.date)}`)
  toast('Pitch session created. Add the applications that will pitch.')
  return id
}

export function updatePitchSession(id: string, patch: Partial<Pick<PitchSession, 'title' | 'date' | 'startTime' | 'slotMinutes' | 'format' | 'location' | 'recordingAvailable'>>): boolean {
  const ps = getFund().pitchSessions.find(x => x.id === id)
  if (!ps || !staffOnly()) return false
  if (ps.status !== 'planning' && (patch.date || patch.startTime || patch.slotMinutes)) return refuse('Invitations have gone out. To change the time, cancel the affected pitches and add them to another session.')
  mutateFund(s => { const x = s.pitchSessions.find(y => y.id === id)!; Object.assign(x, patch); if (x.status === 'planning') retime(x) })
  logFund('Pitch sessions', `Updated ${ps.title}`)
  toast('Session updated.')
  return true
}

export function addToSession(sessionId: string, appId: string): boolean {
  const f = getFund(), ps = f.pitchSessions.find(x => x.id === sessionId), app = findApp(appId, f)
  if (!ps || !app || !staffOnly()) return false
  if (ps.status === 'held') return refuse('This session has been held.')
  if (app.stage === 'seed') return refuse('Seed applications have a chat with Fund staff, not a pitch.')
  if (app.state !== 'invited') return refuse('Only an invited application can be given a pitch time.')
  const other = slotFor(appId, f)
  if (other) return refuse(`Already in ${other.session.title}. Remove it there first.`)
  mutateFund(s => {
    const x = s.pitchSessions.find(y => y.id === sessionId)!
    x.slots.push({ id: uid(), applicationId: appId, startsAt: addMins(x.date, x.startTime, x.slots.length * x.slotMinutes), applicantReply: 'not_sent' })
    const a = s.applications.find(y => y.id === appId)!
    a.conversation = { ...(a.conversation ?? { type: 'pitch' }), type: 'pitch', scheduledAt: x.slots[x.slots.length - 1].startsAt }
    event(a, `Pitch time set in ${x.title}: ${fmtDateTime(a.conversation.scheduledAt)}`)
  })
  logFund('Pitch sessions', `Added ${app.reference} to ${ps.title}`, appId)
  toast(ps.status === 'invited' ? 'Added. Send invitations again to invite this applicant and any new panel members.' : 'Added to the session.')
  return true
}

export function removeFromSession(sessionId: string, slotId: string): boolean {
  const ps = getFund().pitchSessions.find(x => x.id === sessionId), sl = ps?.slots.find(x => x.id === slotId)
  if (!ps || !sl || !staffOnly()) return false
  if (sl.attendance) return refuse('Attendance has been recorded for this pitch. It cannot be removed.')
  mutateFund(s => {
    const x = s.pitchSessions.find(y => y.id === sessionId)!
    x.slots = x.slots.filter(y => y.id !== slotId)
    if (x.status === 'planning') retime(x)
    const a = s.applications.find(y => y.id === sl.applicationId)
    if (a?.conversation) { a.conversation.scheduledAt = undefined; event(a, `Removed from ${x.title}. Pitch time to be set.`) }
  })
  logFund('Pitch sessions', `Removed a pitch from ${ps.title}`, sl.applicationId)
  toast(sl.applicantReply === 'not_sent' ? 'Removed from the session.' : 'Removed. Let the applicant know their time is cancelled.')
  return true
}

export function moveSlot(sessionId: string, slotId: string, dir: -1 | 1): boolean {
  const ps = getFund().pitchSessions.find(x => x.id === sessionId)
  if (!ps || !staffOnly()) return false
  if (ps.status !== 'planning') return refuse('Invitations have gone out, so pitch times are fixed.')
  mutateFund(s => {
    const x = s.pitchSessions.find(y => y.id === sessionId)!, i = x.slots.findIndex(y => y.id === slotId), j = i + dir
    if (i < 0 || j < 0 || j >= x.slots.length) return
    ;[x.slots[i], x.slots[j]] = [x.slots[j], x.slots[i]]
    retime(x)
    x.slots.forEach(sl => { const a = s.applications.find(y => y.id === sl.applicationId); if (a?.conversation) a.conversation.scheduledAt = sl.startsAt })
  })
  return true
}

/** Sends the pitch letter (L6) to each applicant not yet invited, and a calendar invitation to each panel member not yet invited. */
export function sendPitchInvites(sessionId: string): boolean {
  const f = getFund(), ps = f.pitchSessions.find(x => x.id === sessionId)
  if (!ps || !staffOnly()) return false
  if (!ps.slots.length) return refuse('Add at least one application before sending invitations.')
  const newSlots = ps.slots.filter(x => x.applicantReply === 'not_sent')
  const newMembers = sessionPanel(ps, f).filter(p => !ps.replies[p])
  if (!newSlots.length && !newMembers.length) return refuse('Everyone has already been invited.')
  const me = meId()
  mutateFund(s => {
    const x = s.pitchSessions.find(y => y.id === sessionId)!
    newSlots.forEach(sl => {
      const slot = x.slots.find(y => y.id === sl.id)!, a = s.applications.find(y => y.id === sl.applicationId)!
      a.conversation = { ...(a.conversation ?? { type: 'pitch' }), type: 'pitch', scheduledAt: slot.startsAt, staffLeadId: a.conversation?.staffLeadId ?? me }
      const st = settingsFor(a, s)
      const l = draftLetterFor(a, 'L6', s, {
        session_title: x.title, slot_time: `${fmtDate(x.date)} at ${fmtTime(slot.startsAt.slice(11, 16))}`, slot_minutes: String(x.slotMinutes), session_where: sessionWhere(x),
        pitch_prompts: st.pitchPrompts.map(p => `- ${p}`).join('\n'),
      })
      s.letters.push({ ...l, status: 'sent', sentAt: nowISO(), sentBy: me, deliveryStatus: 'delivered' })
      slot.applicantReply = 'sent'
      event(a, `Pitch invitation (L6) sent for ${fmtDateTime(slot.startsAt)}`)
    })
    newMembers.forEach(p => { x.replies[p] = 'invited' })
    if (x.status === 'planning') x.status = 'invited'
    x.invitedAt = nowISO()
  })
  logFund('Pitch sessions', `Sent invitations for ${ps.title}: ${newSlots.length} applicants, ${newMembers.length} Council members`)
  toast(`Invitations sent: ${newSlots.length} ${newSlots.length === 1 ? 'applicant' : 'applicants'} (letter L6 with their time) and ${newMembers.length} Council ${newMembers.length === 1 ? 'member' : 'members'} (calendar invitation).`)
  return true
}

/** Staff record an applicant's reply, which comes back by email. */
export function recordApplicantReply(sessionId: string, slotId: string, reply: 'confirmed' | 'change_requested', note = ''): boolean {
  const ps = getFund().pitchSessions.find(x => x.id === sessionId)
  if (!ps || !staffOnly()) return false
  mutateFund(s => { const sl = s.pitchSessions.find(y => y.id === sessionId)!.slots.find(y => y.id === slotId)!; sl.applicantReply = reply; sl.applicantNote = note.trim() || undefined })
  toast(reply === 'confirmed' ? 'Recorded: the applicant confirmed.' : 'Recorded: the applicant asked for another time. Move them to another session or slot.')
  return true
}

/** A Council member accepts or declines a pitch session. */
export function replyToSession(sessionId: string, reply: InviteReply): boolean {
  const me = meId(), ps = getFund().pitchSessions.find(x => x.id === sessionId)
  if (!ps || !(me in ps.replies)) return refuse('You are not invited to this session.')
  mutateFund(s => { s.pitchSessions.find(y => y.id === sessionId)!.replies[me] = reply })
  logFund('Pitch sessions', `${nameOf(me)} ${reply === 'accepted' ? 'accepted' : 'declined'} ${ps.title}`)
  toast(reply === 'accepted' ? 'Thanks, you have accepted.' : 'Declined. You can still assess after watching the recording or reading the pitch note.')
  return true
}

/** Record who was present at a pitch. The pitch counts once the stage setting's minimum number of panel members is present. */
export function recordAttendance(sessionId: string, slotId: string, o: { panelPresent: string[]; applicantAttended: boolean; adjustments: string; belowMinimumReason: string }): boolean {
  const f = getFund(), ps = f.pitchSessions.find(x => x.id === sessionId), sl = ps?.slots.find(x => x.id === slotId), app = sl && findApp(sl.applicationId, f)
  if (!ps || !sl || !app || !staffOnly()) return false
  if (ps.date > todayISO()) return refuse('Attendance is recorded on or after the day of the session.')
  const min = minPanelFor(app, f)
  if (o.applicantAttended && o.panelPresent.length < min && !o.belowMinimumReason.trim())
    return refuse(`Only ${o.panelPresent.length} panel ${o.panelPresent.length === 1 ? 'member was' : 'members were'} present. The ${app.stage} settings need ${min}. Give a reason to go ahead, or move the pitch to another session.`)
  const me = meId()
  mutateFund(s => {
    const x = s.pitchSessions.find(y => y.id === sessionId)!, slot = x.slots.find(y => y.id === slotId)!
    slot.attendance = { panelPresent: o.panelPresent, applicantAttended: o.applicantAttended, adjustments: o.adjustments.trim() || undefined, belowMinimumReason: o.belowMinimumReason.trim() || undefined, recordedAt: nowISO(), recordedBy: me }
    const a = s.applications.find(y => y.id === slot.applicationId)!
    if (o.applicantAttended) {
      a.conversation = { ...(a.conversation ?? { type: 'pitch' }), type: 'pitch', heldAt: slot.startsAt }
      const missed = panelOf(a.id, s).filter(p => isCouncil(p, s) && !o.panelPresent.includes(p))
      event(a, `Pitch held. Present: ${o.panelPresent.map(nameOf).join(', ') || 'none'}.${missed.length ? ` Missed: ${missed.map(nameOf).join(', ')} (may assess after watching the recording or reading the note).` : ''}`)
    } else event(a, 'The applicant did not attend the pitch. Book another time or close the application.')
    if (x.slots.every(y => y.attendance)) { x.status = 'held'; x.heldAt = nowISO() }
  })
  logFund('Pitch sessions', `Recorded attendance for ${app.reference} in ${ps.title}`, app.id)
  toast(o.applicantAttended ? 'Attendance recorded. Next: write the pitch note on the application, then open assessment.' : 'Recorded that the applicant did not attend.')
  return true
}

// ---------- planned Council meetings ----------
const councilMembers = (f: FundState) => [...new Set(f.roles.filter(r => ['council_chair', 'council_member', 'board_liaison'].includes(r.role) && r.startsOn <= todayISO() && (!r.endsOn || r.endsOn >= todayISO())).map(r => r.personId))]
const votingMembers = (f: FundState) => councilMembers(f).filter(p => fundCan(p, 'council', f))
/** Quorum: more than half of the current assessing members. */
export const meetingQuorum = (f: FundState = getFund()) => Math.floor(votingMembers(f).length / 2) + 1

/** Applications that need the Council to talk them through: splits, "more information", unresolved "Unsure" declarations. */
export function suggestedAgenda(f: FundState = getFund(), roundId?: string): { applicationId: string; reason: string }[] {
  const out: { applicationId: string; reason: string }[] = []
  f.applications.filter(a => a.state === 'in_assessment' && (!roundId || a.roundId === roundId)).forEach(a => {
    const rr = ruleResult(a, f)
    if (rr.outcome === 'split') out.push({ applicationId: a.id, reason: 'Split result: the panel did not agree' })
    else if (rr.outcome === 'more_information') out.push({ applicationId: a.id, reason: 'The panel asked for more information' })
    else if (f.declarations.some(d => d.applicationId === a.id && d.choice === 'unsure' && !d.resolution)) out.push({ applicationId: a.id, reason: 'A panel member is unsure about a conflict' })
  })
  return out
}

export function planCouncilMeeting(o: { meetingDate: string; startTime: string; location: string; roundId: string }): string | false {
  const me = meId(), f = getFund()
  if (!fundCan(me, 'fundStaff', f) && !fundCan(me, 'councilChair', f)) return refuse('Only Fund staff and the Council chair plan Council meetings.')
  if (!o.meetingDate || !o.startTime) return refuse('Choose the date and start time.')
  if (o.meetingDate < todayISO()) return refuse('Choose a future date. To record a past meeting, use Record a past meeting.')
  const id = uid()
  mutateFund(s => {
    s.councilMeetings.push({ id, meetingDate: o.meetingDate, startTime: o.startTime, location: o.location.trim() || 'Online', roundId: o.roundId || undefined, status: 'planned',
      attendees: councilMembers(s), apologies: [], applicationsDiscussed: [], replies: {}, agenda: suggestedAgenda(s, o.roundId || undefined) })
  })
  logFund('Council meetings', `Planned a Council meeting for ${fmtDate(o.meetingDate)}`)
  toast('Meeting planned. The agenda lists the applications that need discussion. Check it, then send invitations.')
  return id
}

const editable = (m: CouncilMeeting | undefined): m is CouncilMeeting => !!m && m.status === 'planned'
const staffOrChair = () => fundCan(meId(), 'fundStaff') || fundCan(meId(), 'councilChair') || refuse('Only Fund staff and the Council chair can do this.')

export function setAgenda(meetingId: string, agenda: { applicationId: string; reason: string }[]): boolean {
  const m = getFund().councilMeetings.find(x => x.id === meetingId)
  if (!editable(m) || !staffOrChair()) return false
  mutateFund(s => { s.councilMeetings.find(x => x.id === meetingId)!.agenda = agenda })
  return true
}

export function sendMeetingInvites(meetingId: string): boolean {
  const m = getFund().councilMeetings.find(x => x.id === meetingId)
  if (!editable(m) || !staffOrChair()) return false
  const fresh = m.attendees.filter(p => !m.replies?.[p])
  if (!fresh.length) return refuse('Everyone has already been invited.')
  mutateFund(s => { const x = s.councilMeetings.find(y => y.id === meetingId)!; x.replies = { ...(x.replies ?? {}) }; fresh.forEach(p => { x.replies![p] = 'invited' }); x.invitedAt = nowISO() })
  logFund('Council meetings', `Sent invitations for the Council meeting of ${fmtDate(m.meetingDate)}`)
  toast(`Calendar invitations sent to ${fresh.length} ${fresh.length === 1 ? 'person' : 'people'}, with the agenda.`)
  return true
}

export function replyToMeeting(meetingId: string, reply: InviteReply): boolean {
  const me = meId(), m = getFund().councilMeetings.find(x => x.id === meetingId)
  if (!m?.replies || !(me in m.replies)) return refuse('You are not invited to this meeting.')
  mutateFund(s => { s.councilMeetings.find(y => y.id === meetingId)!.replies![me] = reply })
  toast(reply === 'accepted' ? 'Thanks, you have accepted.' : 'Your apology is recorded.')
  return true
}

export function recordMeetingAttendance(meetingId: string, attended: string[]): boolean {
  const f = getFund(), m = f.councilMeetings.find(x => x.id === meetingId)
  if (!editable(m) || !staffOrChair()) return false
  if (m.meetingDate > todayISO()) return refuse('Attendance is recorded on or after the day of the meeting.')
  const q = meetingQuorum(f), present = attended.filter(p => fundCan(p, 'council', f)).length
  mutateFund(s => {
    const x = s.councilMeetings.find(y => y.id === meetingId)!
    x.apologies = x.attendees.filter(p => !attended.includes(p)); x.attendees = attended
    x.applicationsDiscussed = (x.agenda ?? []).map(a => a.applicationId); x.status = 'held'
  })
  logFund('Council meetings', `Recorded attendance for the Council meeting of ${fmtDate(m.meetingDate)}`)
  toast(present >= q ? 'Attendance recorded. The meeting was quorate.' : `Recorded. Not quorate: ${present} of ${q} assessing members needed, so the meeting cannot settle recommendations.`)
  return true
}
