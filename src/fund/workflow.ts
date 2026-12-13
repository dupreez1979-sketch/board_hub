// Fund staff workflow actions: intake merge, restore and manual entry; screening,
// invitation, conversation and assessment opening; withdrawal; letters; Seed
// batches; rounds. Staff administer. No action here approves, declines or defers
// a grant: only the Board decides (see recordBoardDecision in store.ts).
import { fmtDate, nowISO, todayISO, uid } from '../lib'
import { toast } from '../store'
import type { ConflictCategory, DeclChoice, FundApplication, FundStage, IntakeSubmission, LetterCode, Round } from './types'
import { eligibilityTests } from './seed'
import { OUTCOME_CODES } from './letters'
import { addToSession, slotFor } from './pitch'
import {
  STAGE_NAME, addBusinessDays, declStatus, declareIntake, draftLetterFor, event, finalRecommendation, findApp, fundCan, getFund, logFund, markReady, matchInterests,
  meId, mutateFund, nameOf, norm, refuse, sendOutcomeLetter, settingsFor, submitToBoard,
} from './store'

const staffOnly = (): boolean => fundCan(meId(), 'fundStaff') || refuse('Only Fund staff can do this.')
const clearOn = (app: FundApplication): boolean => declStatus(meId(), app) === 'clear' || refuse('Declare "No conflict" on this application first.')

// ---------- intake ----------
export const nextReference = () => {
  const f = getFund(), year = todayISO().slice(0, 4)
  const nums = [...f.intake.map(i => i.reference), ...f.applications.map(a => a.reference)].filter(r => r.startsWith(`EOI-${year}-`)).map(r => Number(r.slice(-4)))
  return `EOI-${year}-${String(Math.max(0, ...nums) + 1).padStart(4, '0')}`
}

/** Duplicate hints: same contact email or a similar title within 24 hours, and an exact ABN match. */
export function intakeHints(it: IntakeSubmission) {
  const f = getFund()
  const field = (i: IntakeSubmission, l: string) => i.payload.find(p => p.label === l)?.value?.trim().toLowerCase()
  const email = field(it, 'Contact email'), abn = it.payload.find(p => p.label === 'ABN')?.value
  const near = (a: string, b: string) => Math.abs(new Date(a).getTime() - new Date(b).getTime()) < 86400000
  const similar = (a: string, b: string) => { const x = norm(a), y = norm(b); return x === y || x.includes(y) || y.includes(x) }
  const dupIntake = f.intake.filter(o => o.id !== it.id && o.status !== 'discarded' && near(o.receivedAt, it.receivedAt) && ((email && field(o, 'Contact email') === email) || similar(o.projectTitle, it.projectTitle)))
  const org = f.organisations.find(o => abn && o.abn && o.abn.replace(/\s/g, '') === abn.replace(/\s/g, ''))
  const sameTitleApps = f.applications.filter(a => similar(a.card.projectTitle, it.projectTitle) && !['closed', 'withdrawn'].includes(a.state))
  const orgApps = org ? f.applications.filter(a => a.organisationId === org.id) : []
  const overdue = !!org?.reportingOverdue || f.fundedProjects.some(p => p.organisationId === org?.id && p.status === 'reporting')
  return { dupIntake, org, sameTitleApps, orgApps, overdue }
}

/** Merge an intake row into an existing application. New key people or partners change the card, so everyone declares again. */
export function mergeIntake(intakeId: string, appId: string): boolean {
  const me = meId(), f = getFund()
  const it = f.intake.find(i => i.id === intakeId), app = findApp(appId, f)
  if (!it || !app || !staffOnly()) return false
  if (it.status !== 'received' && it.status !== 'needs_attention') return refuse('This submission has already been handled.')
  if (declStatus(me, app, f) !== 'clear') return refuse('Declare "No conflict" on the application you are merging into first.')
  const addPeople = it.keyPeople.filter(k => !app.card.keyPeople.map(norm).includes(norm(k)))
  const addPartners = it.partnerNames.filter(k => !app.card.partnerNames.map(norm).includes(norm(k)))
  const changed = addPeople.length + addPartners.length > 0
  mutateFund(s => {
    const a = s.applications.find(x => x.id === appId)!
    if (changed) {
      a.card.keyPeople.push(...addPeople); a.card.partnerNames.push(...addPartners); a.card.cardVersion += 1
      // The person merging has declared on both; their clear declaration carries to the new card version.
      s.declarations.push({ id: uid(), applicationId: appId, personId: me, cardVersion: a.card.cardVersion, choice: 'no_conflict', attestedAt: nowISO(), wordingVersion: 'v1' })
      matchInterests(s, a)
    }
    event(a, `Merged intake ${it.reference}${changed ? `. Card changed (added ${[...addPeople, ...addPartners].join(', ')}), so everyone who declared is asked again` : ''}`)
    const x = s.intake.find(i => i.id === intakeId)!
    x.status = 'merged'; x.applicationId = appId; x.handledBy = me; x.handledAt = nowISO()
    s.letters.push(draftLetterFor(a, 'L3', s))
  })
  logFund('Intake', `Merged intake ${it.reference} into ${app.reference}`, appId)
  toast(changed ? 'Merged. The names people declare against have changed, so everyone who declared will be asked again. Letter L3 is drafted.' : 'Merged. Letter L3 is drafted.')
  return true
}

/** Discards can be reversed for 30 days. */
export function restoreIntake(intakeId: string): boolean {
  const f = getFund(), it = f.intake.find(i => i.id === intakeId)
  if (!it || it.status !== 'discarded' || !staffOnly()) return false
  if (it.handledAt && (Date.now() - new Date(it.handledAt).getTime()) > 30 * 86400000) return refuse('Discards can only be restored within 30 days.')
  mutateFund(s => { const x = s.intake.find(i => i.id === intakeId)!; x.status = 'received'; x.discardReason = undefined; x.handledBy = undefined; x.handledAt = undefined })
  logFund('Intake', `Restored discarded intake ${it.reference}`)
  toast('Submission restored to the intake list.')
  return true
}

/** Manual entry, step one: the card fields only. The person entering it declares before typing the rest. */
export function createManualIntake(card: { organisationName: string; projectTitle: string; keyPeople: string[]; partnerNames: string[] }, choice: DeclChoice, category?: ConflictCategory, description?: string): string | false {
  if (!staffOnly()) return false
  if (!card.organisationName.trim() || !card.projectTitle.trim() || !card.keyPeople.length) return refuse('Add the organisation, project title and at least one key person.')
  const id = uid()
  mutateFund(s => {
    s.intake.push({ id, reference: nextReference(), source: 'manual_entry', receivedAt: nowISO(), organisationNameGiven: card.organisationName.trim(), projectTitle: card.projectTitle.trim(),
      keyPeople: card.keyPeople, partnerNames: card.partnerNames, stage: 'seed', amountRequested: 0, status: 'received', payload: [] })
  })
  if (!declareIntake(id, choice, category, description)) return false
  logFund('Intake', 'Started a manual entry')
  return id
}

/** Manual entry, step two: the rest of the details, after declaring clear. */
export function completeManualIntake(id: string, o: { stage: FundStage; amount: number; notice: string; payload: { label: string; value: string }[] }): boolean {
  const f = getFund(), it = f.intake.find(i => i.id === id)
  if (!it || !staffOnly()) return false
  if (!o.notice) return refuse('Record how the collection notice was given.')
  if (!o.amount) return refuse('Add the amount requested.')
  mutateFund(s => {
    const x = s.intake.find(i => i.id === id)!
    x.stage = o.stage; x.amountRequested = o.amount; x.collectionNoticeGiven = o.notice; x.handledBy = meId()
    x.payload = [...o.payload.filter(p => p.value.trim()), { label: 'Collection notice given', value: o.notice }]
  })
  toast(`${it.reference} saved to intake. Review it and accept it to create the application.`)
  return true
}

// ---------- screening ----------
export function startScreening(appId: string): boolean {
  const app = findApp(appId)
  if (!app || !staffOnly() || !clearOn(app)) return false
  if (app.state !== 'received') return refuse('This application is not waiting to be screened.')
  mutateFund(s => {
    const a = s.applications.find(x => x.id === appId)!
    a.eligibility = eligibilityTests.filter(t => t.stages.includes(a.stage)).map(t => a.eligibility.find(e => e.testCode === t.code) ?? { testCode: t.code, result: 'unclear', evidence: '', checkedBy: '' })
    event(a, 'Screening started against the published eligibility tests', 'screening')
  })
  logFund('Screening', `Started screening ${app.reference}`, appId)
  return true
}

export function setCheck(appId: string, testCode: string, result: FundApplication['eligibility'][number]['result'], evidence: string): boolean {
  const app = findApp(appId)
  if (!app || !staffOnly() || !clearOn(app)) return false
  if (app.state !== 'screening' && app.state !== 'on_hold') return refuse('Eligibility can only be changed during screening.')
  mutateFund(s => {
    const a = s.applications.find(x => x.id === appId)!
    const c = a.eligibility.find(e => e.testCode === testCode)
    if (c) { c.result = result; c.evidence = evidence; c.checkedBy = meId() } else a.eligibility.push({ testCode, result, evidence, checkedBy: meId() })
  })
  return true
}

export function putOnHold(appId: string, informationNeeded: string): boolean {
  const app = findApp(appId)
  if (!app || !staffOnly() || !clearOn(app)) return false
  if (!['screening', 'in_assessment'].includes(app.state)) return refuse('Only an application in screening or assessment can be put on hold.')
  if (!informationNeeded.trim()) return refuse('Say what information is needed.')
  mutateFund(s => {
    const a = s.applications.find(x => x.id === appId)!
    a.clockPaused = true
    event(a, `On hold: information needed (${informationNeeded.trim()}). Reply clock paused.`, 'on_hold')
    s.letters.push(draftLetterFor(a, 'L4', s, { information_needed: informationNeeded.trim() }))
  })
  logFund('Screening', `Put ${app.reference} on hold`, appId)
  toast('On hold. Letter L4 is drafted in the Letters tab.')
  return true
}

export function resume(appId: string): boolean {
  const app = findApp(appId)
  if (!app || !staffOnly() || !clearOn(app)) return false
  if (app.state !== 'on_hold') return false
  const back = app.events.slice().reverse().find(e => e.toState === 'on_hold')?.fromState === 'in_assessment' ? 'in_assessment' : 'screening'
  mutateFund(s => { const a = s.applications.find(x => x.id === appId)!; a.clockPaused = false; event(a, 'Information received. Reply clock restarted.', back) })
  logFund('Screening', `Resumed ${app.reference}`, appId)
  return true
}

/**
 * Close for objective failure of a published test only. "Not a fit" is never a
 * staff call. The Fund manager approves; self-approval is allowed and flagged.
 */
export function closeIneligible(appId: string): boolean {
  const me = meId(), app = findApp(appId)
  if (!app || !staffOnly() || !clearOn(app)) return false
  if (!fundCan(me, 'fundManager')) return refuse('The Fund manager approves a closure for failing a published test.')
  const failed = app.eligibility.filter(e => e.result === 'fail')
  if (!failed.length) return refuse('Only an objective failure of a published test can close an application. Doubts about fit go to the Council.')
  if (failed.some(e => !e.evidence.trim())) return refuse('Record the evidence for each failed test.')
  const self = failed.every(e => e.checkedBy === me)
  mutateFund(s => {
    const a = s.applications.find(x => x.id === appId)!
    a.closedReason = 'ineligible'
    event(a, `Closed: failed published tests (${failed.map(e => e.testCode).join(', ')}). Letter L2 drafted.${self ? ' Self-approved, flagged for the round report.' : ''}`, 'closed')
    s.letters.push(draftLetterFor(a, 'L2', s))
  })
  logFund('Screening', `Closed ${app.reference} as ineligible${self ? ' (self-approved)' : ''}`, appId)
  toast('Closed as ineligible. Letter L2 is drafted. The closure will be listed in the Board\'s round report.')
  return true
}

/** Eligible: send the fit reply, book the conversation and assign the panel from the stage settings. */
export function invite(appId: string, conversationAt: string, panel: string[], sessionId?: string): boolean {
  const me = meId(), f = getFund(), app = findApp(appId, f)
  if (!app || !staffOnly() || !clearOn(app)) return false
  if (app.state !== 'screening') return refuse('Only an application in screening can be invited.')
  const tests = eligibilityTests.filter(t => t.stages.includes(app.stage))
  if (tests.some(t => !['pass', 'not_applicable'].includes(app.eligibility.find(e => e.testCode === t.code)?.result ?? ''))) return refuse('Every published test must pass before inviting.')
  if (!conversationAt && !sessionId) return refuse(app.stage === 'seed' ? 'Choose a time for the Seed chat.' : 'Choose a pitch session, or a separate time.')
  const st = settingsFor(app, f)
  const base = conversationAt || f.pitchSessions.find(x => x.id === sessionId)?.date || todayISO()
  if (panel.length < st.minResponses) return refuse(`Assign at least ${st.minResponses} Council members (the stage settings ask for ${st.assessorsAssigned}).`)
  mutateFund(s => {
    const a = s.applications.find(x => x.id === appId)!
    a.conversation = { type: a.stage === 'seed' ? 'seed_chat' : 'pitch', scheduledAt: conversationAt || undefined, staffLeadId: me }
    panel.forEach((p, i) => {
      if (!s.assignments.some(x => x.applicationId === appId && x.personId === p))
        s.assignments.push({ id: uid(), applicationId: appId, personId: p, role: i === 0 && a.stage !== 'seed' ? 'panel_lead' : 'assessor', dueOn: addBusinessDays(base, st.responseDays), assignedBy: me })
    })
    matchInterests(s, a)
    event(a, `Passed screening. ${sessionId ? 'Pitch to be given a time in a pitch session' : `${a.stage === 'seed' ? 'Seed chat' : 'Pitch'} booked for ${fmtDate(conversationAt)}`}. Panel assigned: ${panel.map(nameOf).join(', ')}. Each member has a task to declare.`, 'invited')
    s.letters.push(draftLetterFor(a, 'L1', s))
    if (!sessionId) s.letters.push(draftLetterFor(a, 'L5', s))
  })
  if (sessionId) addToSession(sessionId, appId)
  logFund('Screening', `Invited ${app.reference} and assigned the panel`, appId)
  if (!sessionId) toast('Invited. Letters L1 and L5 are drafted, and each panel member has a task to declare.')
  return true
}

export function recordConversation(appId: string, note: string): boolean {
  const app = findApp(appId)
  if (!app || !staffOnly() || !clearOn(app)) return false
  if (!note.trim()) return refuse('Write what was said. No merit opinion.')
  mutateFund(s => {
    const a = s.applications.find(x => x.id === appId)!
    a.conversation = { ...(a.conversation ?? { type: a.stage === 'seed' ? 'seed_chat' : 'pitch' }), heldAt: a.conversation?.heldAt ?? nowISO(), note: note.trim() }
    event(a, 'Conversation note recorded')
  })
  logFund('Conversation', `Recorded the conversation note on ${app.reference}`, appId)
  toast('Conversation note recorded.')
  return true
}

/** Panel readiness: assessment opens when everyone has declared and enough are clear. */
export function panelReadiness(app: FundApplication, f = getFund()) {
  const st = settingsFor(app, f)
  const panel = f.assignments.filter(a => a.applicationId === app.id)
  const status = panel.map(p => ({ personId: p.personId, status: declStatus(p.personId, app, f) }))
  const undeclared = status.filter(x => x.status === 'none' || x.status === 'redeclare' || x.status === 'unsure')
  const clear = status.filter(x => x.status === 'clear')
  return { st, panel, status, undeclared, clear, quorate: clear.length >= st.minResponses }
}

/**
 * Add a Council member to the panel after invitation, for example when a member
 * steps out and the panel is no longer quorate. The new member gets a task to declare.
 */
export function addPanelMember(appId: string, personId: string): boolean {
  const me = meId(), f = getFund(), app = findApp(appId, f)
  if (!app || !staffOnly() || !clearOn(app)) return false
  if (!['invited', 'in_assessment'].includes(app.state)) return refuse('Panel members can be added only while the application is invited or in assessment.')
  if (!(fundCan(personId, 'council', f))) return refuse('Only a current Council member can join a panel.')
  if (f.assignments.some(a => a.applicationId === appId && a.personId === personId)) return refuse(`${nameOf(personId)} is already on the panel.`)
  if (['step_out', 'excluded'].includes(declStatus(personId, app, f))) return refuse(`${nameOf(personId)} has stepped out of this application.`)
  const st = settingsFor(app, f)
  mutateFund(s => {
    const a = s.applications.find(x => x.id === appId)!
    s.assignments.push({ id: uid(), applicationId: appId, personId, role: 'assessor', dueOn: addBusinessDays(todayISO(), st.responseDays), assignedBy: me })
    matchInterests(s, a)
    event(a, `${nameOf(personId)} added to the panel. They have a task to declare.`)
  })
  logFund('Assessments', `Added ${nameOf(personId)} to the panel on ${app.reference}`, appId)
  toast(`${nameOf(personId)} added to the panel and asked to declare.`)
  return true
}

export function openAssessment(appId: string): boolean {
  const app = findApp(appId)
  if (!app || !staffOnly() || !clearOn(app)) return false
  if (app.state !== 'invited') return refuse('Only an invited application can open for assessment.')
  const r = panelReadiness(app)
  const ps = slotFor(appId)
  if (ps && !ps.slot.attendance) return refuse(`Record who attended the pitch in ${ps.session.title} first.`)
  if (r.st.conversationRequired && !app.conversation?.note) return refuse('Record the conversation note first.')
  if (r.undeclared.length) return refuse(`Waiting for a declaration from ${r.undeclared.map(x => nameOf(x.personId)).join(', ')}.`)
  if (!r.quorate) return refuse(`Only ${r.clear.length} panel members are clear. The stage settings need ${r.st.minResponses}. Ask the Council chair to confirm another member.`)
  mutateFund(s => { const a = s.applications.find(x => x.id === appId)!; event(a, 'Assessment opened. Panel quorate after declarations.', 'in_assessment') })
  logFund('Assessments', `Opened assessment on ${app.reference}`, appId)
  toast('Assessment opened. Panel members have a task to assess.')
  return true
}

export function withdraw(appId: string, reason: string): boolean {
  const app = findApp(appId)
  if (!app || !staffOnly() || !clearOn(app)) return false
  if (['approved', 'declined', 'closed', 'withdrawn'].includes(app.state)) return refuse('This application can no longer be withdrawn.')
  if (!reason.trim()) return refuse('Record how the applicant asked to withdraw.')
  mutateFund(s => {
    const a = s.applications.find(x => x.id === appId)!
    a.closedReason = 'withdrawn'
    event(a, `Withdrawn at the applicant's request: ${reason.trim()}`, 'withdrawn')
    s.letters.push(draftLetterFor(a, 'W1', s))
  })
  logFund('Applications', `Recorded withdrawal of ${app.reference}`, appId)
  toast('Withdrawal recorded. Letter W1 is drafted.')
  return true
}

/** After a Board deferral and its letter, the application goes back to the Council. */
export function returnToAssessment(appId: string): boolean {
  const app = findApp(appId)
  if (!app || !staffOnly() || !clearOn(app)) return false
  if (app.state !== 'deferred') return false
  mutateFund(s => { const a = s.applications.find(x => x.id === appId)!; event(a, 'Returned to the Council for assessment after the Board\'s deferral', 'in_assessment') })
  logFund('Applications', `Returned ${app.reference} to assessment`, appId)
  return true
}

// ---------- letters ----------
export const LETTER_STATES: Record<LetterCode, FundApplication['state'][]> = {
  R1: [], L1: ['invited'], L2: ['closed'], L3: ['received', 'screening', 'on_hold', 'invited', 'in_assessment'], L4: ['on_hold'], L5: ['invited'], L6: ['invited'],
  O1: [], O2: [], O3: [], O4: [], O5: [], W1: ['withdrawn'],
}

export function draftLetter(appId: string, code: LetterCode): boolean {
  const f = getFund(), app = findApp(appId, f)
  if (!app || !staffOnly() || !clearOn(app)) return false
  if (OUTCOME_CODES.includes(code)) return refuse('Outcome letters are drafted from the Board\'s decision only.')
  if (code === 'R1') return refuse('The receipt is sent automatically.')
  if (!LETTER_STATES[code].includes(app.state)) return refuse('That letter does not fit the application\'s current state.')
  mutateFund(s => { s.letters.push(draftLetterFor(s.applications.find(a => a.id === appId)!, code, s)) })
  toast('Letter drafted from the template. Check it before sending.')
  return true
}

export function updateLetter(id: string, body: string) {
  mutateFund(s => { const l = s.letters.find(x => x.id === id); if (l && l.status === 'draft') l.body = body })
}

export function discardLetter(id: string): boolean {
  const l = getFund().letters.find(x => x.id === id)
  if (!l || l.status !== 'draft' || !staffOnly()) return false
  if (OUTCOME_CODES.includes(l.templateCode)) return refuse('An outcome letter must be sent. Edit it instead.')
  mutateFund(s => { s.letters = s.letters.filter(x => x.id !== id) })
  return true
}

/** Fund officer drafts; the Fund manager sends outcome letters. */
export function sendLetter(id: string): boolean {
  const me = meId(), f = getFund(), l = f.letters.find(x => x.id === id)
  if (!l || l.status !== 'draft' || !staffOnly()) return false
  if (/\{\{\w+\}\}/.test(l.body)) return refuse('Fill in every merge field shown in double braces before sending.')
  if (OUTCOME_CODES.includes(l.templateCode)) {
    if (!fundCan(me, 'fundManager', f)) return refuse('The Fund manager sends outcome letters.')
    if (!f.decisions.some(d => d.applicationId === l.applicationId)) return refuse('Outcome letters need the Board\'s recorded decision.')
    return sendOutcomeLetter(l.applicationId)
  }
  mutateFund(s => {
    const x = s.letters.find(y => y.id === id)!
    x.status = 'sent'; x.sentAt = nowISO(); x.sentBy = me; x.deliveryStatus = 'delivered'
    const a = s.applications.find(y => y.id === l.applicationId)
    if (a) a.events.push({ id: uid(), at: nowISO(), actor: me, text: `Letter ${l.templateCode} sent: ${l.subject}` })
  })
  logFund('Letters', `Sent letter ${l.templateCode}`, l.applicationId)
  toast('Letter sent (simulated).')
  return true
}

// ---------- Board submissions ----------
/** Mark several Seed submissions ready together as one batch for a Fund decision resolution. */
export function markSeedBatchReady(items: { appId: string; purposeFit: string; staffComment: string }[]): boolean {
  if (!staffOnly()) return false
  if (!items.length) return refuse('Choose at least one Seed recommendation.')
  for (const i of items) if (!i.purposeFit.trim()) return refuse(`Add how it serves the Initiative's purpose for ${findApp(i.appId)?.projectTitle}.`)
  const done: string[] = []
  for (const i of items) { if (markReady(i.appId, { purposeFit: i.purposeFit, staffComment: i.staffComment })) done.push(i.appId) }
  if (!done.length) return false
  // A Seed batch already waiting for the company secretary takes the new items, so the Board gets one resolution.
  mutateFund(s => {
    const waiting = s.batches.find(b => b.route === 'fast' && b.status === 'ready')
    if (waiting) waiting.applicationIds.push(...done.filter(id => !waiting.applicationIds.includes(id)))
    else s.batches.push({ id: uid(), route: 'fast', applicationIds: done, status: 'ready' })
  })
  logFund('Board submissions', `Marked a Seed batch of ${done.length} ready for the Board`)
  toast(`Seed batch of ${done.length} marked ready. The company secretary has been notified.`)
  return true
}

/** Company secretary opens a whole ready batch for voting. */
export function openBatchForVoting(batchId: string): boolean {
  const b = getFund().batches.find(x => x.id === batchId)
  if (!b || b.status !== 'ready') return false
  let ok = true
  b.applicationIds.forEach(id => { ok = submitToBoard(id, 'fast') && ok })
  return ok
}

// ---------- rounds ----------
export const roundApps = (r: Round, f = getFund()) => f.applications.filter(a => a.roundId === r.id)

export function setRoundStatus(roundId: string, status: Round['status']): boolean {
  const f = getFund(), r = f.rounds.find(x => x.id === roundId)
  if (!r || !staffOnly()) return false
  if (status === 'with_board') {
    const notReady = roundApps(r, f).filter(a => !['recommended', 'with_board', 'approved', 'declined', 'deferred', 'withdrawn', 'closed'].includes(a.state) || (a.state === 'recommended' && !finalRecommendation(a.id, f)))
    if (notReady.length) return refuse(`${notReady.length} ${notReady.length === 1 ? 'application is' : 'applications are'} not yet recommended.`)
  }
  mutateFund(s => { s.rounds.find(x => x.id === roundId)!.status = status })
  logFund('Rounds', `${r.name}: ${status === 'assessing' ? 'intake closed' : status === 'with_board' ? 'marked ready for the Board' : `status set to ${status}`}`)
  toast(status === 'assessing' ? `Intake closed for ${r.name}. New Development and Presentation expressions of interest join the next round.` : status === 'with_board' ? `${r.name} marked ready for the Board.` : 'Round updated.')
  return true
}

export const stageList = (stages: FundStage[]) => stages.map(s => STAGE_NAME[s]).join(' and ')

/** Email a reminder to the people a step is waiting on. The email links to their Tasks page, never to the application. */
export function sendReminder(appId: string, personIds: string[], what: string): boolean {
  const app = findApp(appId)
  if (!app || !(fundCan(meId(), 'fundStaff') || fundCan(meId(), 'councilChair'))) return refuse('Only Fund staff and the Council chair send reminders.')
  if (!personIds.length) return refuse('Nobody to remind.')
  logFund('Reminders', `Reminded ${personIds.map(nameOf).join(', ')} to ${what} on ${app.reference}`, appId)
  toast(`Reminder emailed to ${personIds.map(nameOf).join(', ')}.`)
  return true
}
