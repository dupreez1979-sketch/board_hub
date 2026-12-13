// /fund/meetings: Council meeting records (build step 3). Date, attendees,
// declarations confirmed, applications discussed and the signed minutes. Members
// confirm their standing interests at the start of each meeting. A person
// excluded from an application discussed sees a line saying one item is not shown.
import { useState } from 'react'
import { Download } from 'lucide-react'
import { fmtDate, fmtLongDate, todayISO } from '../../lib'
import { toast } from '../../store'
import { Check, Empty, Field, Modal, Page, Tag } from '../../ui'
import type { CouncilMeeting } from '../types'
import {
  confirmInterests, declStatus, findApp, fundCan, fundRolesOf, isCouncil, nameOf, recordCouncilMeeting, signCouncilMinutes, useFund, useFundCan, useMeId,
  type FundState,
} from '../store'

const confirmedFor = (m: CouncilMeeting, f: FundState) => f.interestConfirmations.filter(c => c.context === 'meeting' && c.contextId === m.id)

export default function MeetingsPage() {
  const f = useFund()
  const me = useMeId()
  const can = useFundCan()
  const editor = can('fundStaff') || can('councilChair')
  const [adding, setAdding] = useState(false)
  const meetings = [...f.councilMeetings].sort((a, b) => b.meetingDate.localeCompare(a.meetingDate))
  const next = [...f.councilMeetings].filter(m => m.meetingDate >= todayISO()).sort((a, b) => a.meetingDate.localeCompare(b.meetingDate))[0]
  const council = isCouncil(me, f)
  const iAmExpected = !!next && council && next.attendees.includes(me)
  const iConfirmed = !!next && confirmedFor(next, f).some(c => c.personId === me)
  const [confirming, setConfirming] = useState(false)

  return (
    <Page title="Council meetings" sub="Records of Children's Theatre Advisory Council meetings. The Council recommends; the Board decides."
      actions={<>
        {editor && <button className={iAmExpected && !iConfirmed ? 'btn ghost' : 'btn'} onClick={() => setAdding(true)}>Record a meeting</button>}
        {iAmExpected && !iConfirmed && <button className="btn" onClick={() => setConfirming(true)}>Confirm my interests</button>}
      </>}>
      <div className="stack">
        {next && (
          <div className="card pop spread">
            <div><div className="bold">Next meeting: {fmtLongDate(next.meetingDate)}</div><div className="small muted">{f.rounds.find(r => r.id === next.roundId)?.name ?? 'Ordinary meeting'}. {confirmedFor(next, f).length} of {next.attendees.length} members have confirmed their interests.</div></div>
            {council && next.attendees.includes(me) && (iConfirmed ? <Tag tone="teal">You have confirmed your interests</Tag> : <Tag tone="yellow">Confirm your interests before the meeting</Tag>)}
          </div>
        )}
        {meetings.length ? meetings.map(m => <MeetingCard key={m.id} m={m} />) : <div className="card pop"><Empty title="No meetings recorded" /></div>}
      </div>
      {adding && <RecordMeetingModal onClose={() => setAdding(false)} />}
      {confirming && next && <ConfirmMeetingModal m={next} onClose={() => setConfirming(false)} />}
    </Page>
  )
}

function MeetingCard({ m }: { m: CouncilMeeting }) {
  const f = useFund()
  const me = useMeId()
  const can = useFundCan()
  const past = m.meetingDate < todayISO()
  const round = f.rounds.find(r => r.id === m.roundId)
  const confirmed = confirmedFor(m, f)
  // Applications discussed: shown by card title only, and not at all to a person excluded from them.
  const apps = m.applicationsDiscussed.map(id => findApp(id, f)).filter(Boolean) as NonNullable<ReturnType<typeof findApp>>[]
  const hiddenFromMe = apps.filter(a => ['step_out', 'excluded', 'unsure'].includes(declStatus(me, a, f)))
  const visible = apps.filter(a => !hiddenFromMe.includes(a))
  return (
    <div className="card flush pop">
      <div className="card-h">
        <h3>{fmtLongDate(m.meetingDate)}{round ? ` · ${round.name}` : ''}</h3>
        {!past ? <Tag tone="blue">Upcoming</Tag> : m.signedByChairAt ? <Tag tone="teal">Minutes signed {fmtDate(m.signedByChairAt)}</Tag> : <Tag tone="yellow">Minutes not signed yet</Tag>}
      </div>
      <div className="kv">
        {m.notes && <><div className="k">Summary</div><div>{m.notes}</div></>}
        <div className="k">{past ? 'Attended' : 'Expected'}</div><div>{m.attendees.map(p => `${nameOf(p)}${fundRolesOf(p, f).includes('board_liaison') ? ' (Board liaison, non-assessing)' : fundRolesOf(p, f).includes('council_chair') ? ' (chair)' : ''}`).join(', ') || 'None recorded'}</div>
        <div className="k">Apologies</div><div>{m.apologies.map(nameOf).join(', ') || 'None'}</div>
        <div className="k">Interests confirmed</div>
        <div>{m.attendees.map(p => {
          const c = confirmed.find(x => x.personId === p)
          return <div key={p} className="small">{nameOf(p)}: {c ? `confirmed${c.changesMade ? ' with changes' : ', no changes'}` : past ? 'not recorded' : 'not yet'}</div>
        })}</div>
        <div className="k">Applications discussed</div>
        <div>
          {visible.length === 0 && hiddenFromMe.length === 0 && <span className="muted">None listed</span>}
          {visible.map(a => <div key={a.id} className="small applicant-text">{a.card.projectTitle} ({a.card.organisationName})</div>)}
          {hiddenFromMe.length > 0 && <div className="small muted">{hiddenFromMe.length === 1 ? 'One application is' : `${hiddenFromMe.length} applications are`} not shown to you because of a declared interest. {past ? 'You were not present for' : 'You will step out for'} {hiddenFromMe.length === 1 ? 'that item' : 'those items'}.</div>}
        </div>
        <div className="k">Minutes</div>
        <div className="row wrap" style={{ gap: 8 }}>
          {m.minutesFileName ? <button className="btn ghost small" onClick={() => toast('Download simulated. The real file is watermarked with your name, the time and a serial number.')}><Download size={14} />{m.minutesFileName}</button>
            : <span className="small muted">{past ? 'Not uploaded yet' : 'After the meeting'}</span>}
          {past && !m.signedByChairAt && can('councilChair') && <button className="btn ghost small" onClick={() => signCouncilMinutes(m.id)}>Sign minutes</button>}
        </div>
      </div>
    </div>
  )
}

function ConfirmMeetingModal({ m, onClose }: { m: CouncilMeeting; onClose: () => void }) {
  const f = useFund()
  const me = useMeId()
  const mine = f.standingInterests.filter(s => s.personId === me && !s.toDate)
  const [ok, setOk] = useState(false)
  return (
    <Modal title={`Confirm your interests for ${fmtDate(m.meetingDate)}`} onClose={onClose}
      footer={<><button className="btn ghost small" onClick={onClose}>Cancel</button><button className="btn small" disabled={!ok} onClick={() => { confirmInterests('meeting', m.id, false); onClose() }}>Confirm my interests</button></>}>
      <p className="small">Your current entries in the Council interests register:</p>
      {mine.length ? <ul className="small">{mine.map(s => <li key={s.id}>{s.organisationName}: {s.description}</li>)}</ul> : <p className="small muted">You have no standing interests recorded.</p>}
      <Check checked={ok} onChange={setOk}>These are complete and up to date. I will declare on each item at the meeting.</Check>
      <p className="tiny muted">If something has changed, update it on My details first.</p>
    </Modal>
  )
}

function RecordMeetingModal({ onClose }: { onClose: () => void }) {
  const f = useFund()
  const council = [...new Set(f.roles.filter(r => ['council_chair', 'council_member', 'board_liaison'].includes(r.role)).map(r => r.personId))].filter(p => fundRolesOf(p, f).length)
  const discussable = f.applications.filter(a => ['in_assessment', 'recommended', 'with_board', 'invited'].includes(a.state))
  const [o, setO] = useState({ meetingDate: '', roundId: '', attendees: council.filter(p => fundCan(p, 'council', f)), apologies: [] as string[], applicationsDiscussed: [] as string[], notes: '' })
  const toggle = (k: 'attendees' | 'apologies' | 'applicationsDiscussed', id: string) => setO({ ...o, [k]: o[k].includes(id) ? o[k].filter(x => x !== id) : [...o[k], id] })
  return (
    <Modal title="Record a Council meeting" onClose={onClose} wide
      footer={<><button className="btn ghost small" onClick={onClose}>Cancel</button><button className="btn small" onClick={() => recordCouncilMeeting(o) && onClose()}>Record meeting</button></>}>
      <div className="grid2">
        <Field label="Date"><input type="date" value={o.meetingDate} onChange={e => setO({ ...o, meetingDate: e.target.value })} /></Field>
        <Field label="Round (optional)"><select value={o.roundId} onChange={e => setO({ ...o, roundId: e.target.value })}><option value="">Ordinary meeting</option>{f.rounds.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
      </div>
      <div className="grid2">
        <Field label="Attending">{council.map(p => <Check key={p} checked={o.attendees.includes(p)} onChange={() => toggle('attendees', p)}>{nameOf(p)}</Check>)}</Field>
        <Field label="Apologies">{council.map(p => <Check key={p} checked={o.apologies.includes(p)} onChange={() => toggle('apologies', p)}>{nameOf(p)}</Check>)}</Field>
      </div>
      <Field label="Applications to discuss">{discussable.map(a => <Check key={a.id} checked={o.applicationsDiscussed.includes(a.id)} onChange={() => toggle('applicationsDiscussed', a.id)}>{a.card.projectTitle} ({a.card.organisationName})</Check>)}</Field>
      <Field label="Summary" hint="A short note of what the meeting covers. No discussion detail."><textarea rows={2} value={o.notes} onChange={e => setO({ ...o, notes: e.target.value })} /></Field>
    </Modal>
  )
}
