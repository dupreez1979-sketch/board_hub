import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { allActions, can, canSeeMeeting, isOverdue, openMeetingVotes, useMe, useStore } from '../store'
import { STAGE_LABEL, STAGE_TONE, STATUS_LABEL, daysUntil, fmtDate, fmtTime, isPast, stageIdx } from '../lib'
import { DateBlock, Empty, Menu, Page, Tabs, Tag, rowLink } from '../ui'
import type { Meeting } from '../types'
import FundBoardNotice from '../fund/board/FundBoardNotice' // Fund module addition

export function MeetingRow({ m }: { m: Meeting }) {
  const nav = useNavigate()
  const loc = useStore(s => s.locations.find(l => l.id === m.locationId))
  const committee = useStore(s => s.committees.find(c => c.id === m.committeeId))
  const stop = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn() }
  return (
    <div className="lrow click" {...rowLink(() => nav(`/meetings/${m.id}`))}>
      <DateBlock date={m.date} />
      <div className="grow">
        <div className="title">{m.title}</div>
        <div className="small muted">{fmtTime(m.start)} to {fmtTime(m.close)} · {m.remoteOnly ? 'Online' : loc?.name}{committee ? ` · ${committee.name}` : ''}</div>
      </div>
      <Tag tone={STAGE_TONE[m.stage]}>{STAGE_LABEL[m.stage]}</Tag>
      <div className="row" style={{ gap: 8 }}>
        {stageIdx(m.stage) >= 1 && <button className="btn ghost small flat" onClick={stop(() => nav(`/meetings/${m.id}/view/agenda`))}>Agenda</button>}
        {m.pack && <button className="btn ghost small flat" onClick={stop(() => nav(`/meetings/${m.id}/pack`))}>Board pack</button>}
        {stageIdx(m.stage) >= 3 && <button className="btn ghost small flat" onClick={stop(() => nav(`/meetings/${m.id}/view/minutes`))}>Minutes</button>}
        <Menu label={m.title} items={[
          { label: 'Open meeting', onClick: () => nav(`/meetings/${m.id}`) },
          { label: 'Preview agenda', onClick: () => nav(`/meetings/${m.id}/view/agenda`), disabled: stageIdx(m.stage) < 1, hint: 'Available once the agenda is built' },
          { label: 'Open board pack', onClick: () => nav(`/meetings/${m.id}/pack`), disabled: !m.pack, hint: 'Available once the agenda is published' },
          { label: 'Preview minutes', onClick: () => nav(`/meetings/${m.id}/view/minutes`), disabled: stageIdx(m.stage) < 3, hint: 'Available once minute taking starts' },
        ]} />
      </div>
    </div>
  )
}

export default function Dashboard() {
  const me = useMe()
  const s = useStore()
  const nav = useNavigate()
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming')
  const mine = s.meetings.filter(m => canSeeMeeting(me, m) || m.createdBy === me.id)
  const upcoming = mine.filter(m => !isPast(m)).sort((a, b) => a.date.localeCompare(b.date))
  const past = mine.filter(isPast).sort((a, b) => b.date.localeCompare(a.date))
  const actions = allActions(s).filter(a => a.minute.owners?.includes(me.id) && !['done', 'cancelled'].includes(a.minute.status ?? ''))
  const toSign = s.files.filter(f => f.sign?.status === 'pending' && f.sign.signers.includes(me.id) && !f.sign.signed.includes(me.id))
  const votes = s.resolutions.filter(r => r.status === 'voting' && r.voters.includes(me.id) && !r.ballots.some(b => b.person === me.id))
  const meetingVotes = openMeetingVotes(s, me)
  // Open the first side tab that has something in it.
  const [side, setSide] = useState<'actions' | 'sign' | 'votes'>(() => actions.length ? 'actions' : toSign.length ? 'sign' : votes.length || meetingVotes.length ? 'votes' : 'actions')
  // terms ending in the next six weeks, and terms that ended in the last six weeks for people still on the board
  const ending = can(me, 'admin') ? s.people.filter(p => p.tenureEnd && p.boardMember && !p.removed && Math.abs(daysUntil(p.tenureEnd)) <= 42) : []

  return (
    <Page tabTitle="Dashboard" title="Welcome back," accent={`${me.firstName}.`} sub="Your meetings, actions and anything waiting on you.">
      {ending.map(p => (
        <div key={p.id} className="alert warn" style={{ marginBottom: 16 }}>
          <span><b>{p.firstName} {p.lastName}'s term {daysUntil(p.tenureEnd!) < 0 ? 'ended' : 'ends'} on {fmtDate(p.tenureEnd)}.</b> Review their tenure in <button className="link" onClick={() => nav('/people')}>People</button>.</span>
        </div>
      ))}
      <FundBoardNotice />{/* Fund module addition: "Fund recommendations ready" for the company secretary */}
      <div className="dash-grid">
        <div>
          <Tabs value={tab} onChange={setTab} tabs={[{ id: 'upcoming', label: 'Upcoming meetings', count: upcoming.length }, { id: 'past', label: 'Past meetings' }]} />
          <div className="card flush pop">
            {(tab === 'upcoming' ? upcoming : past).map(m => <MeetingRow key={m.id} m={m} />)}
            {(tab === 'upcoming' ? upcoming : past).length === 0 && <Empty title="No meetings here">Meetings you are invited to will appear once the agenda is published.</Empty>}
          </div>
        </div>
        <div>
          <Tabs value={side} onChange={setSide} tabs={[{ id: 'actions', label: 'My actions', count: actions.length }, { id: 'sign', label: 'To sign', count: toSign.length }, { id: 'votes', label: 'To vote', count: votes.length + meetingVotes.length }]} />
          <div className="card flush pop">
            {side === 'actions' && (actions.length ? actions.map(a => (
              <div key={a.minute.id} className="lrow click" {...rowLink(() => nav(`/actions?owner=${me.id}#action-${a.minute.id}`))}>
                <div className="grow"><div className="title">{a.minute.title}</div><div className="small muted">Due {fmtDate(a.minute.dueDate) || 'not set'} · {a.meeting.title}</div></div>
                {isOverdue(a.minute) ? <Tag tone="hot">Overdue</Tag> : <Tag tone="soft">{STATUS_LABEL[a.minute.status ?? 'not_started']}</Tag>}
              </div>
            )) : <Empty title="All clear">You have no open actions.</Empty>)}
            {side === 'sign' && (toSign.length ? toSign.map(f => (
              <div key={f.id} className="lrow">
                <div className="grow"><div className="title">{f.name}</div><div className="small muted">Requested {fmtDate(f.sign!.at)}</div></div>
                <button className="btn small" onClick={() => nav(`/documents/sign/${f.id}`)}>Sign</button>
              </div>
            )) : <Empty title="Nothing to sign">Documents that need your signature will appear here.</Empty>)}
            {side === 'votes' && (votes.length + meetingVotes.length ? <>
              {meetingVotes.map(({ meeting, item }) => (
                <div key={item.id} className="lrow">
                  <div className="grow"><div className="title">{item.title}</div><div className="small muted">Meeting vote · {meeting.title}</div></div>
                  <button className="btn small" onClick={() => nav(`/meetings/${meeting.id}`)}>Vote</button>
                </div>))}
              {votes.map(r => (
                <div key={r.id} className="lrow">
                  <div className="grow"><div className="title">{r.title}</div><div className="small muted">Circular resolution · closes {fmtDate(r.closes)}</div></div>
                  <button className="btn small" onClick={() => nav(`/between/${r.id}`)}>Vote</button>
                </div>))}
            </> : <Empty title="No open votes">Meeting votes and circular resolutions waiting for your vote will appear here.</Empty>)}
          </div>
        </div>
      </div>
    </Page>
  )
}
