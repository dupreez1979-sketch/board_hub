import { useRef, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Clock, FileText, GripVertical, Lightbulb, MessageSquare, Paperclip, Plus, Trash2, X } from 'lucide-react'
import {
  actionsForItem, can, closeVote, confirmMinutes, confirmable, findItem, findMeeting, isOverdue, log, mutate, newDoc, personName, publishAgenda, setStage, tally,
  toast, touchAgenda, useMe, useStore,
} from '../store'
import {
  OUTCOME_LABEL, OUTCOME_TONE, PURPOSE_LABEL, PURPOSE_TONE, STAGE_LABEL, STATUS_LABEL, docLabel, fmtDate, fmtDuration, fmtMins, fullName, nowISO, schedule, toMins, uid,
} from '../lib'
import { item as newItem } from '../seed'
import { Check, Field, Menu, Modal, PeoplePicker, PersonSelect, Prose, RichText, Tag, confirmDialog } from '../ui'
import type { AgendaItem, Choice, ItemType, Meeting, Minute, Outcome, Purpose } from '../types'

const TYPE_NAME: Record<ItemType, string> = { standard: 'Standard item', action_list: 'Action list', confirm_minutes: 'Confirm minutes', interests: 'Register of interests', vote: 'Vote' }

export default function AgendaEditor() {
  const { id } = useParams()
  const nav = useNavigate()
  const me = useMe()
  const s = useStore()
  const m = s.meetings.find(x => x.id === id)
  const [sel, setSel] = useState<string>(m?.sections[0]?.items[0]?.id ?? 'close')
  const [editSec, setEditSec] = useState('')
  const drag = useRef<string>('')
  if (!m) return <Navigate to="/meetings" />
  if (!can(me, 'manage') || m.stage === 'confirmed' || m.stage === 'none') return <Navigate to={m.stage === 'none' ? `/meetings/${m.id}` : `/meetings/${m.id}/view/${m.stage === 'confirmed' ? 'minutes' : 'agenda'}`} />
  const minutesMode = m.stage === 'draft_minutes' || m.stage === 'review'
  const { map: sch, end } = schedule(m)
  const item = findItem(m, sel)

  const upM = (fn: (mm: Meeting) => void, note?: string) => mutate(st => {
    const mm = findMeeting(st, m.id)!
    fn(mm); touchAgenda(mm)
    if (note) mm.agendaLog.unshift({ at: nowISO(), by: st.userId, text: note })
  })
  const upI = (fn: (it: AgendaItem) => void) => upM(mm => { const it = findItem(mm, sel); if (it) fn(it) })

  const addItem = (secId: string, type: ItemType, afterId?: string) => {
    const it = newItem(type === 'standard' ? 'New agenda item' : type === 'vote' ? 'Vote' : TYPE_NAME[type], {
      type, confirmIds: type === 'confirm_minutes' ? [] : undefined,
      actionFilter: type === 'action_list' ? { overdue: true, completedSince: '', dueBefore: m.date } : undefined,
      purpose: type === 'vote' || type === 'confirm_minutes' ? 'decision' : type === 'standard' ? '' : 'noting',
      vote: type === 'vote' ? { motion: '', sponsor: '', voters: s.people.filter(p => p.boardMember && !p.removed).map(p => p.id), anonymous: false, status: 'not_started', ballots: [] } : undefined,
    })
    upM(mm => { const sec = mm.sections.find(x => x.id === secId)!; const i = afterId ? sec.items.findIndex(x => x.id === afterId) + 1 : sec.items.length; sec.items.splice(i, 0, it) }, `Added item "${it.title}"`)
    setSel(it.id)
  }
  const moveItem = (itemId: string, dir: -1 | 1) => upM(mm => {
    const si = mm.sections.findIndex(x => x.items.some(i => i.id === itemId)), sec = mm.sections[si], i = sec.items.findIndex(x => x.id === itemId)
    const [it] = sec.items.splice(i, 1)
    if (i + dir < 0 && si > 0) mm.sections[si - 1].items.push(it)
    else if (i + dir > sec.items.length && si < mm.sections.length - 1) mm.sections[si + 1].items.unshift(it)
    else sec.items.splice(Math.max(0, Math.min(sec.items.length, i + dir)), 0, it)
  })
  const dropOn = (targetId: string, secId: string) => {
    const from = drag.current; drag.current = ''
    if (!from || from === targetId) return
    upM(mm => {
      const src = mm.sections.find(x => x.items.some(i => i.id === from))!
      const [it] = src.items.splice(src.items.findIndex(i => i.id === from), 1)
      const dst = mm.sections.find(x => x.id === secId)!
      const i = targetId ? dst.items.findIndex(x => x.id === targetId) : dst.items.length
      dst.items.splice(i < 0 ? dst.items.length : i, 0, it)
    }, 'Reordered the agenda')
  }
  const delItem = async (it: AgendaItem) => {
    if (!(await confirmDialog('Delete this item?', `"${it.title}" and its ${it.docs.length} documents and ${it.minutes.length} minutes will be removed.`, 'Delete item'))) return
    upM(mm => mm.sections.forEach(sec => { sec.items = sec.items.filter(x => x.id !== it.id) }), `Deleted item "${it.title}"`); setSel('close')
  }
  const delSec = async (secId: string, title: string) => {
    if (!(await confirmDialog('Delete this section?', `"${title}" and every item in it will be removed.`, 'Delete section'))) return
    upM(mm => { mm.sections = mm.sections.filter(x => x.id !== secId) }, `Deleted section "${title}"`)
  }
  const moveSec = (secId: string, dir: -1 | 1) => upM(mm => { const i = mm.sections.findIndex(x => x.id === secId); const [x] = mm.sections.splice(i, 1); mm.sections.splice(Math.max(0, i + dir), 0, x) })
  const has = (t: ItemType) => m.sections.some(sec => sec.items.some(i => i.type === t))
  const finish = async () => {
    const pending = m.sections.flatMap(x => x.items).filter(i => i.type === 'confirm_minutes').flatMap(i => (i.confirmIds ?? []).filter(c => !i.confirmResults?.[c]))
    if (pending.length && !(await confirmDialog('Minutes still to confirm', 'This agenda lists earlier minutes that have not been confirmed yet. Finish anyway?', 'Finish anyway'))) return
    setStage(m.id, 'review'); nav(`/meetings/${m.id}`, { state: { dlg: 'tasks' } })
  }
  const publish = async () => {
    if (!(await confirmDialog(m.pack ? 'Republish the agenda?' : 'Publish the agenda?', 'This builds the board pack. Nobody is notified until you choose to email it.', m.pack ? 'Republish' : 'Publish'))) return
    publishAgenda(m.id); nav(`/meetings/${m.id}`, { state: { dlg: 'published' } })
  }

  return (
    <div className="overlay">
      <div className="overlay-bar">
        <a className="back" onClick={() => nav(`/meetings/${m.id}`)}><ArrowLeft size={15} />Return to {m.title} | {fmtDate(m.date)}</a>
        <div className="grow center ttl">{STAGE_LABEL[m.stage]}</div>
        <span className="tiny" style={{ opacity: 0.7 }}>Saved automatically</span>
        <button className="btn ghost small" onClick={() => nav(`/meetings/${m.id}/view/${minutesMode ? 'minutes' : 'agenda'}`)}>Preview</button>
        {!minutesMode && <button className="btn small" onClick={publish}>{m.pack ? 'Republish agenda' : 'Publish agenda'}</button>}
        {m.stage === 'draft_minutes' && <><button className="btn ghost small" onClick={async () => { if (await confirmDialog('Roll back to the agenda?', 'The meeting returns to "Agenda published". Your minutes are kept and reappear when minute taking starts again.', 'Roll back')) { setStage(m.id, 'published'); nav(`/meetings/${m.id}`) } }}>Roll back</button>
          <button className="btn small" onClick={finish}>Finish draft minutes</button></>}
        <button className="iconbtn" aria-label="Close" onClick={() => nav(`/meetings/${m.id}`)}><X size={18} /></button>
      </div>
      <div className="ed">
        <div className="ed-left">
          <div className="ed-time row"><Clock size={13} />Meeting starts {fmtMins(toMins(m.start))}</div>
          {m.sections.map((sec, si) => (
            <div key={sec.id} className="ed-sec" onDragOver={e => e.preventDefault()} onDrop={e => { if (e.target === e.currentTarget) dropOn('', sec.id) }}>
              <div className="ed-sec-h">
                <span className="n">{si + 1}</span>
                {editSec === sec.id
                  ? <input type="text" autoFocus defaultValue={sec.title} onBlur={e => { upM(mm => { mm.sections[si].title = e.target.value || sec.title }); setEditSec('') }} onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
                  : <span className="t" onDoubleClick={() => setEditSec(sec.id)}>{sec.title}</span>}
                <Menu items={[{ label: 'Edit heading', onClick: () => setEditSec(sec.id) }, { label: 'Move up', disabled: si === 0, onClick: () => moveSec(sec.id, -1) },
                  { label: 'Move down', disabled: si === m.sections.length - 1, onClick: () => moveSec(sec.id, 1) }, 'sep', { label: 'Delete section', danger: true, onClick: () => delSec(sec.id, sec.title) }]} />
              </div>
              {sec.items.map(it => (
                <div key={it.id} role="button" tabIndex={0} className={`ed-item ${sel === it.id ? 'on' : ''}`} onClick={() => setSel(it.id)} onKeyDown={e => e.key === 'Enter' && setSel(it.id)}
                  draggable onDragStart={() => { drag.current = it.id }} onDragOver={e => e.preventDefault()} onDrop={e => { e.stopPropagation(); dropOn(it.id, sec.id) }}>
                  <div className="row top" style={{ gap: 8 }}>
                    <GripVertical size={15} style={{ marginTop: 3, opacity: 0.45, cursor: 'grab', flex: 'none' }} />
                    <div className="grow">
                      <div className="t">{sch[it.id].num} {it.title}</div>
                      <div className="meta">
                        <span>{it.presenters.length ? it.presenters.map(personName).join(', ') : 'No presenter'}</span>
                        <span>Start {fmtMins(sch[it.id].start)} ({it.duration} min)</span>
                      </div>
                      <div className="meta">
                        {it.purpose && <Tag tone={PURPOSE_TONE[it.purpose]}>{PURPOSE_LABEL[it.purpose]}</Tag>}
                        {it.type !== 'standard' && <Tag tone="soft">{TYPE_NAME[it.type]}</Tag>}
                        <span className="counts">{it.minutes.length > 0 && <><MessageSquare size={12} />{it.minutes.length}</>}{it.docs.length > 0 && <><Paperclip size={12} />{it.docs.length}</>}</span>
                      </div>
                    </div>
                    <Menu items={[{ label: 'Edit item', onClick: () => setSel(it.id) }, { label: 'Move up', onClick: () => moveItem(it.id, -1) }, { label: 'Move down', onClick: () => moveItem(it.id, 1) },
                      { label: 'New item below', onClick: () => addItem(sec.id, 'standard', it.id) }, 'sep', { label: 'Delete', danger: true, onClick: () => delItem(it) }]} />
                  </div>
                </div>
              ))}
              <div className="ed-add">
                <Menu left trigger={<button className="link small row" style={{ gap: 4 }}><Plus size={13} />Agenda item</button>} items={[
                  { label: 'Standard item', onClick: () => addItem(sec.id, 'standard') },
                  { label: 'Vote', onClick: () => addItem(sec.id, 'vote') }, 'sep', { heading: 'Smart items, one of each' },
                  { label: 'Confirm minutes', disabled: has('confirm_minutes'), hint: 'Already on this agenda', onClick: () => addItem(sec.id, 'confirm_minutes') },
                  { label: 'Register of interests', disabled: has('interests'), hint: 'Already on this agenda', onClick: () => addItem(sec.id, 'interests') },
                  { label: 'Action list', disabled: has('action_list'), hint: 'Already on this agenda', onClick: () => addItem(sec.id, 'action_list') },
                ]} />
                <button className="link small row" style={{ gap: 4 }} onClick={() => upM(mm => { mm.sections.splice(si + 1, 0, { id: uid(), title: 'New section', items: [] }) }, 'Added a section')}><Plus size={13} />Section</button>
              </div>
            </div>
          ))}
          {m.sections.length === 0 && <button className="btn ghost small" onClick={() => upM(mm => { mm.sections.push({ id: uid(), title: 'New section', items: [] }) })}><Plus size={14} />Section</button>}
          <div role="button" tabIndex={0} className={`ed-item ed-close ${sel === 'close' ? 'on' : ''}`} onClick={() => setSel('close')}>
            <div className="t">Close the meeting</div>
            <div className="meta"><span>Agenda ends {fmtMins(end)}</span><span>Scheduled close {fmtMins(toMins(m.close))}</span>
              {end > toMins(m.close) && <Tag tone="hot">{fmtDuration(end - toMins(m.close))} over</Tag>}</div>
          </div>
        </div>

        <div className="ed-right"><div className="inner stack">
          {sel === 'close' || !item ? <ClosePane m={m} upM={upM} end={end} /> : (
            <>
              <div className="spread">
                <h2>{sch[item.id].num} {item.title}</h2>
                <Tag tone="soft">{TYPE_NAME[item.type]}</Tag>
              </div>
              {item.tip && !minutesMode && <div className="tip"><Lightbulb size={16} style={{ flex: 'none', marginTop: 2 }} /><span><b>Preparation tip.</b> {item.tip}</span></div>}
              {minutesMode ? <MinutesPane m={m} item={item} upI={upI} upM={upM} /> : <ItemFields m={m} item={item} upI={upI} num={sch[item.id].num} />}
            </>
          )}
        </div></div>
      </div>
    </div>
  )
}

type UpI = (fn: (it: AgendaItem) => void) => void
type UpM = (fn: (mm: Meeting) => void, note?: string) => void

function ItemFields({ m, item, upI, num }: { m: Meeting; item: AgendaItem; upI: UpI; num: string }) {
  const s = useStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const [gov, setGov] = useState(false)
  return (
    <>
      <Field label="Title" hint={`${item.title.length} of 75 characters`}><input type="text" maxLength={75} value={item.title} onChange={e => upI(it => { it.title = e.target.value })} /></Field>
      <Field label="Description" hint="Printed on the agenda under this item."><RichText key={item.id} value={item.description} onChange={v => upI(it => { it.description = v })} placeholder="Describe this item for the board." /></Field>
      <div className="grid3">
        <Field label="Purpose"><select value={item.purpose} onChange={e => upI(it => { it.purpose = e.target.value as Purpose })}>{Object.entries(PURPOSE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="Duration (minutes)"><input type="number" min={0} value={item.duration} onChange={e => upI(it => { it.duration = Math.max(0, +e.target.value) })} /></Field>
        <div />
      </div>
      <Field label="Presenters"><PeoplePicker value={item.presenters} onChange={v => upI(it => { it.presenters = v })} placeholder="Add a presenter" /></Field>

      {item.type === 'confirm_minutes' && <ConfirmSetup m={m} item={item} upI={upI} />}
      {item.type === 'interests' && <InterestsTable />}
      {item.type === 'action_list' && <ActionListPane item={item} upI={upI} edit />}
      {item.type === 'vote' && <VoteSetup item={item} upI={upI} />}

      <div className="stack tight">
        <div className="label">Supporting documents</div>
        {item.docs.map((d, i) => (
          <div key={d.id} className="docrow"><span className="lab">{docLabel(num, i)}</span><FileText size={15} /><span className="grow small bold">{d.name}</span>
            <span className="tiny muted">{d.size}{d.source === 'governance' ? ' · governance document' : ''}{/\.xlsx?$/i.test(d.name) ? ' · linked, not merged into the pack' : ''}</span>
            <button className="iconbtn" aria-label={`Remove ${d.name}`} onClick={() => upI(it => { it.docs = it.docs.filter(x => x.id !== d.id) })}><Trash2 size={14} /></button></div>
        ))}
        <input ref={fileRef} type="file" multiple hidden onChange={e => { const names = [...(e.target.files ?? [])].map(f => f.name); upI(it => { names.forEach(n => it.docs.push(newDoc(n))) }); e.target.value = '' }} />
        <div className="drop" onClick={() => fileRef.current?.click()} onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); const names = [...e.dataTransfer.files].map(f => f.name); upI(it => { names.forEach(n => it.docs.push(newDoc(n))) }) }}>
          Drop files here or click to choose. Each paper is labelled with the item number and a letter.</div>
        <button className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => setGov(true)}>Link a governance document</button>
      </div>
      {gov && (
        <Modal title="Link a governance document" onClose={() => setGov(false)}>
          <div className="card flush" style={{ maxHeight: 340, overflowY: 'auto' }}>
            {s.files.map(f => <div key={f.id} className="lrow click" onClick={() => { upI(it => { it.docs.push({ ...newDoc(f.name, 'governance', f.pages), size: f.size }) }); setGov(false) }}>
              <FileText size={15} /><div className="grow"><b>{f.name}</b><div className="tiny muted">{s.folders.find(x => x.id === f.folderId)?.name ?? 'Documents'}</div></div></div>)}
          </div>
        </Modal>
      )}
    </>
  )
}

function ConfirmSetup({ m, item, upI }: { m: Meeting; item: AgendaItem; upI: UpI }) {
  const s = useStore()
  const avail = confirmable(s, m)
  return (
    <div className="card stack tight">
      <h4>Minutes to confirm at this meeting</h4>
      {avail.length === 0 && <p className="muted small">No earlier minutes are waiting for confirmation. Minutes appear here once a meeting reaches "Minutes in review".</p>}
      {avail.map(x => <Check key={x.id} checked={!!item.confirmIds?.includes(x.id)} onChange={v => {
        upI(it => { it.confirmIds = v ? [...(it.confirmIds ?? []), x.id] : (it.confirmIds ?? []).filter(c => c !== x.id) })
        mutate(st => { findMeeting(st, x.id)!.confirmAtId = v ? m.id : undefined })
      }}><b>{x.title}</b> <span className="muted">· {fmtDate(x.date)}</span></Check>)}
      <p className="tiny muted">Ticked minutes are added to the board pack as a paper when the agenda is published.</p>
    </div>
  )
}

export function InterestsTable() {
  const s = useStore()
  const rows = s.interests.filter(i => !i.closed).sort((a, b) => personName(a.personId).localeCompare(personName(b.personId)))
  return (
    <div className="card flush">
      <div className="card-h"><h3>Register of interests</h3><span className="tiny muted">Snapshot taken when the agenda is published</span></div>
      <table className="tbl"><thead><tr><th>Person</th><th>Organisation</th><th>Nature of interest</th><th>Notified</th></tr></thead><tbody>
        {rows.map(i => <tr key={i.id}><td className="nowrap bold">{i.personId ? personName(i.personId) : i.personName}</td><td>{i.organisation}</td><td>{i.nature}</td><td className="nowrap">{fmtDate(i.notified)}</td></tr>)}
      </tbody></table>
    </div>
  )
}

function ActionListPane({ item, upI, edit }: { item: AgendaItem; upI: UpI; edit?: boolean }) {
  const s = useStore()
  const f = item.actionFilter ?? { overdue: true, completedSince: '', dueBefore: '' }
  const rows = actionsForItem(s, f)
  const set = (p: Partial<typeof f>) => upI(it => { it.actionFilter = { ...f, ...p } })
  return (
    <div className="card flush">
      <div className="card-h"><h3>Action list</h3><span className="tiny muted">{rows.length} actions match</span></div>
      {edit && <div className="stack tight" style={{ padding: 16, borderBottom: '1.5px solid var(--line)' }}>
        <Check checked={f.overdue} onChange={v => set({ overdue: v })}>Overdue actions</Check>
        <Check checked={!!f.completedSince} onChange={v => set({ completedSince: v ? '2026-10-01' : '' })}>Actions completed since {f.completedSince && <input className="inline-input" style={{ width: 150 }} type="date" value={f.completedSince} onChange={e => set({ completedSince: e.target.value })} />}</Check>
        <Check checked={!!f.dueBefore} onChange={v => set({ dueBefore: v ? '2027-03-01' : '' })}>Actions due before {f.dueBefore && <input className="inline-input" style={{ width: 150 }} type="date" value={f.dueBefore} onChange={e => set({ dueBefore: e.target.value })} />}</Check>
      </div>}
      {rows.map(a => (
        <div key={a.minute.id} className="lrow"><div className="grow"><div className="title" style={{ fontSize: 14 }}>{a.minute.title}</div>
          <div className="tiny muted">{a.num} {a.item.title} in {a.meeting.title} · {a.minute.owners?.map(personName).join(', ')} · due {fmtDate(a.minute.dueDate)}</div></div>
          {isOverdue(a.minute) ? <Tag tone="hot">Overdue</Tag> : <Tag tone={a.minute.status === 'done' ? 'teal' : 'soft'}>{STATUS_LABEL[a.minute.status ?? 'not_started']}</Tag>}</div>
      ))}
      {rows.length === 0 && <div className="empty" style={{ padding: 20 }}>No actions match these filters.</div>}
    </div>
  )
}

function VoteSetup({ item, upI }: { item: AgendaItem; upI: UpI }) {
  const s = useStore()
  const v = item.vote!
  const noAccess = v.voters.filter(p => s.people.find(x => x.id === p)?.invited !== 'active')
  return (
    <div className="card stack">
      <h4>Vote details</h4>
      <Field label="Motion or resolution"><RichText key={item.id} value={v.motion} onChange={x => upI(it => { it.vote!.motion = x })} placeholder="That the Board approves..." /></Field>
      <Field label="Sponsor"><PersonSelect value={v.sponsor} onChange={x => upI(it => { it.vote!.sponsor = x })} /></Field>
      <Field label={`Voters (${v.voters.length} of ${s.people.filter(p => p.boardMember && !p.removed).length} board members)`}>
        <PeoplePicker value={v.voters} onChange={x => upI(it => { it.vote!.voters = x })} options={s.people.filter(p => p.boardMember && !p.removed)} placeholder="Add a voter" /></Field>
      {noAccess.length > 0 && <div className="alert small">{noAccess.map(personName).join(', ')} {noAccess.length === 1 ? 'has' : 'have'} not signed in yet and will need the minute taker to enter their vote.</div>}
      <Check checked={v.anonymous} onChange={x => upI(it => { it.vote!.anonymous = x })}>Anonymous voting (names are not recorded in the minutes)</Check>
    </div>
  )
}

function ClosePane({ m, upM, end }: { m: Meeting; upM: UpM; end: number }) {
  const s = useStore()
  const later = s.meetings.filter(x => x.date > m.date).sort((a, b) => a.date.localeCompare(b.date))
  return (
    <>
      <h2>Close the meeting</h2>
      <Field label="Next meeting"><select value={m.closeItem.nextMeetingId} onChange={e => upM(mm => { mm.closeItem.nextMeetingId = e.target.value })}>
        <option value="">Not set</option>{later.map(x => <option key={x.id} value={x.id}>{fmtDate(x.date)} · {x.title}</option>)}</select></Field>
      <Field label="Close time" hint={`Total duration ${fmtDuration(toMins(m.close) - toMins(m.start))}. The agenda items run to ${fmtMins(end)}.`}>
        <input type="time" value={m.close} style={{ width: 160 }} onChange={e => upM(mm => { mm.close = e.target.value })} /></Field>
      <Check checked={m.closeItem.includeActions} onChange={v => upM(mm => { mm.closeItem.includeActions = v })}>Include a summary of actions raised in this meeting at the end of the minutes</Check>
      <Field label="Closing note (optional)"><textarea value={m.closeItem.note} onChange={e => upM(mm => { mm.closeItem.note = e.target.value })} /></Field>
    </>
  )
}

// ---------- minutes ----------
function MinuteForm({ kind, init, date, onSave, onCancel }: { kind: Minute['kind']; init?: Minute; date: string; onSave: (m: Minute) => void; onCancel: () => void }) {
  const [f, setF] = useState<Minute>(init ?? { id: uid(), kind, title: '', body: '', decisionDate: date, outcome: '', owners: [], status: 'not_started', updates: [], dueDate: '' })
  const set = (p: Partial<Minute>) => setF({ ...f, ...p })
  const ok = kind === 'note' ? f.body.replace(/<[^>]+>/g, '').trim() : f.title.trim()
  return (
    <div className="card stack" style={{ background: 'var(--cream)' }}>
      <h4>{init ? 'Edit' : 'Add'} {kind}</h4>
      {kind !== 'note' && <Field label="Title"><input type="text" autoFocus value={f.title} onChange={e => set({ title: e.target.value })} /></Field>}
      {kind === 'decision' && <>
        <div className="grid2">
          <Field label="Decision date"><input type="date" value={f.decisionDate} onChange={e => set({ decisionDate: e.target.value })} /></Field>
          <Field label="Outcome"><select value={f.outcome} onChange={e => set({ outcome: e.target.value as Outcome })}><option value="">No outcome</option><option value="approved">Approved</option><option value="not_approved">Not approved</option></select></Field>
        </div>
        <div className="grid2">
          <Field label="Moved by"><PersonSelect value={f.mover} onChange={v => set({ mover: v })} none="Not recorded" /></Field>
          <Field label="Seconded by"><PersonSelect value={f.seconder} onChange={v => set({ seconder: v })} none="Not recorded" /></Field>
        </div></>}
      {kind === 'action' && <>
        <Field label="Due date"><input type="date" style={{ width: 200 }} value={f.dueDate} onChange={e => set({ dueDate: e.target.value })} /></Field>
        <Field label="Owners"><PeoplePicker value={f.owners ?? []} onChange={v => set({ owners: v })} placeholder="Add an owner" /></Field></>}
      <RichText value={f.body} onChange={v => set({ body: v })} placeholder={kind === 'note' ? 'Record the discussion.' : 'Details (optional)'} />
      <div className="row"><button className="btn small" disabled={!ok} onClick={() => onSave(f)}>Save</button><button className="btn ghost small" onClick={onCancel}>Close</button></div>
    </div>
  )
}

export function MinuteCard({ mi, menu }: { mi: Minute; menu?: React.ReactNode }) {
  return (
    <div className={`mcard ${mi.kind}`}>
      <div className="grow stack tight">
        {mi.kind !== 'note' && <div className="bold">{mi.kind === 'decision' ? 'Decision' : 'Action'}: {mi.title}</div>}
        {mi.body && <Prose html={mi.body} />}
        {mi.kind === 'decision' && <div className="row wrap small"><Tag tone={OUTCOME_TONE[mi.outcome ?? '']}>{OUTCOME_LABEL[mi.outcome ?? '']}</Tag><span className="muted">{fmtDate(mi.decisionDate)}</span>
          {mi.mover && <span>Moved: {personName(mi.mover)}</span>}{mi.seconder && <span>Seconded: {personName(mi.seconder)}</span>}</div>}
        {mi.kind === 'action' && <div className="row wrap small"><span>Owner: {mi.owners?.map(personName).join(', ') || 'Unassigned'}</span><span className="muted">Due {fmtDate(mi.dueDate) || 'not set'}</span></div>}
      </div>
      {menu}
    </div>
  )
}

function MinutesPane({ m, item, upI, upM }: { m: Meeting; item: AgendaItem; upI: UpI; upM: UpM }) {
  const [form, setForm] = useState<null | { kind: Minute['kind']; init?: Minute }>(null)
  const [details, setDetails] = useState(false)
  const [moveTo, setMoveTo] = useState<Minute | null>(null)
  const sch = schedule(m).map
  const save = (mi: Minute) => {
    upI(it => { const i = it.minutes.findIndex(x => x.id === mi.id); if (i >= 0) it.minutes[i] = mi; else it.minutes.push(mi) })
    if (!form?.init && mi.kind === 'action') log('Actions', `Raised action "${mi.title}"`)
    setForm(null)
  }
  const shift = (mid: string, dir: -1 | 1) => upI(it => { const i = it.minutes.findIndex(x => x.id === mid); const [x] = it.minutes.splice(i, 1); it.minutes.splice(Math.max(0, i + dir), 0, x) })
  return (
    <>
      <div className="row wrap small">
        {item.purpose && <Tag tone={PURPOSE_TONE[item.purpose]}>{PURPOSE_LABEL[item.purpose]}</Tag>}
        <span>{item.presenters.map(personName).join(', ') || 'No presenter'}</span><span className="muted">{fmtMins(sch[item.id].start)} ({item.duration} min)</span>
        <span className="muted">{item.docs.length} {item.docs.length === 1 ? 'document' : 'documents'}</span>
        <button className="link" onClick={() => setDetails(d => !d)}>{details ? 'Hide item details' : 'Edit item details'}</button>
      </div>
      {item.description && !details && <Prose html={item.description} />}
      {details && <div className="card stack"><ItemFields m={m} item={item} upI={upI} num={sch[item.id].num} /></div>}

      {item.type === 'confirm_minutes' && <ConfirmRun m={m} item={item} />}
      {item.type === 'interests' && <InterestsTable />}
      {item.type === 'action_list' && <ActionListPane item={item} upI={upI} />}
      {item.type === 'vote' && <VoteRun m={m} item={item} />}

      <h3>Minutes</h3>
      {item.minutes.map(mi => form?.init?.id === mi.id ? <MinuteForm key={mi.id} kind={mi.kind} init={mi} date={m.date} onSave={save} onCancel={() => setForm(null)} /> : (
        <MinuteCard key={mi.id} mi={mi} menu={<Menu items={[
          { label: 'Edit', onClick: () => setForm({ kind: mi.kind, init: mi }) }, { label: 'Move up', onClick: () => shift(mi.id, -1) }, { label: 'Move down', onClick: () => shift(mi.id, 1) },
          { label: 'Move to another item', onClick: () => setMoveTo(mi) }, 'sep', { label: 'Delete', danger: true, onClick: () => upI(it => { it.minutes = it.minutes.filter(x => x.id !== mi.id) }) }]} />} />
      ))}
      {form && !form.init ? <MinuteForm kind={form.kind} date={m.date} onSave={save} onCancel={() => setForm(null)} /> : (
        <div className="row wrap"><span className="muted">{item.minutes.length ? 'Add another minute:' : 'Add a minute:'}</span>
          <button className="btn ghost small" onClick={() => setForm({ kind: 'note' })}>Note</button>
          <button className="btn ghost small" onClick={() => setForm({ kind: 'decision' })}>Decision</button>
          <button className="btn ghost small" onClick={() => setForm({ kind: 'action' })}>Action</button></div>
      )}
      {moveTo && (
        <Modal title="Move minute to another item" onClose={() => setMoveTo(null)}>
          <div className="card flush" style={{ maxHeight: 340, overflowY: 'auto' }}>
            {m.sections.flatMap(x => x.items).filter(i => i.id !== item.id).map(i => (
              <div key={i.id} className="lrow click" onClick={() => { upM(mm => { findItem(mm, item.id)!.minutes = findItem(mm, item.id)!.minutes.filter(x => x.id !== moveTo.id); findItem(mm, i.id)!.minutes.push(moveTo) }); setMoveTo(null) }}>
                <b>{sch[i.id].num}</b><span className="grow">{i.title}</span></div>))}
          </div>
        </Modal>
      )}
    </>
  )
}

function ConfirmRun({ m, item }: { m: Meeting; item: AgendaItem }) {
  const s = useStore()
  const nav = useNavigate()
  const [dlg, setDlg] = useState('')
  const [mode, setMode] = useState<'confirmed' | 'confirmed_changes' | 'postponed'>('confirmed')
  const [note, setNote] = useState('')
  const [sign, setSign] = useState(false)
  const [s1, setS1] = useState('')
  const [s2, setS2] = useState('')
  const ids = [...new Set([...(item.confirmIds ?? []), ...Object.keys(item.confirmResults ?? {})])]
  return (
    <div className="card flush">
      <div className="card-h"><h3>Minutes to be confirmed</h3></div>
      {ids.length === 0 && <div className="empty" style={{ padding: 20 }}>No minutes were selected for confirmation at this meeting.</div>}
      {ids.map(cid => { const t = s.meetings.find(x => x.id === cid); const r = item.confirmResults?.[cid]; if (!t) return null; return (
        <div key={cid} className="lrow"><FileText size={16} /><div className="grow"><div className="title" style={{ fontSize: 14 }}>{t.title}</div><div className="tiny muted">{fmtDate(t.date)}</div></div>
          <button className="link small" onClick={() => nav(`/meetings/${t.id}/view/minutes`)}>View</button>
          {r ? <><Tag tone="teal">{r.result === 'confirmed' ? 'Confirmed' : 'Confirmed with changes'}</Tag>{!!r.signers?.length && <Tag tone="violet">Signature pending</Tag>}</> : <button className="btn small" onClick={() => { setDlg(cid); setMode('confirmed'); setNote(''); setSign(false) }}>Confirm</button>}
        </div>) })}
      {dlg && (
        <Modal title="Confirm minutes" onClose={() => setDlg('')} footer={<><button className="btn ghost small" onClick={() => setDlg('')}>Cancel</button>
          <button className="btn small" disabled={mode === 'confirmed_changes' && !note.trim()} onClick={() => { confirmMinutes(m.id, item.id, dlg, mode, note, sign ? [s1, s2].filter(Boolean) : []); setDlg(''); toast(mode === 'postponed' ? 'Minutes postponed' : 'Minutes confirmed. The earlier meeting is now locked.') }}>{mode === 'postponed' ? 'Postpone' : 'Confirm minutes'}</button></>}>
          <p>Minutes of <b>{s.meetings.find(x => x.id === dlg)?.title}</b>. Once confirmed, that meeting is locked and cannot be edited.</p>
          {([['confirmed', 'Confirm as presented', 'No changes were requested.'], ['confirmed_changes', 'Confirm with changes', 'Corrections are noted at the start of the confirmed minutes and recorded here. The original text is not altered.'], ['postponed', 'Postpone to another meeting', 'The minutes return to the list of minutes awaiting confirmation.']] as const).map(([k, t, d]) => (
            <label key={k} className="check"><input type="radio" name="cm" checked={mode === k} onChange={() => setMode(k)} /><span><b>{t}</b><span className="small muted" style={{ display: 'block' }}>{d}</span></span></label>))}
          {mode === 'confirmed_changes' && <Field label="Corrections"><textarea value={note} onChange={e => setNote(e.target.value)} autoFocus /></Field>}
          {mode !== 'postponed' && <><Check checked={sign} onChange={setSign}>Request a signature on the confirmed minutes</Check>
            {sign && <div className="grid2"><Field label="Signer 1"><PersonSelect value={s1} onChange={setS1} /></Field><Field label="Signer 2 (optional)"><PersonSelect value={s2} onChange={setS2} none="None" /></Field></div>}</>}
        </Modal>
      )}
    </div>
  )
}

export function Tally({ ballots, voters }: { ballots: { choice: Choice }[]; voters: string[] }) {
  const t = tally(ballots as never, voters)
  const total = Math.max(1, voters.length)
  return (
    <div className="stack tight">
      <div className="bar" aria-hidden="true"><i style={{ width: `${(t.support / total) * 100}%`, background: 'var(--teal)' }} /><i style={{ width: `${(t.oppose / total) * 100}%`, background: 'var(--hot)' }} /><i style={{ width: `${(t.abstain / total) * 100}%`, background: 'var(--yellow)' }} /></div>
      <div className="row wrap small"><span><b>{t.support}</b> supported</span><span><b>{t.oppose}</b> opposed</span><span><b>{t.abstain}</b> abstained</span><span className="muted"><b>{t.pending}</b> pending</span></div>
    </div>
  )
}

export function BallotModal({ title, voters, onCast, onClose, assisted }: { title: string; voters?: string[]; onCast: (person: string, choice: Choice, comment: string) => void; onClose: () => void; assisted?: boolean }) {
  const me = useMe()
  const [who, setWho] = useState(assisted ? voters?.[0] ?? '' : me.id)
  const [choice, setChoice] = useState<Choice | ''>('')
  const [comment, setComment] = useState('')
  return (
    <Modal title={title} onClose={onClose} footer={<><button className="btn ghost small" onClick={onClose}>Cancel</button><button className="btn small" disabled={!choice || !who} onClick={() => { onCast(who, choice as Choice, comment); onClose() }}>Submit vote</button></>}>
      {assisted && <Field label="Vote on behalf of"><select value={who} onChange={e => setWho(e.target.value)}>{voters?.map(v => <option key={v} value={v}>{personName(v)}</option>)}</select></Field>}
      <div className="row">{(['support', 'oppose', 'abstain'] as const).map(c => <button key={c} className={`chip ${choice === c ? 'on' : ''}`} style={{ flex: 1, justifyContent: 'center', padding: '12px 10px', fontSize: 15 }} onClick={() => setChoice(c)}>{c === 'support' ? 'Support' : c === 'oppose' ? 'Oppose' : 'Abstain'}</button>)}</div>
      <Field label="Comment (optional)"><textarea value={comment} onChange={e => setComment(e.target.value)} /></Field>
      <div className="alert warn small">{assisted ? 'A confirmation email goes to the voter, and the audit log records that you entered this vote for them.' : 'Your name is recorded with your vote in the minutes. A vote cannot be changed once submitted.'}</div>
    </Modal>
  )
}

function VoteRun({ m, item }: { m: Meeting; item: AgendaItem }) {
  const me = useMe()
  const v = item.vote!
  const [dlg, setDlg] = useState<'' | 'cast' | 'assist'>('')
  const up = (fn: (it: AgendaItem) => void) => mutate(st => fn(findItem(findMeeting(st, m.id)!, item.id)!))
  const mine = v.ballots.find(b => b.person === me.id)
  const pending = v.voters.filter(p => !v.ballots.some(b => b.person === p))
  const cast = (person: string, choice: Choice, comment: string) => {
    up(it => { if (!it.vote!.ballots.some(b => b.person === person)) it.vote!.ballots.push({ person, choice, comment, at: nowISO(), enteredBy: person === me.id ? undefined : me.id }) })
    log('Voting', person === me.id ? `Voted on ${item.title}` : `Entered a vote for ${personName(person)} on ${item.title}`)
  }
  return (
    <div className="card stack">
      <div className="spread"><h4>Vote</h4><Tag tone={v.status === 'open' ? 'blue' : v.status === 'closed' ? 'teal' : 'outline'}>{v.status === 'open' ? 'Voting in progress' : v.status === 'closed' ? 'Vote closed' : 'Not started'}</Tag></div>
      {v.motion ? <Prose html={v.motion} /> : <p className="muted">No motion text has been entered. Use "Edit item details" to add it.</p>}
      {v.status === 'not_started' && <div className="row"><button className="btn small" onClick={() => up(it => { it.vote!.status = 'open' })}>Open voting</button><span className="small muted">{v.voters.length} voters</span></div>}
      {v.status !== 'not_started' && <>
        <Check checked={v.anonymous} disabled={v.status === 'closed'} onChange={x => up(it => { it.vote!.anonymous = x })}>Anonymous voting</Check>
        <Tally ballots={v.ballots} voters={v.voters} />
        {v.voters.includes(me.id) && <div className="small"><b>My vote:</b> {mine ? `You ${mine.choice === 'support' ? 'supported' : mine.choice === 'oppose' ? 'opposed' : 'abstained'}.` : 'You have not voted yet.'}</div>}
      </>}
      {v.status === 'open' && <div className="row wrap">
        {v.voters.includes(me.id) && !mine && <button className="btn small" onClick={() => setDlg('cast')}>Cast your vote</button>}
        <button className="btn ghost small" disabled={!pending.length} onClick={() => setDlg('assist')}>Help voters ({pending.length} pending)</button>
        <button className="btn ink small" onClick={() => { closeVote(m.id, item.id); toast('Vote closed. A decision has been added to the minutes.') }}>Close the vote</button>
      </div>}
      {v.status === 'closed' && <div className="row"><button className="btn ghost small" disabled={!pending.length} onClick={() => up(it => { it.vote!.status = 'open' })}>Reopen voting</button>
        <span className="small muted">Reopening lets the remaining {pending.length} vote while the meeting is in draft minutes.</span></div>}
      {dlg === 'cast' && <BallotModal title="Cast your vote" onCast={cast} onClose={() => setDlg('')} />}
      {dlg === 'assist' && <BallotModal title="Help a voter" assisted voters={pending} onCast={cast} onClose={() => setDlg('')} />}
    </div>
  )
}
