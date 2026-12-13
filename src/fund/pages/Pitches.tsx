// /fund/pitches: pitch sessions for Development and Presentation applicants.
// Staff group pitches into a session, send invitations, track replies and record
// who attended each pitch. Council members see the sessions they are invited to,
// reply to the invitation, and see only the pitches they have not stepped out of.
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, X } from 'lucide-react'
import { fmtDate, fmtLongDate, fmtTime, todayISO } from '../../lib'
import { useStore } from '../../store'
import { Check, Empty, Field, Modal, Page, Tag } from '../../ui'
import type { InviteReply, PitchSession, PitchSlot } from '../types'
import { NotAvailable } from '../DeclarationGate'
import { STAGE_NAME, canSeeCard, declStatus, findApp, money, nameOf, useFund, useFundCan, useMeId, type FundState } from '../store'
import {
  addToSession, createPitchSession, minPanelFor, moveSlot, needsPitchSlot, panelOf, recordApplicantReply, recordAttendance, removeFromSession, replyToSession,
  sendPitchInvites, sessionNeedsAttendance, sessionPanel, sessionWhere,
} from '../pitch'

const REPLY: Record<InviteReply, [string, string]> = { invited: ['yellow', 'No reply yet'], accepted: ['teal', 'Accepted'], declined: ['outline', 'Declined'] }
const APPLICANT: Record<PitchSlot['applicantReply'], [string, string]> = {
  not_sent: ['soft', 'Not invited yet'], sent: ['yellow', 'Invited, no reply yet'], confirmed: ['teal', 'Confirmed'], change_requested: ['hot', 'Asked for another time'],
}
const statusOf = (s: PitchSession): [string, string] =>
  s.status === 'planning' ? ['soft', 'Planning'] : sessionNeedsAttendance(s) ? ['yellow', 'Attendance to record'] : s.status === 'held' ? ['outline', 'Held'] : ['blue', 'Invitations sent']
const timeOf = (iso: string) => fmtTime(iso.slice(11, 16))

/** Council members see a session if they are on the panel of any pitch in it. */
const visibleTo = (s: PitchSession, me: string, staff: boolean, f: FundState) => staff || me in s.replies || sessionPanel(s, f).includes(me)

export function PitchSessionsList() {
  const f = useFund()
  const me = useMeId()
  const can = useFundCan()
  const nav = useNavigate()
  const staff = can('fundStaff')
  const [adding, setAdding] = useState(false)
  const sessions = f.pitchSessions.filter(s => visibleTo(s, me, staff, f))
  const upcoming = sessions.filter(s => s.date >= todayISO()).sort((a, b) => a.date.localeCompare(b.date))
  const past = sessions.filter(s => s.date < todayISO()).sort((a, b) => b.date.localeCompare(a.date))
  const waiting = staff ? needsPitchSlot(f) : []
  const table = (list: PitchSession[]) => (
    <table className="tbl">
      <thead><tr><th>Session</th><th>When</th><th>Where</th><th className="num">Pitches</th><th>Status</th></tr></thead>
      <tbody>{list.map(s => (
        <tr key={s.id} className="click" onClick={() => nav(`/fund/pitches/${s.id}`)}>
          <td className="bold">{s.title}{!staff && s.replies[me] === 'invited' && <div><Tag tone="yellow">Please reply</Tag></div>}</td>
          <td className="nowrap">{fmtDate(s.date)}, {fmtTime(s.startTime)}</td><td className="small">{s.format === 'online' ? 'Online' : s.location}</td>
          <td className="num">{s.slots.length}</td><td><Tag tone={statusOf(s)[0]}>{statusOf(s)[1]}</Tag></td>
        </tr>))}
      </tbody>
    </table>
  )
  return (
    <Page title="Pitch sessions" sub={staff
      ? 'Development and Presentation applicants pitch to a Council panel. Group pitches into a session, send the invitations, then record who attended. The Council meeting follows the pitch sessions.'
      : 'The pitch sessions you are invited to. Reply to each invitation. If you miss a pitch you can still assess it after watching the recording or reading the pitch note.'}
      actions={staff && <button className="btn" onClick={() => setAdding(true)}>New pitch session</button>}>
      <div className="stack">
        {staff && waiting.length > 0 && (
          <div className="card flush pop">
            <div className="card-h"><h3>Waiting for a pitch time</h3><Tag tone="yellow">{waiting.length}</Tag></div>
            {waiting.map(a => (
              <div key={a.id} className="lrow">
                <div className="grow"><div className="bold applicant-text">{a.card.projectTitle}</div><div className="small muted">{a.card.organisationName} · {STAGE_NAME[a.stage]} · {money(a.amountRequested)}</div></div>
                <AddToSessionSelect appId={a.id} />
              </div>
            ))}
          </div>
        )}
        <div className="card flush pop"><div className="card-h"><h3>Coming up</h3></div>{upcoming.length ? table(upcoming) : <div className="lrow"><Empty title="No pitch sessions coming up">{staff ? 'Create one for the round\'s pitch window.' : 'You will see a session here when you are invited.'}</Empty></div>}</div>
        {past.length > 0 && <div className="card flush pop"><div className="card-h"><h3>Past sessions</h3></div>{table(past)}</div>}
      </div>
      {adding && <NewSessionModal onClose={() => setAdding(false)} onDone={id => { setAdding(false); nav(`/fund/pitches/${id}`) }} />}
    </Page>
  )
}

function AddToSessionSelect({ appId }: { appId: string }) {
  const f = useFund()
  const open = f.pitchSessions.filter(s => s.status !== 'held' && s.date >= todayISO()).sort((a, b) => a.date.localeCompare(b.date))
  if (!open.length) return <span className="small muted">Create a session first</span>
  return (
    <select aria-label="Add to a pitch session" value="" onChange={e => e.target.value && addToSession(e.target.value, appId)} style={{ width: 'auto' }}>
      <option value="">Add to a session…</option>
      {open.map(s => <option key={s.id} value={s.id}>{s.title} ({fmtDate(s.date)})</option>)}
    </select>
  )
}

function NewSessionModal({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const f = useFund()
  const round = f.rounds.find(r => r.status === 'open' || r.status === 'assessing')
  const [o, setO] = useState({ roundId: round?.id ?? '', title: round ? `Pitch session, ${round.name}` : 'Pitch session', date: round?.pitchWindowStart ?? '', startTime: '10:00', slotMinutes: 30,
    format: 'online' as PitchSession['format'], location: 'Video call', recordingAvailable: true })
  const set = (p: Partial<typeof o>) => setO({ ...o, ...p })
  return (
    <Modal title="New pitch session" onClose={onClose}
      footer={<><button className="btn ghost small" onClick={onClose}>Cancel</button><button className="btn small" onClick={() => { const id = createPitchSession(o); if (id) onDone(id) }}>Create session</button></>}>
      <div className="stack">
        <Field label="Name"><input type="text" value={o.title} onChange={e => set({ title: e.target.value })} /></Field>
        <Field label="Round"><select value={o.roundId} onChange={e => set({ roundId: e.target.value })}><option value="">No round</option>{f.rounds.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
        {round && <div className="small muted">{round.name} pitch window: {fmtDate(round.pitchWindowStart)} to {fmtDate(round.pitchWindowEnd)}.</div>}
        <div className="grid2">
          <Field label="Date"><input type="date" value={o.date} onChange={e => set({ date: e.target.value })} /></Field>
          <Field label="Start time"><input type="time" value={o.startTime} onChange={e => set({ startTime: e.target.value })} /></Field>
          <Field label="Minutes for each pitch" hint="Including questions. Pitches run back to back."><input type="number" min={10} step={5} value={o.slotMinutes} onChange={e => set({ slotMinutes: Number(e.target.value) })} /></Field>
          <Field label="Format"><select value={o.format} onChange={e => set({ format: e.target.value as PitchSession['format'], location: e.target.value === 'online' ? 'Video call' : '' })}><option value="online">Online</option><option value="in_person">In person</option></select></Field>
        </div>
        <Field label={o.format === 'online' ? 'Video platform' : 'Address'}><input type="text" value={o.location} onChange={e => set({ location: e.target.value })} /></Field>
        <Check checked={o.recordingAvailable} onChange={v => set({ recordingAvailable: v })}>Pitches are recorded, so a panel member who misses one can watch it</Check>
      </div>
    </Modal>
  )
}

export function PitchSessionPage() {
  const { id } = useParams()
  const f = useFund()
  const me = useMeId()
  const board = useStore(s => s.people)
  const can = useFundCan()
  const nav = useNavigate()
  const staff = can('fundStaff')
  const s = f.pitchSessions.find(x => x.id === id)
  const [att, setAtt] = useState<PitchSlot | null>(null)
  if (!s || !visibleTo(s, me, staff, f)) return <NotAvailable />
  const panel = sessionPanel(s, f)
  const toInvite = s.slots.some(x => x.applicantReply === 'not_sent') || panel.some(p => !s.replies[p])
  const happened = s.date <= todayISO()
  const step = s.status === 'planning' ? 1 : toInvite ? 2 : !happened ? 3 : s.status !== 'held' ? 4 : 5
  const next = staff ? [
    'Add the applications that will pitch. Change the order with the arrows; times run back to back.',
    'Send the invitations. Each applicant gets letter L6 with their time and the pitch prompts. Each panel member gets a calendar invitation.',
    'Track replies. Record each applicant\'s reply when it comes back by email. If someone asks for another time, move them to another session.',
    'Record who attended each pitch. Then write the pitch note on each application and open assessment.',
    'This session has been held. Each application now carries the pitch note and moves to assessment.',
  ][step - 1] : s.replies[me] === 'invited' ? 'Please accept or decline this invitation.' : happened ? 'This session has been held. Assess each application from My assessments.' : 'You have replied. Declare on each application before the session so you can see it.'
  const myReply = s.replies[me]
  return (
    <Page title={s.title} sub={`${fmtLongDate(s.date)}, from ${fmtTime(s.startTime)}. ${sessionWhere(s)}${s.recordingAvailable ? ' Pitches are recorded.' : ''}`}
      actions={<>
        {staff && toInvite && s.slots.length > 0 && <button className="btn" onClick={() => sendPitchInvites(s.id)}>{s.status === 'planning' ? 'Send invitations' : 'Send new invitations'}</button>}
        {!staff && myReply === 'invited' && <><button className="btn ghost" onClick={() => replyToSession(s.id, 'declined')}>Decline</button><button className="btn" onClick={() => replyToSession(s.id, 'accepted')}>Accept</button></>}
      </>}>
      <div className="stack">
        <div className="card pop spread">
          <div><div className="tiny muted" style={{ textTransform: 'uppercase', letterSpacing: '.05em' }}>What happens next</div><div>{next}</div></div>
          <Tag tone={statusOf(s)[0]}>{statusOf(s)[1]}</Tag>
        </div>
        {staff && <div className="steps" aria-label="Steps">{['1. Add pitches', '2. Send invitations', '3. Track replies', '4. Record attendance'].map((t, i) => <div key={t} className={'st' + (i + 1 < step ? ' done' : i + 1 === step ? ' now' : '')}>{t}</div>)}</div>}

        <div className="card flush pop">
          <div className="card-h"><h3>Pitches</h3><span className="small muted">{s.slotMinutes} minutes each</span></div>
          {s.slots.length ? (
            <table className="tbl">
              <thead><tr><th>Time</th><th>Application</th><th>Panel</th>{staff && <th>Applicant</th>}<th>Attendance</th>{staff && <th />}</tr></thead>
              <tbody>{s.slots.map((sl, i) => {
                const app = findApp(sl.applicationId, f)!
                const out = ['step_out', 'excluded'].includes(declStatus(me, app, f)) || (!staff && !canSeeCard(me, app, f, board))
                const members = panelOf(app.id, f).filter(p => panel.includes(p))
                const a = sl.attendance
                return (
                  <tr key={sl.id}>
                    <td className="nowrap bold">{timeOf(sl.startsAt)}</td>
                    <td>{out ? <span className="muted small">A pitch you step out of</span> : <>
                      <div className="bold applicant-text">{staff ? <a href="#" onClick={e => { e.preventDefault(); nav(`/fund/applications/${app.id}/conversation`) }}>{app.card.projectTitle}</a> : app.card.projectTitle}</div>
                      <div className="small muted">{app.card.organisationName} · {STAGE_NAME[app.stage]}</div></>}
                    </td>
                    <td className="small">{members.map(p => <div key={p}>{nameOf(p)}{['step_out', 'excluded'].includes(declStatus(p, app, f)) ? <span className="muted"> (steps out)</span> : ''}</div>)}</td>
                    {staff && <td>
                      <Tag tone={APPLICANT[sl.applicantReply][0]}>{APPLICANT[sl.applicantReply][1]}</Tag>
                      {sl.applicantNote && <div className="tiny muted">{sl.applicantNote}</div>}
                      {!a && sl.applicantReply !== 'not_sent' && sl.applicantReply !== 'confirmed' && <div className="row" style={{ gap: 4, marginTop: 4 }}>
                        <button className="btn ghost small" onClick={() => recordApplicantReply(s.id, sl.id, 'confirmed')}>Confirmed</button>
                        <button className="btn ghost small" onClick={() => { const n = window.prompt('What did the applicant ask for?') ?? ''; recordApplicantReply(s.id, sl.id, 'change_requested', n) }}>Wants another time</button>
                      </div>}
                    </td>}
                    <td className="small">{a ? (a.applicantAttended ? <>
                      <div>Present: {a.panelPresent.map(nameOf).join(', ') || 'none'}</div>
                      {members.filter(p => !a.panelPresent.includes(p) && !['step_out', 'excluded'].includes(declStatus(p, app, f))).length > 0 && <div className="muted">Missed: {members.filter(p => !a.panelPresent.includes(p) && !['step_out', 'excluded'].includes(declStatus(p, app, f))).map(nameOf).join(', ')}</div>}
                      {a.belowMinimumReason && <div className="muted">Below the minimum: {a.belowMinimumReason}</div>}
                    </> : <Tag tone="hot">Applicant did not attend</Tag>)
                      : staff && happened ? <button className="btn ghost small" onClick={() => setAtt(sl)}>Record attendance</button> : <span className="muted">{happened ? 'Not recorded yet' : 'After the session'}</span>}
                    </td>
                    {staff && <td className="nowrap">
                      {s.status === 'planning' && <><button className="iconbtn" aria-label="Move earlier" disabled={i === 0} onClick={() => moveSlot(s.id, sl.id, -1)}><ArrowUp size={15} /></button>
                        <button className="iconbtn" aria-label="Move later" disabled={i === s.slots.length - 1} onClick={() => moveSlot(s.id, sl.id, 1)}><ArrowDown size={15} /></button></>}
                      {!a && <button className="iconbtn" aria-label="Remove from session" onClick={() => removeFromSession(s.id, sl.id)}><X size={15} /></button>}
                    </td>}
                  </tr>
                )
              })}</tbody>
            </table>
          ) : <div className="lrow"><Empty title="No pitches yet">{staff ? 'Add an invited Development or Presentation application below.' : ''}</Empty></div>}
          {staff && s.status !== 'held' && <AddRow s={s} />}
        </div>

        <div className="card flush pop">
          <div className="card-h"><h3>Council panel</h3><span className="small muted">Everyone on the panel of a pitch in this session</span></div>
          {panel.length ? panel.map(p => (
            <div key={p} className="lrow">
              <div className="grow">{nameOf(p)}{p === me ? ' (you)' : ''}</div>
              {s.replies[p] ? <Tag tone={REPLY[s.replies[p]][0]}>{REPLY[s.replies[p]][1]}</Tag> : <Tag tone="soft">Not invited yet</Tag>}
            </div>
          )) : <div className="lrow small muted">The panel appears when pitches are added.</div>}
          <div className="lrow small muted" style={{ display: 'block' }}>A pitch counts once the stage settings' minimum number of panel members is present (2 for Development and Presentation). A member who misses a pitch can still assess it after watching the recording or reading the pitch note.</div>
        </div>
      </div>
      {att && <AttendanceModal s={s} sl={att} onClose={() => setAtt(null)} />}
    </Page>
  )
}

function AddRow({ s }: { s: PitchSession }) {
  const f = useFund()
  const waiting = needsPitchSlot(f)
  const [pick, setPick] = useState('')
  return (
    <div className="lrow">
      <select aria-label="Application to add" value={pick} onChange={e => setPick(e.target.value)} style={{ maxWidth: 420 }}>
        <option value="">{waiting.length ? 'Choose an invited application…' : 'No invited applications are waiting for a pitch time'}</option>
        {waiting.map(a => <option key={a.id} value={a.id}>{a.card.projectTitle} ({a.card.organisationName})</option>)}
      </select>
      <button className="btn ghost small" disabled={!pick} onClick={() => { if (addToSession(s.id, pick)) setPick('') }}>Add pitch</button>
    </div>
  )
}

function AttendanceModal({ s, sl, onClose }: { s: PitchSession; sl: PitchSlot; onClose: () => void }) {
  const f = useFund()
  const app = findApp(sl.applicationId, f)!
  const members = panelOf(app.id, f).filter(p => !['step_out', 'excluded'].includes(declStatus(p, app, f)) && sessionPanel(s, f).includes(p))
  const min = minPanelFor(app, f)
  const [o, setO] = useState({ panelPresent: members.filter(p => s.replies[p] !== 'declined'), applicantAttended: true, adjustments: '', belowMinimumReason: '' })
  const below = o.applicantAttended && o.panelPresent.length < min
  return (
    <Modal title={`Who attended: ${app.card.projectTitle}`} onClose={onClose}
      footer={<><button className="btn ghost small" onClick={onClose}>Cancel</button><button className="btn small" onClick={() => recordAttendance(s.id, sl.id, o) && onClose()}>Record attendance</button></>}>
      <div className="stack">
        <Check checked={o.applicantAttended} onChange={v => setO({ ...o, applicantAttended: v })}>The applicant attended and pitched</Check>
        <Field label="Panel members present" hint={`At least ${min} must be present for the pitch to count. Anyone who missed it can still assess after watching the recording or reading the note.`}>
          {members.map(p => <Check key={p} checked={o.panelPresent.includes(p)} onChange={v => setO({ ...o, panelPresent: v ? [...o.panelPresent, p] : o.panelPresent.filter(x => x !== p) })}>{nameOf(p)}</Check>)}
        </Field>
        {below && <Field label="Reason to go ahead below the minimum" hint="Or cancel and move the pitch to another session."><input type="text" value={o.belowMinimumReason} onChange={e => setO({ ...o, belowMinimumReason: e.target.value })} /></Field>}
        <Field label="Access support or adjustments made (optional)"><input type="text" value={o.adjustments} onChange={e => setO({ ...o, adjustments: e.target.value })} /></Field>
      </div>
    </Modal>
  )
}
