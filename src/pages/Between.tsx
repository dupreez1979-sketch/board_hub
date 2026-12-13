import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, FileText, Plus, Trash2 } from 'lucide-react'
import { can, castResolutionBallot, evaluateResolution, log, mutate, newDoc, personName, sendEmail, toast, useMe, useStore } from '../store'
import { OUTCOME_LABEL, OUTCOME_TONE, ago, fmtDate, fmtDateTime, nowISO, todayISO, uid } from '../lib'
import { Avatar, Empty, Field, Menu, Modal, Page, PeoplePicker, PersonSelect, Prose, RichText, Tag, confirmDialog } from '../ui'
import { BallotModal, Tally } from './AgendaEditor'
import type { Outcome, Resolution } from '../types'
import FundResolution from '../fund/board/FundResolution' // Fund module addition

const ST_LABEL: Record<Resolution['status'], string> = { draft: 'Draft', discussion: 'Discussion', voting: 'Voting in progress', pending: 'Outcome pending', closed: 'Closed' }
const ST_TONE: Record<Resolution['status'], string> = { draft: 'outline', discussion: 'yellow', voting: 'blue', pending: 'violet', closed: 'soft' }
const until = (iso: string) => {
  const ms = new Date(iso).getTime() - Date.now()
  if (ms <= 0) return 'now'
  const d = Math.floor(ms / 86400000), h = Math.floor((ms % 86400000) / 3600000), m = Math.floor((ms % 3600000) / 60000)
  return `${d ? `${d}d ` : ''}${h}h ${m}m`
}
const local = (iso: string) => (iso ? iso.slice(0, 16) : '')

function ResolutionForm({ kind, init, onClose }: { kind: Resolution['kind']; init?: Resolution; onClose: () => void }) {
  const s = useStore()
  const nav = useNavigate()
  const week = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16)
  const [f, setF] = useState<Resolution>(init ?? {
    id: uid(), kind, title: '', organiser: s.userId, motion: '', opens: new Date().toISOString().slice(0, 16), closes: kind === 'report' ? '' : week, reminderHours: 24,
    voters: s.people.filter(p => p.boardMember && !p.removed).map(p => p.id), docs: [], status: 'draft', outcome: '', ballots: [], comments: [],
  })
  const set = (p: Partial<Resolution>) => setF({ ...f, ...p })
  const report = f.kind === 'report'
  const save = (start: boolean) => {
    const r: Resolution = { ...f, status: !start ? 'draft' : report ? 'closed' : new Date(f.opens).getTime() > Date.now() ? 'discussion' : 'voting' }
    mutate(st => { const i = st.resolutions.findIndex(x => x.id === r.id); if (i >= 0) st.resolutions[i] = r; else st.resolutions.unshift(r) })
    if (start) { sendEmail(report ? 'Between meeting report' : 'Circular resolution notice', r.voters, `${r.title}: sign in to read the ${report ? 'report' : 'motion and papers'}.`, { resolutionId: r.id }); log('Between meetings', `${report ? 'Sent report' : 'Started circular resolution'}: ${r.title}`) }
    onClose(); if (start) nav(`/between/${r.id}`)
  }
  const noAccess = f.voters.filter(v => s.people.find(p => p.id === v)?.invited !== 'active')
  return (
    <Modal wide title={report ? 'Between meeting report' : 'Circular resolution'} onClose={onClose} footer={<>
      {init && <button className="btn ghost small" style={{ marginRight: 'auto' }} onClick={() => { mutate(st => { st.resolutions = st.resolutions.filter(x => x.id !== f.id) }); onClose(); nav('/between') }}>Delete</button>}
      <button className="btn ghost small" onClick={() => save(false)} disabled={!f.title}>Save as draft</button>
      <button className="btn small" disabled={!f.title || !f.motion || !f.voters.length} onClick={() => save(true)}>{report ? 'Send report' : 'Start resolution'}</button></>}>
      <Field label="Title" hint={`${f.title.length} of 100 characters`}><input type="text" maxLength={100} autoFocus value={f.title} onChange={e => set({ title: e.target.value })} /></Field>
      <div className="grid3">
        <Field label="Organiser"><PersonSelect value={f.organiser} onChange={v => set({ organiser: v })} options={s.people.filter(p => can(p, 'manage'))} /></Field>
        {!report && <><Field label="Voting opens"><input type="datetime-local" value={local(f.opens)} onChange={e => set({ opens: e.target.value })} /></Field>
          <Field label="Voting closes"><input type="datetime-local" value={local(f.closes)} onChange={e => set({ closes: e.target.value })} /></Field></>}
      </div>
      {!report && <Field label="Reminder before voting closes"><select style={{ width: 220 }} value={f.reminderHours} onChange={e => set({ reminderHours: +e.target.value })}>
        {[0, 2, 12, 24, 48].map(h => <option key={h} value={h}>{h ? `${h} hours before` : 'No reminder'}</option>)}</select></Field>}
      <Field label={report ? 'Recipients' : `Voters (${f.voters.length})`}><PeoplePicker value={f.voters} onChange={v => set({ voters: v })} options={report ? undefined : s.people.filter(p => p.boardMember && !p.removed)} /></Field>
      {!report && noAccess.length > 0 && <div className="alert small">{noAccess.map(personName).join(', ')} {noAccess.length === 1 ? 'has' : 'have'} not signed in yet and will need help to vote.</div>}
      <Field label={report ? 'Report' : 'Motion'} hint={report ? undefined : 'The motion cannot be changed once voting starts.'}><RichText value={f.motion} onChange={v => set({ motion: v })} placeholder={report ? 'Write the update for the board.' : 'That the Board...'} /></Field>
      <div className="stack tight"><div className="label">Documents</div>
        {f.docs.map(d => <div key={d.id} className="docrow"><FileText size={15} /><span className="grow small bold">{d.name}</span><button className="iconbtn" aria-label="Remove" onClick={() => set({ docs: f.docs.filter(x => x.id !== d.id) })}><Trash2 size={14} /></button></div>)}
        <label className="drop">Click to add a document<input type="file" hidden multiple onChange={e => { set({ docs: [...f.docs, ...[...(e.target.files ?? [])].map(x => newDoc(x.name))] }); e.target.value = '' }} /></label>
        <select value="" onChange={e => { const g = s.files.find(x => x.id === e.target.value); if (g) set({ docs: [...f.docs, newDoc(g.name, 'governance', g.pages)] }) }}><option value="">Or pick a governance document</option>{s.files.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
      </div>
    </Modal>
  )
}

export function Between() {
  const me = useMe()
  const s = useStore()
  const nav = useNavigate()
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [form, setForm] = useState<null | Resolution['kind']>(null)
  const rows = s.resolutions.filter(r => (r.status !== 'draft' || can(me, 'manage')) && (!type || r.kind === type) && (!status || r.status === status) && r.title.toLowerCase().includes(q.toLowerCase()))
  return (
    <Page title="Between" accent="meetings" sub="Circular resolutions let the board decide without waiting for a meeting. Reports keep the board informed in between."
      actions={can(me, 'manage') && <Menu trigger={<button className="btn"><Plus size={16} />Add</button>} items={[{ label: 'Circular resolution', onClick: () => setForm('resolution') }, { label: 'Between meeting report', onClick: () => setForm('report') }]} />}>
      <div className="card row wrap" style={{ marginBottom: 16 }}>
        <input type="search" style={{ flex: 2, minWidth: 200 }} placeholder="Search" value={q} onChange={e => setQ(e.target.value)} />
        <select style={{ flex: 1 }} value={type} onChange={e => setType(e.target.value)}><option value="">All types</option><option value="resolution">Circular resolutions</option><option value="report">Reports</option><option value="fund_decision">Fund decision resolutions</option></select>
        <select style={{ flex: 1 }} value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option>{Object.entries(ST_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      <div className="card flush pop">
        {rows.map(r => (
          <div key={r.id} className="lrow click" onClick={() => nav(`/between/${r.id}`)}>
            <div className="grow"><div className="title">{r.title}</div>
              <div className="small muted">{r.kind === 'report' ? `Report from ${personName(r.organiser)}, ${fmtDate(r.opens)}` : r.status === 'discussion' ? `Voting opens in ${until(r.opens)}` : r.status === 'voting' ? `Voting closes in ${until(r.closes)}` : r.status === 'draft' ? 'Not started' : `Voting closed ${fmtDate(r.decisionDate ?? r.closes)}`} · {r.kind === 'fund_decision' ? `Fund decision resolution, ${r.fundItems?.length ?? 0} requests` /* Fund module addition */ : `${r.docs.length} ${r.docs.length === 1 ? 'document' : 'documents'}`}</div></div>
            {r.kind === 'report' ? <Tag tone="soft">Report</Tag> : <><Tag tone={ST_TONE[r.status]}>{ST_LABEL[r.status]}</Tag>{r.status === 'closed' && !(r.kind === 'fund_decision' && !r.outcome) && <Tag tone={OUTCOME_TONE[r.outcome]}>{OUTCOME_LABEL[r.outcome]}</Tag>}</>}
          </div>))}
        {rows.length === 0 && <Empty title="Nothing here yet">Circular resolutions and reports will be listed here.</Empty>}
      </div>
      {form && <ResolutionForm kind={form} onClose={() => setForm(null)} />}
    </Page>
  )
}

export function BetweenDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const me = useMe()
  const s = useStore()
  const r = s.resolutions.find(x => x.id === id)
  const [dlg, setDlg] = useState<'' | 'cast' | 'assist' | 'edit' | 'details'>('')
  const [comment, setComment] = useState('')
  if (!r) return <Empty title="Not found" action={<button className="btn small" onClick={() => nav('/between')}>Back</button>} />
  // Fund module addition: a Fund decision resolution has its own item-by-item screen (src/fund/board).
  if (r.kind === 'fund_decision') return <FundResolution />
  const host = can(me, 'manage')
  const up = (fn: (x: Resolution) => void) => mutate(st => fn(st.resolutions.find(x => x.id === r.id)!))
  const mine = r.ballots.find(b => b.person === me.id)
  const pending = r.voters.filter(v => !r.ballots.some(b => b.person === v))
  const by = (c: string) => r.ballots.filter(b => b.choice === c).map(b => personName(b.person)).join(', ') || 'None'
  const report = r.kind === 'report'
  const setOutcome = (o: Outcome) => { up(x => { x.outcome = o; x.status = 'closed'; x.auto = false; x.decisionDate = todayISO() }); log('Between meetings', `Set outcome of ${r.title} to ${OUTCOME_LABEL[o]}`) }
  return (
    <>
      <button className="link small row" style={{ gap: 4, marginBottom: 12, textDecoration: 'none' }} onClick={() => nav('/between')}><ArrowLeft size={14} />Between meetings</button>
      <div className="page-head">
        <div><div className="row" style={{ marginBottom: 10 }}>{report ? <Tag tone="soft">Report</Tag> : <Tag tone={ST_TONE[r.status]}>{ST_LABEL[r.status]}</Tag>}{r.status === 'closed' && !report && <Tag tone={OUTCOME_TONE[r.outcome]}>{OUTCOME_LABEL[r.outcome]}</Tag>}</div>
          <h1>{r.title}</h1><div className="sub">Organised by {personName(r.organiser)}{!report && r.closes && ` · voting ${fmtDateTime(r.opens)} to ${fmtDateTime(r.closes)}`}</div></div>
        {host && !report && <div className="row wrap">
          {r.status === 'draft' && <button className="btn" onClick={() => setDlg('edit')}>Edit and start</button>}
          {r.status === 'discussion' && <button className="btn" onClick={() => { up(x => { x.status = 'voting'; x.opens = nowISO() }); sendEmail('Voting open notice', r.voters, `Voting is now open on ${r.title}.`, { resolutionId: r.id }) }}>Open voting now</button>}
          {r.status === 'voting' && <button className="btn ink" onClick={async () => { if (await confirmDialog('Close voting now?', `${pending.length} ${pending.length === 1 ? 'voter has' : 'voters have'} not voted yet.`, 'Close voting')) up(x => evaluateResolution(x, s.settings)) }}>Close voting</button>}
          {r.status === 'closed' && pending.length > 0 && <button className="btn ghost" onClick={() => up(x => { x.status = 'voting'; x.outcome = '' })}>Reopen for non-voters</button>}
        </div>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 20, alignItems: 'start' }}>
        <div className="stack">
          <div className="card stack"><h3>{report ? 'Report' : 'Motion'}</h3><Prose html={r.motion} />
            {r.docs.length > 0 && <div className="stack tight">{r.docs.map(d => <div key={d.id} className="docrow"><FileText size={15} /><span className="grow small bold">{d.name}</span><span className="tiny muted">{d.size}</span><button className="link small" onClick={() => toast('Document opened')}>Open</button></div>)}</div>}</div>
          {!report && r.status === 'closed' && (
            <div className="mcard decision"><div className="grow stack tight"><div className="bold">Decision: {r.title}</div>
              <div className="small">Supported: {by('support')}</div><div className="small">Opposed: {by('oppose')}</div><div className="small">Abstained: {by('abstain')}</div>
              <div className="row small"><Tag tone={OUTCOME_TONE[r.outcome]}>{OUTCOME_LABEL[r.outcome]}</Tag><span className="muted">{fmtDate(r.decisionDate)}</span>{r.auto && <span className="muted">This outcome was calculated automatically.</span>}</div>
              {r.outcome === 'approved' && <div className="tiny muted">Recorded in the decisions register and carried into the minutes of the next meeting.</div>}</div></div>)}
          {!report && <div className="card stack"><h3>Discussion</h3>
            <div className="thread">{r.comments.map(c => <div key={c.id} className="c"><Avatar id={c.by} size="sm" /><div><b>{personName(c.by)}</b> <span className="tiny muted">{ago(c.at)}</span><div>{c.text}</div></div></div>)}
              {r.comments.length === 0 && <p className="muted small">No comments yet.</p>}</div>
            {r.status !== 'closed' && <div className="row top"><textarea style={{ minHeight: 44 }} placeholder="Add a comment for the other voters" value={comment} onChange={e => setComment(e.target.value)} />
              <button className="btn small" disabled={!comment.trim()} onClick={() => { up(x => { x.comments.push({ id: uid(), by: me.id, at: nowISO(), text: comment }) }); setComment('') }}>Post</button></div>}
            <p className="tiny muted">Voters are notified of new comments and can also reply from the notification email.</p></div>}
        </div>
        {!report && <div className="card stack">
          <h3>Voting</h3>
          {r.status === 'discussion' && <div className="alert info">Voting opens in <b>{until(r.opens)}</b>. Voters can read the papers and discuss now.</div>}
          {r.status === 'voting' && <div className="alert warn"><span className="grow">Voting closes in <b>{until(r.closes)}</b></span>
            {host && <input type="datetime-local" aria-label="Change closing time" value={local(r.closes)} onChange={e => up(x => { x.closes = e.target.value })} style={{ width: 210, padding: '4px 8px' }} />}</div>}
          {r.status === 'pending' && <div className="alert warn"><div className="grow"><b>Outcome pending.</b> Voting has closed and an administrator sets the outcome.
            {host && <div className="row" style={{ marginTop: 8 }}><button className="btn teal small" onClick={() => setOutcome('approved')}>Approved</button><button className="btn ghost small" onClick={() => setOutcome('not_approved')}>Not approved</button></div>}</div></div>}
          {r.status !== 'draft' && <Tally ballots={r.ballots} voters={r.voters} />}
          {r.voters.includes(me.id) && r.status !== 'draft' && <div><b>My vote:</b> {mine ? `You ${mine.choice === 'support' ? 'supported' : mine.choice === 'oppose' ? 'opposed' : 'abstained'}.` : 'You have not voted yet.'}</div>}
          {r.status === 'voting' && <div className="row wrap">
            {r.voters.includes(me.id) && !mine && <button className="btn" onClick={() => setDlg('cast')}>Cast your vote</button>}
            {host && <button className="btn ghost small" disabled={!pending.length} onClick={() => setDlg('assist')}>Help voters ({pending.length} pending)</button>}</div>}
          <button className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => setDlg('details')}>See details</button>
          <p className="tiny muted">Valid when at least {s.settings.resParticipationPct}% of voters take part. {s.settings.resAuto ? `Passes when more than ${s.settings.resPassPct}% of participating members support it.` : 'The outcome is set by an administrator.'}</p>
        </div>}
        {report && <div className="card stack"><h3>Sent to</h3>{r.voters.map(v => <div key={v} className="row"><Avatar id={v} size="sm" />{personName(v)}</div>)}<p className="tiny muted">Reports are for information. They do not flow into the minutes.</p></div>}
      </div>
      {dlg === 'cast' && <BallotModal title="Cast your vote" onCast={(p, c, t) => castResolutionBallot(r.id, p, c, t)} onClose={() => setDlg('')} />}
      {dlg === 'assist' && <BallotModal title="Help a voter" assisted voters={pending} onCast={(p, c, t) => castResolutionBallot(r.id, p, c, t, me.id)} onClose={() => setDlg('')} />}
      {dlg === 'edit' && <ResolutionForm kind="resolution" init={r} onClose={() => setDlg('')} />}
      {dlg === 'details' && <Modal title="Voting details" onClose={() => setDlg('')}>
        <table className="tbl"><thead><tr><th>Voter</th><th>Vote</th><th>Comment</th></tr></thead><tbody>
          {r.voters.map(v => { const b = r.ballots.find(x => x.person === v); return <tr key={v}><td>{personName(v)}</td><td>{b ? <Tag tone={b.choice === 'support' ? 'teal' : b.choice === 'oppose' ? 'hot' : 'yellow'}>{b.choice}</Tag> : <span className="muted">Pending</span>}</td>
            <td className="small">{b?.comment}{b?.enteredBy && <div className="tiny muted">Entered by {personName(b.enteredBy)}</div>}</td></tr> })}</tbody></table></Modal>}
    </>
  )
}
