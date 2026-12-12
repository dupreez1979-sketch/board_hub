import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { can, log, mutate, personName, toast, touchAgenda, useMe, useStore } from '../store'
import { MONTHS, fmtDate, fmtDateTime, stageIdx, todayISO, uid } from '../lib'
import { Avatar, Check, Empty, Field, Menu, Modal, Page, Tabs, Tag, confirmDialog } from '../ui'
import { item } from '../seed'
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
  const save = () => { if (!edit) return; const rec = { ...edit, id: edit.id || uid() }; mutate(st => { const i = st.topics.findIndex(x => x.id === rec.id); if (i >= 0) st.topics[i] = rec; else st.topics.push(rec) }); setEdit(null) }
  const doPush = () => {
    if (!push) return
    mutate(st => {
      const m = st.meetings.find(x => x.id === target)!
      if (!m.sections.length) m.sections.push({ id: uid(), title: 'Matters for discussion', items: [] })
      if (m.stage === 'none') m.stage = 'draft_agenda'
      const sec = m.sections[Math.min(1, m.sections.length - 1)]
      sec.items.push(item(push.title, { description: push.notes ? `<p>${push.notes}</p>` : '', duration: 15 }))
      touchAgenda(m)
      st.topics.find(x => x.id === push.id)!.meetingId = m.id
    })
    log('Work plan', `Added "${push.title}" to an agenda`); toast('Added to the agenda'); setPush(null)
  }
  return (
    <Page title="Annual work plan" sub="The topics the board must cover each year. Drag a topic to another month, or add it to a meeting agenda."
      actions={manage && <button className="btn" onClick={() => setEdit({ id: '', month: new Date().getMonth(), title: '', notes: '' })}><Plus size={16} />Add topic</button>}>
      <div className="months">
        {MONTHS.map((name, mi) => { const meets = s.meetings.filter(m => new Date(m.date).getMonth() === mi && m.date.slice(0, 4) === String(nextYearFor(mi))); return (
          <div key={name} className="month" onDragOver={e => manage && e.preventDefault()} onDrop={() => { if (drag) mutate(st => { st.topics.find(x => x.id === drag)!.month = mi }); setDrag('') }}>
            <div className="month-h"><span>{name}</span>{meets.length > 0 && <span className="tiny">{meets.length} {meets.length === 1 ? 'meeting' : 'meetings'}</span>}</div>
            {s.topics.filter(t => t.month === mi).map(t => { const m = s.meetings.find(x => x.id === t.meetingId); return (
              <div key={t.id} className="topic" draggable={manage} onDragStart={() => setDrag(t.id)}>
                <div className="row" style={{ alignItems: 'flex-start' }}><span className="grow bold">{t.title}</span>
                  {manage && <Menu items={[{ label: 'Add to an agenda', onClick: () => { setTarget(openMeetings[0]?.id ?? ''); setPush(t) } }, { label: 'Edit', onClick: () => setEdit(t) }, 'sep', { label: 'Delete', danger: true, onClick: async () => { if (await confirmDialog('Delete this topic?', `"${t.title}" will be removed from the work plan.`, 'Delete')) mutate(st => { st.topics = st.topics.filter(x => x.id !== t.id) }) } }]} />}</div>
                {t.notes && <div className="small muted">{t.notes}</div>}
                {m && <button className="link tiny" onClick={() => nav(`/meetings/${m.id}`)}>On agenda: {m.title}</button>}
              </div>) })}
          </div>) })}
      </div>
      {edit && <Modal title={edit.id ? 'Edit topic' : 'Add a topic'} onClose={() => setEdit(null)} footer={<><button className="btn ghost small" onClick={() => setEdit(null)}>Cancel</button><button className="btn small" disabled={!edit.title.trim()} onClick={save}>Save</button></>}>
        <Field label="Topic"><input type="text" autoFocus value={edit.title} onChange={e => setEdit({ ...edit, title: e.target.value })} /></Field>
        <Field label="Month"><select value={edit.month} onChange={e => setEdit({ ...edit, month: +e.target.value })}>{MONTHS.map((n, i) => <option key={n} value={i}>{n}</option>)}</select></Field>
        <Field label="Notes"><textarea value={edit.notes} onChange={e => setEdit({ ...edit, notes: e.target.value })} /></Field>
      </Modal>}
      {push && <Modal title="Add to an agenda" onClose={() => setPush(null)} footer={<><button className="btn ghost small" onClick={() => setPush(null)}>Cancel</button><button className="btn small" disabled={!target} onClick={doPush}>Add item</button></>}>
        <p><b>{push.title}</b> becomes a new agenda item. You can move and edit it in the agenda editor.</p>
        {openMeetings.length ? <Field label="Meeting"><select value={target} onChange={e => setTarget(e.target.value)}>{openMeetings.map(m => <option key={m.id} value={m.id}>{m.title}, {fmtDate(m.date)}</option>)}</select></Field>
          : <div className="alert warn">There are no upcoming meetings to add this to. Create a meeting first.</div>}
      </Modal>}
    </Page>
  )
}
const nextYearFor = (month: number) => { const n = new Date(); return month >= n.getMonth() ? n.getFullYear() : n.getFullYear() + 1 }

// ---------- settings ----------
function Num({ label, hint, value, onChange, min = 0, max = 100, suffix }: { label: string; hint?: string; value: number; onChange: (v: number) => void; min?: number; max?: number; suffix?: string }) {
  return <Field label={label} hint={hint}><div className="row"><input type="number" min={min} max={max} value={value} style={{ width: 110 }} onChange={e => onChange(Math.max(min, Math.min(max, +e.target.value || 0)))} />{suffix && <span className="small muted">{suffix}</span>}</div></Field>
}

export function SettingsPage() {
  const me = useMe()
  const s = useStore()
  const st = s.settings
  const [tab, setTab] = useState<'general' | 'voting' | 'security' | 'notify' | 'locations'>('general')
  const [loc, setLoc] = useState<Location | null>(null)
  if (!can(me, 'admin')) return <Page title="Settings"><Empty title="Settings are limited">Only the Chair, the Company Secretary and administrators can change settings.</Empty></Page>
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => { mutate(x => { x.settings[k] = v }); log('Settings', `Changed ${String(k)} to ${String(v)}`) }
  const text = (k: 'orgName' | 'shortName' | 'country' | 'pdfLanguage', label: string, hint?: string) => <Field label={label} hint={hint}><input type="text" defaultValue={st[k]} onBlur={e => e.target.value !== st[k] && set(k, e.target.value)} /></Field>
  return (
    <Page title="Settings">
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'general', label: 'General' }, { id: 'voting', label: 'Quorum and voting' }, { id: 'security', label: 'Security' }, { id: 'notify', label: 'Notifications' }, { id: 'locations', label: 'Locations' }]} />
      <div className="card pop stack" style={{ maxWidth: 760 }}>
        {tab === 'general' && <>
          {text('orgName', 'Organisation name', 'Shown in full on agendas, minutes and board packs.')}
          {text('shortName', 'Short name')}
          <div className="grid2">{text('country', 'Country')}{text('pdfLanguage', 'Document language')}</div>
          <div className="row"><img src="/logos/initiative-pink.png" alt="" style={{ height: 48 }} /><span className="small muted">Logo used on document covers.</span></div>
        </>}
        {tab === 'voting' && <>
          <h3>Meetings</h3>
          <Num label="Quorum" hint="Share of board members who must attend for a meeting to proceed." value={st.quorumPct} onChange={v => set('quorumPct', v)} suffix="% of board members" />
          <Num label="A vote passes when support is above" value={st.votePassPct} onChange={v => set('votePassPct', v)} suffix="% of voters" />
          <Check checked={st.voteAuto} onChange={v => set('voteAuto', v)}>Work out the result automatically when a vote closes</Check>
          <Check checked={st.nonVotesSupport} onChange={v => set('nonVotesSupport', v)}>Count voters who do not vote as supporting</Check>
          <h3 style={{ marginTop: 10 }}>Circular resolutions</h3>
          <Num label="Participation needed" hint="Share of voters who must respond before a resolution can pass." value={st.resParticipationPct} onChange={v => set('resParticipationPct', v)} suffix="% of voters" />
          <Num label="A resolution passes when support is above" value={st.resPassPct} onChange={v => set('resPassPct', v)} suffix="% of voters" />
          <Check checked={st.resAuto} onChange={v => set('resAuto', v)}>Close automatically and record the decision when the result is certain</Check>
          <div className="alert info small">Check these against the constitution. Some constitutions require every director to agree to a circular resolution.</div>
        </>}
        {tab === 'security' && <>
          <Check checked={st.requireMfa} onChange={() => toast('Two-step sign in is required by the security plan and cannot be turned off')}><b>Require two-step sign in for everyone.</b> An authenticator app code is needed at every sign in.</Check>
          <Num label="Sign out after inactivity" value={st.sessionTimeoutMins} min={5} max={240} onChange={v => set('sessionTimeoutMins', v)} suffix="minutes" />
          <Check checked={st.allowDownload} onChange={v => set('allowDownload', v)}><b>Allow downloads.</b> Directors can download packs and documents. Every download is logged.</Check>
          <Check checked={st.watermark} onChange={v => set('watermark', v)} disabled={!st.allowDownload}><b>Watermark downloads.</b> Each page carries the name of the person and the time of download.</Check>
          <Check checked={st.destroyNotes} onChange={v => set('destroyNotes', v)}><b>Destroy private notes when minutes are confirmed.</b> Personal annotations on the pack are deleted once the minutes are the official record.</Check>
          <Check checked={st.deleteOldVersions} onChange={v => set('deleteOldVersions', v)}>Delete superseded pack versions when a new one is published</Check>
          <div className="alert info small">Data is held in Australia (Sydney). Records are kept for at least seven years. See the security plan for the full controls.</div>
        </>}
        {tab === 'notify' && <>
          <div className="alert info small">Nothing is emailed automatically when an agenda is published. The administrator chooses when to send it.</div>
          <Num label="Remind action owners" value={st.actionReminderDays} max={30} onChange={v => set('actionReminderDays', v)} suffix="days before the due date" />
          <Num label="Remind attendees of a meeting" value={st.meetingReminderDays} max={30} onChange={v => set('meetingReminderDays', v)} suffix="days before the meeting" />
        </>}
        {tab === 'locations' && <>
          {s.locations.map(l => <div key={l.id} className="row"><div className="grow"><div className="bold">{l.name} {l.isDefault && <Tag tone="teal">Default</Tag>}</div><div className="small muted">{l.detail} · {l.timeZone}</div></div>
            <Menu items={[{ label: 'Edit', onClick: () => setLoc(l) }, { label: 'Make default', disabled: l.isDefault, onClick: () => mutate(x => x.locations.forEach(y => { y.isDefault = y.id === l.id })) }, 'sep',
              { label: 'Delete', danger: true, disabled: l.isDefault || s.meetings.some(m => m.locationId === l.id), hint: 'In use', onClick: () => mutate(x => { x.locations = x.locations.filter(y => y.id !== l.id) }) }]} /></div>)}
          <button className="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => setLoc({ id: '', name: '', detail: '', timeZone: 'Australia/Sydney' })}><Plus size={14} />Add location</button>
        </>}
      </div>
      {loc && <Modal title={loc.id ? 'Edit location' : 'Add a location'} onClose={() => setLoc(null)} footer={<><button className="btn ghost small" onClick={() => setLoc(null)}>Cancel</button>
        <button className="btn small" disabled={!loc.name.trim()} onClick={() => { const rec = { ...loc, id: loc.id || uid() }; mutate(x => { const i = x.locations.findIndex(y => y.id === rec.id); if (i >= 0) x.locations[i] = rec; else x.locations.push(rec) }); setLoc(null) }}>Save</button></>}>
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
        <input type="search" placeholder="Search the log" value={q} onChange={e => setQ(e.target.value)} style={{ maxWidth: 320 }} />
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
