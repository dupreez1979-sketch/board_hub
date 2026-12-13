import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Download } from 'lucide-react'
import { can, visibleActions, visibleDecisions, findItem, findMeeting, isOverdue, log, mutate, notifyActionOwners, personName, sendActionReminder, toast, useMe, useStore, type ActionRow } from '../store'
import { OUTCOME_LABEL, OUTCOME_TONE, STATUS_LABEL, addDays, ago, fmtDate, nowISO, stripHtml, todayISO, uid } from '../lib'
import { Avatar, Empty, Field, Menu, Modal, Page, PeoplePicker, PersonSelect, Prose, RichText, Tabs, Tag } from '../ui'
import type { ActionStatus, Minute } from '../types'

export function exportCsv(name: string, rows: (string | undefined)[][]) {
  const csv = rows.map(r => r.map(c => `"${(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = name; a.click()
  log('Export', `Exported ${name}`); toast(`${name} exported`)
}

export function Actions() {
  const me = useMe()
  const s = useStore()
  const nav = useNavigate()
  const [tab, setTab] = useState<'current' | 'done' | 'cancelled'>('current')
  const [params] = useSearchParams()
  const loc = useLocation()
  const [owner, setOwner] = useState(params.get('owner') ?? '')
  // a link to one action (from the dashboard) shows it in its tab and scrolls to it
  useEffect(() => {
    const id = loc.hash.replace('#action-', '')
    if (!id) return
    const hit = visibleActions(useStore.getState(), me).find(a => a.minute.id === id)
    if (hit) setTab(bucket(hit.minute))
    window.setTimeout(() => document.getElementById(`action-${id}`)?.scrollIntoView({ block: 'center' }), 50)
  }, [loc.hash]) // eslint-disable-line react-hooks/exhaustive-deps
  const [dlg, setDlg] = useState<null | { a: ActionRow; mode: 'update' | 'edit' | 'updates' }>(null)
  const [text, setText] = useState('')
  const [draft, setDraft] = useState<Minute | null>(null)
  const all = visibleActions(s, me).filter(a => !owner || a.minute.owners?.includes(owner))
  const bucket = (m: Minute) => (m.status === 'done' ? 'done' : m.status === 'cancelled' ? 'cancelled' : 'current')
  // soonest due first; actions with no due date go last
  const rows = all.filter(a => bucket(a.minute) === tab).sort((a, b) => (a.minute.dueDate || '9999').localeCompare(b.minute.dueDate || '9999'))
  const up = (a: ActionRow, fn: (m: Minute) => void) => mutate(st => { const mi = findItem(findMeeting(st, a.meeting.id)!, a.item.id)!.minutes.find(x => x.id === a.minute.id)!; fn(mi) })
  const mine = (a: ActionRow) => !!a.minute.owners?.includes(me.id)
  const canStatus = (a: ActionRow) => can(me, 'anyAction') || mine(a)
  const canEdit = (a: ActionRow) => can(me, 'anyAction') || (mine(a) && me.access !== 'director')
  const editHint = (a: ActionRow) => mine(a) ? 'Directors can change the status and add updates. An administrator can edit the action.' : 'Only the owner or an administrator can edit this action'
  const csvRow = (a: ActionRow) => { const m = a.minute, last = m.updates?.[m.updates.length - 1]
    return [m.title, stripHtml(m.body ?? ''), m.owners?.map(personName).join('; '), m.dueDate, STATUS_LABEL[m.status ?? 'not_started'], m.completedAt, a.meeting.title, `${a.num} ${a.item.title}`, last ? `${fmtDate(last.at.slice(0, 10))}, ${personName(last.by)}: ${last.text}` : ''] }
  const TAB_NAME = { current: 'current', done: 'completed', cancelled: 'cancelled' } as const
  const setStatus = (a: ActionRow, st: ActionStatus) => { up(a, m => { m.status = st; m.completedAt = st === 'done' ? todayISO() : undefined }); log('Actions', `Set "${a.minute.title}" to ${STATUS_LABEL[st]}`) }
  // the audit log keeps what changed, before and after; owners new to the action are told
  const saveEdit = (a: ActionRow, d: Minute) => {
    const was = a.minute, rec = { ...d, title: d.title.trim(), dueDate: d.dueDate || undefined }
    up(a, m => Object.assign(m, rec))
    const names = (ids?: string[]) => ids?.map(personName).join(', ') || 'nobody'
    const changes = [
      rec.title !== was.title ? `title from "${was.title}" to "${rec.title}"` : '',
      (rec.dueDate ?? '') !== (was.dueDate ?? '') ? `due date from ${fmtDate(was.dueDate) || 'not set'} to ${fmtDate(rec.dueDate) || 'not set'}` : '',
      names(rec.owners) !== names(was.owners) ? `owners from ${names(was.owners)} to ${names(rec.owners)}` : '',
      rec.body !== was.body ? 'description' : '',
    ].filter(Boolean)
    log('Actions', changes.length ? `Edited action "${rec.title}": changed ${changes.join('; ')}` : `Saved action "${rec.title}" with no changes`)
    const added = (rec.owners ?? []).filter(o => !(was.owners ?? []).includes(o))
    if (added.length) notifyActionOwners(rec, added, a.meeting.title)
    setDlg(null)
  }
  return (
    <Page title="Action" accent="list" sub="Every action raised in a meeting, with a link back to where it came from."
      actions={<><div style={{ width: 220 }}><PersonSelect value={owner} onChange={setOwner} none="All owners" /></div>
        <button className="btn ghost small" title="Exports the actions shown on this tab, with the owner filter applied" onClick={() => exportCsv(`actions-${TAB_NAME[tab]}.csv`, [['Action', 'Description', 'Owner', 'Due', 'Status', 'Completed', 'Meeting', 'Item', 'Latest update'], ...rows.map(csvRow)])}><Download size={14} />Export</button></>}>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'current', label: 'Current', count: all.filter(a => bucket(a.minute) === 'current').length }, { id: 'done', label: 'Completed' }, { id: 'cancelled', label: 'Cancelled' }]} />
      <div className="stack">
        {rows.map(a => { const m = a.minute, last = m.updates?.[m.updates.length - 1]; return (
          <div key={m.id} id={`action-${m.id}`} className="card action-card">
            <div className="row top">
              <div className="grow stack tight">
                <div className="row wrap"><h2 className="h3">{m.title}</h2>{isOverdue(m) && <Tag tone="hot">Overdue</Tag>}</div>
                {m.body && <Prose html={m.body} />}
                <div className="row wrap small">
                  <span className="row" style={{ gap: 6 }}>{m.owners?.map(o => <Avatar key={o} id={o} size="sm" />)}{m.owners?.map(personName).join(', ') || 'Unassigned'}</span>
                  <span className="muted">Due {fmtDate(m.dueDate) || 'not set'}</span>
                  {m.completedAt && <span className="muted">Completed {fmtDate(m.completedAt)}</span>}
                  <button className="link" onClick={() => nav(`/meetings/${a.meeting.id}/view/minutes`)}>{a.num} {a.item.title} in {a.meeting.title}</button>
                </div>
                {last && <div className="alert small"><div className="grow"><b>Latest update</b> from {personName(last.by)}, {ago(last.at)}: {last.text}</div>
                  {(m.updates?.length ?? 0) > 1 && <button className="link" onClick={() => setDlg({ a, mode: 'updates' })}>View all {m.updates?.length}</button>}</div>}
              </div>
              <select aria-label="Status" value={m.status} disabled={!canStatus(a)} onChange={e => setStatus(a, e.target.value as ActionStatus)} style={{ width: 150 }}>
                {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              <Menu label={m.title} items={[{ label: 'Add update', disabled: !canStatus(a), hint: 'Only the owner or an administrator can add updates', onClick: () => { setText(''); setDlg({ a, mode: 'update' }) } },
                { label: 'Edit', disabled: !canEdit(a), hint: editHint(a), onClick: () => { setDraft({ ...m }); setDlg({ a, mode: 'edit' }) } },
                ...(can(me, 'anyAction') && bucket(m) === 'current' ? [{ label: 'Send reminder', disabled: !m.owners?.length, hint: 'This action has no owner', onClick: () => sendActionReminder(a.meeting.id, a.item.id, m.id) }] : []),
                'sep', { label: 'Go to meeting', onClick: () => nav(`/meetings/${a.meeting.id}`) }, { label: 'Go to minute', onClick: () => nav(`/meetings/${a.meeting.id}/view/minutes`) }]} />
            </div>
          </div>) })}
        {rows.length === 0 && <div className="card"><Empty title="No actions here">Actions are raised while taking minutes and appear here automatically.</Empty></div>}
      </div>
      {dlg?.mode === 'update' && <Modal title="Add an update" onClose={() => setDlg(null)} footer={<><button className="btn ghost small" onClick={() => setDlg(null)}>Cancel</button>
        <button className="btn small" disabled={!text.trim()} onClick={() => { up(dlg.a, m => { (m.updates ??= []).push({ id: uid(), by: me.id, at: nowISO(), text: text.trim() }) }); log('Actions', `Added an update to "${dlg.a.minute.title}": ${text.trim()}`); setDlg(null) }}>Add update</button></>}>
        <p className="bold">{dlg.a.minute.title}</p><textarea autoFocus aria-label="Update" value={text} onChange={e => setText(e.target.value)} placeholder="What has happened since the last update?" /></Modal>}
      {dlg?.mode === 'updates' && <Modal title="Updates" onClose={() => setDlg(null)}>
        <div className="thread">{[...(dlg.a.minute.updates ?? [])].reverse().map(u => <div key={u.id} className="c"><Avatar id={u.by} size="sm" /><div><b>{personName(u.by)}</b> <span className="tiny muted">{ago(u.at)}</span><div>{u.text}</div></div></div>)}</div></Modal>}
      {dlg?.mode === 'edit' && draft && <Modal title="Edit action" onClose={() => setDlg(null)} footer={<><button className="btn ghost small" onClick={() => setDlg(null)}>Cancel</button>
        <button className="btn small" disabled={!draft.title.trim()} onClick={() => saveEdit(dlg.a, draft)}>Save</button></>}>
        <Field label="Title"><input type="text" maxLength={200} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></Field>
        <Field label="Due date" hint="Leave empty if there is no due date."><input type="date" value={draft.dueDate ?? ''} onChange={e => setDraft({ ...draft, dueDate: e.target.value })} /></Field>
        <Field label="Owners"><PeoplePicker value={draft.owners ?? []} onChange={v => setDraft({ ...draft, owners: v })} /></Field>
        <RichText value={draft.body} onChange={v => setDraft({ ...draft, body: v })} /></Modal>}
    </Page>
  )
}

export function Decisions() {
  const s = useStore()
  const me = useMe()
  const nav = useNavigate()
  const sixAgo = addDays(todayISO(), -183)
  const [from, setFrom] = useState(sixAgo)
  const [to, setTo] = useState('')
  const [type, setType] = useState('')
  const [q, setQ] = useState('')
  const rows = visibleDecisions(s, me).filter(d => (!from || d.date >= from) && (!to || d.date <= to) && (!type || d.type === type) && (d.title + stripHtml(d.body)).toLowerCase().includes(q.toLowerCase()))
  const open = (d: (typeof rows)[0]) => nav(d.resolutionId ? `/between/${d.resolutionId}` : `/meetings/${d.meetingId}/view/minutes`)
  return (
    <Page title="Decisions" accent="register" sub="Approved decisions from meetings and circular resolutions. The register is built from the minutes and cannot be edited directly."
      actions={<button className="btn ghost small" onClick={() => exportCsv('decisions.csv', [['Type', 'Title', 'Date', 'Meeting or resolution', 'Decision', 'Moved by', 'Seconded by', 'Outcome'], ...rows.map(d => [d.type, d.title, d.date, d.source, stripHtml(d.body), d.mover ? personName(d.mover) : '', d.seconder ? personName(d.seconder) : '', OUTCOME_LABEL[d.outcome]])])}><Download size={14} />Export</button>}>
      <div className="card row wrap" style={{ marginBottom: 16, alignItems: 'flex-end' }}>
        <div style={{ flex: 2, minWidth: 200 }}><Field label="Search"><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search decisions" /></Field></div>
        <Field label="From"><input type="date" value={from} onChange={e => setFrom(e.target.value)} /></Field>
        <Field label="To"><input type="date" value={to} onChange={e => setTo(e.target.value)} /></Field>
        <Field label="Type"><select value={type} onChange={e => setType(e.target.value)}><option value="">All types</option><option>Meeting</option><option>Circular resolution</option></select></Field>
      </div>
      <div className="card flush pop">
        <table className="tbl"><thead><tr><th>Type</th><th>Decision</th><th>Date</th><th>Outcome</th><th /></tr></thead><tbody>
          {rows.map(d => <tr key={d.id} className="click" onClick={() => open(d)}>
            <td><Tag tone={d.type === 'Meeting' ? 'soft' : 'violet'}>{d.type}</Tag></td>
            <td><div className="bold"><button className="link rowtitle" onClick={e => { e.stopPropagation(); open(d) }}>{d.title}</button></div><div className="small muted">{stripHtml(d.body).slice(0, 110)}</div></td>
            <td className="nowrap">{fmtDate(d.date)}</td><td><Tag tone={OUTCOME_TONE[d.outcome]}>{OUTCOME_LABEL[d.outcome]}</Tag></td>
            <td><Menu label={d.title} items={d.resolutionId ? [{ label: 'Go to resolution', onClick: () => open(d) }] : [{ label: 'Go to meeting', onClick: () => nav(`/meetings/${d.meetingId}`) }, { label: 'Go to minute', onClick: () => open(d) }]} /></td></tr>)}
        </tbody></table>
        {rows.length === 0 && <Empty title="No decisions found">Try a wider date range.</Empty>}
      </div>
    </Page>
  )
}
