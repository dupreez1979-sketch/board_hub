// Fund settings (build step 4): criteria versions, stage settings versions per
// stage, and the settings change log. Version 1 of the criteria is in force and
// version 2 is a draft. The Fund manager edits drafts; the company secretary puts a
// version in force only with the Board's approval reference and an effective date.
// Versions in force or past are read only.
import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { fmtDate, fmtDateTime, todayISO } from '../../lib'
import { Check, Empty, Field, Page, Tabs, Tag, confirmDialog } from '../../ui'
import { toast } from '../../store'
import type { CriteriaSet, FundStage, StageSettings } from '../types'
import { STAGE_NAME, batchRuleWords, money, nameOf, useFund, useFundCan } from '../store'
import {
  blankCriterion, createCriteriaDraft, createStageDraft, discardCriteriaDraft, discardStageDraft, putCriteriaInForce, putStageInForce, ruleWords, saveCriteriaDraft,
  saveStageDraft, usedBy, versionState,
} from '../settings'

type TabId = 'criteria' | 'stages' | 'log'
const STAGES: FundStage[] = ['seed', 'development', 'presentation']

export default function SettingsPage() {
  const f = useFund()
  const can = useFundCan()
  const manager = can('fundManager')
  const [tab, setTab] = useState<TabId>('criteria')
  const [stage, setStage] = useState<FundStage>('seed')
  const sortedCriteria = [...f.criteriaSets].sort((a, b) => b.version - a.version)
  const [critId, setCritId] = useState(() => (sortedCriteria.find(c => versionState(c, f.criteriaSets).key === 'in_force') ?? sortedCriteria[0]).id)
  const stageRows = f.stageSettings.filter(x => x.stage === stage).sort((a, b) => b.version - a.version)
  const [stageId, setStageId] = useState<string>('')
  const shownStage = stageRows.find(x => x.id === stageId) ?? stageRows.find(x => versionState(x, stageRows).key === 'in_force') ?? stageRows[0]
  const crit = f.criteriaSets.find(c => c.id === critId) ?? sortedCriteria[0]

  const hasCritDraft = f.criteriaSets.some(c => c.status === 'draft')
  const hasStageDraft = stageRows.some(x => x.status === 'draft')
  const main = manager && tab === 'criteria' && !hasCritDraft ? { label: 'Create draft version', run: () => { const id = createCriteriaDraft(); if (id) setCritId(id) } }
    : manager && tab === 'stages' && !hasStageDraft ? { label: 'Create draft version', run: () => { const id = createStageDraft(stage); if (id) setStageId(id) } } : null

  return (
    <Page title="Settings" sub="Assessment criteria and stage settings are versioned. The Board approves every version; the version in force when an application is received stays fixed on it."
      actions={main && <button className="btn" onClick={main.run}>{main.label}</button>}>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'criteria', label: 'Criteria', count: f.criteriaSets.length }, { id: 'stages', label: 'Stage settings' }, { id: 'log', label: 'Change log', count: f.settingsChanges.length }]} />

      {tab === 'criteria' && (
        <div className="set-grid">
          <VersionList rows={sortedCriteria} all={f.criteriaSets} selected={crit.id} onPick={setCritId} used={id => usedBy('criteriaSetId', id)} />
          <CriteriaView key={crit.id + crit.status} cs={crit} />
        </div>
      )}

      {tab === 'stages' && (
        <>
          <div className="chips" style={{ marginBottom: 14 }} role="tablist" aria-label="Stage">
            {STAGES.map(s => <button key={s} role="tab" aria-selected={stage === s} className={`chip ${stage === s ? 'on' : ''}`} onClick={() => { setStage(s); setStageId('') }}>{STAGE_NAME[s]}</button>)}
          </div>
          <div className="set-grid">
            <VersionList rows={stageRows} all={stageRows} selected={shownStage.id} onPick={setStageId} used={id => usedBy('stageSettingsId', id)} />
            <StageView key={shownStage.id + shownStage.status} st={shownStage} />
          </div>
        </>
      )}

      {tab === 'log' && <ChangeLog />}
    </Page>
  )
}

function VersionList({ rows, all, selected, onPick, used }: { rows: (CriteriaSet | StageSettings)[]; all: (CriteriaSet | StageSettings)[]; selected: string; onPick: (id: string) => void; used: (id: string) => number }) {
  return (
    <div className="card flush pop set-versions">
      <div className="card-h"><h3>Versions</h3></div>
      {rows.map(r => {
        const vs = versionState(r, all)
        const n = used(r.id)
        return (
          <button key={r.id} className={`set-v ${r.id === selected ? 'on' : ''}`} onClick={() => onPick(r.id)} aria-current={r.id === selected ? 'true' : undefined}>
            <span className="row wrap" style={{ justifyContent: 'space-between', width: '100%', gap: 6 }}><span className="bold" style={{ whiteSpace: 'nowrap' }}>Version {r.version}</span><Tag tone={vs.tone}>{vs.label}</Tag></span>
            <span className="tiny muted">{r.effectiveFrom ? `From ${fmtDate(r.effectiveFrom)}` : 'Not yet approved'}{n ? ` · fixed on ${n} ${n === 1 ? 'application' : 'applications'}` : ''}</span>
          </button>
        )
      })}
    </div>
  )
}

function VersionHead({ row, all, used, note }: { row: CriteriaSet | StageSettings; all: (CriteriaSet | StageSettings)[]; used: number; note?: string }) {
  const vs = versionState(row, all)
  return (
    <div className="stack tight">
      <div className="row wrap" style={{ gap: 8 }}><h3 style={{ fontSize: 17 }}>Version {row.version}</h3><Tag tone={vs.tone}>{vs.label}</Tag></div>
      <div className="small muted">
        {row.effectiveFrom ? `Effective from ${fmtDate(row.effectiveFrom)}` : 'No effective date yet'}
        {'effectiveTo' in row && row.effectiveTo ? ` to ${fmtDate(row.effectiveTo)}` : ''}
        {row.approvedByRef ? ` · Board approval: ${row.approvedByRef}` : ' · Not yet approved by the Board'}
      </div>
      {note && <div className="small">{note}</div>}
      {vs.key !== 'draft' && <div className="alert small"><span>Read only.{used ? ` Fixed on ${used} ${used === 1 ? 'application' : 'applications'}, so it is never edited.` : ''} Changes are made in a new draft version.</span></div>}
    </div>
  )
}

/** Board approval reference and effective date, then "Put in force". Company secretary only. */
function PutInForce({ onPut, what }: { onPut: (ref: string, from: string) => boolean; what: string }) {
  const can = useFundCan()
  const [ref, setRef] = useState('')
  const [from, setFrom] = useState(todayISO())
  const bridge = can('boardBridge')
  if (!bridge) return (
    <div className="card pop stack tight set-put">
      <h3 style={{ fontSize: 15 }}>Next: Board approval</h3>
      <div className="small">Take this draft of the {what} to the Board. Once the Board approves it, the company secretary puts it in force with the approval reference. Applications already received keep the version fixed on them.</div>
      <div><button className="btn ghost small" onClick={() => toast('The company secretary has been told this draft is ready for the Board.')}>Tell the company secretary it is ready</button></div>
    </div>
  )
  return (
    <div className="card pop stack tight set-put">
      <h3 style={{ fontSize: 15 }}>Put this version in force</h3>
      <div className="small muted">After the Board approves the {what}. Applications already received keep the version fixed on them.</div>
      <div className="grid2">
        <Field label="Board approval reference" hint="Required. For example: Board meeting of 24 February 2027, item 6.1"><input type="text" value={ref} onChange={e => setRef(e.target.value)} /></Field>
        <Field label="Effective from"><input type="date" value={from} onChange={e => setFrom(e.target.value)} /></Field>
      </div>
      {<div><button className="btn ink small" disabled={!from} onClick={async () => {
        // Without a Board reference the store refuses and explains why; no confirmation is asked.
        if (!ref.trim()) { onPut(ref, from); return }
        if (await confirmDialog('Put this version in force?', `It takes effect on ${fmtDate(from)} for applications received from then. This is recorded in the change log with the Board approval reference.`, 'Put in force')) onPut(ref, from)
      }}>Put in force</button></div>}
    </div>
  )
}

// ---------- criteria ----------
function CriteriaView({ cs }: { cs: CriteriaSet }) {
  const f = useFund()
  const can = useFundCan()
  const editable = cs.status === 'draft' && can('fundManager')
  const [d, setD] = useState<CriteriaSet>(() => structuredClone(cs))
  useEffect(() => { setD(structuredClone(cs)) }, [cs])
  const dirty = JSON.stringify(d) !== JSON.stringify(cs)
  const used = usedBy('criteriaSetId', cs.id)
  const setC = (i: number, patch: Partial<CriteriaSet['criteria'][number]>) => setD({ ...d, criteria: d.criteria.map((c, k) => (k === i ? { ...c, ...patch } : c)) })
  const move = (i: number, dir: -1 | 1) => { const c = [...d.criteria]; const j = i + dir; if (j < 0 || j >= c.length) return; [c[i], c[j]] = [c[j], c[i]]; setD({ ...d, criteria: c }) }
  const scores = Array.from({ length: cs.scaleMax - cs.scaleMin + 1 }, (_, k) => cs.scaleMin + k)
  const row = editable ? d : cs

  return (
    <div className="stack">
      <div className="card pop stack">
        <VersionHead row={cs} all={f.criteriaSets} used={used} note={`Scale ${cs.scaleMin} to ${cs.scaleMax}. ${row.criteria.length} criteria.`} />
        {editable ? <Field label="Change note" hint="What changed and why. Goes to the Board with the version."><textarea rows={2} value={d.changeNote} onChange={e => setD({ ...d, changeNote: e.target.value })} /></Field>
          : cs.changeNote && <div className="small"><b>Change note.</b> {cs.changeNote}</div>}
        {cs.status === 'draft' && !can('fundManager') && <div className="small muted">Draft. The Fund manager edits drafts.</div>}
      </div>

      {row.criteria.map((c, i) => editable ? (
        <div key={c.id} className="card pop stack tight set-crit">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="tiny muted">Criterion {i + 1}</span>
            <span className="row" style={{ gap: 4 }}>
              <button className="iconbtn" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={16} /></button>
              <button className="iconbtn" aria-label="Move down" disabled={i === row.criteria.length - 1} onClick={() => move(i, 1)}><ArrowDown size={16} /></button>
              <button className="iconbtn" aria-label="Remove criterion" onClick={() => setD({ ...d, criteria: d.criteria.filter((_, k) => k !== i) })}><Trash2 size={16} /></button>
            </span>
          </div>
          <div className="set-crit-top">
            <Field label="Code"><input type="text" value={c.code} maxLength={8} onChange={e => setC(i, { code: e.target.value.toUpperCase() })} /></Field>
            <Field label="Wording"><input type="text" value={c.label} onChange={e => setC(i, { label: e.target.value })} /></Field>
            <Field label="Weight"><input type="number" min={0.5} step={0.5} value={c.weight} onChange={e => setC(i, { weight: Number(e.target.value) })} /></Field>
          </div>
          <Field label="Guidance for assessors"><textarea rows={2} value={c.guidance} onChange={e => setC(i, { guidance: e.target.value })} /></Field>
          <div className="row wrap" style={{ gap: 16 }}>
            <span className="small bold">Stages</span>
            {STAGES.map(s => <Check key={s} checked={c.stages.includes(s)} onChange={v => setC(i, { stages: v ? [...c.stages, s].filter((x, k, a) => a.indexOf(x) === k) : c.stages.filter(x => x !== s) })}>{STAGE_NAME[s]}</Check>)}
          </div>
          <div className="small bold">Score descriptors</div>
          {scores.map(n => (
            <div key={n} className="set-desc"><span className="set-score">{n}</span>
              <input type="text" aria-label={`Descriptor for score ${n}`} value={c.descriptors[n] ?? ''} onChange={e => setC(i, { descriptors: { ...c.descriptors, [n]: e.target.value } })} /></div>
          ))}
        </div>
      ) : (
        <div key={c.id} className="card pop stack tight">
          <div className="row wrap" style={{ gap: 8 }}><Tag tone="soft">{c.code}</Tag><span className="bold">{c.label}</span><span className="small muted">Weight {c.weight} · {c.stages.map(s => STAGE_NAME[s]).join(', ')}</span></div>
          <div className="small">{c.guidance}</div>
          <table className="tbl set-desc-tbl"><tbody>{scores.map(n => <tr key={n}><td className="num" style={{ width: 40 }}>{n}</td><td className="small">{c.descriptors[n]}</td></tr>)}</tbody></table>
        </div>
      ))}

      {editable && (
        <>
          <div><button className="btn ghost small" onClick={() => setD({ ...d, criteria: [...d.criteria, blankCriterion(d)] })}>Add criterion</button></div>
          <div className="set-savebar">
            <button className="btn" disabled={!dirty} onClick={() => saveCriteriaDraft(d)}>Save draft</button>
            <button className="btn ghost" disabled={!dirty} onClick={() => setD(structuredClone(cs))}>Undo changes</button>
            <button className="btn ghost right" onClick={async () => { if (await confirmDialog('Delete this draft?', 'The draft and its unsaved changes are removed. The change log keeps a record.', 'Delete draft')) discardCriteriaDraft(cs.id) }}>Delete draft</button>
            <span className="tiny muted" style={{ flexBasis: '100%' }}>{dirty ? 'Unsaved changes. Save the draft before it goes to the Board.' : 'No changes to save. Edit a field to change the draft.'}</span>
          </div>
        </>
      )}
      {cs.status === 'draft' && !dirty && <PutInForce what="criteria version" onPut={(ref, from) => putCriteriaInForce(cs.id, ref, from)} />}
    </div>
  )
}

// ---------- stage settings ----------
function StageView({ st }: { st: StageSettings }) {
  const f = useFund()
  const can = useFundCan()
  const editable = st.status === 'draft' && can('fundManager')
  const [d, setD] = useState<StageSettings>(() => structuredClone(st))
  useEffect(() => { setD(structuredClone(st)) }, [st])
  const dirty = JSON.stringify(d) !== JSON.stringify(st)
  const set = (p: Partial<StageSettings>) => setD({ ...d, ...p })
  const rows = f.stageSettings.filter(x => x.stage === st.stage)
  const used = usedBy('stageSettingsId', st.id)
  const num = (k: keyof StageSettings, label: string, hint?: string) => (
    <Field label={label} hint={hint}><input type="number" min={0} value={Number(d[k] ?? 0)} onChange={e => set({ [k]: Number(e.target.value) } as Partial<StageSettings>)} /></Field>
  )

  if (!editable) {
    const r = st
    return (
      <div className="stack">
        <div className="card pop stack"><VersionHead row={st} all={rows} used={used} />{st.status === 'draft' && <div className="small muted">Draft. The Fund manager edits drafts.</div>}</div>
        <div className="card flush pop">
          <div className="kv">
            <div className="k">Method</div><div>{r.method === 'scored' ? 'Scored against the criteria' : 'Recommendation only (Recommend, Do not recommend, More information needed)'}</div>
            <div className="k">Assessors assigned</div><div>{r.assessorsAssigned}</div>
            <div className="k">Minimum responses</div><div>{r.minResponses}</div>
            <div className="k">Recommendation rule</div><div>{ruleWords(r)}</div>
            <div className="k">Split handling</div><div>{r.splitHandling === 'council_chair' ? 'Council chair decides the recommendation' : 'Council meeting'}</div>
            <div className="k">Deadlines</div><div>Assessment within {r.responseDays} business days; first reply to the applicant within {r.replyTargetDays} business days of loading</div>
            <div className="k">Amounts</div><div>{money(r.minAmount)} to {money(r.maxAmount)}</div>
            <div className="k">Conversation</div><div>{r.conversationRequired ? 'Required' : 'Not required'}</div>
            {r.stage !== 'seed' && <><div className="k">Pitch panel</div><div>A pitch counts with at least {r.pitchMinPanel ?? 2} panel members present. A member who missed it may assess after watching the recording or reading the note.</div></>}
            <div className="k">Board vote between meetings</div><div>{r.fastRouteEligible ? `Eligible up to ${money(r.fastRouteMaxAmount ?? 0)}${r.stage === 'presentation' ? ', when it follows a Fund-supported Development grant' : ''}` : 'Not eligible. Goes to a Board meeting.'}</div>
            {r.stage === 'seed' && <><div className="k">Seed batches</div><div>{batchRuleWords(r.batchTriggerCount ?? 3, r.batchTriggerDays ?? 10)}</div></>}
            <div className="k">Members see others before submitting</div><div>{r.seeOthersBeforeSubmit ? 'Yes' : 'No'}</div>
            <div className="k">Pitch prompts</div><div>{r.pitchPrompts.length ? <ul className="set-ul">{r.pitchPrompts.map(p => <li key={p}>{p}</li>)}</ul> : 'None'}</div>
          </div>
        </div>
        {st.status === 'draft' && <PutInForce what={`${STAGE_NAME[st.stage]} settings`} onPut={(ref, from) => putStageInForce(st.id, ref, from)} />}
      </div>
    )
  }

  const rule = d.recommendationRule
  return (
    <div className="stack">
      <div className="card pop stack"><VersionHead row={st} all={rows} used={used} /></div>
      <div className="card pop stack">
        <h3 style={{ fontSize: 15 }}>Assessment</h3>
        <div className="grid2">
          <Field label="Method"><select value={d.method} onChange={e => set({ method: e.target.value as StageSettings['method'] })}><option value="recommendation_only">Recommendation only</option><option value="scored">Scored against the criteria</option></select></Field>
          <Field label="Split handling"><select value={d.splitHandling} onChange={e => set({ splitHandling: e.target.value as StageSettings['splitHandling'] })}><option value="council_chair">Council chair decides the recommendation</option><option value="council_meeting">Council meeting</option></select></Field>
          {num('assessorsAssigned', 'Assessors assigned')}
          {num('minResponses', 'Minimum responses', 'Assessment opens only when enough assessors are free of a conflict.')}
        </div>
        <div className="grid2">
          <Field label="Recommendation rule"><select value={rule.kind} onChange={e => set({ recommendationRule: { ...rule, kind: e.target.value as typeof rule.kind } })}>
            <option value="counts">Count of "Recommend" views</option><option value="average">Average score</option><option value="unanimous">Everyone who responds recommends</option></select></Field>
          {rule.kind === 'counts' && <Field label='"Recommend" views needed'><input type="number" min={1} value={rule.minRecommend ?? 1} onChange={e => set({ recommendationRule: { ...rule, minRecommend: Number(e.target.value) } })} /></Field>}
          {rule.kind === 'average' && <Field label="Lowest average score"><input type="number" step={0.1} value={rule.minAverage ?? 3.5} onChange={e => set({ recommendationRule: { ...rule, minAverage: Number(e.target.value) } })} /></Field>}
          {rule.kind === 'average' && <Field label="No criterion averages below"><input type="number" step={0.5} value={rule.minCriterion ?? 0} onChange={e => set({ recommendationRule: { ...rule, minCriterion: Number(e.target.value) } })} /></Field>}
        </div>
        <Check checked={d.seeOthersBeforeSubmit} onChange={v => set({ seeOthersBeforeSubmit: v })}>Members see others' assessments before they submit their own</Check>
        {d.seeOthersBeforeSubmit && <div className="alert warn small"><span>Usually off. Members who see others' views first are more likely to follow them.</span></div>}
      </div>
      <div className="card pop stack">
        <h3 style={{ fontSize: 15 }}>Deadlines and amounts</h3>
        <div className="grid2">
          {num('responseDays', 'Assessment deadline (business days)')}
          {num('replyTargetDays', 'First reply to the applicant (business days after loading)')}
          {num('minAmount', 'Lowest amount ($)')}
          {num('maxAmount', 'Highest amount ($)')}
        </div>
        <Check checked={d.conversationRequired} onChange={v => set({ conversationRequired: v })}>A conversation (chat or pitch) is required</Check>
        {d.stage !== 'seed' && <div className="grid2">{num('pitchMinPanel', 'Panel members needed at a pitch', 'For example 2. A member who misses the pitch may still assess after watching the recording or reading the note.')}</div>}
        <Field label="Pitch prompts" hint="One per line. Sent to the applicant before the conversation.">
          <textarea rows={3} value={d.pitchPrompts.join('\n')} onChange={e => set({ pitchPrompts: e.target.value.split('\n') })} />
        </Field>
      </div>
      <div className="card pop stack">
        <h3 style={{ fontSize: 15 }}>Board route</h3>
        <Check checked={d.fastRouteEligible} onChange={v => set({ fastRouteEligible: v })}>Can be decided by a Board vote between meetings</Check>
        {d.fastRouteEligible && <div className="grid2">{num('fastRouteMaxAmount', 'Fast route limit ($)', d.stage === 'presentation' ? 'Only when the request follows a Fund-supported Development grant.' : undefined)}</div>}
        {d.stage === 'seed' && <>
          <h3 style={{ fontSize: 15, marginTop: 8 }}>Seed batches</h3>
          <div className="small muted">Fund staff are prompted to send Seed recommendations to the Board as one batch when either of these is reached, whichever comes first.</div>
          <div className="grid2">
            {num('batchTriggerCount', 'Final recommendations that start a batch', 'For example 3: a batch is proposed once three Seed recommendations are final.')}
            {num('batchTriggerDays', 'Or business days after the oldest', 'For example 10: no applicant waits more than this for the Board.')}
          </div>
        </>}
        <div className="small muted">The Board decides every request on either route. Some requests always need a separate vote or a meeting: a commercial applicant, a recommendation that differs from the scoring result, or an organisation over the yearly limit.</div>
      </div>
      <div className="set-savebar">
        <button className="btn" disabled={!dirty} onClick={() => saveStageDraft({ ...d, pitchPrompts: d.pitchPrompts.map(p => p.trim()).filter(Boolean) })}>Save draft</button>
        <button className="btn ghost" disabled={!dirty} onClick={() => setD(structuredClone(st))}>Undo changes</button>
        <button className="btn ghost right" onClick={async () => { if (await confirmDialog('Delete this draft?', 'The draft is removed. The change log keeps a record.', 'Delete draft')) discardStageDraft(st.id) }}>Delete draft</button>
        <span className="tiny muted" style={{ flexBasis: '100%' }}>{dirty ? 'Unsaved changes. Save the draft before it goes to the Board.' : 'No changes to save. Edit a field to change the draft.'}</span>
      </div>
      {!dirty && <PutInForce what={`${STAGE_NAME[st.stage]} settings`} onPut={(ref, from) => putStageInForce(st.id, ref, from)} />}
    </div>
  )
}

// ---------- change log ----------
function ChangeLog() {
  const f = useFund()
  const [q, setQ] = useState('')
  const rows = [...f.settingsChanges].sort((a, b) => b.at.localeCompare(a.at)).filter(c => !q || `${c.what} ${c.from} ${c.to} ${nameOf(c.by)}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="stack">
      <div className="filters"><input type="search" placeholder="Search the change log" value={q} onChange={e => setQ(e.target.value)} /><span className="small muted">Kept permanently. Every saved change to a draft, and every version put in force, is recorded.</span></div>
      <div className="card flush pop">
        {rows.length ? (
          <table className="tbl">
            <thead><tr><th>When</th><th>Who</th><th>What</th><th>Old</th><th>New</th></tr></thead>
            <tbody>{rows.map(c => <tr key={c.id}><td className="small nowrap">{fmtDateTime(c.at)}</td><td className="small nowrap">{nameOf(c.by)}</td><td className="small">{c.what}</td><td className="small muted">{c.from}</td><td className="small">{c.to}</td></tr>)}</tbody>
          </table>
        ) : <Empty title="No changes match" />}
      </div>
    </div>
  )
}
