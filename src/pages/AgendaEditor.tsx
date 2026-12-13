import { useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Clock, FileText, GripVertical, Lightbulb, MessageSquare, Paperclip, Plus, Trash2, X } from 'lucide-react'
import {
  AUTO_REBUILD_MINS, actionsForItem, can, canSeeFile, castMeetingBallot, closeVote, confirmMinutes, confirmable, findItem, itemPapers, pendingConfirmations, scheduleConfirmation, findMeeting, isOverdue, log, mutate, newDoc,
  notifyActionOwners, openVotesIn, personName, publishAgenda, setStage, tally, toast, touchAgenda, useMe, useStore, type State,
} from '../store'
import {
  MAX_ITEM_MINS, OUTCOME_LABEL, OUTCOME_TONE, PURPOSE_LABEL, PURPOSE_TONE, STAGE_LABEL, STATUS_LABEL, fmtDate, fmtDuration, fmtMins, fullName, isoDate, nowISO, schedule, stripHtml, toMins, todayISO, uid,
} from '../lib'
import { item as newItem } from '../seed'
import { Check, Field, Menu, Modal, PeoplePicker, PersonSelect, Prose, RichText, Tag, confirmDialog, rowLink, usePageTitle } from '../ui'
import type { AgendaItem, Choice, ItemType, Meeting, Minute, Outcome, Purpose } from '../types'

const TYPE_NAME: Record<ItemType, string> = { standard: 'Standard item', action_list: 'Action list', confirm_minutes: 'Confirm minutes', interests: 'Register of interests', vote: 'Vote' }

export default function AgendaEditor() {
  const { id } = useParams()
  const nav = useNavigate()
  const me = useMe()
  const s = useStore()
  const m = s.meetings.find(x => x.id === id)
  usePageTitle(m && `${STAGE_LABEL[m.stage]}: ${m.title}`)
  const [sel, setSel] = useState<string>(m?.sections[0]?.items[0]?.id ?? 'close')
  const [editSec, setEditSec] = useState('')
  const drag = useRef<string>('')
  const secCancel = useRef(false)
  // true while a minute form holds text that has not been saved
  const dirty = useRef(false)
  const right = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  // on a phone the panes are stacked, so bring the selected item's details into view
  useEffect(() => { if (first.current) { first.current = false; return } if (window.innerWidth <= 600) right.current?.scrollIntoView({ block: 'start' }) }, [sel])
  if (!m) return <Navigate to="/meetings" />
  if (!can(me, 'manage') || m.stage === 'confirmed' || m.stage === 'none') return <Navigate to={m.stage === 'none' ? `/meetings/${m.id}` : `/meetings/${m.id}/view/${m.stage === 'confirmed' ? 'minutes' : 'agenda'}`} />
  const minutesMode = m.stage === 'draft_minutes' || m.stage === 'review'
  const { map: sch, end } = schedule(m)
  const item = findItem(m, sel)

  /**
   * Change the agenda. Each change marks the board pack out of date and is written to the change log.
   * A note with a key replaces the latest entry with the same key, so typing a title logs one entry, not one per letter.
   */
  const upM: UpM = (fn, note) => mutate(st => {
    const mm = findMeeting(st, m.id)!
    fn(mm, st); touchAgenda(mm)
    if (!note) return
    const { text, key } = typeof note === 'string' ? { text: note, key: undefined } : note
    const top = mm.agendaLog[0]
    if (key && top?.key === key && top.by === st.userId) { top.text = text; top.at = nowISO() }
    else mm.agendaLog.unshift({ at: nowISO(), by: st.userId, text, key })
  })
  const upI: UpI = (fn, note) => upM(mm => { const it = findItem(mm, sel); if (it) fn(it) }, note)
  /** Change an item's minutes. Minutes are not part of the board pack, so the pack stays current. */
  const upMin = (itemId: string) => (fn: (it: AgendaItem) => void) => mutate(st => { const it = findItem(findMeeting(st, m.id)!, itemId); if (it) fn(it) })
  /** Leave the current item, checking first that no unsaved minute is lost. */
  const leaveOk = async () => {
    if (!dirty.current) return true
    if (!(await confirmDialog('Discard this minute?', 'The minute you are writing has not been saved. Leaving this item discards it.', 'Discard minute'))) return false
    dirty.current = false
    return true
  }
  const pick = async (id: string) => { if (id !== sel && (await leaveOk())) setSel(id) }
  const goTo = async (to: string) => { if (await leaveOk()) nav(to) }
  /** Earlier minutes listed on these items are no longer scheduled for confirmation here once the items go. */
  const unschedule = (st: State, items: AgendaItem[]) => items.forEach(it => (it.confirmIds ?? []).forEach(cid => {
    const x = findMeeting(st, cid)
    if (x && x.confirmAtId === m.id && !it.confirmResults?.[cid]) x.confirmAtId = undefined
  }))
  /** Removing an item from a published agenda rebuilds the board pack at once, so nobody reads a paper that is gone. */
  const rebuildAfterRemoval = () => { if (m.pack && m.stage === 'published') { publishAgenda(m.id, 'auto'); toast('Board pack rebuilt without the removed papers') } }

  const addItem = (secId: string, type: ItemType, afterId?: string) => {
    const it = newItem(type === 'standard' ? 'New agenda item' : type === 'vote' ? 'Vote' : TYPE_NAME[type], {
      // minutes already scheduled for confirmation at this meeting are ticked straight away
      type, confirmIds: type === 'confirm_minutes' ? s.meetings.filter(x => x.confirmAtId === m.id && x.stage === 'review').map(x => x.id) : undefined,
      actionFilter: type === 'action_list' ? { overdue: true, completedSince: '', dueBefore: m.date } : undefined,
      purpose: type === 'vote' || type === 'confirm_minutes' ? 'decision' : type === 'standard' ? '' : 'noting',
      vote: type === 'vote' ? { motion: '', sponsor: '', voters: s.people.filter(p => p.boardMember && !p.removed).map(p => p.id), anonymous: false, status: 'not_started', ballots: [] } : undefined,
    })
    upM(mm => { const sec = mm.sections.find(x => x.id === secId)!; const i = afterId ? sec.items.findIndex(x => x.id === afterId) + 1 : sec.items.length; sec.items.splice(i, 0, it) }, `Added item "${it.title}"`)
    setSel(it.id)
  }
  const flat = m.sections.flatMap(x => x.items)
  const moveItem = (itemId: string, dir: -1 | 1) => upM(mm => {
    const si = mm.sections.findIndex(x => x.items.some(i => i.id === itemId)), sec = mm.sections[si], i = sec.items.findIndex(x => x.id === itemId)
    const [it] = sec.items.splice(i, 1)
    if (i + dir < 0 && si > 0) mm.sections[si - 1].items.push(it)
    else if (i + dir > sec.items.length && si < mm.sections.length - 1) mm.sections[si + 1].items.unshift(it)
    else sec.items.splice(Math.max(0, Math.min(sec.items.length, i + dir)), 0, it)
  }, `Moved "${findItem(m, itemId)?.title}" ${dir < 0 ? 'up' : 'down'}`)
  /** Drop a dragged item on another item (it takes that item's place) or on a section (it goes to the end). */
  const dropOn = (targetId: string, secId: string) => {
    const from = drag.current; drag.current = ''
    if (!from || from === targetId) return
    const order = (x: Meeting) => x.sections.map(sec => sec.id + ':' + sec.items.map(i => i.id).join(',')).join('|')
    const dst0 = m.sections.find(x => x.id === secId)
    if (!dst0) return
    // where the target sits before the dragged item is lifted out
    const at = targetId ? dst0.items.findIndex(x => x.id === targetId) : dst0.items.length
    const next = structuredClone(m.sections)
    const src = next.find(x => x.items.some(i => i.id === from))
    if (!src) return
    const [it] = src.items.splice(src.items.findIndex(i => i.id === from), 1)
    const dst = next.find(x => x.id === secId)!
    dst.items.splice(Math.min(at < 0 ? dst.items.length : at, dst.items.length), 0, it)
    if (order({ ...m, sections: next }) === order(m)) return
    upM(mm => { mm.sections = next }, `Moved "${it.title}"`)
  }
  const delItem = async (it: AgendaItem) => {
    const n = (k: number, one: string) => `${k} ${one}${k === 1 ? '' : 's'}`
    if (!(await confirmDialog('Delete this item?', `"${it.title || 'Untitled item'}" and its ${n(it.docs.length, 'document')} and ${n(it.minutes.length, 'minute')} will be removed.`, 'Delete item'))) return
    if (sel === it.id) dirty.current = false
    upM((mm, st) => { unschedule(st, mm.sections.flatMap(x => x.items).filter(x => x.id === it.id)); mm.sections.forEach(sec => { sec.items = sec.items.filter(x => x.id !== it.id) }) }, `Deleted item "${it.title}"`)
    setSel('close'); rebuildAfterRemoval()
  }
  const delSec = async (secId: string, title: string) => {
    if (!(await confirmDialog('Delete this section?', `"${title}" and every item in it will be removed.`, 'Delete section'))) return
    if (m.sections.find(x => x.id === secId)?.items.some(i => i.id === sel)) { dirty.current = false; setSel('close') }
    upM((mm, st) => { unschedule(st, mm.sections.find(x => x.id === secId)?.items ?? []); mm.sections = mm.sections.filter(x => x.id !== secId) }, `Deleted section "${title}"`)
    rebuildAfterRemoval()
  }
  const moveSec = (secId: string, dir: -1 | 1) => upM(mm => { const i = mm.sections.findIndex(x => x.id === secId); const [x] = mm.sections.splice(i, 1); mm.sections.splice(Math.max(0, i + dir), 0, x) },
    `Moved section "${m.sections.find(x => x.id === secId)?.title}" ${dir < 0 ? 'up' : 'down'}`)
  const has = (t: ItemType) => m.sections.some(sec => sec.items.some(i => i.type === t))
  const finish = async () => {
    if (!(await leaveOk())) return
    const open = openVotesIn(m)
    if (open.length) { toast(`Close the vote on "${open[0].title}" before finishing the draft minutes`); return }
    if (pendingConfirmations(m).length && !(await confirmDialog('Minutes still to confirm', 'This agenda lists earlier minutes that have not been confirmed yet. Finish anyway?', 'Finish anyway'))) return
    setStage(m.id, 'review'); nav(`/meetings/${m.id}`, { state: { dlg: 'tasks' } })
  }
  const publish = async () => {
    if (!(await leaveOk())) return
    if (!(await confirmDialog(m.pack ? 'Republish the agenda?' : 'Publish the agenda?', 'This builds the board pack. Nobody is notified until you choose to email it.', m.pack ? 'Republish' : 'Publish'))) return
    publishAgenda(m.id); nav(`/meetings/${m.id}`, { state: { dlg: 'published' } })
  }

  return (
    <div className="overlay">
      <div className="overlay-bar">
        <button type="button" className="back" onClick={() => goTo(`/meetings/${m.id}`)}><ArrowLeft size={15} /><span className="ellip">Back to {m.title} | {fmtDate(m.date)}</span></button>
        <h1 className="grow center ttl"><span className="sr-only">{m.title}: </span>{STAGE_LABEL[m.stage]}</h1>
        <span className="tiny saved" style={{ opacity: 0.7 }}>Saved automatically</span>
        <button className="btn ghost small" onClick={() => goTo(`/meetings/${m.id}/view/${minutesMode ? 'minutes' : 'agenda'}`)}>Preview</button>
        {!minutesMode && <button className="btn small" onClick={publish}>{m.pack ? 'Republish agenda' : 'Publish agenda'}</button>}
        {m.stage === 'draft_minutes' && <><button className="btn ghost small" onClick={async () => {
          const open = openVotesIn(m)
          if (open.length) { toast(`Close the vote on "${open[0].title}" before rolling back`); return }
          if (!(await leaveOk())) return
          if (await confirmDialog('Roll back to the agenda?', 'The meeting returns to "Agenda published". Your minutes are kept and reappear when minute taking starts again.', 'Roll back')) { setStage(m.id, 'published'); nav(`/meetings/${m.id}`) } }}>Roll back</button>
          <button className="btn small" onClick={finish}>Finish draft minutes</button></>}
        <button className="iconbtn" aria-label="Close" onClick={() => goTo(`/meetings/${m.id}`)}><X size={18} /></button>
      </div>
      {m.pack?.stale && m.stage === 'published' && <div className="alert warn small ed-stale">
        <span>The agenda has changed since board pack version {m.pack.version} was built. The pack rebuilds itself {AUTO_REBUILD_MINS} minutes after the last change, or you can republish now.</span>
        <button className="link" onClick={() => { publishAgenda(m.id, 'rebuild'); toast('Board pack rebuilt') }}>Rebuild now</button></div>}
      <div className="ed">
        <div className="ed-left">
          <div className="ed-time row"><Clock size={13} />Meeting starts {fmtMins(toMins(m.start))}</div>
          {m.sections.map((sec, si) => (
            <div key={sec.id} className="ed-sec" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); dropOn('', sec.id) }}>
              <div className="ed-sec-h">
                <span className="n">{si + 1}</span>
                {editSec === sec.id
                  ? <input type="text" autoFocus aria-label="Section heading" defaultValue={sec.title} onBlur={e => {
                    const v = e.target.value.trim()
                    if (!secCancel.current && v && v !== sec.title) upM(mm => { mm.sections[si].title = v }, `Renamed section "${sec.title}" to "${v}"`)
                    secCancel.current = false; setEditSec('')
                  }} onKeyDown={e => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                    if (e.key === 'Escape') { secCancel.current = true; (e.target as HTMLInputElement).blur() }
                  }} />
                  : <span className="t" onDoubleClick={() => setEditSec(sec.id)}>{sec.title}</span>}
                <Menu label={sec.title} items={[{ label: 'Edit heading', onClick: () => setEditSec(sec.id) }, { label: 'Move up', disabled: si === 0, onClick: () => moveSec(sec.id, -1) },
                  { label: 'Move down', disabled: si === m.sections.length - 1, onClick: () => moveSec(sec.id, 1) }, 'sep', { label: 'Delete section', danger: true, onClick: () => delSec(sec.id, sec.title) }]} />
              </div>
              {sec.items.map(it => (
                <div key={it.id} role="button" tabIndex={0} className={`ed-item ${sel === it.id ? 'on' : ''}`} onClick={() => pick(it.id)} onKeyDown={e => e.key === 'Enter' && pick(it.id)}
                  draggable onDragStart={() => { drag.current = it.id }} onDragOver={e => e.preventDefault()} onDrop={e => { e.stopPropagation(); dropOn(it.id, sec.id) }}>
                  <div className="row top" style={{ gap: 8 }}>
                    <GripVertical size={15} style={{ marginTop: 3, opacity: 0.45, cursor: 'grab', flex: 'none' }} />
                    <div className="grow">
                      <div className="t">{sch[it.id].num} {it.title || <span className="muted">Untitled item</span>}</div>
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
                    <Menu label={it.title} items={[{ label: 'Edit item', onClick: () => pick(it.id) },
                      { label: 'Move up', disabled: flat[0]?.id === it.id, hint: 'Already first', onClick: () => moveItem(it.id, -1) },
                      { label: 'Move down', disabled: flat[flat.length - 1]?.id === it.id, hint: 'Already last', onClick: () => moveItem(it.id, 1) },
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
          <div role="button" tabIndex={0} className={`ed-item ed-close ${sel === 'close' ? 'on' : ''}`} onClick={() => pick('close')} onKeyDown={e => e.key === 'Enter' && pick('close')}>
            <div className="t">Close the meeting</div>
            <div className="meta"><span>Agenda ends {fmtMins(end)}</span><span>Scheduled close {fmtMins(toMins(m.close))}</span>
              {end > toMins(m.close) && <Tag tone="hot">{fmtDuration(end - toMins(m.close))} over</Tag>}</div>
          </div>
        </div>

        <div className="ed-right" ref={right}><div className="inner stack">
          {sel === 'close' || !item ? <ClosePane m={m} upM={upM} end={end} /> : (
            <>
              <div className="spread">
                <h2 className="wrap-any">{sch[item.id].num} {item.title || 'Untitled item'}</h2>
                <Tag tone="soft">{TYPE_NAME[item.type]}</Tag>
              </div>
              {item.tip && !minutesMode && <div className="tip"><Lightbulb size={16} style={{ flex: 'none', marginTop: 2 }} /><span><b>Preparation tip.</b> {item.tip}</span></div>}
              {minutesMode ? <MinutesPane key={item.id} m={m} item={item} upI={upI} upMin={upMin(item.id)} onDirty={v => { dirty.current = v }} /> : <ItemFields key={item.id} m={m} item={item} upI={upI} num={sch[item.id].num} />}
            </>
          )}
        </div></div>
      </div>
    </div>
  )
}

type Note = string | { text: string; key: string }
type UpI = (fn: (it: AgendaItem) => void, note?: Note) => void
type UpM = (fn: (mm: Meeting, st: State) => void, note?: Note) => void

function ItemFields({ m, item, upI, num }: { m: Meeting; item: AgendaItem; upI: UpI; num: string }) {
  const s = useStore()
  const me = useMe()
  const fileRef = useRef<HTMLInputElement>(null)
  const [gov, setGov] = useState(false)
  const [title, setTitle] = useState(item.title)
  const [dur, setDur] = useState(String(item.duration))
  const name = `"${item.title || 'Untitled item'}"`
  const key = (field: string) => `${item.id}:${field}`
  const papers = itemPapers(item, num, s.meetings)
  const linked = new Set(item.docs.filter(d => d.source === 'governance').map(d => d.fileId ?? d.name))
  const addFiles = (names: string[]) => { if (names.length) upI(it => { names.forEach(n => it.docs.push(newDoc(n))) }, `Added ${names.length === 1 ? `paper "${names[0]}"` : `${names.length} papers`} to ${name}`) }
  return (
    <>
      <Field label="Title" hint={title.trim() ? `${title.length} of 75 characters` : 'A title is required. Leave the field empty and the previous title is kept.'}>
        <input type="text" maxLength={75} value={title} aria-invalid={!title.trim()} onChange={e => {
          const v = e.target.value; setTitle(v)
          if (v.trim()) upI(it => { it.title = v }, { text: `Changed the title of item ${num} to "${v.trim()}"`, key: key('title') })
        }} onBlur={() => { if (!title.trim()) setTitle(item.title) }} /></Field>
      <Field label="Description" hint="Printed on the agenda under this item."><RichText value={item.description} onChange={v => upI(it => { it.description = v }, { text: `Edited the description of ${name}`, key: key('description') })} placeholder="Describe this item for the board." /></Field>
      <div className="grid3">
        <Field label="Purpose"><select value={item.purpose} onChange={e => upI(it => { it.purpose = e.target.value as Purpose }, `Changed the purpose of ${name} to ${PURPOSE_LABEL[e.target.value as Purpose].toLowerCase()}`)}>{Object.entries(PURPOSE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="Duration (minutes)" hint={`Whole minutes, up to ${MAX_ITEM_MINS}.`}><input type="number" min={0} max={MAX_ITEM_MINS} step={1} value={dur} onChange={e => {
          setDur(e.target.value)
          const n = Math.min(MAX_ITEM_MINS, Math.max(0, Math.round(+e.target.value || 0)))
          if (e.target.value !== '' && n !== item.duration) upI(it => { it.duration = n }, { text: `Changed the duration of ${name} to ${n} min`, key: key('duration') })
        }} onBlur={() => setDur(String(item.duration))} /></Field>
        <div />
      </div>
      <Field label="Presenters"><PeoplePicker value={item.presenters} onChange={v => upI(it => { it.presenters = v }, `Changed the presenters of ${name}`)} placeholder="Add a presenter" /></Field>

      {item.type === 'confirm_minutes' && <ConfirmSetup m={m} item={item} upI={upI} />}
      {item.type === 'interests' && <InterestsTable />}
      {item.type === 'action_list' && <ActionListPane m={m} item={item} upI={upI} edit />}
      {item.type === 'vote' && <VoteSetup item={item} upI={upI} />}

      <div className="stack tight">
        <div className="label">Supporting documents</div>
        {papers.map(p => (
          <div key={p.doc?.id ?? p.label} className="docrow"><span className="lab">{p.label}</span><FileText size={15} /><span className="grow small bold wrap-any">{p.title}</span>
            <span className="tiny muted">{p.generated ? 'generated when the board pack is built' : <>{p.doc!.size}{p.doc!.source === 'governance' ? ' · governance document' : ''}{p.linked ? ' · linked, not merged into the pack' : ''}</>}</span>
            {p.doc && <button className="iconbtn" aria-label={`Remove ${p.doc.name}`} onClick={async () => { const d = p.doc!; if (!(await confirmDialog('Remove this paper?', `"${d.name}" will be removed from ${name}.`, 'Remove paper'))) return; upI(it => { it.docs = it.docs.filter(x => x.id !== d.id) }, `Removed paper "${d.name}" from ${name}`) }}><Trash2 size={14} /></button>}</div>
        ))}
        <input ref={fileRef} type="file" multiple hidden onChange={e => { addFiles([...(e.target.files ?? [])].map(f => f.name)); e.target.value = '' }} />
        <div className="drop" {...rowLink(() => fileRef.current?.click(), 'button')} onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); e.stopPropagation(); addFiles([...e.dataTransfer.files].map(f => f.name)) }}>
          Drop files here or click to choose. Each paper is labelled with the item number and a letter. Spreadsheets are linked from the agenda and lettered after the papers in the pack.</div>
        <button className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => setGov(true)}>Link a governance document</button>
      </div>
      {gov && (
        <Modal title="Link a governance document" onClose={() => setGov(false)}>
          <div className="card flush" style={{ maxHeight: 340, overflowY: 'auto' }}>
            {s.files.filter(f => canSeeFile(s.folders, me, f)).map(f => { const done = linked.has(f.id) || linked.has(f.name); return (
              <div key={f.id} className={`lrow ${done ? '' : 'click'}`} aria-disabled={done} {...rowLink(() => { if (done) return; upI(it => { it.docs.push({ ...newDoc(f.name, 'governance', f.pages), size: f.size, fileId: f.id }) }, `Linked governance document "${f.name}" to ${name}`); setGov(false) }, 'button')}>
                <FileText size={15} /><div className="grow"><b>{f.name}</b><div className="tiny muted">{s.folders.find(x => x.id === f.folderId)?.name ?? 'Documents'}</div></div>{done && <Tag tone="soft">Already linked</Tag>}</div>) })}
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
        // scheduling here takes the minutes off any other agenda, so they are never confirmed at two meetings
        scheduleConfirmation(x.id, v ? m.id : undefined)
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

/** Default "completed since" date: the previous meeting of the same board or committee, or three months before this one. */
const lastMeetingDate = (meetings: Meeting[], m: Meeting) => {
  const prev = meetings.filter(x => x.id !== m.id && x.date < m.date && (x.committeeId ?? '') === (m.committeeId ?? '')).sort((a, b) => b.date.localeCompare(a.date))[0]
  if (prev) return prev.date
  const d = new Date(m.date + 'T00:00:00'); d.setMonth(d.getMonth() - 3)
  return isoDate(d)
}

function ActionListPane({ m, item, upI, edit }: { m: Meeting; item: AgendaItem; upI: UpI; edit?: boolean }) {
  const s = useStore()
  const f = item.actionFilter ?? { overdue: true, completedSince: '', dueBefore: '' }
  const rows = actionsForItem(s, f)
  const set = (p: Partial<typeof f>) => upI(it => { it.actionFilter = { ...f, ...p } }, { text: `Changed the filters of the action list`, key: `${item.id}:filter` })
  return (
    <div className="card flush">
      <div className="card-h"><h3>Action list</h3><span className="tiny muted">{rows.length} {rows.length === 1 ? 'action matches' : 'actions match'}</span></div>
      {edit && <div className="stack tight" style={{ padding: 16, borderBottom: '1.5px solid var(--line)' }}>
        <Check checked={f.overdue} onChange={v => set({ overdue: v })}>Overdue actions</Check>
        <Check checked={!!f.completedSince} onChange={v => set({ completedSince: v ? lastMeetingDate(s.meetings, m) : '' })}>Actions completed since {f.completedSince && <input aria-label="Completed since" className="inline-input" style={{ width: 150 }} type="date" value={f.completedSince} onChange={e => set({ completedSince: e.target.value })} />}</Check>
        <Check checked={!!f.dueBefore} onChange={v => set({ dueBefore: v ? m.date : '' })}>Actions due before {f.dueBefore && <input aria-label="Due before" className="inline-input" style={{ width: 150 }} type="date" value={f.dueBefore} onChange={e => set({ dueBefore: e.target.value })} />}</Check>
      </div>}
      {rows.map(a => (
        <div key={a.minute.id} className="lrow"><div className="grow"><div className="title" style={{ fontSize: 14 }}>{a.minute.title}</div>
          {a.minute.body && <div className="small wrap-any">{stripHtml(a.minute.body)}</div>}
          <div className="tiny muted">{a.num} {a.item.title} in {a.meeting.title} · {a.minute.owners?.map(personName).join(', ') || 'Unassigned'} · due {fmtDate(a.minute.dueDate) || 'not set'}{a.minute.status === 'done' && a.minute.completedAt ? ` · completed ${fmtDate(a.minute.completedAt)}` : ''}</div></div>
          {isOverdue(a.minute) ? <Tag tone="hot">Overdue</Tag> : <Tag tone={a.minute.status === 'done' ? 'teal' : 'soft'}>{STATUS_LABEL[a.minute.status ?? 'not_started']}</Tag>}</div>
      ))}
      {rows.length === 0 && <div className="empty" style={{ padding: 20 }}>No actions match these filters.</div>}
    </div>
  )
}

function VoteSetup({ item, upI }: { item: AgendaItem; upI: UpI }) {
  const s = useStore()
  const v = item.vote!
  // once voting opens, who votes and whether names are recorded are fixed, so the ballots and the decision always agree
  const locked = v.status !== 'not_started'
  const noAccess = v.voters.filter(p => s.people.find(x => x.id === p)?.invited !== 'active')
  const board = s.people.filter(p => p.boardMember && !p.removed)
  return (
    <div className="card stack">
      <h4>Vote details</h4>
      <Field label="Motion or resolution" hint={locked ? 'The motion is recorded with the decision. Change it only to correct an error.' : undefined}><RichText value={v.motion} onChange={x => upI(it => { it.vote!.motion = x }, { text: `Edited the motion of "${item.title}"`, key: `${item.id}:motion` })} placeholder="That the Board approves..." /></Field>
      <Field label="Sponsor"><PersonSelect value={v.sponsor} onChange={x => upI(it => { it.vote!.sponsor = x }, `Changed the sponsor of "${item.title}"`)} /></Field>
      {locked ? <>
        <Field label={`Voters (${v.voters.length})`}><div className="small">{v.voters.map(personName).join(', ') || 'None'}</div></Field>
        <Check checked={v.anonymous} disabled onChange={() => undefined}>Anonymous voting (names are not recorded in the minutes)</Check>
        <p className="tiny muted">Voters and anonymity are locked once voting opens.</p>
      </> : <>
        <Field label={`Voters (${v.voters.length} of ${board.length} board members)`}>
          <PeoplePicker value={v.voters} onChange={x => upI(it => { it.vote!.voters = x }, `Changed the voters on "${item.title}"`)} options={board} placeholder="Add a voter" /></Field>
        {noAccess.length > 0 && <div className="alert small">{noAccess.map(personName).join(', ')} {noAccess.length === 1 ? 'has' : 'have'} not signed in yet and will need the minute taker to enter their vote.</div>}
        <Check checked={v.anonymous} onChange={x => upI(it => { it.vote!.anonymous = x }, `Turned anonymous voting ${x ? 'on' : 'off'} for "${item.title}"`)}>Anonymous voting (names are not recorded in the minutes)</Check>
      </>}
    </div>
  )
}

function ClosePane({ m, upM, end }: { m: Meeting; upM: UpM; end: number }) {
  const s = useStore()
  const later = s.meetings.filter(x => x.date > m.date).sort((a, b) => a.date.localeCompare(b.date))
  const [close, setClose] = useState(m.close)
  const closeError = (v: string) => !Number.isFinite(toMins(v)) ? 'A close time is required. The previous close time is kept until you enter one.'
    : toMins(v) <= toMins(m.start) ? `The close time must be after the start time (${fmtMins(toMins(m.start))}). The previous close time is kept.` : ''
  const closeErr = closeError(close)
  return (
    <>
      <h2>Close the meeting</h2>
      <Field label="Next meeting"><select value={m.closeItem.nextMeetingId} onChange={e => upM(mm => { mm.closeItem.nextMeetingId = e.target.value }, 'Changed the next meeting')}>
        <option value="">Not set</option>{later.map(x => <option key={x.id} value={x.id}>{fmtDate(x.date)} · {x.title}</option>)}</select></Field>
      <Field label="Close time" hint={closeErr || `Total duration ${fmtDuration(toMins(m.close) - toMins(m.start))}. The agenda items run to ${fmtMins(end)}.`}>
        <input type="time" required value={close} aria-invalid={!!closeErr} style={{ width: 160 }} onChange={e => {
          const v = e.target.value; setClose(v)
          // only a time after the start is saved; anything else keeps the last valid close time
          if (closeError(v) === '' && v !== m.close) upM(mm => { mm.close = v }, { text: `Changed the close time to ${fmtMins(toMins(v))}`, key: `${m.id}:close` })
        }} onBlur={() => setClose(m.close)} /></Field>
      <Check checked={m.closeItem.includeActions} onChange={v => mutate(st => { findMeeting(st, m.id)!.closeItem.includeActions = v })}>Include a summary of actions raised in this meeting at the end of the minutes</Check>
      <Field label="Closing note (optional)"><textarea value={m.closeItem.note} onChange={e => upM(mm => { mm.closeItem.note = e.target.value })} /></Field>
    </>
  )
}

// ---------- minutes ----------
function MinuteForm({ kind, init, date, onSave, onCancel, onDirty }: { kind: Minute['kind']; init?: Minute; date: string; onSave: (m: Minute) => void; onCancel: () => void; onDirty: (v: boolean) => void }) {
  const [f, setF] = useState<Minute>(init ?? { id: uid(), kind, title: '', body: '', decisionDate: date, outcome: '', owners: [], status: 'not_started', updates: [], dueDate: '' })
  const [start] = useState(() => JSON.stringify(f))
  const changed = JSON.stringify(f) !== start
  useEffect(() => { onDirty(changed) }, [changed]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onDirty(false), []) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<Minute>) => setF({ ...f, ...p })
  const sameMover = kind === 'decision' && !!f.mover && f.mover === f.seconder
  const noOwner = kind === 'action' && !(f.owners ?? []).length
  // a past due date is allowed (an action can be recorded late) but is flagged, because it is overdue straight away
  const pastDue = kind === 'action' && !!f.dueDate && f.dueDate < todayISO() && f.dueDate !== init?.dueDate
  const ok = (kind === 'note' ? stripHtml(f.body) : f.title.trim()) && !sameMover && !noOwner
  const close = async () => {
    if (changed && !(await confirmDialog(`Discard this ${kind}?`, 'What you have typed has not been saved.', 'Discard'))) return
    onCancel()
  }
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
          <Field label="Seconded by" hint={sameMover ? 'The seconder must be a different person from the mover.' : undefined}><PersonSelect value={f.seconder} onChange={v => set({ seconder: v })} none="Not recorded" /></Field>
        </div></>}
      {kind === 'action' && <>
        <Field label="Due date" hint={pastDue ? 'This date is in the past, so the action will show as overdue straight away.' : undefined}><input type="date" style={{ width: 200 }} value={f.dueDate} onChange={e => set({ dueDate: e.target.value })} /></Field>
        <Field label="Owners" hint={noOwner ? 'Add at least one owner, so someone is reminded about this action.' : undefined}><PeoplePicker value={f.owners ?? []} onChange={v => set({ owners: v })} placeholder="Add an owner" /></Field></>}
      <RichText value={f.body} onChange={v => set({ body: v })} placeholder={kind === 'note' ? 'Record the discussion.' : 'Details (optional)'} />
      <div className="row"><button className="btn small" disabled={!ok} onClick={() => { onDirty(false); onSave(f) }}>Save</button><button className="btn ghost small" onClick={close}>Close</button></div>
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

const MINUTE_NAME: Record<Minute['kind'], string> = { note: 'note', decision: 'decision', action: 'action' }
const minuteText = (mi: Minute) => mi.kind === 'note' ? `a note on` : `${MINUTE_NAME[mi.kind]} "${mi.title}" on`

function MinutesPane({ m, item, upI, upMin, onDirty }: { m: Meeting; item: AgendaItem; upI: UpI; upMin: (fn: (it: AgendaItem) => void) => void; onDirty: (v: boolean) => void }) {
  const [form, setForm] = useState<null | { kind: Minute['kind']; init?: Minute }>(null)
  const [details, setDetails] = useState(false)
  const [moveTo, setMoveTo] = useState<Minute | null>(null)
  const sch = schedule(m).map
  const where = `item ${sch[item.id].num} of ${m.title}`
  const save = (mi: Minute) => {
    upMin(it => { const i = it.minutes.findIndex(x => x.id === mi.id); if (i >= 0) it.minutes[i] = mi; else it.minutes.push(mi) })
    if (!form?.init) log(mi.kind === 'action' ? 'Actions' : 'Meetings', mi.kind === 'action' ? `Raised action "${mi.title}" ${where}` : `Recorded ${minuteText(mi)} ${where}`)
    else log('Meetings', `Edited ${minuteText(mi)} ${where}`)
    // owners are told when an action is assigned to them; on an edit, only owners who are new to it
    if (mi.kind === 'action') {
      const added = (mi.owners ?? []).filter(o => !(form?.init?.owners ?? []).includes(o))
      if (added.length) notifyActionOwners(mi, added, m.title)
    }
    setForm(null)
  }
  const shift = (mid: string, dir: -1 | 1) => upMin(it => { const i = it.minutes.findIndex(x => x.id === mid); const [x] = it.minutes.splice(i, 1); it.minutes.splice(Math.max(0, i + dir), 0, x) })
  const del = async (mi: Minute) => {
    const extra = mi.kind === 'action' ? ' The action is also removed from the Actions register and from its owners’ dashboards.' : mi.kind === 'decision' ? ' The decision is also removed from the Decisions register.' : ''
    if (!(await confirmDialog(`Delete this ${MINUTE_NAME[mi.kind]}?`, `This cannot be undone.${extra}`, `Delete ${MINUTE_NAME[mi.kind]}`))) return
    upMin(it => { it.minutes = it.minutes.filter(x => x.id !== mi.id) })
    log(mi.kind === 'action' ? 'Actions' : 'Meetings', `Deleted ${minuteText(mi)} ${where}`)
  }
  const move = (mi: Minute, toId: string) => {
    mutate(st => { const mm = findMeeting(st, m.id)!; const a = findItem(mm, item.id), b = findItem(mm, toId); if (!a || !b) return; a.minutes = a.minutes.filter(x => x.id !== mi.id); b.minutes.push(mi) })
    log('Meetings', `Moved ${minuteText(mi)} ${where} to item ${sch[toId].num}`)
    setMoveTo(null)
  }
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
      {item.type === 'action_list' && <ActionListPane m={m} item={item} upI={upI} />}
      {item.type === 'vote' && <VoteRun m={m} item={item} />}

      <h3>Minutes</h3>
      {item.minutes.map((mi, i) => form?.init?.id === mi.id ? <MinuteForm key={mi.id} kind={mi.kind} init={mi} date={m.date} onSave={save} onCancel={() => setForm(null)} onDirty={onDirty} /> : (
        <MinuteCard key={mi.id} mi={mi} menu={<Menu label={mi.title || 'this minute'} items={[
          { label: 'Edit', disabled: !!form, hint: 'Save or close the open minute first', onClick: () => setForm({ kind: mi.kind, init: mi }) },
          { label: 'Move up', disabled: i === 0, hint: 'Already first', onClick: () => shift(mi.id, -1) },
          { label: 'Move down', disabled: i === item.minutes.length - 1, hint: 'Already last', onClick: () => shift(mi.id, 1) },
          { label: 'Move to another item', onClick: () => setMoveTo(mi) }, 'sep', { label: 'Delete', danger: true, onClick: () => del(mi) }]} />} />
      ))}
      {form && !form.init ? <MinuteForm kind={form.kind} date={m.date} onSave={save} onCancel={() => setForm(null)} onDirty={onDirty} /> : !form && (
        <div className="row wrap"><span className="muted">{item.minutes.length ? 'Add another minute:' : 'Add a minute:'}</span>
          <button className="btn ghost small" onClick={() => setForm({ kind: 'note' })}>Note</button>
          <button className="btn ghost small" onClick={() => setForm({ kind: 'decision' })}>Decision</button>
          <button className="btn ghost small" onClick={() => setForm({ kind: 'action' })}>Action</button></div>
      )}
      {moveTo && (
        <Modal title="Move minute to another item" onClose={() => setMoveTo(null)}>
          <div className="card flush" style={{ maxHeight: 340, overflowY: 'auto' }}>
            {m.sections.flatMap(x => x.items).filter(i => i.id !== item.id).map(i => (
              <div key={i.id} className="lrow click" {...rowLink(() => move(moveTo, i.id), 'button')}>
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
  // signed minutes are kept in the board only folder, so only people who can open it can sign
  const signerOptions = s.people.filter(p => !p.removed && can(p, 'boardOnly'))
  return (
    <div className="card flush">
      <div className="card-h"><h3>Minutes to be confirmed</h3></div>
      {ids.length === 0 && <div className="empty" style={{ padding: 20 }}>No minutes were selected for confirmation at this meeting.</div>}
      {ids.map(cid => { const t = s.meetings.find(x => x.id === cid); const r = item.confirmResults?.[cid]; if (!t) return null
        const file = r?.fileId ? s.files.find(f => f.id === r.fileId) : undefined
        const elsewhere = !r && t.stage === 'confirmed' ? s.meetings.find(x => x.id === t.confirmedInId) : undefined
        return (
        <div key={cid} className="lrow"><FileText size={16} /><div className="grow"><div className="title" style={{ fontSize: 14 }}>{t.title}</div><div className="tiny muted">{fmtDate(t.date)}</div></div>
          <button className="link small" onClick={() => nav(`/meetings/${t.id}/view/minutes`)}>View</button>
          {r ? <><Tag tone="teal">{r.result === 'confirmed' ? 'Confirmed' : 'Confirmed with changes'}</Tag>
            {file?.sign?.status === 'pending' && <button className="link small" onClick={() => nav(`/documents/sign/${file.id}`)}>Signatures {file.sign.signed.length} of {file.sign.signers.length}</button>}
            {file?.sign?.status === 'complete' && <Tag tone="teal">Signed</Tag>}</>
            : t.stage === 'confirmed' ? <Tag tone="soft">Already confirmed{elsewhere ? ` at ${elsewhere.title}` : ''}</Tag>
            : t.stage !== 'review' ? <Tag tone="soft">Not in review</Tag>
            : <button className="btn small" onClick={() => { setDlg(cid); setMode('confirmed'); setNote(''); setSign(false); setS1(''); setS2('') }}>Confirm</button>}
        </div>) })}
      {dlg && (
        <Modal title="Confirm minutes" onClose={() => setDlg('')} footer={<><button className="btn ghost small" onClick={() => setDlg('')}>Cancel</button>
          <button className="btn small" disabled={(mode === 'confirmed_changes' && !note.trim()) || (mode !== 'postponed' && sign && !s1)} onClick={() => {
            const ok = confirmMinutes(m.id, item.id, dlg, mode, note, mode !== 'postponed' && sign ? [...new Set([s1, s2].filter(Boolean))] : [])
            setDlg('')
            toast(!ok ? 'These minutes can no longer be confirmed here' : mode === 'postponed' ? 'Minutes postponed' : sign ? 'Minutes confirmed and sent for signature. The earlier meeting is now locked.' : 'Minutes confirmed. The earlier meeting is now locked.')
          }}>{mode === 'postponed' ? 'Postpone' : 'Confirm minutes'}</button></>}>
          <p>Minutes of <b>{s.meetings.find(x => x.id === dlg)?.title}</b>. Once confirmed, that meeting is locked and cannot be edited.</p>
          {([['confirmed', 'Confirm as presented', 'No changes were requested.'], ['confirmed_changes', 'Confirm with changes', 'Corrections are noted at the start of the confirmed minutes and recorded here. The original text is not altered.'], ['postponed', 'Postpone to another meeting', 'The minutes return to the list of minutes awaiting confirmation.']] as const).map(([k, t, d]) => (
            <label key={k} className="check"><input type="radio" name="cm" checked={mode === k} onChange={() => setMode(k)} /><span><b>{t}</b><span className="small muted" style={{ display: 'block' }}>{d}</span></span></label>))}
          {mode === 'confirmed_changes' && <Field label="Corrections"><textarea value={note} onChange={e => setNote(e.target.value)} autoFocus /></Field>}
          {mode !== 'postponed' && <><Check checked={sign} onChange={setSign}>Request a signature on the confirmed minutes</Check>
            {sign && <><div className="grid2"><Field label="Signer 1"><PersonSelect value={s1} onChange={setS1} options={signerOptions} /></Field><Field label="Signer 2 (optional)"><PersonSelect value={s2} onChange={setS2} options={signerOptions.filter(p => p.id !== s1)} none="None" /></Field></div>
              <p className="tiny muted">{s1 ? 'The confirmed minutes are saved in the Board only folder in Documents, with a signing request to each signer.' : 'Choose at least one signer.'}</p></>}</>}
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
  const hasMotion = !!stripHtml(v.motion)
  const cast = (person: string, choice: Choice, comment: string) => castMeetingBallot(m.id, item.id, person, choice, comment, person === me.id ? undefined : me.id)
  return (
    <div className="card stack">
      <div className="spread"><h4>Vote</h4><Tag tone={v.status === 'open' ? 'blue' : v.status === 'closed' ? 'teal' : 'outline'}>{v.status === 'open' ? 'Voting in progress' : v.status === 'closed' ? 'Vote closed' : 'Not started'}</Tag></div>
      {v.motion ? <Prose html={v.motion} /> : <p className="muted">No motion text has been entered. Use "Edit item details" to add it.</p>}
      {v.status === 'not_started' && <div className="row wrap"><button className="btn small" disabled={!hasMotion || !v.voters.length} onClick={() => up(it => { it.vote!.status = 'open' })}>Open voting</button>
        <span className="small muted">{!hasMotion ? 'Enter the motion before voting opens.' : !v.voters.length ? 'Add at least one voter before voting opens.' : `${v.voters.length} voters. Voters and anonymity are locked once voting opens.`}</span></div>}
      {v.status !== 'not_started' && <>
        {v.anonymous && <div className="small muted">Anonymous voting: names are not recorded in the minutes.</div>}
        <Tally ballots={v.ballots} voters={v.voters} />
        {v.voters.includes(me.id) && <div className="small"><b>My vote:</b> {mine ? `You ${mine.choice === 'support' ? 'supported' : mine.choice === 'oppose' ? 'opposed' : 'abstained'}.` : 'You have not voted yet.'}</div>}
      </>}
      {v.status === 'open' && <div className="row wrap">
        {v.voters.includes(me.id) && !mine && <button className="btn small" onClick={() => setDlg('cast')}>Cast your vote</button>}
        <button className="btn ghost small" disabled={!pending.length} onClick={() => setDlg('assist')}>Help voters ({pending.length} pending)</button>
        <button className="btn ink small" onClick={() => { closeVote(m.id, item.id); toast('Vote closed. A decision has been added to the minutes.') }}>Close the vote</button>
      </div>}
      {v.status === 'closed' && <div className="row wrap"><button className="btn ghost small" disabled={!pending.length || m.stage !== 'draft_minutes'} onClick={() => up(it => { it.vote!.status = 'open' })}>Reopen voting</button>
        <span className="small muted">{m.stage !== 'draft_minutes' ? 'Voting can only be reopened while the meeting is in draft minutes.' : pending.length ? `Reopening lets the remaining ${pending.length} vote while the meeting is in draft minutes.` : 'Everyone has voted.'}</span></div>}
      {dlg === 'cast' && <BallotModal title="Cast your vote" onCast={cast} onClose={() => setDlg('')} />}
      {dlg === 'assist' && <BallotModal title="Help a voter" assisted voters={pending} onCast={cast} onClose={() => setDlg('')} />}
    </div>
  )
}
