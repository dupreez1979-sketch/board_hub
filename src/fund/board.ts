// The Board side of the Fund (build step 4, plan sections 5.2, 5.4 and 6.5).
// When the company secretary opens Fund recommendations for voting, a Fund decision
// resolution is created in the board store with one item per request. Directors
// declare on each item before its paper opens, then vote item by item. When an item
// closes, its outcome is copied back to the Fund (application, register, funded
// project and a draft letter). Only the Board decides: nothing here lets anyone
// else approve a grant. The Fund side never sees votes, voters or exclusions.
import { current } from 'immer'
import { get as getBoard, log, mutate, personName, sendEmail, toast } from '../store'
import { fmtDate, nowISO, todayISO, uid } from '../lib'
import type { Person } from '../types'
import type { ConflictCategory, DeclChoice, FundBallotChoice, FundResolutionItem } from './types'
import {
  STAGE_NAME, afterSubmitHooks, declStatus, envelopePosition, escalationFlags, finalRecommendation, findApp, getFund, hasModule, money,
  mutateFund, orgOf, writeBoardDecision,
} from './store'

export const BALLOT_LABEL: Record<FundBallotChoice, string> = { approve: 'Approve', not_approve: 'Not approve', abstain: 'Abstain', take_to_meeting: 'Take to a meeting' }

const boardMembers = (people: Person[] = getBoard().people) => people.filter(p => p.boardMember && !p.removed)
const meId = () => getBoard().userId

/** Directors needed for a quorum, from the Board's settings. */
export const quorumCount = (people: Person[] = getBoard().people, pct = getBoard().settings.quorumPct) => Math.max(1, Math.ceil(boardMembers(people).length * pct / 100))

export type DirectorStatus = 'not_voter' | 'none' | 'clear' | 'unsure' | 'excluded'

/**
 * Where a director stands on one item. A Board liaison excluded on the Fund side is
 * excluded here too (one exclusion check across both modules, plan section 6.2).
 */
export function directorStatus(item: FundResolutionItem, personId: string): DirectorStatus {
  if (!item.eligibleVotersSnapshot.includes(personId)) return 'not_voter'
  if (hasModule(personId, 'fund')) {
    const app = findApp(item.fundApplicationId)
    const fs = app ? declStatus(personId, app) : 'none'
    if (fs === 'step_out' || fs === 'excluded') return 'excluded'
  }
  const mine = item.declarations.filter(d => d.personId === personId)
  if (!mine.length) return 'none'
  const eff = (d: (typeof mine)[number]) => d.resolution ?? d.choice
  if (mine.some(d => eff(d) === 'step_out')) return 'excluded'
  if (mine.some(d => d.choice === 'unsure' && !d.resolution)) return 'unsure'
  return 'clear'
}

/** Directors on the frozen list who are not excluded. Ballots from anyone else are set aside. */
export const eligibleNow = (item: FundResolutionItem) => item.eligibleVotersSnapshot.filter(p => directorStatus(item, p) !== 'excluded')
export const countedBallots = (item: FundResolutionItem) => item.ballots.filter(b => !b.setAside && eligibleNow(item).includes(b.personId))

/** "Approve all" is offered only for clean items: no dissent, no differs flag, no escalation flag. */
export const isClean = (item: FundResolutionItem) => !item.dissent.trim() && !item.differsFromRule && item.flags.length === 0

const isDecline = (item: FundResolutionItem) => item.recommendation === 'decline' || item.recommendation === 'defer'

function motionFor(item: Omit<FundResolutionItem, 'motion'>) {
  if (item.recommendation === 'decline') return `That the Board does not fund the ${STAGE_NAME[item.stage]} request of ${money(item.amountRequested)} from ${item.organisationName} for "${item.projectTitle}", adopting the Council's reasons.`
  if (item.recommendation === 'defer') return `That the Board defers the ${STAGE_NAME[item.stage]} request from ${item.organisationName} for "${item.projectTitle}" for further assessment.`
  return `That the Board approves a ${STAGE_NAME[item.stage]} grant of ${money(item.amountRecommended)} to ${item.organisationName} for "${item.projectTitle}"${item.conditions ? `, subject to this condition: ${item.conditions.replace(/\.$/, '')}` : ''}.`
}

/** Build the fixed snapshot for one request. All crossing fields are plain text; the motion is generated. */
function buildItem(appId: string, number: number, pendingInResolution: number): FundResolutionItem | undefined {
  const f = getFund(), app = findApp(appId, f)
  const rec = finalRecommendation(appId, f)
  if (!app || !rec) return undefined
  const draft = [...f.boardDrafts].reverse().find(d => d.applicationId === appId && d.status === 'submitted')
  const env = envelopePosition(f)
  // The envelope position already counts this request as "waiting for the Board"; show the
  // remaining figure after earlier items in the same resolution and after this one.
  const before = env.remaining - pendingInResolution
  const base = {
    id: uid(), number, fundApplicationId: appId, reference: app.reference, organisationName: orgOf(app, f)?.legalName ?? app.card.organisationName, projectTitle: app.projectTitle,
    keyPeople: [...app.card.keyPeople], partnerNames: [...app.card.partnerNames], stage: app.stage, amountRequested: app.amountRequested, amountRecommended: rec.amount,
    recommendation: rec.recommendation, ruleSummary: rec.ruleResult.summary, dissent: rec.dissent, differsFromRule: rec.differsFromRule, moderationNote: rec.moderationNote,
    conditions: rec.conditions, reasons: rec.reasons, purposeFit: draft?.purposeFit ?? app.purposeFit ?? '', staffComment: draft?.staffComment ?? '', declarationSummary: rec.declarationSummary,
    envelopeYear: env.year, envelopeBefore: before, envelopeAfter: before - rec.amount, flags: escalationFlags(app, f),
    eligibleVotersSnapshot: boardMembers().map(p => p.id), declarations: [], ballots: [], status: 'open' as const,
  }
  return { ...base, motion: motionFor(base) }
}

/**
 * Open (or add to) the Board's Fund decision resolution for a request the company
 * secretary has just opened for voting. Registered on the Fund store's submit hook.
 */
function onSubmitted(appId: string, route: 'fast' | 'meeting') {
  if (route !== 'fast') return
  const f = getFund()
  const batch = f.batches.find(b => b.applicationIds.includes(appId) && b.status === 'open')
  if (!batch) return
  const existing = batch.boardResolutionId ? getBoard().resolutions.find(r => r.id === batch.boardResolutionId && r.status === 'voting') : undefined
  if (existing?.fundItems?.some(i => i.fundApplicationId === appId)) return
  const resId = existing?.id ?? uid()
  const pending = (existing?.fundItems ?? []).filter(i => i.status === 'open' && !isDecline(i)).reduce((t, i) => t + i.amountRecommended, 0)
  // The envelope's "remaining" figure does not yet subtract waiting requests, so earlier items count here.
  const item = buildItem(appId, (existing?.fundItems?.length ?? 0) + 1, pending)
  if (!item) return
  const closes = batch.closesAt ?? new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 19)
  mutate(s => {
    const r = s.resolutions.find(x => x.id === resId)
    if (r) { r.fundItems!.push(item); return }
    s.resolutions.unshift({
      id: resId, kind: 'fund_decision', title: `Fund decision resolution, ${new Date().toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })}`, organiser: s.userId,
      motion: '<p>Requests to the Children\'s Theatre Investment Fund recommended by the Children\'s Theatre Advisory Council. Each request is a separate resolution. Declare your interests on each one before its paper opens.</p>',
      opens: nowISO(), closes, reminderHours: 48, voters: [], docs: [], status: 'voting', outcome: '', ballots: [], comments: [], fundItems: [item],
    })
  })
  if (!batch.boardResolutionId) mutateFund(s => { const b = s.batches.find(x => x.id === batch.id); if (b) b.boardResolutionId = resId })
  settle(resId)
  const r = getBoard().resolutions.find(x => x.id === resId)!
  sendEmail('Fund decision resolution open', item.eligibleVotersSnapshot, `${r.title}: voting is open on ${r.fundItems!.length} ${r.fundItems!.length === 1 ? 'request' : 'requests'}. Declare on each item, then vote.`, { resolutionId: resId })
  log('Fund decisions', `Opened item ${item.number} of ${r.title} for voting`)
}
afterSubmitHooks.push(onSubmitted)

/**
 * Meeting route: place a Fund decision item on the agenda of the next Board meeting
 * whose agenda is still a draft. The item shows the organisation and project title
 * only. The paper, amount and recommendation stay behind each director's declaration
 * (plan section 6.5), and the outcome is recorded from the certified minute.
 */
function onPlacedOnAgenda(appId: string, route: 'fast' | 'meeting') {
  if (route !== 'meeting') return
  const app = findApp(appId)
  if (!app) return
  const board = getBoard()
  const next = board.meetings.filter(m => !m.committeeId && m.date >= todayISO() && (m.stage === 'none' || m.stage === 'draft_agenda')).sort((a, b) => a.date.localeCompare(b.date))[0]
  if (!next) { toast('No upcoming Board meeting with a draft agenda. Add the item when the next agenda is drafted.'); return }
  const title = `Fund decision: ${app.card.organisationName}, ${app.card.projectTitle}`.slice(0, 75)
  if (next.sections.some(sec => sec.items.some(i => i.title === title))) return
  mutate(s => {
    const m = s.meetings.find(x => x.id === next.id)!
    const sec = m.sections.find(x => /business|decision|matters/i.test(x.title)) ?? m.sections[Math.max(0, m.sections.length - 1)]
    sec.items.push({
      id: uid(), type: 'standard', title, purpose: 'decision', presenters: [s.userId], duration: 10, docs: [], minutes: [],
      description: `<p>Children's Theatre Investment Fund decision (${app.reference}). Recommended by the Children's Theatre Advisory Council. Each director declares on this request before its paper opens; a director with a conflict leaves the meeting for this item. The company secretary records the outcome from the certified minute.</p>`,
    })
    m.agendaLog.push({ at: nowISO(), by: s.userId, text: `Added Fund decision item: ${app.reference}` })
  })
  log('Fund decisions', `Placed ${app.reference} on the agenda of ${next.title}`)
}
afterSubmitHooks.push(onPlacedOnAgenda)

/**
 * Close any item whose result is final, copy outcomes to the Fund, and keep the
 * resolution's status and "still to act" list in step. Never waits for the deadline.
 */
function settle(resId: string) {
  const board = getBoard()
  const quorum = quorumCount(board.people, board.settings.quorumPct)
  const closed: { item: FundResolutionItem; title: string }[] = []
  mutate(s => {
    const r = s.resolutions.find(x => x.id === resId)
    if (!r?.fundItems) return
    r.fundItems.forEach(item => {
      if (item.status === 'closed') return
      const elig = eligibleNow(item)
      const counted = countedBallots(item)
      let outcome: FundResolutionItem['outcome']
      let note = ''
      const against = counted.find(b => b.choice === 'not_approve' || b.choice === 'take_to_meeting')
      if (elig.length < quorum) { outcome = 'to_meeting'; note = `Fewer directors free of a conflict (${elig.length}) than a quorum (${quorum}). The company secretary follows the constitution at the next Board meeting.` }
      else if (against) { outcome = 'to_meeting'; note = against.choice === 'take_to_meeting' ? 'A director asked to take it to a meeting.' : 'A director did not approve it. A split circular is not treated as a decline.' }
      else if (elig.every(p => counted.some(b => b.personId === p))) {
        const approvals = counted.filter(b => b.choice === 'approve').length
        if (approvals >= quorum) { outcome = 'approved'; note = `Approved by every eligible director who voted (${approvals} approve, ${counted.length - approvals} abstain).` }
        else { outcome = 'to_meeting'; note = `Only ${approvals} ${approvals === 1 ? 'director' : 'directors'} approved, fewer than a quorum. It goes to the next Board meeting.` }
      }
      if (outcome) {
        item.status = 'closed'; item.outcome = outcome; item.outcomeNote = note; item.closedAt = nowISO()
        closed.push({ item: current(item), title: r.title })
      }
    })
    const open = r.fundItems.filter(i => i.status === 'open')
    // For this kind, voters is the list of directors who still have something to do.
    r.voters = boardMembers(s.people).map(p => p.id).filter(p => open.some(i => {
      const st = directorStatus(i, p)
      return st === 'none' || (st === 'clear' && !i.ballots.some(b => b.personId === p && !b.setAside))
    }))
    if (!open.length) {
      r.status = 'closed'; r.decisionDate = todayISO()
      r.outcome = r.fundItems.every(i => i.outcome === 'approved') ? 'approved' : ''
    }
  })
  closed.forEach(({ item, title }) => flowBack(item, title))
  if (closed.length) {
    const r = getBoard().resolutions.find(x => x.id === resId)!
    mutateFund(s => s.batches.forEach(b => { if (b.boardResolutionId === resId && r.status === 'closed') b.status = 'closed' }))
  }
}

/** Copy a closed item's outcome back to the Fund (record-fund-decision). */
function flowBack(item: FundResolutionItem, title: string) {
  const ref = `${title}, item ${item.number}, closed ${fmtDate(item.closedAt)}`
  if (item.outcome === 'approved') {
    const outcome = item.recommendation === 'decline' ? 'declined' : item.recommendation === 'defer' ? 'deferred' : 'approved'
    writeBoardDecision(item.fundApplicationId, { outcome, amount: outcome === 'approved' ? item.amountRecommended : 0, conditions: outcome === 'approved' ? item.conditions : '', reasons: item.reasons,
      method: 'fund_resolution', sourceRef: ref }, 'system')
    return
  }
  // Taken to a meeting: the request stays with the Board on the meeting route.
  mutateFund(s => {
    const a = s.applications.find(x => x.id === item.fundApplicationId)
    if (!a || a.state !== 'with_board') return
    a.route = 'meeting'
    a.events.push({ id: uid(), at: nowISO(), actor: 'system', text: `${ref}: moved to the next Board meeting. The Board will decide it there.` })
    s.batches.forEach(b => { b.applicationIds = b.boardResolutionId && b.applicationIds.includes(a.id) && b.applicationIds.length > 1 ? b.applicationIds.filter(x => x !== a.id) : b.applicationIds })
    if (!s.batches.some(b => b.route === 'meeting' && b.applicationIds.includes(a.id))) s.batches.push({ id: uid(), route: 'meeting', applicationIds: [a.id], status: 'sent' })
  })
}

const findRes = (resId: string) => getBoard().resolutions.find(r => r.id === resId)
const findItem = (resId: string, itemId: string) => findRes(resId)?.fundItems?.find(i => i.id === itemId)
const refuse = (t: string): false => { toast(t); return false }

/** A director declares on one item before its paper opens. Append-only. */
export function declareOnItem(resId: string, itemId: string, choice: DeclChoice, category?: ConflictCategory, description?: string): boolean {
  const me = meId(), item = findItem(resId, itemId)
  if (!item) return false
  if (item.status === 'closed') return refuse('This item has closed.')
  const st = directorStatus(item, me)
  if (st === 'not_voter') return refuse('Only directors on this resolution declare on its items.')
  if (st === 'excluded') return refuse('You have stepped out of this item.')
  if (st === 'unsure') return refuse('Your "Unsure" declaration is with the Chair.')
  if (st === 'clear' && choice === 'no_conflict') return true
  if (choice === 'step_out' && !category) return refuse('Choose a category for the conflict.')
  const late = st === 'clear'
  mutate(s => {
    const it = s.resolutions.find(r => r.id === resId)!.fundItems!.find(i => i.id === itemId)!
    it.declarations.push({ id: uid(), personId: me, choice, category, description: description?.trim() || undefined, at: nowISO() })
    if (late) {
      it.ballots.forEach(b => { if (b.personId === me) b.setAside = 'Set aside: the director declared a conflict after voting.' })
      it.reviewNote = `${personName(me)} declared "${choice === 'step_out' ? 'Conflict: I will step out' : 'Unsure'}" after seeing the paper. The company secretary reviews the item.`
    }
  })
  log('Fund decisions', `Declared "${choice === 'no_conflict' ? 'No conflict' : choice === 'step_out' ? 'Conflict: I will step out' : 'Unsure'}" on item ${item.number}`)
  settle(resId)
  toast(choice === 'no_conflict' ? 'Declaration recorded. The paper is open to you.' : choice === 'step_out' ? 'Declaration recorded. You have stepped out of this item and will not vote on it.' : 'Declaration recorded. The Chair has been asked to resolve it.')
  return true
}

/** The Chair resolves a director's "Unsure" (the Deputy Chair when it is the Chair's own). */
export function resolveDirectorUnsure(resId: string, itemId: string, declId: string, resolution: 'no_conflict' | 'step_out', note: string): boolean {
  const me = meId(), people = getBoard().people, item = findItem(resId, itemId)
  const d = item?.declarations.find(x => x.id === declId)
  if (!item || !d || d.choice !== 'unsure' || d.resolution) return false
  if (d.personId === me) return refuse('You cannot resolve your own declaration.')
  const declarantIsChair = people.find(p => p.id === d.personId)?.access === 'chair'
  const meP = people.find(p => p.id === me)
  const allowed = declarantIsChair ? meP?.position === 'Deputy Chair' : meP?.access === 'chair'
  if (!allowed) return refuse(declarantIsChair ? 'The Deputy Chair resolves the Chair\'s declaration.' : 'Only the Chair resolves a director\'s "Unsure" declaration.')
  if (!note.trim()) return refuse('Add a resolution note.')
  mutate(s => {
    const x = s.resolutions.find(r => r.id === resId)!.fundItems!.find(i => i.id === itemId)!.declarations.find(y => y.id === declId)!
    x.resolution = resolution; x.resolvedBy = me; x.resolvedAt = nowISO(); x.resolutionNote = note.trim()
  })
  log('Fund decisions', `Resolved an "Unsure" declaration by ${personName(d.personId)} on item ${item.number}`)
  settle(resId)
  toast('Declaration resolved.')
  return true
}

/** Submit a director's votes, item by item. Only items they have declared clear on. */
export function castFundVotes(resId: string, votes: { itemId: string; choice: FundBallotChoice; reason?: string }[]): boolean {
  const me = meId(), r = findRes(resId)
  if (!r?.fundItems) return false
  if (!votes.length) return refuse('Choose a vote on at least one item.')
  for (const v of votes) {
    const it = r.fundItems.find(i => i.id === v.itemId)
    if (!it || it.status === 'closed') return refuse('One of these items has already closed.')
    if (directorStatus(it, me) !== 'clear') return refuse(`Declare "No conflict" on item ${it.number} before voting.`)
    if (it.ballots.some(b => b.personId === me && !b.setAside)) return refuse(`You have already voted on item ${it.number}.`)
    if ((v.choice === 'not_approve' || v.choice === 'take_to_meeting') && !v.reason?.trim()) return refuse(`Add a short reason on item ${it.number}. It goes to the Board meeting with the request.`)
  }
  mutate(s => {
    const x = s.resolutions.find(y => y.id === resId)!
    votes.forEach(v => x.fundItems!.find(i => i.id === v.itemId)!.ballots.push({ personId: me, choice: v.choice, reason: v.reason?.trim() || undefined, at: nowISO() }))
  })
  log('Fund decisions', `Voted on ${votes.length} ${votes.length === 1 ? 'item' : 'items'} of ${r.title}`)
  settle(resId)
  const after = findRes(resId)!
  toast(after.status === 'closed' ? 'Votes recorded. The resolution has closed and the outcomes have gone to the Fund.' : `Votes recorded on ${votes.length} ${votes.length === 1 ? 'item' : 'items'}.`)
  return true
}

/** Company secretary: remind eligible directors who have not finished. Excluded directors get nothing. */
export function remindDirectors(resId: string) {
  const r = findRes(resId)
  if (!r || !r.voters.length) return refuse('Every eligible director has acted.')
  sendEmail('Fund decision resolution reminder', r.voters, `Reminder: ${r.title} closes ${fmtDate(r.closes)}. Please declare and vote on the items waiting for you.`, { resolutionId: r.id })
  return true
}
