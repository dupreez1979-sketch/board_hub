import { useState } from 'react'
import { Download, Plus, ShieldCheck, ShieldAlert } from 'lucide-react'
import { exportCsv } from './Registers'
import { can, log, mutate, openVotesFor, personName, removePerson, sendEmail, toast, useMe, useStore, withdrawVotingRights } from '../store'
import { ACCESS_LABEL, STAGES, fmtDate, fmtDateTime, fullName, todayISO, uid } from '../lib'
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

const LIMIT = { firstName: 50, lastName: 50, email: 75, position: 75 }
const ADMIN_LEVELS: AccessLevel[] = ['chair', 'administrator', 'secretary']

function PersonForm({ person, onClose }: { person: Person; onClose: () => void }) {
  const me = useMe()
  const people = useStore(s => s.people)
  const [p, setP] = useState(person)
  const [invite, setInvite] = useState(!person.id)
  const set = <K extends keyof Person>(k: K, v: Person[K]) => setP({ ...p, [k]: v })
  const isNew = !person.id
  const email = p.email.trim().toLowerCase()
  const dupe = !!email && people.some(x => x.id !== person.id && x.email.trim().toLowerCase() === email)
  // the account owner keeps administrator-level access until ownership is transferred
  const ownerLocked = !!person.accountOwner
  // someone must always be able to manage people and settings
  const lastAdmin = !isNew && ADMIN_LEVELS.includes(person.access) && !ADMIN_LEVELS.includes(p.access) &&
    !people.some(x => x.id !== person.id && !x.removed && ADMIN_LEVELS.includes(x.access))
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  // why Save is not available yet, shown beside the button
  const blocked = !p.firstName.trim() ? 'Add a first name.' : !p.lastName.trim() ? 'Add a last name.' : !email ? 'Add an email address.' : !emailOk ? 'Enter a whole email address, such as name@example.org.au.' : dupe ? 'Someone already uses this email address.' : lastAdmin ? 'Someone else needs administrator access first.' : ''
  const ok = !blocked
  const setAccess = (a: AccessLevel) => setP({ ...p, access: a, boardMember: a === 'guest' || a === 'senior_executive' || a === 'administrator' ? false : a === 'chair' || a === 'director' ? true : p.boardMember })
  const save = async () => {
    const rec: Person = { ...p, firstName: p.firstName.trim(), lastName: p.lastName.trim(), email: p.email.trim(), position: p.position.trim(), id: p.id || uid(), invited: isNew && invite ? 'invited' : p.invited }
    if (!isNew && person.id === me.id && ADMIN_LEVELS.includes(person.access) && !ADMIN_LEVELS.includes(rec.access) &&
      !(await confirmDialog('Lower your own access?', `You will become ${ACCESS_LABEL[rec.access]} and lose People management, Settings and the Audit log straight away. Only another administrator can give them back.`, 'Lower my access'))) return
    const votes = openVotesFor(useStore.getState(), person.id)
    const openCount = votes.resolutions.length + votes.items.length
    const losesVote = !isNew && person.boardMember && !rec.boardMember && openCount > 0
    if (losesVote && !(await confirmDialog('Remove board membership?', `${fullName(person)} is a voter on ${openCount} open ${openCount === 1 ? 'vote' : 'votes'}. Without board membership they lose the right to vote, so they are taken off ${openCount === 1 ? 'it' : 'them'} and any vote they have already cast there is withdrawn.`, 'Remove board membership'))) return
    mutate(s => { const i = s.people.findIndex(x => x.id === rec.id); if (i >= 0) s.people[i] = rec; else s.people.push(rec) })
    if (losesVote) withdrawVotingRights(rec.id)
    if (isNew) {
      log('People', `Added ${fullName(rec)} as ${ACCESS_LABEL[rec.access]}${rec.boardMember ? ', board member' : ''}`, rec.id)
      if (invite) { sendEmail('Invitation', [rec.id], 'You have been invited to the Initiative Hub. Set a password and turn on two-step sign-in to get started.'); log('People', `Sent an invitation to ${fullName(rec)}`, rec.id) }
    } else {
      const changes: string[] = []
      if (fullName(person) !== fullName(rec)) changes.push(`name from ${fullName(person)} to ${fullName(rec)}`)
      if (person.email !== rec.email) changes.push(`email from ${person.email} to ${rec.email}`)
      if (person.position !== rec.position) changes.push(`position from "${person.position || 'none'}" to "${rec.position || 'none'}"`)
      if (person.access !== rec.access) changes.push(`access from ${ACCESS_LABEL[person.access]} to ${ACCESS_LABEL[rec.access]}`)
      if (person.boardMember !== rec.boardMember) changes.push(rec.boardMember ? 'board membership: added' : `board membership: removed${losesVote ? ', and taken off open votes' : ''}`)
      if ((person.tenureStart ?? '') !== (rec.tenureStart ?? '') || (person.tenureEnd ?? '') !== (rec.tenureEnd ?? '')) changes.push(`term to ${fmtDate(rec.tenureStart) || 'not set'} until ${fmtDate(rec.tenureEnd) || 'not set'}`)
      if (changes.length) log('People', `Changed ${changes.join('; ')} for ${fullName(rec)}`, rec.id)
      toast(changes.length ? 'Saved' : 'No changes to save')
    }
    onClose()
  }
  const input = (k: keyof typeof LIMIT, type = 'text', extra: React.InputHTMLAttributes<HTMLInputElement> = {}) =>
    <input type={type} maxLength={LIMIT[k]} value={p[k]} onChange={e => set(k, e.target.value)} {...extra} />
  return (
    <Modal title={person.id ? 'Edit person' : 'Add person'} onClose={onClose} wide footer={<>{blocked && <span className="small muted" role="status" style={{ marginRight: 'auto', alignSelf: 'center' }}>{blocked}</span>}<button className="btn ghost small" onClick={onClose}>Cancel</button><button className="btn small" disabled={!ok} onClick={save}>Save</button></>}>
      <div className="grid2">
        <Field label="First name" hint={`${p.firstName.length} of ${LIMIT.firstName} characters`}>{input('firstName', 'text', { autoFocus: true })}</Field>
        <Field label="Last name" hint={`${p.lastName.length} of ${LIMIT.lastName} characters`}>{input('lastName')}</Field>
        <Field label="Email" hint={dupe ? 'Someone already uses this email address. Each person needs their own, because they use it to sign in.' : email && !emailOk ? 'This is not a whole email address yet.' : 'Directors may use a personal address. They use it to sign in.'}>{input('email', 'email', { 'aria-invalid': dupe || (!!email && !emailOk) })}</Field>
        <Field label="Position" hint={`${p.position.length} of ${LIMIT.position} characters`}>{input('position', 'text', { placeholder: 'For example, Treasurer' })}</Field>
      </div>
      <Field label="Access level" hint={ownerLocked ? 'The account owner always keeps administrator access. Transfer account ownership first to change it.' : ACCESS_HELP[p.access]}>
        <select value={p.access} disabled={ownerLocked} onChange={e => setAccess(e.target.value as AccessLevel)}>{(Object.keys(ACCESS_LABEL) as AccessLevel[]).map(a => <option key={a} value={a}>{ACCESS_LABEL[a]}</option>)}</select></Field>
      {lastAdmin && <div className="alert warn small">Nobody else has Chair, Company Secretary or Administrator access. Give someone else that access first, so that people and settings can still be managed.</div>}
      <Check checked={p.boardMember} onChange={v => set('boardMember', v)}><b>Board member.</b> Counts towards quorum, can vote, and sees board-only material.</Check>
      {p.boardMember && (p.access === 'guest' || p.access === 'senior_executive' || p.access === 'administrator') &&
        <div className="alert warn small">{ACCESS_LABEL[p.access]}s are not usually board members. With this ticked, {p.firstName || 'this person'} can vote and can read board-only material.</div>}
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
  const [actor, setActor] = useState('')
  const [about, setAbout] = useState('')
  const reviewed = s.accessReview
  const live = s.people.filter(p => !p.removed)
  const remove = async (p: Person) => {
    if (!(await confirmDialog(`Remove ${fullName(p)}?`, 'Their access ends immediately and every session is signed out. Their current interests are marked as ended and kept. They are taken off upcoming meetings, committees and any open vote they have not cast. Their name stays on past minutes, votes and signatures.', 'Remove access'))) return
    removePerson(p.id)
    mutate(st => { st.accessReview = st.accessReview.filter(x => x !== p.id) })
  }
  const restore = (p: Person) => {
    mutate(st => { st.people.find(y => y.id === p.id)!.removed = false })
    log('People', `Restored access for ${fullName(p)}`, p.id)
    toast(p.invited === 'active' ? `${fullName(p)} can sign in again. Add them back to meetings and committees as needed.` : `Access restored. Send ${p.firstName} an invitation so they can sign in.`)
  }
  const invite = (p: Person) => {
    const kind = p.invited === 'active' ? 'Password reset' : 'Invitation'
    if (p.invited === 'not_invited') mutate(st => { st.people.find(y => y.id === p.id)!.invited = 'invited' })
    sendEmail(kind, [p.id], p.invited === 'active' ? 'Use this link to choose a new password.' : 'You have been invited to the Initiative Hub.')
    log('People', p.invited === 'active' ? `Sent a password reset to ${fullName(p)}` : `${p.invited === 'invited' ? 'Resent' : 'Sent'} an invitation to ${fullName(p)}`, p.id)
  }
  const transfer = async (p: Person) => {
    if (!(await confirmDialog(`Make ${fullName(p)} the account owner?`, 'The account owner cannot be removed and always keeps administrator-level access. You stay on at your current access level but are no longer the owner.', 'Transfer ownership'))) return
    mutate(st => st.people.forEach(x => { x.accountOwner = x.id === p.id ? true : undefined }))
    log('People', `Transferred account ownership from ${fullName(me)} to ${fullName(p)}`, p.id)
  }
  const row = (p: Person) => {
    const left = monthsLeft(p.tenureEnd)
    return (
      <tr key={p.id} style={{ opacity: p.removed ? 0.55 : 1 }}>
        <td><div className="row"><Avatar id={p.id} /><div className="wrap-any"><div className="bold">{fullName(p)}{p.accountOwner && <> <Tag tone="soft">Account owner</Tag></>}</div><div className="small muted">{p.position}</div></div></div></td>
        {admin && <td className="small wrap-any">{p.email}</td>}
        <td><Tag tone={p.access === 'chair' ? 'ink' : p.access === 'guest' ? 'outline' : 'blue'}>{ACCESS_LABEL[p.access]}</Tag></td>
        <td>{p.removed ? <Tag tone="outline">Removed</Tag> : p.invited === 'active' ? <Tag tone="teal">Active</Tag> : p.invited === 'invited' ? <Tag tone="yellow">Invited</Tag> : <Tag tone="outline">Not invited</Tag>}</td>
        {admin && <td>{p.mfa ? <span className="row small" style={{ gap: 4 }}><ShieldCheck size={15} />On</span> : <span className="row small" style={{ gap: 4, color: '#a31a3e' }}><ShieldAlert size={15} />Not set up</span>}</td>}
        <td className="small">{p.boardMember && p.tenureEnd ? <>{fmtDate(p.tenureEnd)}{left <= 6 && !p.removed && <> <Tag tone="yellow">{left <= 0 ? 'Ended' : `${left} ${left === 1 ? 'month' : 'months'}`}</Tag></>}</> : ''}</td>
        {admin && <td><Menu label={fullName(p)} items={p.removed ? [{ label: 'Restore access', onClick: () => restore(p) }, { label: 'View changes', onClick: () => { setAbout(p.id); setActor(''); setTab('changes') } }] : [
          { label: 'Edit', onClick: () => setEdit(p) },
          { label: p.invited === 'active' ? 'Send password reset' : p.invited === 'invited' ? 'Resend invitation' : 'Send invitation', onClick: () => invite(p) },
          { label: 'Reset two-step sign-in', disabled: !p.mfa, onClick: () => { mutate(st => { st.people.find(y => y.id === p.id)!.mfa = false }); log('Security', `Reset two-step sign-in for ${fullName(p)}`, p.id); toast('They will set it up again at next sign in') } },
          { label: 'Sign out everywhere', disabled: p.invited !== 'active', onClick: () => { log('Security', `Signed out all sessions for ${fullName(p)}`, p.id); toast('All sessions ended') } },
          { label: 'View changes', onClick: () => { setAbout(p.id); setActor(''); setTab('changes') } },
          ...(me.accountOwner && p.id !== me.id ? [{ label: 'Make account owner', disabled: !ADMIN_LEVELS.includes(p.access) || p.invited !== 'active', hint: 'Only an active Chair, Company Secretary or Administrator can own the account', onClick: () => transfer(p) }] : []),
          'sep', { label: 'Remove access', danger: true, disabled: p.id === me.id || p.accountOwner, hint: p.id === me.id ? 'You cannot remove yourself' : 'Transfer account ownership first', onClick: () => remove(p) }]} /></td>}
      </tr>)
  }
  const table = (title: string, list: Person[]) => (
    <div className="card flush pop" style={{ marginBottom: 22 }}>
      <div className="card-h"><h2 className="h3">{title}</h2><span className="small muted">{list.length}</span></div>
      <table className={`tbl people-tbl ${admin ? '' : 'basic'}`}>
        {admin
          ? <colgroup><col style={{ width: '26%' }} /><col style={{ width: '22%' }} /><col style={{ width: '13%' }} /><col style={{ width: '11%' }} /><col style={{ width: '12%' }} /><col style={{ width: '16%' }} /><col style={{ width: 56 }} /></colgroup>
          : <colgroup><col style={{ width: '40%' }} /><col style={{ width: '20%' }} /><col style={{ width: '18%' }} /><col style={{ width: '22%' }} /></colgroup>}
        <thead><tr><th>Name</th>{admin && <th>Email</th>}<th>Access</th><th>Status</th>{admin && <th>Two-step sign-in</th>}<th>Term ends</th>{admin && <th><span className="sr-only">Options</span></th>}</tr></thead><tbody>{list.map(row)}</tbody></table>
    </div>)
  const allChanges = s.audit.filter(a => a.area === 'People' || a.area === 'Security')
  const changes = allChanges.filter(a => (!actor || a.actor === actor) && (!about || a.person === about)).sort((a, b) => b.at.localeCompare(a.at))
  const byId = (ids: (string | undefined)[]) => [...new Set(ids.filter((x): x is string => !!x && x !== 'system'))].map(id => ({ id, name: personName(id) })).sort((a, b) => a.name.localeCompare(b.name))
  return (
    <Page title="People" actions={admin && <button className="btn" onClick={() => setEdit(blank())}><Plus size={16} />Add person</button>}>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'people', label: 'People' }, ...(admin ? [{ id: 'changes' as const, label: 'Changes' }, { id: 'review' as const, label: 'Access review' }] : [])]} />
      {tab === 'people' && <>
        {table('Board members', live.filter(p => p.boardMember))}
        {table('Management and guests', live.filter(p => !p.boardMember))}
        {admin && s.people.some(p => p.removed) && <><Check checked={showRemoved} onChange={setShowRemoved}>Show removed people</Check>
          {showRemoved && <div style={{ marginTop: 14 }}>{table('Removed', s.people.filter(p => p.removed))}</div>}</>}
      </>}
      {tab === 'changes' && <>
        <div className="card row wrap" style={{ marginBottom: 16 }}>
          <Field label="Changed by"><select value={actor} onChange={e => setActor(e.target.value)} style={{ width: 240 }}><option value="">Anyone</option>{byId(allChanges.map(a => a.actor)).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
          <Field label="Person changed"><select value={about} onChange={e => setAbout(e.target.value)} style={{ width: 240 }}><option value="">Anyone</option>{byId(allChanges.map(a => a.person)).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        </div>
        <div className="card flush pop">
          {changes.map(a => <div key={a.id} className="lrow"><Avatar id={a.actor} size="sm" /><div className="grow wrap-any"><div>{a.text}</div><div className="small muted">{personName(a.actor)} · {fmtDateTime(a.at)}</div></div><Tag tone="soft">{a.area}</Tag></div>)}
          {changes.length === 0 && <Empty title={actor || about ? 'No changes match these filters' : 'No changes yet'} />}
        </div>
      </>}
      {tab === 'review' && <>
        <div className="alert info" style={{ marginBottom: 16 }}>Each quarter, confirm that everyone listed should still have access at the level shown. Remove anyone who has left. Your progress is kept until you record the review.</div>
        <div className="card flush pop">
          <table className="tbl"><thead><tr><th>Name</th><th>Access</th><th>Last sign in</th><th>Two-step sign-in</th><th /></tr></thead><tbody>
            {live.map(p => <tr key={p.id}><td className="bold wrap-any">{fullName(p)}</td><td>{ACCESS_LABEL[p.access]}{p.boardMember ? ', board member' : ''}</td><td className="small">{p.lastSignIn ? fmtDateTime(p.lastSignIn) : 'Never'}</td><td className="small">{p.mfa ? 'On' : 'Not set up'}</td>
              <td><div className="row" style={{ justifyContent: 'flex-end' }}>{reviewed.includes(p.id) ? <><Tag tone="teal">Confirmed</Tag><button className="btn ghost small flat" onClick={() => mutate(st => { st.accessReview = st.accessReview.filter(x => x !== p.id) })}>Undo</button></> : <><button className="btn ghost small flat" onClick={() => mutate(st => { st.accessReview.push(p.id) })}>Keep</button><button className="btn ghost small flat" disabled={p.id === me.id || p.accountOwner} onClick={() => remove(p)}>Remove</button></>}</div></td></tr>)}
          </tbody></table>
        </div>
        <div className="row" style={{ marginTop: 16 }}><span className="small muted grow">{live.filter(p => reviewed.includes(p.id)).length} of {live.length} confirmed</span>
          <button className="btn" disabled={live.some(p => !reviewed.includes(p.id))} onClick={() => {
            log('Security', `Completed access review of ${live.length} people. Kept: ${live.map(p => `${fullName(p)} (${ACCESS_LABEL[p.access]}${p.boardMember ? ', board member' : ''})`).join('; ')}`)
            mutate(st => { st.accessReview = [] }); toast('Access review recorded in the audit log') }}>Record review</button></div>
      </>}
      {edit && <PersonForm person={edit} onClose={() => setEdit(null)} />}
    </Page>
  )
}

// ---------- my profile ----------
export function Profile() {
  const me = useMe()
  const [name, setName] = useState({ firstName: me.firstName, lastName: me.lastName })
  const [pw, setPw] = useState({ now: '', next: '', again: '' })
  const dirty = name.firstName.trim() !== me.firstName || name.lastName.trim() !== me.lastName
  const pwOk = pw.now && pw.next.length >= 12 && pw.next === pw.again
  const saveName = () => {
    const before = fullName(me)
    mutate(st => { const x = st.people.find(y => y.id === me.id)!; x.firstName = name.firstName.trim(); x.lastName = name.lastName.trim() })
    log('People', `Changed name from ${before} to ${name.firstName.trim()} ${name.lastName.trim()}`, me.id); toast('Saved')
  }
  return (
    <Page title="My profile" accent="and security" sub="Your details and how you sign in. Your access level and email address are managed by an administrator.">
      <div className="grid2" style={{ alignItems: 'start' }}>
        <div className="card stack">
          <h2 className="h3">My details</h2>
          <div className="grid2">
            <Field label="First name"><input type="text" maxLength={LIMIT.firstName} value={name.firstName} onChange={e => setName({ ...name, firstName: e.target.value })} /></Field>
            <Field label="Last name"><input type="text" maxLength={LIMIT.lastName} value={name.lastName} onChange={e => setName({ ...name, lastName: e.target.value })} /></Field>
          </div>
          <div className="wrap-any"><span className="label">Email (you use it to sign in)</span><div>{me.email}</div></div>
          <div><span className="label">Access</span><div>{ACCESS_LABEL[me.access]}{me.boardMember ? ', board member' : ''}</div></div>
          {me.position && <div className="wrap-any"><span className="label">Position</span><div>{me.position}</div></div>}
          <div><button className="btn small" disabled={!dirty || !name.firstName.trim() || !name.lastName.trim()} onClick={saveName}>Save details</button></div>
        </div>
        <div className="stack">
          <div className="card stack">
            <h2 className="h3">Password</h2>
            <Field label="Current password"><input type="password" autoComplete="current-password" value={pw.now} onChange={e => setPw({ ...pw, now: e.target.value })} /></Field>
            <Field label="New password" hint="At least 12 characters."><input type="password" autoComplete="new-password" value={pw.next} onChange={e => setPw({ ...pw, next: e.target.value })} /></Field>
            <Field label="Repeat new password" hint={pw.again && pw.again !== pw.next ? 'The passwords do not match.' : undefined}><input type="password" autoComplete="new-password" value={pw.again} onChange={e => setPw({ ...pw, again: e.target.value })} /></Field>
            <div><button className="btn small" disabled={!pwOk} onClick={() => { log('Security', `Changed own password`, me.id); setPw({ now: '', next: '', again: '' }); toast('Password changed. Other sessions have been signed out.') }}>Change password</button></div>
          </div>
          <div className="card stack">
            <h2 className="h3">Two-step sign-in</h2>
            {me.mfa ? <p className="row" style={{ gap: 6 }}><ShieldCheck size={16} />On. You enter a code from your authenticator app each time you sign in.</p>
              : <p className="row" style={{ gap: 6, color: '#a31a3e' }}><ShieldAlert size={16} />Not set up. Every account must use two-step sign-in.</p>}
            <div><button className="btn ghost small" onClick={() => { mutate(st => { st.people.find(y => y.id === me.id)!.mfa = true }); log('Security', me.mfa ? 'Replaced own authenticator app' : 'Set up two-step sign-in', me.id); toast(me.mfa ? 'New authenticator app linked' : 'Two-step sign-in is on') }}>{me.mfa ? 'Use a new authenticator app' : 'Set up two-step sign-in'}</button></div>
            <p className="tiny muted">Prototype: no codes are checked.</p>
          </div>
        </div>
      </div>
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
  const [person, setPerson] = useState('')
  const inTab = s.interests.filter(i => (tab === 'current' ? !i.closed : !!i.closed))
  const list = inTab.filter(i => !person || (i.personId ?? `name:${i.personName ?? ''}`) === person).sort((a, b) => who(a).localeCompare(who(b)) || b.notified.localeCompare(a.notified))
  // everyone with an interest in the register, including people named who are not in the system
  const declarers = [...new Map(s.interests.map(i => [i.personId ?? `name:${i.personName ?? ''}`, who(i)])).entries()].sort((a, b) => a[1].localeCompare(b[1]))
  function who(i: Interest) { return i.personId ? personName(i.personId) : i.personName ?? '' }
  const mayEdit = (i: Interest) => admin || (can(me, 'ownInterests') && i.personId === me.id)
  const ok = edit && (edit.personId || edit.personName?.trim()) && edit.organisation.trim() && edit.nature.trim() && !!edit.notified && edit.notified <= todayISO()
  const save = () => {
    if (!edit) return
    const rec = { ...edit, organisation: edit.organisation.trim(), nature: edit.nature.trim(), id: edit.id || uid() }
    mutate(st => { const i = st.interests.findIndex(x => x.id === rec.id); if (i >= 0) st.interests[i] = rec; else st.interests.push(rec) })
    log('Interests', `${edit.id ? 'Updated' : 'Declared'} interest in ${rec.organisation} for ${who(rec)}`, rec.personId); setEdit(null)
  }
  if (me.access === 'guest') return <Page title="Interests register"><Empty title="The register is for the board">Guests see the meetings they are invited to. The register of interests is open to directors and the people who run meetings.</Empty></Page>
  return (
    <Page title="Interests register" sub="Standing declarations of interest. The current register is included in every board pack that has a declarations item."
      actions={<>
        <div style={{ width: 220 }}><select aria-label="Filter by person" value={person} onChange={e => setPerson(e.target.value)}><option value="">All people</option>{declarers.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></div>
        <button className="btn ghost small" title="Exports the interests shown on this tab, with the person filter applied" onClick={() => exportCsv(`interests-${tab}.csv`, [['Person', 'Organisation or matter', 'Nature of interest', 'Notified', 'Ended'], ...list.map(i => [who(i), i.organisation, i.nature, i.notified, i.closed ?? ''])])}><Download size={14} />Export</button>
        {can(me, 'ownInterests') && <button className="btn" onClick={() => setEdit({ id: '', personId: me.id, organisation: '', nature: '', notified: todayISO() })}><Plus size={16} />Declare an interest</button>}</>}>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'current', label: 'Current', count: s.interests.filter(i => !i.closed).length }, { id: 'past', label: 'Past', count: s.interests.filter(i => i.closed).length }]} />
      <div className="card flush pop">
        <table className="tbl"><thead><tr><th>Person</th><th>Organisation</th><th>Nature of interest</th><th>Notified</th>{tab === 'past' && <th>Ended</th>}<th /></tr></thead><tbody>
          {list.map((i, n) => <tr key={i.id} style={n > 0 && who(list[n - 1]) === who(i) ? undefined : { borderTop: n ? '2px solid var(--line)' : undefined }}><td className="bold">{n > 0 && who(list[n - 1]) === who(i) ? '' : who(i)}</td><td>{i.organisation}</td><td className="small">{i.nature}</td><td className="small">{fmtDate(i.notified)}</td>{tab === 'past' && <td className="small">{fmtDate(i.closed)}</td>}
            <td>{mayEdit(i) && <Menu label={`the interest in ${i.organisation}`} items={[{ label: 'Edit', onClick: () => setEdit(i) },
              i.closed ? { label: 'Reopen', onClick: () => { mutate(st => { delete st.interests.find(x => x.id === i.id)!.closed }); log('Interests', `Reopened interest in ${i.organisation} for ${who(i)}`, i.personId) } }
                : { label: 'Mark as ended', onClick: () => { mutate(st => { st.interests.find(x => x.id === i.id)!.closed = todayISO() }); log('Interests', `Ended interest in ${i.organisation} for ${who(i)}`, i.personId) } },
              ...(admin ? ['sep' as const, { label: 'Delete', danger: true, onClick: async () => { if (await confirmDialog('Delete this interest?', 'Use "Mark as ended" to keep the history. Deleting removes it from the register completely.', 'Delete')) { mutate(st => { st.interests = st.interests.filter(x => x.id !== i.id) }); log('Interests', `Deleted interest in ${i.organisation} for ${who(i)} (notified ${fmtDate(i.notified)}${i.closed ? `, ended ${fmtDate(i.closed)}` : ''})`, i.personId) } } }] : [])]} />}</td></tr>)}
        </tbody></table>
        {list.length === 0 && <Empty title={tab === 'current' ? 'No current interests' : 'No past interests'} />}
      </div>
      {edit && <Modal title={edit.id ? 'Edit interest' : 'Declare an interest'} onClose={() => setEdit(null)} footer={<><button className="btn ghost small" onClick={() => setEdit(null)}>Cancel</button><button className="btn small" disabled={!ok} onClick={save}>Save</button></>}>
        {admin ? <Field label="Person"><PersonSelect value={edit.personId} onChange={v => setEdit({ ...edit, personId: v || undefined })} none="Someone not in the system" /></Field> : <p className="bold">{fullName(me)}</p>}
        {admin && !edit.personId && <Field label="Name"><input type="text" value={edit.personName ?? ''} onChange={e => setEdit({ ...edit, personName: e.target.value })} /></Field>}
        <Field label="Organisation or matter"><input type="text" maxLength={200} value={edit.organisation} onChange={e => setEdit({ ...edit, organisation: e.target.value })} /></Field>
        <Field label="Nature of interest" hint="For example: director, employee, shareholder, family member is a supplier."><textarea maxLength={1000} value={edit.nature} onChange={e => setEdit({ ...edit, nature: e.target.value })} /></Field>
        <Field label="Date notified" hint={edit.notified > todayISO() ? 'The date notified cannot be in the future.' : undefined}><input type="date" max={todayISO()} value={edit.notified} onChange={e => setEdit({ ...edit, notified: e.target.value })} /></Field>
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
  const dupName = !!edit && s.committees.some(c => c.id !== edit.id && c.name.trim().toLowerCase() === edit.name.trim().toLowerCase())
  const chairDropped = !!edit?.chair && !edit.members.includes(edit.chair)
  const save = () => {
    if (!edit || dupName) return
    const rec = { ...edit, name: edit.name.trim(), id: edit.id || uid(), chair: chairDropped ? undefined : edit.chair }
    const before = s.committees.find(c => c.id === rec.id)
    const added = rec.members.filter(x => !(before?.members ?? []).includes(x)), gone = (before?.members ?? []).filter(x => !rec.members.includes(x))
    // membership changes flow to the committee's upcoming meetings whose minutes have not started
    const upcoming = s.meetings.filter(m => m.committeeId === rec.id && m.date >= todayISO() && STAGES.indexOf(m.stage) < 3)
    mutate(st => {
      const i = st.committees.findIndex(x => x.id === rec.id); if (i >= 0) st.committees[i] = rec; else st.committees.push(rec)
      st.meetings.filter(m => upcoming.some(u => u.id === m.id)).forEach(m => {
        m.attendees = [...m.attendees.filter(x => !gone.includes(x)), ...added.filter(x => !m.attendees.includes(x) && !m.apologies.includes(x))]
        m.apologies = m.apologies.filter(x => !gone.includes(x))
      })
    })
    const parts = [added.length ? `added ${added.map(personName).join(', ')}` : '', gone.length ? `removed ${gone.map(personName).join(', ')}` : '', chairDropped ? 'cleared the chair, who is no longer a member' : '']
      .filter(Boolean)
    log('Committees', before ? `Updated ${rec.name}${before.name !== rec.name ? ` (was ${before.name})` : ''}${parts.length ? `: ${parts.join('; ')}` : ''}${(added.length || gone.length) && upcoming.length ? `. Attendees of ${upcoming.length} upcoming ${upcoming.length === 1 ? 'meeting' : 'meetings'} updated to match.` : ''}`
      : `Added ${rec.name}`)
    setEdit(null)
  }
  const del = async (c: Committee) => {
    const meets = s.meetings.filter(m => m.committeeId === c.id)
    if (meets.length) { toast(`${c.name} has ${meets.length} ${meets.length === 1 ? 'meeting' : 'meetings'}. Delete or move ${meets.length === 1 ? 'it' : 'them'} first.`); return }
    if (!(await confirmDialog('Delete this committee?', `${c.name} will be removed. It has no meetings.`, 'Delete'))) return
    mutate(st => { st.committees = st.committees.filter(x => x.id !== c.id) })
    log('Committees', `Deleted ${c.name}`)
  }
  return (
    <Page title="Committees" sub="Committees have their own members and meetings. Committee meetings are visible only to the committee and to people who manage meetings."
      actions={admin && <button className="btn" onClick={() => setEdit({ id: '', name: '', purpose: '', members: [] })}><Plus size={16} />Add committee</button>}>
      <div className="grid2">
        {s.committees.map(c => { const next = s.meetings.filter(m => m.committeeId === c.id && m.date >= todayISO()).sort((a, b) => a.date.localeCompare(b.date))[0]; return (
          <div key={c.id} className="card pop stack">
            <div className="row"><h2 className="h3 grow">{c.name}</h2>{admin && <Menu label={c.name} items={[{ label: 'Edit', onClick: () => setEdit(c) }, 'sep', { label: 'Delete', danger: true, disabled: s.meetings.some(m => m.committeeId === c.id), hint: 'Committees with meetings cannot be deleted', onClick: () => del(c) }]} />}</div>
            <p className="small muted">{c.purpose}</p>
            <div className="stack tight">{c.members.map(id => <div key={id} className="row"><Avatar id={id} size="sm" /><span className="grow">{personName(id)}</span>{c.chair === id && <Tag tone="hot">Chair</Tag>}</div>)}</div>
            <div className="small">{next ? <>Next meeting: <b>{fmtDate(next.date)}</b></> : <span className="muted">No meeting scheduled</span>}</div>
          </div>) })}
      </div>
      {s.committees.length === 0 && <Empty title="No committees yet" />}
      {edit && <Modal title={edit.id ? 'Edit committee' : 'Add a committee'} onClose={() => setEdit(null)} footer={<><button className="btn ghost small" onClick={() => setEdit(null)}>Cancel</button><button className="btn small" disabled={!edit.name.trim() || dupName} onClick={save}>Save</button></>}>
        <Field label="Name" hint={dupName ? 'Another committee already has this name.' : undefined}><input type="text" autoFocus maxLength={120} value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} /></Field>
        <Field label="Purpose"><textarea value={edit.purpose} onChange={e => setEdit({ ...edit, purpose: e.target.value })} /></Field>
        <Field label="Members"><PeoplePicker value={edit.members} onChange={v => setEdit({ ...edit, members: v })} /></Field>
        <Field label="Committee chair"><PersonSelect value={edit.chair} onChange={v => setEdit({ ...edit, chair: v || undefined })} options={s.people.filter(p => edit.members.includes(p.id))} none="No chair set" /></Field>
        {chairDropped && <div className="alert warn small">{personName(edit.chair)} is the chair but is no longer a member. Saving clears the chair.</div>}
      </Modal>}
    </Page>
  )
}
