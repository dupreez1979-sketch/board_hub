import { useState } from 'react'
import { Plus, ShieldCheck, ShieldAlert } from 'lucide-react'
import { can, log, mutate, personName, sendEmail, toast, useMe, useStore } from '../store'
import { ACCESS_LABEL, fmtDate, fmtDateTime, fullName, todayISO, uid } from '../lib'
import { Avatar, Check, Empty, Field, Menu, Modal, Page, PeoplePicker, PersonSelect, Tabs, Tag, confirmDialog } from '../ui'
import type { AccessLevel, Committee, Interest, Person } from '../types'

const ACCESS_HELP: Record<AccessLevel, string> = {
  administrator: 'Runs the system: meetings, people, documents and settings. Does not see board-only material unless also a board member.',
  chair: 'Full access, including board-only material and settings.',
  secretary: 'Full access, including board-only material and settings.',
  director: 'Reads published packs and minutes, votes, signs, and manages own actions and interests.',
  senior_executive: 'Builds agendas and minutes and manages actions. No access to settings or board-only material.',
  guest: 'Sees only the meetings they are invited to, once published.',
}
const blank = (): Person => ({ id: '', firstName: '', lastName: '', email: '', position: '', access: 'director', boardMember: true, invited: 'not_invited', mfa: false })
const monthsLeft = (iso?: string) => (iso ? Math.round((new Date(iso).getTime() - Date.now()) / (30.44 * 864e5)) : 99)

function PersonForm({ person, onClose }: { person: Person; onClose: () => void }) {
  const [p, setP] = useState(person)
  const [invite, setInvite] = useState(!person.id)
  const set = <K extends keyof Person>(k: K, v: Person[K]) => setP({ ...p, [k]: v })
  const ok = p.firstName.trim() && p.lastName.trim() && /.+@.+\..+/.test(p.email)
  const save = () => {
    const isNew = !p.id
    const rec = { ...p, id: p.id || uid(), invited: isNew && invite ? 'invited' as const : p.invited }
    mutate(s => { const i = s.people.findIndex(x => x.id === rec.id); if (i >= 0) s.people[i] = rec; else s.people.push(rec) })
    if (isNew) { log('People', `Added ${fullName(rec)} as ${ACCESS_LABEL[rec.access]}`, rec.id); if (invite) sendEmail('Invitation', [rec.id], 'You have been invited to Board Hub. Set a password and turn on two-step sign in to get started.') }
    else {
      if (person.access !== rec.access) log('People', `Changed access for ${fullName(rec)} from ${ACCESS_LABEL[person.access]} to ${ACCESS_LABEL[rec.access]}`, rec.id)
      else log('People', `Updated details for ${fullName(rec)}`, rec.id)
      toast('Saved')
    }
    onClose()
  }
  return (
    <Modal title={person.id ? 'Edit person' : 'Add a person'} onClose={onClose} wide footer={<><button className="btn ghost small" onClick={onClose}>Cancel</button><button className="btn small" disabled={!ok} onClick={save}>Save</button></>}>
      <div className="grid2">
        <Field label="First name"><input type="text" autoFocus value={p.firstName} onChange={e => set('firstName', e.target.value)} /></Field>
        <Field label="Last name"><input type="text" value={p.lastName} onChange={e => set('lastName', e.target.value)} /></Field>
        <Field label="Email" hint="Directors may use a personal address. It is their sign in."><input type="email" value={p.email} onChange={e => set('email', e.target.value)} /></Field>
        <Field label="Position"><input type="text" placeholder="For example, Treasurer" value={p.position} onChange={e => set('position', e.target.value)} /></Field>
      </div>
      <Field label="Access level" hint={ACCESS_HELP[p.access]}>
        <select value={p.access} onChange={e => set('access', e.target.value as AccessLevel)}>{(Object.keys(ACCESS_LABEL) as AccessLevel[]).map(a => <option key={a} value={a}>{ACCESS_LABEL[a]}</option>)}</select></Field>
      <Check checked={p.boardMember} onChange={v => set('boardMember', v)}><b>Board member.</b> Counts towards quorum, can vote, and sees board-only material.</Check>
      {p.boardMember && <div className="grid2">
        <Field label="Term started"><input type="date" value={p.tenureStart ?? ''} onChange={e => set('tenureStart', e.target.value)} /></Field>
        <Field label="Term ends"><input type="date" value={p.tenureEnd ?? ''} onChange={e => set('tenureEnd', e.target.value)} /></Field>
      </div>}
      {!person.id && <Check checked={invite} onChange={setInvite}>Send the invitation email now</Check>}
    </Modal>
  )
}

export function People() {
  const me = useMe()
  const s = useStore()
  const admin = can(me, 'admin')
  const [tab, setTab] = useState<'people' | 'changes' | 'review'>('people')
  const [edit, setEdit] = useState<Person | null>(null)
  const [showRemoved, setShowRemoved] = useState(false)
  const [reviewed, setReviewed] = useState<string[]>([])
  const live = s.people.filter(p => !p.removed)
  const remove = async (p: Person) => {
    if (!(await confirmDialog(`Remove ${fullName(p)}?`, 'Their access ends immediately and every session is signed out. Their name stays on past minutes, votes and signatures.', 'Remove access'))) return
    mutate(st => { const x = st.people.find(y => y.id === p.id)!; x.removed = true; x.invited = 'not_invited' }); log('People', `Removed access for ${fullName(p)}`, p.id)
  }
  const row = (p: Person) => {
    const left = monthsLeft(p.tenureEnd)
    return (
      <tr key={p.id} style={{ opacity: p.removed ? 0.55 : 1 }}>
        <td><div className="row"><Avatar id={p.id} /><div><div className="bold">{fullName(p)}{p.accountOwner && <> <Tag tone="soft">Account owner</Tag></>}</div><div className="small muted">{p.position}</div></div></div></td>
        <td className="small">{p.email}</td>
        <td><Tag tone={p.access === 'chair' ? 'hot' : p.access === 'guest' ? 'outline' : 'blue'}>{ACCESS_LABEL[p.access]}</Tag></td>
        <td>{p.removed ? <Tag tone="outline">Removed</Tag> : p.invited === 'active' ? <Tag tone="teal">Active</Tag> : p.invited === 'invited' ? <Tag tone="yellow">Invited</Tag> : <Tag tone="outline">Not invited</Tag>}</td>
        <td>{p.mfa ? <span className="row small" style={{ gap: 4 }}><ShieldCheck size={15} />On</span> : <span className="row small" style={{ gap: 4, color: 'var(--hot)' }}><ShieldAlert size={15} />Not set up</span>}</td>
        <td className="small">{p.boardMember && p.tenureEnd ? <>{fmtDate(p.tenureEnd)}{left <= 6 && !p.removed && <> <Tag tone="yellow">{left <= 0 ? 'Ended' : `${left} months`}</Tag></>}</> : ''}</td>
        <td>{admin && <Menu items={p.removed ? [{ label: 'Restore access', onClick: () => { mutate(st => { st.people.find(y => y.id === p.id)!.removed = false }); log('People', `Restored access for ${fullName(p)}`, p.id) } }] : [
          { label: 'Edit', onClick: () => setEdit(p) },
          { label: p.invited === 'active' ? 'Send password reset' : p.invited === 'invited' ? 'Resend invitation' : 'Send invitation', onClick: () => { if (p.invited === 'not_invited') mutate(st => { st.people.find(y => y.id === p.id)!.invited = 'invited' }); sendEmail(p.invited === 'active' ? 'Password reset' : 'Invitation', [p.id], p.invited === 'active' ? 'Use this link to choose a new password.' : 'You have been invited to Board Hub.') } },
          { label: 'Reset two-step sign in', disabled: !p.mfa, onClick: () => { mutate(st => { st.people.find(y => y.id === p.id)!.mfa = false }); log('Security', `Reset two-step sign in for ${fullName(p)}`, p.id); toast('They will set it up again at next sign in') } },
          { label: 'Sign out everywhere', disabled: p.invited !== 'active', onClick: () => { log('Security', `Signed out all sessions for ${fullName(p)}`, p.id); toast('All sessions ended') } },
          'sep', { label: 'Remove access', danger: true, disabled: p.id === me.id || p.accountOwner, hint: p.id === me.id ? 'You cannot remove yourself' : 'Transfer account ownership first', onClick: () => remove(p) }]} />}</td>
      </tr>)
  }
  const table = (title: string, list: Person[]) => (
    <div className="card flush pop" style={{ marginBottom: 22 }}>
      <div className="card-h"><h3>{title}</h3><span className="small muted">{list.length}</span></div>
      <table className="tbl"><thead><tr><th>Name</th><th>Email</th><th>Access</th><th>Status</th><th>Two-step sign in</th><th>Term ends</th><th /></tr></thead><tbody>{list.map(row)}</tbody></table>
    </div>)
  const changes = s.audit.filter(a => a.area === 'People' || a.area === 'Security').sort((a, b) => b.at.localeCompare(a.at))
  return (
    <Page title="People" actions={admin && <button className="btn" onClick={() => setEdit(blank())}><Plus size={16} />Add person</button>}>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'people', label: 'People' }, ...(admin ? [{ id: 'changes' as const, label: 'Changes' }, { id: 'review' as const, label: 'Access review' }] : [])]} />
      {tab === 'people' && <>
        {table('Board members', live.filter(p => p.boardMember))}
        {table('Management and guests', live.filter(p => !p.boardMember))}
        {admin && s.people.some(p => p.removed) && <><Check checked={showRemoved} onChange={setShowRemoved}>Show removed people</Check>
          {showRemoved && <div style={{ marginTop: 14 }}>{table('Removed', s.people.filter(p => p.removed))}</div>}</>}
      </>}
      {tab === 'changes' && <div className="card flush pop">
        {changes.map(a => <div key={a.id} className="lrow"><Avatar id={a.actor} size="sm" /><div className="grow"><div>{a.text}</div><div className="small muted">{personName(a.actor)} · {fmtDateTime(a.at)}</div></div><Tag tone="soft">{a.area}</Tag></div>)}
        {changes.length === 0 && <Empty title="No changes yet" />}
      </div>}
      {tab === 'review' && <>
        <div className="alert info" style={{ marginBottom: 16 }}>Each quarter, confirm that everyone listed should still have access at the level shown. Remove anyone who has left.</div>
        <div className="card flush pop">
          <table className="tbl"><thead><tr><th>Name</th><th>Access</th><th>Last sign in</th><th>Two-step sign in</th><th /></tr></thead><tbody>
            {live.map(p => <tr key={p.id}><td className="bold">{fullName(p)}</td><td>{ACCESS_LABEL[p.access]}{p.boardMember ? ', board member' : ''}</td><td className="small">{p.lastSignIn ? fmtDateTime(p.lastSignIn) : 'Never'}</td><td className="small">{p.mfa ? 'On' : 'Not set up'}</td>
              <td><div className="row" style={{ justifyContent: 'flex-end' }}>{reviewed.includes(p.id) ? <Tag tone="teal">Confirmed</Tag> : <><button className="btn ghost small flat" onClick={() => setReviewed([...reviewed, p.id])}>Keep</button><button className="btn ghost small flat" disabled={p.id === me.id || p.accountOwner} onClick={() => remove(p)}>Remove</button></>}</div></td></tr>)}
          </tbody></table>
        </div>
        <div className="row" style={{ marginTop: 16 }}><span className="small muted grow">{reviewed.length} of {live.length} confirmed</span>
          <button className="btn" disabled={reviewed.length < live.length} onClick={() => { log('Security', `Completed access review of ${live.length} people`); setReviewed([]); toast('Access review recorded in the audit log') }}>Record review</button></div>
      </>}
      {edit && <PersonForm person={edit} onClose={() => setEdit(null)} />}
    </Page>
  )
}

// ---------- register of interests ----------
export function Interests() {
  const me = useMe()
  const s = useStore()
  const admin = can(me, 'admin')
  const [tab, setTab] = useState<'current' | 'past'>('current')
  const [edit, setEdit] = useState<Interest | null>(null)
  const list = s.interests.filter(i => (tab === 'current' ? !i.closed : !!i.closed)).sort((a, b) => who(a).localeCompare(who(b)) || b.notified.localeCompare(a.notified))
  function who(i: Interest) { return i.personId ? personName(i.personId) : i.personName ?? '' }
  const mayEdit = (i: Interest) => admin || (can(me, 'ownInterests') && i.personId === me.id)
  const ok = edit && (edit.personId || edit.personName?.trim()) && edit.organisation.trim() && edit.nature.trim()
  const save = () => {
    if (!edit) return
    const rec = { ...edit, id: edit.id || uid() }
    mutate(st => { const i = st.interests.findIndex(x => x.id === rec.id); if (i >= 0) st.interests[i] = rec; else st.interests.push(rec) })
    log('Interests', `${edit.id ? 'Updated' : 'Declared'} interest in ${rec.organisation} for ${who(rec)}`, rec.personId); setEdit(null)
  }
  return (
    <Page title="Interests register" sub="Standing declarations of interest. The current register is included in every board pack that has a declarations item."
      actions={can(me, 'ownInterests') && <button className="btn" onClick={() => setEdit({ id: '', personId: me.id, organisation: '', nature: '', notified: todayISO() })}><Plus size={16} />Declare an interest</button>}>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'current', label: 'Current', count: s.interests.filter(i => !i.closed).length }, { id: 'past', label: 'Past', count: s.interests.filter(i => i.closed).length }]} />
      <div className="card flush pop">
        <table className="tbl"><thead><tr><th>Person</th><th>Organisation</th><th>Nature of interest</th><th>Notified</th>{tab === 'past' && <th>Ended</th>}<th /></tr></thead><tbody>
          {list.map(i => <tr key={i.id}><td className="bold">{who(i)}</td><td>{i.organisation}</td><td className="small">{i.nature}</td><td className="small">{fmtDate(i.notified)}</td>{tab === 'past' && <td className="small">{fmtDate(i.closed)}</td>}
            <td>{mayEdit(i) && <Menu items={[{ label: 'Edit', onClick: () => setEdit(i) },
              i.closed ? { label: 'Reopen', onClick: () => mutate(st => { delete st.interests.find(x => x.id === i.id)!.closed }) }
                : { label: 'Mark as ended', onClick: () => { mutate(st => { st.interests.find(x => x.id === i.id)!.closed = todayISO() }); log('Interests', `Ended interest in ${i.organisation} for ${who(i)}`, i.personId) } },
              ...(admin ? ['sep' as const, { label: 'Delete', danger: true, onClick: async () => { if (await confirmDialog('Delete this interest?', 'Use "Mark as ended" to keep the history. Deleting removes it from the register completely.', 'Delete')) mutate(st => { st.interests = st.interests.filter(x => x.id !== i.id) }) } }] : [])]} />}</td></tr>)}
        </tbody></table>
        {list.length === 0 && <Empty title={tab === 'current' ? 'No current interests' : 'No past interests'} />}
      </div>
      {edit && <Modal title={edit.id ? 'Edit interest' : 'Declare an interest'} onClose={() => setEdit(null)} footer={<><button className="btn ghost small" onClick={() => setEdit(null)}>Cancel</button><button className="btn small" disabled={!ok} onClick={save}>Save</button></>}>
        {admin ? <Field label="Person"><PersonSelect value={edit.personId} onChange={v => setEdit({ ...edit, personId: v || undefined })} none="Someone not in the system" /></Field> : <p className="bold">{fullName(me)}</p>}
        {admin && !edit.personId && <Field label="Name"><input type="text" value={edit.personName ?? ''} onChange={e => setEdit({ ...edit, personName: e.target.value })} /></Field>}
        <Field label="Organisation or matter"><input type="text" value={edit.organisation} onChange={e => setEdit({ ...edit, organisation: e.target.value })} /></Field>
        <Field label="Nature of interest" hint="For example: director, employee, shareholder, family member is a supplier."><textarea value={edit.nature} onChange={e => setEdit({ ...edit, nature: e.target.value })} /></Field>
        <Field label="Date notified"><input type="date" value={edit.notified} onChange={e => setEdit({ ...edit, notified: e.target.value })} /></Field>
      </Modal>}
    </Page>
  )
}

// ---------- committees ----------
export function Committees() {
  const me = useMe()
  const s = useStore()
  const admin = can(me, 'admin')
  const [edit, setEdit] = useState<Committee | null>(null)
  const save = () => {
    if (!edit) return
    const rec = { ...edit, id: edit.id || uid(), chair: edit.members.includes(edit.chair ?? '') ? edit.chair : undefined }
    mutate(st => { const i = st.committees.findIndex(x => x.id === rec.id); if (i >= 0) st.committees[i] = rec; else st.committees.push(rec) })
    log('Committees', `${edit.id ? 'Updated' : 'Added'} ${rec.name}`); setEdit(null)
  }
  return (
    <Page title="Committees" sub="Committees have their own members and meetings. Committee meetings are visible only to the committee and to people who manage meetings."
      actions={admin && <button className="btn" onClick={() => setEdit({ id: '', name: '', purpose: '', members: [] })}><Plus size={16} />Add committee</button>}>
      <div className="grid2">
        {s.committees.map(c => { const next = s.meetings.filter(m => m.committeeId === c.id && m.date >= todayISO()).sort((a, b) => a.date.localeCompare(b.date))[0]; return (
          <div key={c.id} className="card pop stack">
            <div className="row"><h3 className="grow">{c.name}</h3>{admin && <Menu items={[{ label: 'Edit', onClick: () => setEdit(c) }, 'sep', { label: 'Delete', danger: true, onClick: async () => { if (await confirmDialog('Delete this committee?', 'Its meetings stay in the meetings list.', 'Delete')) mutate(st => { st.committees = st.committees.filter(x => x.id !== c.id) }) } }]} />}</div>
            <p className="small muted">{c.purpose}</p>
            <div className="stack tight">{c.members.map(id => <div key={id} className="row"><Avatar id={id} size="sm" /><span className="grow">{personName(id)}</span>{c.chair === id && <Tag tone="hot">Chair</Tag>}</div>)}</div>
            <div className="small">{next ? <>Next meeting: <b>{fmtDate(next.date)}</b></> : <span className="muted">No meeting scheduled</span>}</div>
          </div>) })}
      </div>
      {s.committees.length === 0 && <Empty title="No committees yet" />}
      {edit && <Modal title={edit.id ? 'Edit committee' : 'Add a committee'} onClose={() => setEdit(null)} footer={<><button className="btn ghost small" onClick={() => setEdit(null)}>Cancel</button><button className="btn small" disabled={!edit.name.trim()} onClick={save}>Save</button></>}>
        <Field label="Name"><input type="text" autoFocus value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} /></Field>
        <Field label="Purpose"><textarea value={edit.purpose} onChange={e => setEdit({ ...edit, purpose: e.target.value })} /></Field>
        <Field label="Members"><PeoplePicker value={edit.members} onChange={v => setEdit({ ...edit, members: v })} /></Field>
        <Field label="Committee chair"><PersonSelect value={edit.chair} onChange={v => setEdit({ ...edit, chair: v || undefined })} options={s.people.filter(p => edit.members.includes(p.id))} none="No chair set" /></Field>
      </Modal>}
    </Page>
  )
}
