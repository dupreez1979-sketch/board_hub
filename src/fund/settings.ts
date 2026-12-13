// Fund settings (build step 4, plan section 10.4): versioned criteria sets and
// stage settings, and an append-only settings change log. The Fund manager edits a
// draft; the company secretary puts a version in force only with a Board approval
// reference, because the Board approves every version. A version fixed on any
// application is never edited: changes make a new version.
import { fmtDate, nowISO, todayISO, uid } from '../lib'
import { toast } from '../store'
import type { CriteriaSet, Criterion, FundStage, SettingsChange, StageSettings } from './types'
import { STAGE_NAME, fundCan, getFund, logFund, meId, mutateFund, refuse } from './store'

const managerOnly = () => fundCan(meId(), 'fundManager') || refuse('Only the Fund manager edits draft settings.')
const bridgeOnly = () => fundCan(meId(), 'boardBridge') || refuse('Only the company secretary puts a version in force, after the Board approves it.')

const dayBefore = (iso: string) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10) }

type Versioned = { id: string; version: number; status: CriteriaSet['status']; effectiveFrom?: string }

/** What a version is today, worked out from its status and dates. */
export function versionState(row: Versioned, all: Versioned[]): { label: string; tone: string; key: 'draft' | 'scheduled' | 'in_force' | 'superseded' } {
  if (row.status === 'draft') return { label: 'Draft', tone: 'yellow', key: 'draft' }
  const today = todayISO()
  const live = all.filter(r => (r.status === 'in_force' || r.status === 'approved') && (r.effectiveFrom ?? '') <= today).sort((a, b) => b.version - a.version)[0]
  if (live?.id === row.id) return { label: 'In force', tone: 'teal', key: 'in_force' }
  if ((row.status === 'approved' || row.status === 'in_force') && (row.effectiveFrom ?? '') > today) return { label: `Approved, in force from ${fmtDate(row.effectiveFrom)}`, tone: 'blue', key: 'scheduled' }
  return { label: 'Superseded', tone: 'outline', key: 'superseded' }
}

const change = (what: string, from: string, to: string): SettingsChange => ({ id: uid(), at: nowISO(), by: meId(), what, from: from || 'None', to: to || 'None' })
const short = (t: string, n = 90) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t)

/** Applications that have a version fixed on them. */
export const usedBy = (field: 'criteriaSetId' | 'stageSettingsId', id: string) => getFund().applications.filter(a => a[field] === id).length

// ---------- criteria ----------
export function createCriteriaDraft(): string | false {
  if (!managerOnly()) return false
  const f = getFund()
  if (f.criteriaSets.some(c => c.status === 'draft')) return refuse('There is already a draft criteria version. Edit that one.')
  const base = [...f.criteriaSets].filter(c => c.status !== 'draft').sort((a, b) => b.version - a.version)[0]
  const version = Math.max(...f.criteriaSets.map(c => c.version)) + 1
  const id = uid()
  mutateFund(s => {
    s.criteriaSets.push({ ...structuredClone(base), id, version, status: 'draft', effectiveFrom: undefined, effectiveTo: undefined, approvedByRef: undefined, changeNote: '',
      criteria: base.criteria.map(c => ({ ...structuredClone(c), id: uid() })) })
    s.settingsChanges.unshift(change(`Criteria set version ${version}`, 'None', `Draft created from version ${base.version}`))
  })
  logFund('Settings', `Created criteria draft version ${version}`)
  toast(`Draft version ${version} created from version ${base.version}.`)
  return id
}

export function validateCriteria(cs: CriteriaSet): string | undefined {
  if (!cs.criteria.length) return 'Add at least one criterion.'
  for (const c of cs.criteria) {
    if (!c.code.trim() || !c.label.trim()) return 'Every criterion needs a code and wording.'
    if (!c.guidance.trim()) return `Add guidance for "${c.label}".`
    if (!(c.weight > 0)) return `The weight of "${c.label}" must be more than 0.`
    if (!c.stages.length) return `Choose at least one stage for "${c.label}".`
    for (let n = cs.scaleMin; n <= cs.scaleMax; n++) if (!c.descriptors[n]?.trim()) return `Add the descriptor for score ${n} on "${c.label}".`
  }
  const codes = cs.criteria.map(c => c.code.trim().toUpperCase())
  if (new Set(codes).size !== codes.length) return 'Each criterion needs its own code.'
  for (const st of ['development', 'presentation'] as FundStage[]) if (!cs.criteria.some(c => c.stages.includes(st))) return `${STAGE_NAME[st]} has no criteria. Scored stages need at least one.`
  return undefined
}

function diffCriteria(before: CriteriaSet, after: CriteriaSet): SettingsChange[] {
  const v = `Criteria v${after.version}`
  const out: SettingsChange[] = []
  if (before.changeNote !== after.changeNote) out.push(change(`${v}: change note`, short(before.changeNote), short(after.changeNote)))
  const byId = (cs: CriteriaSet) => new Map(cs.criteria.map(c => [c.id, c]))
  const b = byId(before), a = byId(after)
  after.criteria.forEach(c => {
    const old = b.get(c.id)
    if (!old) { out.push(change(`${v}: criterion added`, 'None', `${c.code} ${c.label}`)); return }
    const name = `${v}, ${c.code}`
    if (old.code !== c.code) out.push(change(`${name}: code`, old.code, c.code))
    if (old.label !== c.label) out.push(change(`${name}: wording`, old.label, c.label))
    if (old.guidance !== c.guidance) out.push(change(`${name}: guidance`, short(old.guidance), short(c.guidance)))
    if (old.weight !== c.weight) out.push(change(`${name}: weight`, String(old.weight), String(c.weight)))
    if (old.stages.join() !== c.stages.join()) out.push(change(`${name}: stages`, old.stages.map(x => STAGE_NAME[x]).join(', '), c.stages.map(x => STAGE_NAME[x]).join(', ')))
    for (let n = after.scaleMin; n <= after.scaleMax; n++) if ((old.descriptors[n] ?? '') !== (c.descriptors[n] ?? '')) out.push(change(`${name}: score ${n} descriptor`, short(old.descriptors[n] ?? ''), short(c.descriptors[n] ?? '')))
  })
  before.criteria.forEach(c => { if (!a.has(c.id)) out.push(change(`${v}: criterion removed`, `${c.code} ${c.label}`, 'None')) })
  const order = (cs: CriteriaSet) => cs.criteria.filter(c => b.has(c.id) && a.has(c.id)).map(c => c.code).join(', ')
  if (order(before) !== order(after)) out.push(change(`${v}: order`, order(before), order(after)))
  return out
}

export function saveCriteriaDraft(next: CriteriaSet): boolean {
  if (!managerOnly()) return false
  const f = getFund(), cur = f.criteriaSets.find(c => c.id === next.id)
  if (!cur || cur.status !== 'draft') return refuse('Only a draft version can be edited. Versions in force or past are read only.')
  const err = validateCriteria(next)
  if (err) return refuse(err)
  const changes = diffCriteria(cur, next)
  if (!changes.length) return refuse('No changes to save.')
  mutateFund(s => {
    const i = s.criteriaSets.findIndex(c => c.id === next.id)
    s.criteriaSets[i] = structuredClone(next)
    s.settingsChanges.unshift(...changes)
  })
  logFund('Settings', `Saved criteria draft version ${next.version} (${changes.length} ${changes.length === 1 ? 'change' : 'changes'})`)
  toast(`Draft saved. ${changes.length} ${changes.length === 1 ? 'change' : 'changes'} added to the change log.`)
  return true
}

export function discardCriteriaDraft(id: string): boolean {
  if (!managerOnly()) return false
  const cs = getFund().criteriaSets.find(c => c.id === id)
  if (!cs || cs.status !== 'draft') return false
  mutateFund(s => { s.criteriaSets = s.criteriaSets.filter(c => c.id !== id); s.settingsChanges.unshift(change(`Criteria set version ${cs.version}`, 'Draft', 'Draft deleted')) })
  toast(`Draft version ${cs.version} deleted.`)
  return true
}

/** Put a criteria version in force. Needs the Board's approval reference and an effective date. */
export function putCriteriaInForce(id: string, approvedByRef: string, effectiveFrom: string): boolean {
  if (!bridgeOnly()) return false
  const f = getFund(), cs = f.criteriaSets.find(c => c.id === id)
  if (!cs || cs.status !== 'draft') return refuse('Only a draft version can be put in force.')
  if (!approvedByRef.trim()) return refuse('Add the Board approval reference. The Board approves every criteria version.')
  if (!effectiveFrom) return refuse('Choose the date the version takes effect.')
  const err = validateCriteria(cs)
  if (err) return refuse(err)
  const current = f.criteriaSets.filter(c => c.status === 'in_force' || c.status === 'approved').sort((a, b) => b.version - a.version)[0]
  if (current?.effectiveFrom && effectiveFrom <= current.effectiveFrom) return refuse(`The effective date must be after ${fmtDate(current.effectiveFrom)}, when version ${current.version} took effect.`)
  const now = effectiveFrom <= todayISO()
  mutateFund(s => {
    s.criteriaSets.forEach(c => {
      if (c.id === id) { c.status = now ? 'in_force' : 'approved'; c.approvedByRef = approvedByRef.trim(); c.effectiveFrom = effectiveFrom }
      else if (c.status === 'in_force' || c.status === 'approved') { c.effectiveTo = dayBefore(effectiveFrom); if (now) c.status = 'superseded' }
    })
    s.settingsChanges.unshift(change(`Criteria set version ${cs.version}`, 'Draft', `${now ? 'In force' : 'Approved'} from ${fmtDate(effectiveFrom)} (${approvedByRef.trim()})`))
    if (current && now) s.settingsChanges.unshift(change(`Criteria set version ${current.version}`, 'In force', `Superseded from ${fmtDate(effectiveFrom)}`))
  })
  logFund('Settings', `Put criteria version ${cs.version} in force from ${fmtDate(effectiveFrom)}`)
  toast(now ? `Version ${cs.version} is in force. Applications already received keep the version fixed on them.` : `Version ${cs.version} is approved and takes effect on ${fmtDate(effectiveFrom)}.`)
  return true
}

export const blankCriterion = (cs: CriteriaSet): Criterion => {
  const descriptors: Record<number, string> = {}
  for (let n = cs.scaleMin; n <= cs.scaleMax; n++) descriptors[n] = ''
  return { id: uid(), code: '', label: '', guidance: '', weight: 1, stages: ['development', 'presentation'], descriptors }
}

// ---------- stage settings ----------
export function createStageDraft(stage: FundStage): string | false {
  if (!managerOnly()) return false
  const f = getFund()
  const rows = f.stageSettings.filter(x => x.stage === stage)
  if (rows.some(x => x.status === 'draft')) return refuse(`There is already a draft of the ${STAGE_NAME[stage]} settings.`)
  const base = [...rows].filter(x => x.status !== 'draft').sort((a, b) => b.version - a.version)[0]
  const version = Math.max(...rows.map(x => x.version)) + 1
  const id = uid()
  mutateFund(s => {
    s.stageSettings.push({ ...structuredClone(base), id, version, status: 'draft', effectiveFrom: undefined, approvedByRef: undefined })
    s.settingsChanges.unshift(change(`${STAGE_NAME[stage]} settings version ${version}`, 'None', `Draft created from version ${base.version}`))
  })
  logFund('Settings', `Created ${STAGE_NAME[stage]} settings draft version ${version}`)
  toast(`Draft version ${version} of the ${STAGE_NAME[stage]} settings created.`)
  return id
}

export function validateStage(st: StageSettings): string | undefined {
  if (st.assessorsAssigned < 1) return 'Assign at least one assessor.'
  if (st.minResponses < 1 || st.minResponses > st.assessorsAssigned) return 'Minimum responses must be between 1 and the number of assessors assigned.'
  if (st.recommendationRule.kind === 'counts' && ((st.recommendationRule.minRecommend ?? 0) < 1 || (st.recommendationRule.minRecommend ?? 0) > st.assessorsAssigned)) return 'The number of "Recommend" views needed must be between 1 and the number of assessors.'
  if (st.recommendationRule.kind === 'average' && st.method !== 'scored') return 'An average score rule needs the scored method.'
  if (st.minAmount <= 0 || st.maxAmount <= st.minAmount) return 'The highest amount must be more than the lowest amount.'
  if (st.fastRouteEligible && (!st.fastRouteMaxAmount || st.fastRouteMaxAmount > st.maxAmount)) return 'Set a fast route limit no higher than the highest amount.'
  if (st.responseDays < 1 || st.replyTargetDays < 1) return 'Deadlines must be at least one business day.'
  if (st.stage === 'seed' && ((st.batchTriggerCount ?? 3) < 1 || (st.batchTriggerDays ?? 10) < 1)) return 'A Seed batch needs at least one recommendation and at least one business day.'
  if (st.stage !== 'seed' && ((st.pitchMinPanel ?? 2) < 1 || (st.pitchMinPanel ?? 2) > st.assessorsAssigned)) return 'Panel members needed at a pitch must be between 1 and the number of assessors assigned.'
  return undefined
}

const FIELD_LABEL: Partial<Record<keyof StageSettings, string>> = {
  method: 'method', assessorsAssigned: 'assessors assigned', minResponses: 'minimum responses', splitHandling: 'split handling', responseDays: 'assessment deadline (business days)',
  replyTargetDays: 'fit reply target (business days)', minAmount: 'lowest amount', maxAmount: 'highest amount', conversationRequired: 'conversation required',
  fastRouteEligible: 'fast route', fastRouteMaxAmount: 'fast route limit', seeOthersBeforeSubmit: 'members see others before submitting', pitchPrompts: 'pitch prompts',
  batchTriggerCount: 'Seed batch: final recommendations', batchTriggerDays: 'Seed batch: business days after the oldest',
  pitchMinPanel: 'panel members needed at a pitch',
}
const show = (v: unknown) => Array.isArray(v) ? v.join(' | ') : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : v === undefined || v === '' ? 'None' : String(v)
export const ruleWords = (st: StageSettings) => st.recommendationRule.kind === 'counts' ? `At least ${st.recommendationRule.minRecommend} recommend`
  : st.recommendationRule.kind === 'unanimous' ? 'Everyone who responds recommends' : `Average at least ${st.recommendationRule.minAverage}, no criterion below ${st.recommendationRule.minCriterion}`

export function saveStageDraft(next: StageSettings): boolean {
  if (!managerOnly()) return false
  const cur = getFund().stageSettings.find(x => x.id === next.id)
  if (!cur || cur.status !== 'draft') return refuse('Only a draft version can be edited.')
  const err = validateStage(next)
  if (err) return refuse(err)
  const v = `${STAGE_NAME[next.stage]} settings v${next.version}`
  const changes: SettingsChange[] = []
  ;(Object.keys(FIELD_LABEL) as (keyof StageSettings)[]).forEach(k => { if (show(cur[k]) !== show(next[k])) changes.push(change(`${v}: ${FIELD_LABEL[k]}`, show(cur[k]), show(next[k]))) })
  if (ruleWords(cur) !== ruleWords(next)) changes.push(change(`${v}: recommendation rule`, ruleWords(cur), ruleWords(next)))
  if (!changes.length) return refuse('No changes to save.')
  mutateFund(s => { const i = s.stageSettings.findIndex(x => x.id === next.id); s.stageSettings[i] = structuredClone(next); s.settingsChanges.unshift(...changes) })
  logFund('Settings', `Saved ${v} (${changes.length} ${changes.length === 1 ? 'change' : 'changes'})`)
  toast(`Draft saved. ${changes.length} ${changes.length === 1 ? 'change' : 'changes'} added to the change log.`)
  return true
}

export function discardStageDraft(id: string): boolean {
  if (!managerOnly()) return false
  const st = getFund().stageSettings.find(x => x.id === id)
  if (!st || st.status !== 'draft') return false
  mutateFund(s => { s.stageSettings = s.stageSettings.filter(x => x.id !== id); s.settingsChanges.unshift(change(`${STAGE_NAME[st.stage]} settings version ${st.version}`, 'Draft', 'Draft deleted')) })
  toast('Draft deleted.')
  return true
}

export function putStageInForce(id: string, approvedByRef: string, effectiveFrom: string): boolean {
  if (!bridgeOnly()) return false
  const f = getFund(), st = f.stageSettings.find(x => x.id === id)
  if (!st || st.status !== 'draft') return refuse('Only a draft version can be put in force.')
  if (!approvedByRef.trim()) return refuse('Add the Board approval reference. The Board approves every settings version.')
  if (!effectiveFrom) return refuse('Choose the date the version takes effect.')
  const err = validateStage(st)
  if (err) return refuse(err)
  const current = f.stageSettings.filter(x => x.stage === st.stage && (x.status === 'in_force' || x.status === 'approved')).sort((a, b) => b.version - a.version)[0]
  if (current?.effectiveFrom && effectiveFrom <= current.effectiveFrom) return refuse(`The effective date must be after ${fmtDate(current.effectiveFrom)}.`)
  const now = effectiveFrom <= todayISO()
  mutateFund(s => {
    s.stageSettings.forEach(x => {
      if (x.id === id) { x.status = now ? 'in_force' : 'approved'; x.approvedByRef = approvedByRef.trim(); x.effectiveFrom = effectiveFrom }
      else if (x.stage === st.stage && now && x.status === 'in_force') x.status = 'superseded'
    })
    s.settingsChanges.unshift(change(`${STAGE_NAME[st.stage]} settings version ${st.version}`, 'Draft', `${now ? 'In force' : 'Approved'} from ${fmtDate(effectiveFrom)} (${approvedByRef.trim()})`))
  })
  logFund('Settings', `Put ${STAGE_NAME[st.stage]} settings version ${st.version} in force from ${fmtDate(effectiveFrom)}`)
  toast(now ? `${STAGE_NAME[st.stage]} settings version ${st.version} is in force for new applications.` : `Approved. It takes effect on ${fmtDate(effectiveFrom)}.`)
  return true
}
