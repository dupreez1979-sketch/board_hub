import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { can, get, log, mutate, personName, toast, topicMeetings, touchAgenda, useMe, useStore } from '../store'
import { MONTHS, fmtDate, fmtDateTime, nowISO, stageIdx, todayISO, uid } from '../lib'
import { Avatar, Check, Empty, Field, Menu, Modal, Page, Tabs, Tag, confirmDialog } from '../ui'
import { item, section } from '../seed'

const WORK_PLAN_SECTION = 'Board Annual Work Plan'
import { exportCsv } from './Registers'
import type { Location, Settings, Topic } from '../types'

// ---------- annual work plan ----------
export function WorkPlan() {
  const me = useMe()
  const s = useStore()
  const nav = useNavigate()
  const manage = can(me, 'manage')
  const [edit, setEdit] = useState<Topic | null>(null)
  const [push, setPush] = useState<Topic | null>(null)
  const [target, setTarget] = useState('')
  const [drag, setDrag] = useState('')
  const openMeetings = s.meetings.filter(m => stageIdx(m.stage) < 3 && m.date >= todayISO()).sort((a, b) => a.date.localeCompare(b.date))
  const save = () => {
    if (!edit) return
    const rec = { ...edit, title: edit.title.trim(), id: edit.id || uid() }
    const before = s.topics.find(x => x.id === rec.id)
    mutate(st => { const i = st.topics.findIndex(x => x.id === rec.id); if (i >= 0) st.topics[i] = rec; else st.topics.push(rec) })
    log('Work plan', before ? `Edited topic "${rec.title}"${before.title !== rec.title ? ` (was "${before.title}")` : ''}${before.month !== rec.month ? `, moved from ${MONTHS[before.month]} to ${MONTHS[rec.month]}` : ''}` : `Added topic "${rec.title}" in ${MONTHS[rec.month]}`)
    setEdit(null)
  }
  const drop = (mi: number) => {
    const t = s.topics.find(x => x.id === drag)
    setDrag('')
    if (!t || t.month === mi) return
    mutate(st => { st.topics.find(x => x.id === t.id)!.month = mi })
    log('Work plan', `Moved topic "${t.title}" from ${MONTHS[t.month]} to ${MONTHS[mi]}`)
  }
  const already = (t: Topic, meetingId: string) => topicMeetings(t).includes(meetingId)
  // topics go under a "Board Annual Work Plan" section, made when the agenda has none; an empty agenda gets the opening items too
  const doPush = () => {
    if (!push || !target || already(push, target)) return
    const m0 = s.meetings.find(x => x.id === target)
    if (!m0) return
    mutate(st => {
      const m = st.meetings.find(x => x.id === target)!
      if (!m.sections.length) m.sections.push(section('Opening', [item('Welcome', { duration: 5 })]))
      if (m.stage === 'none') { m.stage = 'draft_agenda'; m.agendaLog.unshift({ at: nowISO(), by: st.userId, text: 'Agenda started from the annual work plan' }) }
      let sec = m.sections.find(x => x.title.trim().toLowerCase() === WORK_PLAN_SECTION.toLowerCase())
      if (!sec) { sec = section(WORK_PLAN_SECTION, []); const other = m.sections.findIndex(x => /^other business$/i.test(x.title.trim())); m.sections.splice(other >= 0 ? other : m.sections.length, 0, sec) }
      sec.items.push(item(push.title, { description: push.notes ? `<p>${push.notes}</p>` : '', duration: 15 }))
      m.agendaLog.unshift({ at: nowISO(), by: st.userId, text: `Added "${push.title}" from the annual work plan` })
      touchAgenda(m)
      const t = st.topics.find(x => x.id === push.id)!
      t.meetingIds = [...topicMeetings(t), m.id]; t.meetingId = undefined
    })
    log('Work plan', `Added "${push.title}" to the agenda of ${m0.title}, ${fmtDate(m0.date)}`); toast(`Added to the ${m0.title} agenda`); setPush(null)
  }
  if (me.access === 'guest') return <Page title="Annual work plan"><Empty title="The work plan is for the board">Guests see the meetings they are invited to. The annual work plan is open to directors and the people who run meetings.</Empty></Page>
  return (
    <Page title="Annual work plan" sub="The topics the board must cover each year. Drag a topic to another month, or add it to a meeting agenda."
      actions={manage && <button className="btn" onClick={() => setEdit({ id: '', month: new Date().getMonth(), title: '', notes: '' })}><Plus size={16} />Add topic</button>}>
      <div className="months">
        {MONTHS.map((name, mi) => { const meets = s.meetings.filter(m => new Date(m.date).getMonth() === mi && m.date.slice(0, 4) === String(nextYearFor(mi))); return (
          <div key={name} className="month" onDragOver={e => manage && e.preventDefault()} onDrop={() => drop(mi)}>
            <div className="month-h"><span>{name}</span>{meets.length > 0 && <span className="tiny">{meets.length} {meets.length === 1 ? 'meeting' : 'meetings'}</span>}</div>
            {s.topics.filter(t => t.month === mi).map(t => { const linked = topicMeetings(t).map(id => s.meetings.find(x => x.id === id)).filter(x => !!x); return (
              <div key={t.id} className="topic" draggable={manage} onDragStart={() => setDrag(t.id)}>
                <div className="row" style={{ alignItems: 'flex-start' }}><span className="grow bold">{t.title}</span>
                  {manage && <Menu label={t.title} items={[{ label: 'Add to an agenda', onClick: () => { setTarget(openMeetings.find(m => !already(t, m.id))?.id ?? ''); setPush(t) } }, { label: 'Edit', onClick: () => setEdit(t) }, 'sep', { label: 'Delete', danger: true, onClick: async () => { if (await confirmDialog('Delete this topic?', `"${t.title}" will be removed from the work plan.`, 'Delete')) { mutate(st => { st.topics = st.topics.filter(x => x.id !== t.id) }); log('Work plan', `Deleted topic "${t.title}" from ${MONTHS[t.month]}`) } } }]} />}</div>
                {t.notes && <div className="small muted">{t.notes}</div>}
                {linked.map(m => <button key={m.id} className="link tiny" style={{ display: 'block', textAlign: 'left' }} onClick={() => nav(`/meetings/${m.id}`)}>On agenda: {m.title}</button>)}
              </div>) })}
          </div>) })}
      </div>
      {edit && <Modal title={edit.id ? 'Edit topic' : 'Add a topic'} onClose={() => setEdit(null)} footer={<><button className="btn ghost small" onClick={() => setEdit(null)}>Cancel</button><button className="btn small" disabled={!edit.title.trim()} onClick={save}>Save</button></>}>
        <Field label="Topic"><input type="text" autoFocus maxLength={160} value={edit.title} onChange={e => setEdit({ ...edit, title: e.target.value })} /></Field>
        <Field label="Month"><select value={edit.month} onChange={e => setEdit({ ...edit, month: +e.target.value })}>{MONTHS.map((n, i) => <option key={n} value={i}>{n}</option>)}</select></Field>
        <Field label="Notes"><textarea value={edit.notes} onChange={e => setEdit({ ...edit, notes: e.target.value })} /></Field>
      </Modal>}
      {push && <Modal title="Add to an agenda" onClose={() => setPush(null)} footer={<><button className="btn ghost small" onClick={() => setPush(null)}>Cancel</button><button className="btn small" disabled={!target || already(push, target)} onClick={doPush}>Add item</button></>}>
        <p><b>{push.title}</b> becomes a new item under "{WORK_PLAN_SECTION}" on the agenda. You can move and edit it in the agenda editor.</p>
        {openMeetings.length ? <Field label="Meeting" hint={target && already(push, target) ? 'This topic is already on that agenda.' : undefined}><select value={target} onChange={e => setTarget(e.target.value)}>
          {openMeetings.map(m => <option key={m.id} value={m.id}>{m.title}, {fmtDate(m.date)}{already(push, m.id) ? ' (already added)' : ''}</option>)}</select></Field>
          : <div className="alert warn">There are no upcoming meetings to add this to. Create a meeting first.</div>}
      </Modal>}
    </Page>
  )
}
const COUNTRIES = ['Australia', 'New Zealand', 'United States']
const LANGUAGES = ['Australian English', 'New Zealand English', 'United States English']
const nextYearFor = (month: number) => { const n = new Date(); return month >= n.getMonth() ? n.getFullYear() : n.getFullYear() + 1 }

// ---------- settings ----------
const SETTING_LABEL: Record<keyof Settings, string> = {
  orgName: 'Organisation name', shortName: 'Short name', country: 'Country', pdfLanguage: 'Document language', quorumPct: 'Quorum',
  voteAuto: 'Work out vote results automatically', votePassPct: 'Vote pass mark', nonVotesSupport: 'Count non-voters as supporting',
  resParticipationPct: 'Resolution participation needed', resAuto: 'Close resolutions automatically', resPassPct: 'Resolution pass mark',
  allowDownload: 'Allow downloads and printing', watermark: 'Watermark documents', destroyNotes: 'Destroy private notes when minutes are confirmed',
  deleteOldVersions: 'Delete superseded pack versions', actionReminderDays: 'Action reminder days', meetingReminderDays: 'Meeting reminder days',
  sessionTimeoutMins: 'Sign out after inactivity', requireMfa: 'Require two-step sign-in',
}
/** A number setting. It is saved once, when the field is left or Enter is pressed; an empty value is put back as it was. */
function Num({ label, hint, value, onChange, min = 0, max = 100, suffix }: { label: string; hint?: string; value: number; onChange: (v: number) => void; min?: number; max?: number; suffix?: string }) {
  const [v, setV] = useState(String(value))
  useEffect(() => { setV(String(value)) }, [value])
  const commit = () => {
    if (v.trim() === '' || !Number.isFinite(+v)) { setV(String(value)); toast(`${label} cannot be empty`); return }
    const n = Math.max(min, Math.min(max, Math.round(+v)))
    setV(String(n))
    if (n !== +v) toast(`${label} must be between ${min} and ${max}`)
    if (n !== value) onChange(n)
  }
  return <Field label={label} hint={hint}><div className="row"><input type="number" aria-label={label} min={min} max={max} value={v} style={{ width: 110 }} onChange={e => setV(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') commit() }} />{suffix && <span className="small muted">{suffix}</span>}</div></Field>
}

export function SettingsPage() {
  const me = useMe()
  const s = useStore()
  const st = s.settings
  const [tab, setTab] = useState<'general' | 'voting' | 'security' | 'notify' | 'locations'>('general')
  const [loc, setLoc] = useState<Location | null>(null)
  if (!can(me, 'admin')) return <Page title="Settings"><Empty title="Settings are limited">Only the Chair, the Company Secretary and administrators can change settings.</Empty></Page>
  // the audit log names the setting in words, never the internal field name
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => {
    const was = get().settings[k]
    mutate(x => { x.settings[k] = v })
    log('Settings', typeof v === 'boolean' ? `Turned ${v ? 'on' : 'off'} "${SETTING_LABEL[k]}"` : `Changed "${SETTING_LABEL[k]}" from "${String(was)}" to "${String(v)}"`)
  }
  // every text setting is required: an empty value is put back as it was
  const text = (k: 'orgName' | 'shortName', label: string, hint?: string) => <Field label={label} hint={hint}><input type="text" required defaultValue={st[k]} onBlur={e => {
    const v = e.target.value.trim()
    if (!v) { e.target.value = st[k]; toast(`${label} cannot be empty`); return }
    if (v !== st[k]) set(k, v)
  }} /></Field>
  return (
    <Page title="Settings">
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'general', label: 'General' }, { id: 'voting', label: 'Quorum and voting' }, { id: 'security', label: 'Security' }, { id: 'notify', label: 'Notifications' }, { id: 'locations', label: 'Locations' }]} />
      <div className="card pop stack" style={{ maxWidth: 760 }}>
        {tab === 'general' && <>
          {text('orgName', 'Organisation name', 'Shown in full on agendas, minutes and board packs.')}
          {text('shortName', 'Short name', 'Used in page footers, such as "The Initiative".')}
          <div className="grid2">
            <Field label="Country"><select value={st.country} onChange={e => set('country', e.target.value)}>{[...new Set([...COUNTRIES, st.country])].map(c => <option key={c}>{c}</option>)}</select></Field>
            <Field label="Document language"><select value={st.pdfLanguage} onChange={e => set('pdfLanguage', e.target.value)}>{[...new Set([...LANGUAGES, st.pdfLanguage])].map(c => <option key={c}>{c}</option>)}</select></Field>
          </div>
          <p className="tiny muted">Country and document language are recorded for the documents the Initiative Hub produces. In this prototype every document is written in Australian English.</p>
          <div className="row"><img src={import.meta.env.BASE_URL + 'logos/initiative-pink.png'} alt="" style={{ height: 48 }} /><span className="small muted">Logo used on document covers. Changing the logo is not part of this prototype.</span></div>
        </>}
        {tab === 'voting' && <>
          <h2 className="h3">Meetings</h2>
          <Num label="Quorum: more than" hint="A meeting can proceed when more than this share of board members is present. Each meeting page shows whether the attendees make a quorum." value={st.quorumPct} max={99} onChange={v => set('quorumPct', v)} suffix="% of board members" />
          <Num label="A vote passes when support is above" hint="Abstentions are not counted." value={st.votePassPct} max={99} onChange={v => set('votePassPct', v)} suffix="% of the votes for or against" />
          <Check checked={st.voteAuto} onChange={v => set('voteAuto', v)}>Work out the result automatically when a vote closes</Check>
          <Check checked={st.nonVotesSupport} onChange={v => set('nonVotesSupport', v)}>Count voters who do not vote as supporting</Check>
          <h2 className="h3" style={{ marginTop: 10 }}>Circular resolutions</h2>
          <Num label="Participation needed" hint="Share of the voters chosen for a resolution (normally every board member) who must vote, including abstaining, for the result to be valid." value={st.resParticipationPct} onChange={v => set('resParticipationPct', v)} suffix="% of voters" />
          <Num label="A resolution passes when support is above" hint="Abstentions are not counted." value={st.resPassPct} max={99} onChange={v => set('resPassPct', v)} suffix="% of the votes for or against" />
          <Check checked={st.resAuto} onChange={v => set('resAuto', v)}>Work out the outcome automatically when voting closes and record the decision. When this is off, an administrator sets the outcome.</Check>
          <p className="tiny muted">Voting closes at the close time, or earlier once every voter has voted.</p>
          <div className="alert info small">Check these against the constitution. Some constitutions require every director to agree to a circular resolution.</div>
        </>}
        {tab === 'security' && <>
          <Check checked={st.requireMfa} onChange={() => toast('Two-step sign-in is required by the security plan and cannot be turned off')}><b>Require two-step sign-in for everyone.</b> An authenticator app code is needed at every sign in.</Check>
          <Num label="Sign out after inactivity" hint="Anyone who does nothing in the Initiative Hub for this long is signed out." value={st.sessionTimeoutMins} min={5} max={240} onChange={v => set('sessionTimeoutMins', v)} suffix="minutes" />
          <Check checked={st.allowDownload} onChange={v => set('allowDownload', v)}><b>Allow downloads and printing.</b> Everyone who can open a pack or document, administrators included, can download and print it. When this is off, only spreadsheets shared for distribution can be downloaded. Every download and print is logged.</Check>
          <Check checked={st.watermark} onChange={v => set('watermark', v)}><b>Watermark documents.</b> Every page, on screen, printed or downloaded, carries the name of the person and the date and time they opened it.</Check>
          <Check checked={st.destroyNotes} onChange={v => set('destroyNotes', v)}><b>Destroy private notes when minutes are confirmed.</b> Personal annotations on the pack are deleted once the minutes are the official record.</Check>
          <Check checked={st.deleteOldVersions} onChange={v => set('deleteOldVersions', v)}><b>Delete superseded pack versions.</b> When a board pack is rebuilt, earlier versions are deleted. When this is off, earlier versions stay readable from the meeting page.</Check>
          <div className="alert info small">Data is held in Australia (Sydney). Records are kept for at least seven years. See the security plan for the full controls.</div>
        </>}
        {tab === 'notify' && <>
          <div className="alert info small">Nothing is emailed automatically when an agenda is published. The administrator chooses when to send it.</div>
          <Num label="Remind action owners" hint="Owners are emailed this many days before the due date, and again on the due date. Administrators can also send a reminder from the Actions register." value={st.actionReminderDays} min={3} max={21} onChange={v => set('actionReminderDays', v)} suffix="days before the due date" />
          <Num label="Remind attendees of a meeting" hint="Attendees of a meeting with a published agenda are emailed this many days before it, and again the day before." value={st.meetingReminderDays} min={3} max={21} onChange={v => set('meetingReminderDays', v)} suffix="days before the meeting" />
        </>}
        {tab === 'locations' && <>
          {s.locations.map(l => <div key={l.id} className="row"><div className="grow"><div className="bold">{l.name} {l.isDefault && <Tag tone="teal">Default</Tag>}</div><div className="small muted">{l.detail} · {l.timeZone}</div></div>
            <Menu label={l.name} items={[{ label: 'Edit', onClick: () => setLoc(l) }, { label: 'Make default', disabled: l.isDefault, onClick: () => { mutate(x => x.locations.forEach(y => { y.isDefault = y.id === l.id })); log('Settings', `Made ${l.name} the default location`) } }, 'sep',
              { label: 'Delete', danger: true, disabled: l.isDefault || s.meetings.some(m => m.locationId === l.id), hint: l.isDefault ? 'Make another location the default first' : 'Used by a meeting', onClick: async () => { if (!(await confirmDialog('Delete this location?', `${l.name} will no longer be offered for new meetings.`, 'Delete location'))) return; mutate(x => { x.locations = x.locations.filter(y => y.id !== l.id) }); log('Settings', `Deleted the location ${l.name}`) } }]} /></div>)}
          <button className="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => setLoc({ id: '', name: '', detail: '', timeZone: 'Australia/Sydney' })}><Plus size={14} />Add location</button>
        </>}
      </div>
      {loc && <Modal title={loc.id ? 'Edit location' : 'Add a location'} onClose={() => setLoc(null)} footer={<><button className="btn ghost small" onClick={() => setLoc(null)}>Cancel</button>
        <button className="btn small" disabled={!loc.name.trim()} onClick={() => { const rec = { ...loc, name: loc.name.trim(), id: loc.id || uid() }; mutate(x => { const i = x.locations.findIndex(y => y.id === rec.id); if (i >= 0) x.locations[i] = rec; else x.locations.push(rec) }); log('Settings', `${loc.id ? 'Edited' : 'Added'} the location ${rec.name}`); setLoc(null) }}>Save</button></>}>
        <Field label="Name"><input type="text" autoFocus value={loc.name} onChange={e => setLoc({ ...loc, name: e.target.value })} /></Field>
        <Field label="Address or details"><input type="text" value={loc.detail} onChange={e => setLoc({ ...loc, detail: e.target.value })} /></Field>
        <Field label="Time zone"><select value={loc.timeZone} onChange={e => setLoc({ ...loc, timeZone: e.target.value })}>{['Australia/Sydney', 'Australia/Melbourne', 'Australia/Brisbane', 'Australia/Adelaide', 'Australia/Darwin', 'Australia/Perth', 'Australia/Hobart'].map(z => <option key={z}>{z}</option>)}</select></Field>
      </Modal>}
    </Page>
  )
}

// ---------- audit log ----------
export function AuditLog() {
  const me = useMe()
  const audit = useStore(s => s.audit)
  const [q, setQ] = useState('')
  const [area, setArea] = useState('')
  if (!can(me, 'admin')) return <Page title="Audit log"><Empty title="The audit log is limited">Only the Chair, the Company Secretary and administrators can read it.</Empty></Page>
  const areas = [...new Set(audit.map(a => a.area))].sort()
  const rows = audit.filter(a => (!area || a.area === area) && `${a.text} ${personName(a.actor)}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.at.localeCompare(a.at))
  return (
    <Page title="Audit log" sub="A permanent record of who did what. Entries cannot be edited or deleted."
      actions={<button className="btn ghost" onClick={() => exportCsv('audit-log.csv', [['When', 'Who', 'Area', 'What'], ...rows.map(a => [fmtDateTime(a.at), personName(a.actor), a.area, a.text])])}>Export</button>}>
      <div className="row" style={{ marginBottom: 16 }}>
        <input type="search" aria-label="Search the log" placeholder="Search the log" value={q} onChange={e => setQ(e.target.value)} style={{ maxWidth: 320 }} />
        <select aria-label="Area" value={area} onChange={e => setArea(e.target.value)} style={{ width: 200 }}><option value="">All areas</option>{areas.map(a => <option key={a}>{a}</option>)}</select>
        <span className="small muted">{rows.length} entries</span>
      </div>
      <div className="card flush pop">
        <table className="tbl"><thead><tr><th>When</th><th>Who</th><th>Area</th><th>What</th></tr></thead><tbody>
          {rows.map(a => <tr key={a.id}><td className="small" style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(a.at)}</td><td><div className="row"><Avatar id={a.actor === 'system' ? undefined : a.actor} size="sm" /><span>{personName(a.actor)}</span></div></td><td><Tag tone="soft">{a.area}</Tag></td><td>{a.text}</td></tr>)}
        </tbody></table>
        {rows.length === 0 && <Empty title="Nothing matches" />}
      </div>
    </Page>
  )
}
