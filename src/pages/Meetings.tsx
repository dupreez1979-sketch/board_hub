import { useState } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, CalendarPlus, ChevronDown, Copy, FileText, Lock, Plus, Send, Video } from 'lucide-react'
import {
  addMeeting, allActions, topicMeetings, applyTemplate, blankAgenda, can, canSeeMeeting, castMeetingBallot, cloneAgenda, confirmable, deleteBlock, deleteMeeting, docLabels, download, log, openVotesIn, mutate, pendingConfirmations, personName, publishAgenda,
  scheduleConfirmation, sendEmail, setStage, stepStage, toast, useMe, useStore, findMeeting, type State,
} from '../store'
import { STAGES, STAGE_LABEL, STAGE_TONE, docLabel, fmtDate, fmtDateTime, fmtDuration, fmtLongDate, fmtTime, fullName, isPast, schedule, stageIdx, toMins, todayISO, uid } from '../lib'
import { TEMPLATES } from '../seed'
import { Avatar, Check, Empty, Field, Menu, Modal, Page, PeoplePicker, PersonSelect, Prose, Tabs, Tag, confirmDialog, type MenuItem, rowLink, usePageTitle } from '../ui'
import { MeetingRow } from './Dashboard'
import { BallotModal, Tally } from './AgendaEditor'
import type { AgendaItem, Meeting } from '../types'

/** The notice text recipients read: what, when and where. */
const noticeText = (s: State, m: Pick<Meeting, 'title' | 'date' | 'start' | 'close' | 'locationId' | 'remoteOnly' | 'videoUrl'>) => {
  const loc = s.locations.find(l => l.id === m.locationId)
  const where = m.remoteOnly ? 'online' : loc ? `at ${loc.name}, ${loc.detail}` : ''
  return `You are invited to ${m.title} on ${fmtLongDate(m.date)}, ${fmtTime(m.start)} to ${fmtTime(m.close)}${where ? `, ${where}` : ''}.${m.videoUrl ? ` Video link: ${m.videoUrl}` : ''} A calendar invitation is attached.`
}
/** Meeting notices go to the board members invited to the meeting, the same people both ways they can be sent. */
const noticeRecipients = (s: State, m: Meeting) => m.attendees.filter(id => s.people.find(p => p.id === id)?.boardMember)

// ---------- list ----------
export function Meetings() {
  const me = useMe()
  const s = useStore()
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming')
  const [group, setGroup] = useState('all')
  const [adding, setAdding] = useState(false)
  const list = s.meetings.filter(m => canSeeMeeting(me, m) && (group === 'all' || (m.committeeId ?? 'board') === group))
  const upcoming = list.filter(m => !isPast(m)).sort((a, b) => a.date.localeCompare(b.date))
  const past = list.filter(isPast).sort((a, b) => b.date.localeCompare(a.date))
  const shown = tab === 'upcoming' ? upcoming : past
  return (
    <Page title="Meetings" actions={<>
      <select value={group} onChange={e => setGroup(e.target.value)} style={{ width: 240 }} aria-label="Filter by board or committee">
        <option value="all">Board and committees</option><option value="board">Board only</option>
        {s.committees.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      {can(me, 'manage') && <button className="btn" onClick={() => setAdding(true)}><Plus size={16} />Add meeting</button>}
    </>}>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'upcoming', label: 'Upcoming', count: upcoming.length }, { id: 'past', label: 'Past', count: past.length }]} />
      <div className="card flush pop">
        {shown.map(m => <MeetingRow key={m.id} m={m} />)}
        {shown.length === 0 && (can(me, 'manage')
          ? <Empty title={tab === 'past' ? 'No past meetings' : 'No meetings yet'} action={tab !== 'past' && <button className="btn small" onClick={() => setAdding(true)}>Add meeting</button>}>{tab === 'past' ? 'Meetings move here once their date has passed.' : 'Schedule a meeting to start building its agenda.'}</Empty>
          : <Empty title={tab === 'past' ? 'No past meetings' : 'Nothing published yet'}>{tab === 'past' ? 'Past meetings you attended will appear here.' : 'Meetings appear here once their agenda is published.'}</Empty>)}
      </div>
      {adding && <MeetingForm onClose={() => setAdding(false)} />}
    </Page>
  )
}

function MeetingForm({ onClose, meeting, onCreated, committeeId }: { onClose: () => void; meeting?: Meeting; onCreated?: (id: string) => void; committeeId?: string }) {
  const s = useStore()
  const nav = useNavigate()
  const def = s.locations.find(l => l.isDefault) ?? s.locations[0]
  const [f, setF] = useState(meeting ?? { title: '', date: '', start: '17:00', close: '19:00', locationId: def.id, committeeId, videoUrl: '', remoteOnly: false, adminId: s.userId, guests: '', notes: '' })
  const [notice, setNotice] = useState(false)
  const [newLoc, setNewLoc] = useState<null | { name: string; detail: string }>(null)
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p })
  const loc = s.locations.find(l => l.id === f.locationId)
  const dur = toMins(f.close) - toMins(f.start)
  const addLocation = () => {
    if (!newLoc?.name.trim()) return
    const id = uid()
    mutate(st => { st.locations.push({ id, name: newLoc.name.trim(), detail: newLoc.detail.trim(), timeZone: def.timeZone }) })
    log('Settings', `Added the meeting location ${newLoc.name.trim()}`)
    set({ locationId: id }); setNewLoc(null)
  }
  // why the save button is not available yet, shown beside it
  const blocked = !f.title.trim() ? 'Add a meeting title.' : !f.date ? 'Choose a date.' : !(dur > 0) ? 'The close time must be after the start time.' : ''
  const save = async () => {
    const title = f.title.trim()
    if (meeting) {
      // the confirmation schedule has to stay in date order: minutes are confirmed at a later meeting
      const at = findMeeting(s, meeting.confirmAtId)
      const lostAt = meeting.stage === 'review' && at && at.date < f.date ? at : undefined
      const lostFrom = s.meetings.filter(x => x.confirmAtId === meeting.id && x.stage === 'review' && x.date > f.date)
      const warn = [
        lostAt && `The minutes of this meeting are scheduled for confirmation at ${at!.title}, which is now earlier. That schedule will be cleared.`,
        ...lostFrom.map(x => `The minutes of ${x.title} can no longer be confirmed at this meeting. They will be taken off its agenda.`),
        stageIdx(meeting.stage) >= 3 && f.date > todayISO() && 'Minutes have already been taken for this meeting, but the new date is in the future.',
      ].filter(Boolean)
      if (f.date !== meeting.date && warn.length && !(await confirmDialog('Check the new date', warn.join(' '), 'Save anyway'))) return
      mutate(st => { Object.assign(findMeeting(st, meeting.id)!, { ...f, title }) })
      if (lostAt) scheduleConfirmation(meeting.id, undefined)
      lostFrom.forEach(x => scheduleConfirmation(x.id, undefined))
      log('Meetings', `Updated details of ${title}${f.date !== meeting.date ? `, including the date (${fmtDate(meeting.date)} to ${fmtDate(f.date)})` : ''}`)
      onClose(); return
    }
    if (f.date < todayISO() && !(await confirmDialog('This date is in the past', `${fmtLongDate(f.date)} has already passed. Add the meeting anyway, for example to record an earlier meeting?`, 'Add meeting'))) return
    const id = addMeeting({ title, date: f.date, start: f.start, close: f.close, locationId: f.locationId, committeeId: f.committeeId })
    if (notice) {
      const st = useStore.getState(), m = findMeeting(st, id)!
      sendEmail('Meeting notice', noticeRecipients(st, m), `Dear [First name],\n\n${noticeText(st, m)}`, { meetingId: id })
    }
    onClose()
    if (onCreated) onCreated(id); else nav(`/meetings/${id}`)
  }
  return (
    <Modal title={meeting ? 'Edit meeting details' : 'Add meeting'} onClose={onClose}
      footer={<>{blocked && <span className="small muted" role="status" style={{ marginRight: 'auto', alignSelf: 'center' }}>{blocked}</span>}<button className="btn ghost small" onClick={onClose}>Cancel</button><button className="btn small" disabled={!!blocked} onClick={save}>{meeting ? 'Save' : 'Add meeting'}</button></>}>
      <Field label="Meeting title" hint={`${f.title.length} of 75 characters`}><input type="text" maxLength={75} value={f.title} onChange={e => set({ title: e.target.value })} placeholder="February Board Meeting" autoFocus /></Field>
      {!meeting && <Field label="Board or committee"><select value={f.committeeId ?? ''} disabled={!!onCreated} onChange={e => set({ committeeId: e.target.value || undefined })}>
        <option value="">Board</option>{s.committees.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
      <div className="grid3">
        <Field label="Date"><input type="date" value={f.date} onChange={e => set({ date: e.target.value })} /></Field>
        <Field label="Start time"><input type="time" value={f.start} onChange={e => set({ start: e.target.value })} /></Field>
        <Field label="Close time" hint={dur > 0 ? `Duration: ${fmtDuration(dur)}` : 'Close time must be after the start'}><input type="time" value={f.close} onChange={e => set({ close: e.target.value })} /></Field>
      </div>
      <Field label="Location" hint={loc ? `${loc.detail} · ${loc.timeZone}` : ''}>
        <select value={f.locationId} onChange={e => set({ locationId: e.target.value })}>{s.locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
      </Field>
      {newLoc ? (
        <div className="card stack tight">
          <div className="grid2">
            <Field label="Location name"><input type="text" value={newLoc.name} onChange={e => setNewLoc({ ...newLoc, name: e.target.value })} autoFocus /></Field>
            <Field label="Address or room"><input type="text" value={newLoc.detail} onChange={e => setNewLoc({ ...newLoc, detail: e.target.value })} /></Field>
          </div>
          <div className="row"><button className="btn ghost small" onClick={() => setNewLoc(null)}>Cancel</button><button className="btn ghost small" disabled={!newLoc.name.trim()} onClick={addLocation}>Add location</button>
            <span className="tiny muted">Uses the {def.timeZone} time zone. Edit locations in Settings.</span></div>
        </div>
      ) : <button className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => setNewLoc({ name: '', detail: '' })}>Add a meeting location</button>}
      {meeting && <>
        <Field label="Video link"><input type="text" value={f.videoUrl} onChange={e => set({ videoUrl: e.target.value })} placeholder="https://" /></Field>
        <Check checked={f.remoteOnly} onChange={v => set({ remoteOnly: v })}>Remote meeting only</Check>
        <Field label="Meeting administrator"><PersonSelect value={f.adminId} onChange={v => set({ adminId: v })} options={s.people.filter(p => can(p, 'manage'))} /></Field>
        <Field label="Guests" hint="Names separated by commas. Guests do not get access to the Initiative Hub."><input type="text" value={f.guests} onChange={e => set({ guests: e.target.value })} /></Field>
        <Field label="Notes" hint="Printed at the top of the agenda."><textarea value={f.notes} onChange={e => set({ notes: e.target.value })} /></Field>
      </>}
      {!meeting && <Check checked={notice} onChange={setNotice}>Send a meeting notice to the board members attending now</Check>}
    </Modal>
  )
}

// ---------- email dialogs (simulated sending) ----------
/**
 * intro is help for the person sending; body is the message recipients read. The logged message is what recipients get:
 * the greeting with a name placeholder, the optional comment, then the body.
 */
export function EmailModal({ title, type, intro, body, defaults, total, meetingId, onClose, extraNote }: { title: string; type: string; intro: string; body: string; defaults: string[]; total?: number; meetingId?: string; onClose: () => void; extraNote?: string }) {
  const [to, setTo] = useState(defaults)
  const [greeting, setGreeting] = useState('Dear')
  const [nameKind, setNameKind] = useState<'First name' | 'Full name'>('First name')
  const [comment, setComment] = useState('')
  const message = `${greeting.trim() || 'Dear'} [${nameKind}],\n\n${comment.trim() ? `${comment.trim()}\n\n` : ''}${body}`
  return (
    <Modal title={title} onClose={onClose} footer={<><button className="btn ghost small" onClick={onClose}>Cancel</button>
      <button className="btn small" disabled={!to.length} onClick={() => { sendEmail(type, to, message, { meetingId }); onClose() }}><Send size={14} />Send</button></>}>
      <p>{intro}</p>
      <Field label={total ? `Send to (${to.length}/${total})` : `Send to (${to.length})`}><PeoplePicker value={to} onChange={setTo} /></Field>
      <div className="grid2">
        <Field label="Greeting"><input type="text" value={greeting} onChange={e => setGreeting(e.target.value)} /></Field>
        <Field label="Name"><select value={nameKind} onChange={e => setNameKind(e.target.value as 'First name' | 'Full name')}><option>First name</option><option>Full name</option></select></Field>
      </div>
      <div className="card small" style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}><span className="label" style={{ display: 'block', marginBottom: 6 }}>Preview</span>{message}</div>
      <Field label="Comment (optional)" hint={`${comment.length} of 500 characters`}><textarea maxLength={500} value={comment} onChange={e => setComment(e.target.value)} /></Field>
      <div className="alert info small">{extraNote ?? 'The email contains a secure link, never the document itself. Recipients sign in to read it.'}</div>
    </Modal>
  )
}

function BuildAgendaModal({ m, onClose }: { m: Meeting; onClose: () => void }) {
  const s = useStore()
  const nav = useNavigate()
  const sources = s.meetings.filter(x => x.id !== m.id && x.sections.length > 0).sort((a, b) => b.date.localeCompare(a.date))
  const [mode, setMode] = useState<string>(sources.length ? 'clone' : 'standard')
  const [q, setQ] = useState('')
  // default to the most recent meeting already held, of the same board or committee
  const same = sources.filter(x => (x.committeeId ?? '') === (m.committeeId ?? ''))
  const [src, setSrc] = useState((same.find(x => x.date <= todayISO()) ?? same[0] ?? sources[0])?.id ?? '')
  const [att, setAtt] = useState(false)
  const found = sources.filter(x => (x.title + fmtDate(x.date)).toLowerCase().includes(q.trim().toLowerCase()))
  const srcShown = found.some(x => x.id === src)
  const go = async () => {
    if (m.sections.length && !(await confirmDialog('Replace the existing agenda?', 'This meeting already has agenda sections. Building the agenda again replaces them, with any papers and minutes they hold.', 'Replace agenda'))) return
    if (mode === 'clone') cloneAgenda(m.id, src, att)
    else if (mode === 'blank') blankAgenda(m.id)
    else applyTemplate(m.id, mode)
    onClose(); nav(`/meetings/${m.id}/agenda`)
  }
  const Opt = ({ id, title, text }: { id: string; title: string; text: string }) => (
    <label className="card" style={{ display: 'flex', gap: 12, cursor: 'pointer', padding: 14, boxShadow: mode === id ? 'var(--shadow-1)' : 'none', background: mode === id ? 'var(--paper)' : 'var(--cream)' }}>
      <input type="radio" name="mode" checked={mode === id} onChange={() => setMode(id)} style={{ accentColor: 'var(--hot)', marginTop: 3 }} />
      <span><b>{title}</b><span className="small muted" style={{ display: 'block' }}>{text}</span></span>
    </label>
  )
  return (
    <Modal title="Build the agenda" onClose={onClose} wide footer={<><button className="btn ghost small" onClick={onClose}>Cancel</button><button className="btn small" disabled={mode === 'clone' && (!src || !srcShown)} onClick={go}>Build agenda</button></>}>
      <Opt id="clone" title="Clone a previous agenda" text="Copies every section and item, with presenters, purposes and durations. Times are recalculated for this meeting. Papers and minutes are not copied." />
      {mode === 'clone' && (
        <div className="card stack tight" style={{ marginTop: -8 }}>
          <input type="search" aria-label="Find a meeting" placeholder="Find a meeting" value={q} onChange={e => setQ(e.target.value)} />
          <div style={{ maxHeight: 180, overflowY: 'auto', border: '1.5px solid var(--line)' }}>
            {found.map(x => (
              <label key={x.id} className="lrow click" style={{ padding: '8px 12px', background: src === x.id ? 'var(--cream-deep)' : undefined }}>
                <input type="radio" name="src" checked={src === x.id} onChange={() => setSrc(x.id)} style={{ accentColor: 'var(--hot)' }} />
                <span className="grow"><b>{fmtDate(x.date)}</b> · {x.title}</span>
                <span className="tiny muted">{x.sections.reduce((n, sec) => n + sec.items.length, 0)} items</span>
              </label>
            ))}
            {sources.length === 0 ? <div className="empty" style={{ padding: 16 }}>No earlier agendas to clone yet.</div>
              : found.length === 0 && <div className="empty" style={{ padding: 16 }}>No meetings match "{q.trim()}".</div>}
          </div>
          <Check checked={att} onChange={setAtt}>Also copy the attendee list (replaces the current attendees)</Check>
        </div>
      )}
      {Object.entries(TEMPLATES).map(([k, t]) => <Opt key={k} id={k} title={`Template: ${t.name}`} text={t.blurb} />)}
      <Opt id="blank" title="Start from blank" text="One opening section. Add your own sections and items." />
    </Modal>
  )
}

function TasksModal({ m, onClose }: { m: Meeting; onClose: () => void }) {
  const s = useStore()
  const [email, setEmail] = useState<null | 'minutes' | 'actions'>(null)
  const [adding, setAdding] = useState(false)
  const later = s.meetings.filter(x => x.date > m.date && x.stage !== 'confirmed' && (x.committeeId ?? '') === (m.committeeId ?? '')).sort((a, b) => a.date.localeCompare(b.date))
  const owners = [...new Set(allActions(s).filter(a => a.meeting.id === m.id).flatMap(a => a.minute.owners ?? []))]
  // a meeting without an agenda yet keeps the schedule and ticks these minutes when its agenda is built
  const schedule = (id: string) => {
    if (id === '__new') { setAdding(true); return }
    scheduleConfirmation(m.id, id || undefined)
    const at = findMeeting(useStore.getState(), id)
    log('Meetings', at ? `Scheduled the minutes of ${m.title} for confirmation at ${at.title}` : `Cleared the confirmation schedule for the minutes of ${m.title}`)
  }
  if (adding) return <MeetingForm committeeId={m.committeeId} onClose={() => setAdding(false)} onCreated={id => { setAdding(false); schedule(id) }} />
  if (email) return <EmailModal title={email === 'minutes' ? 'Email the minutes' : 'Email action owners'} type={email === 'minutes' ? 'Minutes link' : 'Action notice'} meetingId={m.id} onClose={() => setEmail(null)}
    intro={email === 'minutes' ? `Send attendees a link to the draft minutes of ${m.title}.` : 'Send each owner a link to the actions assigned to them.'}
    body={email === 'minutes' ? `The draft minutes of ${m.title} are ready for you to read. Sign in to the Initiative Hub to open them.` : `Actions from ${m.title} have been assigned to you. Sign in to the Initiative Hub to see them and record progress.`}
    defaults={email === 'minutes' ? m.attendees : owners} />
  return (
    <Modal title="After the meeting" onClose={onClose} footer={<button className="btn small" onClick={onClose}>Done</button>}>
      <p>The minutes are now in review. These tasks can be done now or later from the Minutes menu.</p>
      <div className="card row"><span className="kpi" style={{ color: 'var(--hot)' }}>1</span><div className="grow"><b>Send the minutes</b><div className="small muted">Email attendees a link to the draft minutes.</div></div><button className="btn ghost small" onClick={() => setEmail('minutes')}>Email</button></div>
      <div className="card row"><span className="kpi" style={{ color: 'var(--hot)' }}>2</span><div className="grow"><b>Notify action owners</b><div className="small muted">{owners.length} {owners.length === 1 ? 'person has' : 'people have'} actions from this meeting.</div></div><button className="btn ghost small" disabled={!owners.length} onClick={() => setEmail('actions')}>Email</button></div>
      <div className="card row top"><span className="kpi" style={{ color: 'var(--hot)' }}>3</span><div className="grow stack tight"><div><b>Schedule confirmation</b><div className="small muted">Choose the meeting where these minutes will be confirmed.</div></div>
        <select aria-label="Meeting to confirm the minutes at" value={m.confirmAtId ?? ''} onChange={e => schedule(e.target.value)}><option value="">No meeting yet</option>{later.map(x => <option key={x.id} value={x.id}>{fmtDate(x.date)} · {x.title}{x.stage === 'none' ? ' (no agenda yet)' : ''}</option>)}<option value="__new">Add a meeting…</option></select></div></div>
    </Modal>
  )
}

// ---------- meeting page ----------
export function MeetingPage() {
  const { id } = useParams()
  const nav = useNavigate()
  const me = useMe()
  const s = useStore()
  const m = s.meetings.find(x => x.id === id)
  usePageTitle(m ? m.title : 'Meeting not found')
  const start = (useLocation().state as { dlg?: 'tasks' | 'published' } | null)?.dlg ?? null
  const [dlg, setDlg] = useState<null | 'build' | 'notice' | 'edit' | 'published' | 'emailPack' | 'emailAgenda' | 'emailMinutes' | 'tasks' | 'log' | 'addPeople'>(start)
  const [over, setOver] = useState('')
  if (!m) return <Empty title="Meeting not found" action={<button className="btn small" onClick={() => nav('/meetings')}>Back to meetings</button>} />
  if (!canSeeMeeting(me, m)) return <Navigate to="/meetings" replace />
  const manage = can(me, 'manage')
  const locked = m.stage === 'confirmed'
  const edit = manage && !locked
  const loc = s.locations.find(l => l.id === m.locationId)
  const si = stageIdx(m.stage)
  const sch = schedule(m).map
  const confirmIn = s.meetings.find(x => x.id === m.confirmedInId)
  const confirmAt = s.meetings.find(x => x.id === m.confirmAtId)
  const person = (pid: string) => s.people.find(p => p.id === pid)
  const move = (pid: string, to: 'attendees' | 'apologies' | 'remove') => {
    const was = m.attendees.includes(pid) ? 'attending' : m.apologies.includes(pid) ? 'apologies' : ''
    mutate(st => {
      const mm = findMeeting(st, m.id)!
      mm.attendees = mm.attendees.filter(x => x !== pid); mm.apologies = mm.apologies.filter(x => x !== pid)
      if (to !== 'remove') mm[to].push(pid)
    })
    const who = personName(pid)
    log('Meetings', to === 'remove' ? `Removed ${who} from ${m.title}` : !was ? `Added ${who} to ${m.title}` : to === 'apologies' ? `Recorded an apology from ${who} for ${m.title}` : `Moved ${who} to attending for ${m.title}`, pid)
  }
  const publish = async () => {
    if (!(await confirmDialog('Publish the agenda?', 'This builds the board pack. Nobody is notified until you choose to email it.', 'Publish'))) return
    publishAgenda(m.id); setDlg('published')
  }
  const go = (dir: 1 | -1) => async () => {
    const to = stepStage(m, dir)
    if (dir === 1 && to === 'published') return publish()
    const open = openVotesIn(m)
    if (dir === 1 && to === 'review' && open.length) { toast(`Close the vote on "${open[0].title}" before finishing the draft minutes`); return }
    if (dir === 1 && to === 'review' && pendingConfirmations(m).length && !(await confirmDialog('Minutes still to confirm', 'This agenda lists earlier minutes that have not been confirmed yet. Finish anyway?', 'Finish anyway'))) return
    if (dir === -1 && m.stage === 'draft_minutes' && open.length) { toast(`Close the vote on "${open[0].title}" before moving back a stage`); return }
    if (dir === -1 && !(await confirmDialog('Move back a stage?', `This returns the meeting to "${STAGE_LABEL[to]}". Nothing is deleted: minutes are kept and reappear when you move forward again.`, 'Move back'))) return
    setStage(m.id, to)
    if (dir === 1 && to === 'review') setDlg('tasks')
  }
  const delBlock = deleteBlock(s, m)
  const del = async () => {
    const topics = s.topics.filter(t => topicMeetings(t).includes(m.id))
    const listedAt = s.meetings.filter(x => x.sections.some(sec => sec.items.some(it => it.confirmIds?.includes(m.id))))
    const text = [
      'The meeting, its agenda, its papers and its minutes will be removed. Decisions and actions recorded in its minutes also leave the registers.',
      listedAt.length ? `Its minutes are taken off the agenda of ${listedAt.map(x => x.title).join(', ')}.` : '',
      topics.length ? `${topics.length === 1 ? 'One work plan topic is' : `${topics.length} work plan topics are`} no longer linked to this meeting.` : '',
      'This cannot be undone.',
    ].filter(Boolean).join(' ')
    if (!(await confirmDialog('Delete this meeting?', text, 'Delete meeting'))) return
    deleteMeeting(m.id); nav('/meetings')
  }
  const need = (ok: boolean, hint: string) => ({ disabled: !ok, hint })
  // every download is written to the audit log; when downloads are off the menu items say so
  const dlOff = !s.settings.allowDownload
  const dl = (what: string) => () => download(`${what.toLowerCase()}${what === 'Board pack' && m.pack ? ` version ${m.pack.version}` : ''} for ${m.title}`)
  const agendaMenu: MenuItem[] = [
    { label: manage && !locked ? 'Open in editor' : 'Open', onClick: () => nav(manage && !locked ? `/meetings/${m.id}/agenda` : `/meetings/${m.id}/view/agenda`), ...need(si >= 1, 'Available once the agenda is built') },
    { label: 'Preview agenda', onClick: () => nav(`/meetings/${m.id}/view/agenda`), ...need(si >= 1, 'Available once the agenda is built') },
    { label: 'Preview simple agenda', onClick: () => nav(`/meetings/${m.id}/view/simple`), ...need(si >= 1, 'Available once the agenda is built') },
    { label: 'Download', onClick: dl('Agenda'), ...(dlOff ? need(false, 'Downloads are turned off in Settings') : need(si >= 2, 'Available once the agenda is published')) },
    ...(manage ? [{ label: 'Email', onClick: () => setDlg('emailAgenda'), ...need(si >= 2, 'Available once the agenda is published') }, 'sep' as const, { label: 'View change log', onClick: () => setDlg('log') }] : []),
  ]
  const packMenu: MenuItem[] = [
    { label: 'Open', onClick: () => nav(`/meetings/${m.id}/pack`), ...need(!!m.pack, 'Available once the agenda is published') },
    ...(manage ? [{ label: 'Email', onClick: () => setDlg('emailPack'), ...need(!!m.pack, 'Available once the agenda is published') }] : []),
    { label: 'Download', onClick: dl('Board pack'), ...(dlOff ? need(false, 'Downloads are turned off in Settings') : need(!!m.pack, 'Available once the agenda is published')) },
    ...(m.packHistory?.length ? [{ heading: 'Earlier versions' }, ...m.packHistory.map(p => ({ label: `Version ${p.version}, built ${fmtDateTime(p.generatedAt)}`, onClick: () => nav(`/meetings/${m.id}/pack?v=${p.version}`) }))] : []),
    ...(manage && m.pack && !locked ? ['sep' as const, { label: 'Rebuild board pack', onClick: () => { publishAgenda(m.id, 'rebuild'); toast('Board pack rebuilt') } }] : []),
  ]
  const minMenu: MenuItem[] = [
    { label: 'Preview', onClick: () => nav(`/meetings/${m.id}/view/minutes`), ...need(si >= 3, 'Available once minute taking starts') },
    { label: 'Download', onClick: dl('Minutes'), ...(dlOff ? need(false, 'Downloads are turned off in Settings') : need(si >= 3, 'Available once minute taking starts')) },
    ...(manage ? [{ label: 'Email', onClick: () => setDlg('emailMinutes'), ...need(si >= 3, 'Available once minute taking starts') }, { label: 'Post-meeting tasks', onClick: () => setDlg('tasks'), ...need(si >= 4, 'Available once draft minutes are finished') }] : []),
  ]
  const moreMenu: MenuItem[] = [
    { label: 'Email history', onClick: () => nav(`/meetings/${m.id}/emails`) }, 'sep',
    // an agenda once built is never moved back to "No agenda": building again would replace it, with its papers and minutes
    { label: si > 1 ? `Back to: ${STAGE_LABEL[STAGES[si - 1]]}` : 'Back a stage', onClick: go(-1), ...need(si > 1 && !locked, locked ? 'Confirmed meetings are locked' : si === 1 ? 'The agenda is built. Edit it rather than starting again.' : 'Already at the first stage') },
    { label: si < 4 ? `Forward to: ${STAGE_LABEL[STAGES[si + 1]]}` : 'Forward a stage', onClick: go(1), ...need(si >= 1 && si < 4, si === 0 ? 'Build the agenda first' : 'Minutes are confirmed at a later meeting') },
    'sep', { label: 'Delete meeting', danger: true, onClick: del, ...need(!delBlock, delBlock) },
  ]
  const MB = ({ label, items }: { label: string; items: MenuItem[] }) => <Menu left items={items} trigger={<button className="btn ghost small flat">{label}<ChevronDown size={14} /></button>} />
  const labels = docLabels(m, s.meetings)
  const docs = m.sections.flatMap(sec => sec.items.flatMap(it => it.docs.map(d => ({ d, label: labels[d.id], it })))).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))

  const AttCol = ({ kind }: { kind: 'attendees' | 'apologies' }) => (
    <div className={`dropzone ${over === kind ? 'over' : ''}`} onDragOver={e => { if (edit) { e.preventDefault(); setOver(kind) } }} onDragLeave={() => setOver('')}
      onDrop={e => { setOver(''); const pid = e.dataTransfer.getData('text/plain'); if (pid) move(pid, kind) }}>
      <div className="label" style={{ marginBottom: 8 }}>{kind === 'attendees' ? 'Attending' : 'Apologies'} ({m[kind].length})</div>
      {m[kind].map(pid => { const p = person(pid); return (
        <div key={pid} className="pcard" draggable={edit} onDragStart={e => e.dataTransfer.setData('text/plain', pid)}>
          <Avatar id={pid} size="sm" /><div className="grow"><div className="bold small">{fullName(p)}</div><div className="tiny muted">{[p?.position, p?.boardMember && !/board member/i.test(p.position) ? 'Board member' : ''].filter(Boolean).join(', ')}</div></div>
          {edit && <Menu label={fullName(p)} items={[{ label: kind === 'attendees' ? 'Move to apologies' : 'Move to attending', onClick: () => move(pid, kind === 'attendees' ? 'apologies' : 'attendees') }, { label: 'Remove from meeting', danger: true, onClick: () => move(pid, 'remove') }]} />}
        </div>) })}
      {m[kind].length === 0 && <div className="small muted" style={{ padding: 8 }}>{kind === 'apologies' ? (edit ? 'No apologies. Drag a person here to record one.' : 'No apologies.') : 'Nobody yet.'}</div>}
    </div>
  )

  return (
    <>
      <button className="link small row" style={{ gap: 4, marginBottom: 12, textDecoration: 'none' }} onClick={() => nav('/meetings')}><ArrowLeft size={14} />Back to meetings</button>
      <div className="page-head">
        <div>
          <div className="row" style={{ marginBottom: 10 }}><Tag tone={STAGE_TONE[m.stage]}>{locked && <Lock size={11} />}{STAGE_LABEL[m.stage]}</Tag>
            {locked && confirmIn && <span className="small muted">Confirmed on <button className="link" onClick={() => nav(`/meetings/${confirmIn.id}`)}>{fmtDate(m.confirmedOn)}</button></span>}
            {m.stage === 'review' && <span className="small muted">{confirmAt ? <>To be confirmed at <button className="link" onClick={() => nav(`/meetings/${confirmAt.id}`)}>{confirmAt.title}</button></> : 'Not yet scheduled for confirmation'}</span>}
          </div>
          <h1>{m.title}</h1>
          <div className="sub">{fmtLongDate(m.date)} · {fmtTime(m.start)} to {fmtTime(m.close)} ({fmtDuration(toMins(m.close) - toMins(m.start))})</div>
        </div>
        <div className="row wrap">
          {manage && m.stage === 'none' && <button className="btn" onClick={() => setDlg('build')}>Build agenda</button>}
          {manage && m.stage === 'draft_agenda' && <><button className="btn ghost" onClick={() => nav(`/meetings/${m.id}/agenda`)}>Edit agenda</button><button className="btn" onClick={publish}>Publish agenda</button></>}
          {manage && m.stage === 'published' && <><button className="btn ghost" onClick={() => nav(`/meetings/${m.id}/agenda`)}>Edit agenda</button><button className="btn" onClick={() => { setStage(m.id, 'draft_minutes'); nav(`/meetings/${m.id}/agenda`) }}>Take minutes</button></>}
          {manage && m.stage === 'draft_minutes' && <><button className="btn ghost" onClick={() => nav(`/meetings/${m.id}/agenda`)}>Edit minutes</button><button className="btn" onClick={go(1)}>Finish draft minutes</button></>}
          {manage && m.stage === 'review' && <button className="btn ghost" onClick={() => nav(`/meetings/${m.id}/agenda`)}>Edit minutes</button>}
          {(locked || (!manage && si >= 3)) && <button className="btn" onClick={() => nav(`/meetings/${m.id}/view/minutes`)}>Open minutes</button>}
          {!manage && m.pack && si < 3 && <button className="btn" onClick={() => nav(`/meetings/${m.id}/pack`)}>Read board pack</button>}
        </div>
      </div>

      <div className="steps" style={{ marginBottom: 16 }} aria-label="Meeting stage">
        {STAGES.map((st, i) => <div key={st} className={`st ${i < si ? 'done' : ''} ${i === si ? 'now' : ''}`}>{STAGE_LABEL[st]}</div>)}
      </div>
      <div className="row wrap" style={{ marginBottom: 20 }}>
        {manage && !locked && !isPast(m) && <button className="btn ghost small flat" onClick={() => setDlg('notice')}><CalendarPlus size={14} />Meeting notice</button>}
        <MB label="Agenda" items={agendaMenu} /><MB label="Board pack" items={packMenu} /><MB label="Minutes" items={minMenu} />
        {manage && <MB label="More" items={moreMenu} />}
        {m.pack?.stale && !(manage && !locked) && <span className="alert info small" style={{ padding: '6px 10px' }}>The agenda changed after the board pack was built. The pack shows the agenda as it was until it is rebuilt.</span>}
        {m.pack?.stale && manage && !locked && <span className="alert warn small" style={{ padding: '6px 10px' }}>The agenda changed after the board pack was built. <button className="link" onClick={() => { publishAgenda(m.id, 'rebuild'); toast('Board pack rebuilt') }}>Rebuild now</button></span>}
      </div>

      <div className="meeting-grid">
        <div className="stack">
          <div className="card flush">
            <div className="card-h"><h2 className="h3">Details</h2>{edit && <button className="btn ghost small flat" onClick={() => setDlg('edit')}>Edit</button>}</div>
            <div style={{ padding: 20 }} className="stack tight">
              <div><span className="label">Location</span><div>{m.remoteOnly ? 'Remote meeting only' : <>{loc?.name}<span className="muted small"> · {loc?.detail}</span></>}</div><div className="tiny muted">{loc?.timeZone}</div></div>
              {m.videoUrl && <div><span className="label">Video link</span><div className="row" style={{ gap: 6 }}><Video size={14} style={{ flex: 'none' }} />{/^https?:\/\//i.test(m.videoUrl) ? <a className="small wrap-any" href={m.videoUrl} target="_blank" rel="noopener noreferrer">{m.videoUrl}</a> : <span className="small wrap-any">{m.videoUrl}</span>}
                <button className="iconbtn" aria-label="Copy link" onClick={() => { navigator.clipboard?.writeText(m.videoUrl); toast('Link copied') }}><Copy size={14} /></button></div></div>}
              <div><span className="label">Meeting administrator</span><div>{fullName(person(m.adminId))}</div></div>
              {m.guests && <div><span className="label">Guests</span><div className="wrap-any">{m.guests}</div></div>}
              {m.notes && <div><span className="label">Notes on the agenda</span><div className="wrap-any">{m.notes}</div></div>}
              <button className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => toast('Calendar file downloaded')}>Add to my calendar</button>
            </div>
          </div>
          <div className="card flush">
            <div className="card-h"><h2 className="h3">Documents</h2>
              {m.viewedBy.length > 0 && <span className="row small" style={{ gap: 8 }}>Viewed by {m.viewedBy.length}<span className="avatars">{m.viewedBy.slice(0, 6).map(v => <Avatar key={v} id={v} size="sm" />)}</span></span>}</div>
            {[{ n: 'Agenda', ok: si >= 1, to: 'view/agenda' }, { n: 'Simple agenda', ok: si >= 1, to: 'view/simple' }, { n: 'Board pack', ok: !!m.pack, to: 'pack' }, { n: 'Minutes', ok: si >= 3, to: 'view/minutes' }].filter(x => x.ok).map(x => (
              <div key={x.n} className="lrow click" style={{ padding: '10px 20px' }} {...rowLink(() => nav(`/meetings/${m.id}/${x.to}`))}>
                <FileText size={16} /><div className="grow bold">{x.n}</div>
                <span className="tiny muted">{x.n === 'Board pack' && m.pack ? `Version ${m.pack.version}, ${m.pack.pages.length} pages, generated ${fmtDateTime(m.pack.generatedAt)}` : 'Generated on request'}</span>
              </div>))}
            {docs.map(({ d, label }) => (
              <div key={d.id} className="lrow" style={{ padding: '10px 20px' }}><span className="docrow" style={{ border: 0, padding: 0, background: 'none' }}><span className="lab">{label}</span></span>
                <div className="grow"><div className="small bold">{d.name}</div><div className="tiny muted">{d.size} · Uploaded by {fullName(person(d.by))} on {fmtDateTime(d.at)}</div></div></div>))}
            {si === 0 && <Empty title="No agenda yet">{manage ? 'Build the agenda to start adding papers.' : 'Papers appear here once the agenda is published.'}</Empty>}
          </div>
          <MeetingVotes m={m} />
        </div>
        <div className="card flush">
          <div className="card-h"><h2 className="h3">People</h2>{edit && <button className="btn ghost small flat" onClick={() => setDlg('addPeople')}><Plus size={14} />Add from people list</button>}</div>
          <div style={{ padding: 20 }}><div className="cols-attend"><AttCol kind="attendees" /><AttCol kind="apologies" /></div>
            <Quorum m={m} />
            {edit && <p className="tiny muted" style={{ marginTop: 10 }}>Drag a person between the columns to record an apology.</p>}</div>
        </div>
      </div>

      {dlg === 'build' && <BuildAgendaModal m={m} onClose={() => setDlg(null)} />}
      {dlg === 'edit' && <MeetingForm meeting={m} onClose={() => setDlg(null)} />}
      {dlg === 'tasks' && <TasksModal m={m} onClose={() => setDlg(null)} />}
      {dlg === 'notice' && <EmailModal title="Meeting notice" type="Meeting notice" meetingId={m.id} onClose={() => setDlg(null)} defaults={noticeRecipients(s, m)} total={m.attendees.length}
        body={noticeText(s, m)} intro="Send an email notice of this meeting, with a calendar attachment, to the people below." extraNote={`The Initiative Hub also sends automatic reminders ${s.settings.meetingReminderDays} days and 1 day before the meeting.`} />}
      {dlg === 'emailPack' && <EmailModal title="Email the board pack" type="Board pack notice" meetingId={m.id} onClose={() => setDlg(null)} defaults={m.attendees} intro={`Let people know the board pack for ${m.title} is ready. You can send to a few people first, such as the Chair.`}
        body={`The board pack for ${m.title} on ${fmtLongDate(m.date)} is ready. Sign in to the Initiative Hub to read it.`} />}
      {dlg === 'emailAgenda' && <EmailModal title="Email the agenda" type="Agenda notice" meetingId={m.id} onClose={() => setDlg(null)} defaults={m.attendees} intro={`Send a link to the agenda for ${m.title}.`}
        body={`The agenda for ${m.title} on ${fmtLongDate(m.date)} is ready. Sign in to the Initiative Hub to read it.`} />}
      {dlg === 'emailMinutes' && <EmailModal title="Email the minutes" type="Minutes link" meetingId={m.id} onClose={() => setDlg(null)} defaults={m.attendees} intro={`Send a link to the minutes of ${m.title}.`}
        body={`The minutes of ${m.title} are ready for you to read. Sign in to the Initiative Hub to open them.`} />}
      {dlg === 'published' && (
        <Modal title="Board pack ready" onClose={() => setDlg(null)} footer={<><button className="btn ghost small" onClick={() => setDlg(null)}>Close</button>
          <button className="btn ghost small" onClick={() => nav(`/meetings/${m.id}/pack`)}>Review board pack</button><button className="btn small" onClick={() => setDlg('emailPack')}>Email board pack</button></>}>
          <p>The agenda is published and the board pack has been built: one page-numbered document with a cover, index, the agenda and every paper.</p>
          <div className="alert info small">Nobody has been notified. Review the pack first, then email it when you are ready.</div>
        </Modal>)}
      {dlg === 'log' && (
        <Modal title="Agenda change log" onClose={() => setDlg(null)}>
          {m.agendaLog.length === 0 && <p className="muted">No changes recorded yet.</p>}
          {m.agendaLog.map((l, i) => <div key={i} className="row top"><Avatar id={l.by} size="sm" /><div><div>{l.text}</div><div className="tiny muted">{personName(l.by)} · {fmtDateTime(l.at)}</div></div></div>)}
        </Modal>)}
      {dlg === 'addPeople' && (
        <Modal title="Add from people list" onClose={() => setDlg(null)} footer={<button className="btn small" onClick={() => setDlg(null)}>Done</button>}>
          {s.people.filter(p => !p.removed && !m.attendees.includes(p.id) && !m.apologies.includes(p.id)).map(p => (
            <div key={p.id} className="pcard"><Avatar id={p.id} size="sm" /><div className="grow"><b>{fullName(p)}</b><div className="tiny muted">{p.position}</div></div><button className="btn ghost small flat" onClick={() => move(p.id, 'attendees')}>Add</button></div>))}
          {s.people.filter(p => !p.removed && !m.attendees.includes(p.id) && !m.apologies.includes(p.id)).length === 0 && <p className="muted">Everyone on the people list is already in this meeting.</p>}
        </Modal>)}
    </>
  )
}

// ---------- votes in a meeting ----------
/** Meeting votes for the people who vote on them: the motion, the live tally, my vote and a way to cast it. */
function MeetingVotes({ m }: { m: Meeting }) {
  const me = useMe()
  const [casting, setCasting] = useState<AgendaItem | null>(null)
  const items = m.sections.flatMap(sec => sec.items).filter(it => it.vote && it.vote.status !== 'not_started' && it.vote.voters.includes(me.id))
  if (!items.length) return null
  return (
    <div className="card flush">
      <div className="card-h"><h2 className="h3">Votes</h2></div>
      {items.map(it => { const v = it.vote!, mine = v.ballots.find(b => b.person === me.id); return (
        <div key={it.id} className="stack tight" style={{ padding: '14px 20px', borderTop: '1px solid var(--line)' }}>
          <div className="spread"><b>{it.title}</b><Tag tone={v.status === 'open' ? 'blue' : 'teal'}>{v.status === 'open' ? 'Voting in progress' : 'Vote closed'}</Tag></div>
          {v.motion && <Prose html={v.motion} />}
          <Tally ballots={v.ballots} voters={v.voters} />
          <div className="small"><b>My vote:</b> {mine ? `You ${mine.choice === 'support' ? 'supported' : mine.choice === 'oppose' ? 'opposed' : 'abstained'}.` : v.status === 'open' ? 'You have not voted yet.' : 'You did not vote.'}</div>
          {v.status === 'open' && !mine && <div><button className="btn small" onClick={() => setCasting(it)}>Cast your vote</button></div>}
        </div>) })}
      {casting && <BallotModal title="Cast your vote" onCast={(p, c, t) => castMeetingBallot(m.id, casting.id, p, c, t)} onClose={() => setCasting(null)} />}
    </div>
  )
}

// ---------- email history ----------
export function EmailHistory() {
  const { id } = useParams()
  const nav = useNavigate()
  const me = useMe()
  const s = useStore()
  const m = s.meetings.find(x => x.id === id)
  const [type, setType] = useState('All')
  const all = s.emails.filter(e => e.meetingId === id)
  const list = all.filter(e => type === 'All' || e.type === type)
  const [sel, setSel] = useState(list[0]?.id)
  // email history is an administration tool, like the More menu it is opened from
  if (!can(me, 'manage')) return <Navigate to={m ? `/meetings/${m.id}` : '/meetings'} replace />
  const cur = list.find(e => e.id === sel) ?? list[0]
  const name = (pid: string) => (pid === 'system' ? 'The Initiative Hub (automatic)' : fullName(s.people.find(p => p.id === pid)))
  return (
    <Page title="Email" accent="history" sub={m?.title} actions={<button className="btn ghost small" onClick={() => nav(`/meetings/${id}`)}><ArrowLeft size={14} />{m ? `Back to ${m.title}` : 'Back to meetings'}</button>}>
      {all.length === 0 ? <div className="card"><Empty title="Nothing sent yet">Notices, board pack emails and reminders for this meeting will be listed here.</Empty></div> : (
        <div style={{ display: 'grid', gridTemplateColumns: '340px 1fr', gap: 20, alignItems: 'start' }}>
          <div className="card flush">
            <div style={{ padding: 12 }}><select aria-label="Email type" value={type} onChange={e => setType(e.target.value)}><option>All</option>{[...new Set(all.map(e => e.type))].map(t => <option key={t}>{t}</option>)}</select></div>
            {list.map(e => <div key={e.id} className="lrow click" aria-current={cur?.id === e.id ? 'true' : undefined} style={{ background: cur?.id === e.id ? 'var(--cream-deep)' : undefined }} {...rowLink(() => setSel(e.id), 'button')}>
              <div className="grow"><div className="title" style={{ fontSize: 14 }}>{e.type}</div><div className="tiny muted">{fmtDateTime(e.at)} · {e.recipients.length} recipients</div></div></div>)}
          </div>
          {cur && <div className="card flush">
            <div className="card-h"><h2 className="h3">{cur.type}</h2><span className="small">Sent by {name(cur.sender)}</span></div>
            <div style={{ padding: 20 }}><p style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{cur.message}</p></div>
            <table className="tbl"><thead><tr><th>Recipient</th><th>Email</th><th>Status</th></tr></thead><tbody>
              {cur.recipients.map(r => { const p = s.people.find(x => x.id === r.person); return <tr key={r.person}><td>{fullName(p)}</td><td className="muted">{p?.email}</td><td><Tag tone={r.status === 'Bounced' ? 'hot' : r.status === 'Delivered' ? 'soft' : 'teal'}>{r.status}</Tag></td></tr> })}
            </tbody></table>
          </div>}
        </div>)}
    </Page>
  )
}
export { confirmable }

/** Whether the people attending make a quorum: more than the share in Settings of the board members (or of the committee's members). */
function Quorum({ m }: { m: Meeting }) {
  const s = useStore()
  const committee = s.committees.find(c => c.id === m.committeeId)
  const members = committee ? committee.members : s.people.filter(p => p.boardMember && !p.removed).map(p => p.id)
  if (!members.length) return null
  const present = m.attendees.filter(id => members.includes(id)).length
  const need = Math.floor((members.length * s.settings.quorumPct) / 100) + 1
  const met = present >= need
  return <p className="small" style={{ marginTop: 12 }}><Tag tone={met ? 'teal' : 'hot'}>{met ? 'Quorum' : 'No quorum'}</Tag>{' '}
    {present} of {members.length} {committee ? 'committee members' : 'board members'} attending. A quorum is more than {s.settings.quorumPct}%, so {need} {need === 1 ? 'is' : 'are'} needed.</p>
}
