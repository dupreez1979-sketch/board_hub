import { useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, FileText, Plus, Trash2 } from 'lucide-react'
import { can, canSeeFile, canSeeResolution, castResolutionBallot, changeResolutionClose, closeResolution, syncResolutions, log, mutate, newDoc, openResolutionVoting, personName, reopenResolution, sendEmail, setResolutionOutcome, toast, useMe, useStore } from '../store'
import { OUTCOME_LABEL, OUTCOME_TONE, ago, fmtDate, fmtDateTime, fullName, nowISO, stripHtml, timeOf, toLocalInput, uid } from '../lib'
import { Avatar, Empty, Field, Menu, Modal, Page, PeoplePicker, PersonSelect, Prose, RichText, Tag, confirmDialog, rowLink, usePageTitle } from '../ui'
import { BallotModal, Tally } from './AgendaEditor'
import type { Choice, Outcome, Resolution } from '../types'
import FundResolution from '../fund/board/FundResolution' // Fund module addition

const ST_LABEL: Record<Resolution['status'], string> = { draft: 'Draft', discussion: 'Discussion', voting: 'Voting in progress', pending: 'Outcome pending', closed: 'Closed' }
const ST_TONE: Record<Resolution['status'], string> = { draft: 'outline', discussion: 'yellow', voting: 'blue', pending: 'violet', closed: 'soft' }
const CHOICE_LABEL: Record<Choice, string> = { support: 'Supported', oppose: 'Opposed', abstain: 'Abstained' }
const until = (iso: string) => {
  const ms = timeOf(iso) - Date.now()
  if (Number.isNaN(ms)) return 'a time not yet set'
  if (ms <= 0) return 'less than a minute'
  const d = Math.floor(ms / 86400000), h = Math.floor((ms % 86400000) / 3600000), m = Math.floor((ms % 3600000) / 60000)
  return `${d ? `${d}d ` : ''}${h}h ${m}m`
}
/** Why a voting window cannot be used, or '' when it is fine. */
const windowProblem = (opens: string, closes: string) => {
  const o = timeOf(opens), c = timeOf(closes)
  if (Number.isNaN(o)) return 'Choose when voting opens.'
  if (Number.isNaN(c)) return 'Choose when voting closes.'
  if (c <= o) return 'Voting must close after it opens.'
  if (c <= Date.now()) return 'Voting must close in the future.'
  return ''
}

/** Pick a new close time: to move it, or to reopen voting. */
function CloseTimeModal({ title, intro, yes, init, opens, onSave, onClose }: { title: string; intro: string; yes: string; init: string; opens: string; onSave: (v: string) => void; onClose: () => void }) {
  const [v, setV] = useState(toLocalInput(init))
  const problem = windowProblem(opens, v)
  return (
    <Modal title={title} onClose={onClose} footer={<><button className="btn ghost small" onClick={onClose}>Cancel</button><button className="btn small" disabled={!!problem} onClick={() => { onSave(v); onClose() }}>{yes}</button></>}>
      <p>{intro}</p>
      <Field label="Voting closes"><input type="datetime-local" value={v} onChange={e => setV(e.target.value)} /></Field>
      {problem && v && <div className="alert warn small" role="alert">{problem}</div>}
    </Modal>
  )
}

function ResolutionForm({ kind, init, onClose }: { kind: Resolution['kind']; init?: Resolution; onClose: () => void }) {
  const s = useStore()
  const me = useMe()
  const nav = useNavigate()
  // defaults are in local time: voting opens now and closes seven days later
  const week = toLocalInput(new Date(Date.now() + 7 * 86400000))
  const [f, setF] = useState<Resolution>(init ?? {
    id: uid(), kind, title: '', organiser: s.userId, motion: '', opens: toLocalInput(new Date()), closes: kind === 'report' ? '' : week, reminderHours: 24,
    voters: s.people.filter(p => p.boardMember && !p.removed).map(p => p.id), docs: [], status: 'draft', outcome: '', ballots: [], comments: [],
  })
  const set = (p: Partial<Resolution>) => setF({ ...f, ...p })
  const report = f.kind === 'report'
  const title = f.title.trim()
  const hasBody = !!stripHtml(f.motion)
  const problem = report ? '' : windowProblem(f.opens, f.closes)
  const save = (start: boolean) => {
    // a report is sent now, so it carries the time it was sent
    const r: Resolution = { ...f, title, opens: report && start ? nowISO() : f.opens, status: !start ? 'draft' : report ? 'closed' : timeOf(f.opens) > Date.now() ? 'discussion' : 'voting' }
    mutate(st => { const i = st.resolutions.findIndex(x => x.id === r.id); if (i >= 0) st.resolutions[i] = r; else st.resolutions.unshift(r) })
    if (start) { sendEmail(report ? 'Between meeting report' : 'Circular resolution notice', r.voters, `${r.title}: sign in to read the ${report ? 'report' : 'motion and papers'}.${!report ? ` Voting ${r.status === 'voting' ? 'is open now' : `opens ${fmtDateTime(r.opens)}`} and closes ${fmtDateTime(r.closes)}.` : ''}`, { resolutionId: r.id }); log('Between meetings', `${report ? 'Sent report' : 'Started circular resolution'}: ${r.title}`) }
    else { log('Between meetings', `Saved draft ${report ? 'report' : 'circular resolution'}: ${r.title}`); toast('Draft saved') }
    onClose(); nav(`/between/${r.id}`)
  }
  const remove = async () => {
    if (!(await confirmDialog('Delete this draft?', `"${init?.title || 'Untitled draft'}" will be deleted. This cannot be undone.`, 'Delete draft'))) return
    mutate(st => { st.resolutions = st.resolutions.filter(x => x.id !== f.id) })
    log('Between meetings', `Deleted draft ${report ? 'report' : 'circular resolution'}: ${init?.title || 'Untitled draft'}`)
    onClose(); nav('/between')
  }
  const noAccess = f.voters.filter(v => s.people.find(p => p.id === v)?.invited !== 'active')
  return (
    <Modal wide title={report ? 'Between meeting report' : 'Circular resolution'} onClose={onClose} footer={<>
      {init && <button className="btn ghost small" style={{ marginRight: 'auto' }} onClick={remove}>Delete</button>}
      <button className="btn ghost small" onClick={() => save(false)} disabled={!title}>Save as draft</button>
      <button className="btn small" disabled={!title || !hasBody || !f.voters.length || !!problem} onClick={() => save(true)}>{report ? 'Send report' : 'Start resolution'}</button></>}>
      <Field label="Title" hint={`${f.title.length} of 100 characters`}><input type="text" maxLength={100} autoFocus value={f.title} onChange={e => set({ title: e.target.value })} /></Field>
      <div className="grid3">
        <Field label="Organiser"><PersonSelect value={f.organiser} onChange={v => set({ organiser: v })} options={s.people.filter(p => can(p, 'manage'))} /></Field>
        {!report && <><Field label="Voting opens"><input type="datetime-local" required value={toLocalInput(f.opens)} onChange={e => set({ opens: e.target.value })} /></Field>
          <Field label="Voting closes"><input type="datetime-local" required value={toLocalInput(f.closes)} onChange={e => set({ closes: e.target.value })} /></Field></>}
      </div>
      {problem && <div className="alert warn small" role="alert">{problem}</div>}
      {!report && <Field label="Reminder before voting closes"><select style={{ width: 220 }} value={f.reminderHours} onChange={e => set({ reminderHours: +e.target.value })}>
        {[0, 2, 12, 24, 48].map(h => <option key={h} value={h}>{h ? `${h} hours before` : 'No reminder'}</option>)}</select></Field>}
      <Field label={report ? 'Recipients' : `Voters (${f.voters.length})`}><PeoplePicker value={f.voters} onChange={v => set({ voters: v })} options={report ? undefined : s.people.filter(p => p.boardMember && !p.removed)} /></Field>
      {!report && noAccess.length > 0 && <div className="alert small">{noAccess.map(personName).join(', ')} {noAccess.length === 1 ? 'has' : 'have'} not signed in yet and will need help to vote.</div>}
      <Field label={report ? 'Report' : 'Motion'} hint={report ? undefined : 'The motion cannot be changed once voting starts.'}><RichText value={f.motion} onChange={v => set({ motion: v })} placeholder={report ? 'Write the update for the board.' : 'That the Board...'} /></Field>
      <div className="stack tight"><div className="label">Documents</div>
        {f.docs.map(d => <div key={d.id} className="docrow"><FileText size={15} /><span className="grow small bold">{d.name}</span><button className="iconbtn" aria-label="Remove" onClick={() => set({ docs: f.docs.filter(x => x.id !== d.id) })}><Trash2 size={14} /></button></div>)}
        <label className="drop">Click to add a document<input type="file" hidden multiple onChange={e => { set({ docs: [...f.docs, ...[...(e.target.files ?? [])].map(x => newDoc(x.name))] }); e.target.value = '' }} /></label>
        <select aria-label="Add a governance document" value="" onChange={e => { const g = s.files.find(x => x.id === e.target.value); if (g) set({ docs: [...f.docs, newDoc(g.name, 'governance', g.pages)] }) }}><option value="">Or pick a governance document</option>{s.files.filter(g => canSeeFile(s.folders, me, g)).map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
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
  const [outcome, setOutcome] = useState('')
  const [q, setQ] = useState('')
  const [form, setForm] = useState<null | Resolution['kind']>(null)
  // a report that has gone out is "Sent"; the other statuses belong to resolutions (and drafts of either)
  const statusOf = (r: Resolution) => (r.kind === 'report' && r.status !== 'draft' ? 'sent' : r.status)
  const rows = s.resolutions.filter(r => canSeeResolution(me, r) && (!type || r.kind === type) && (!status || statusOf(r) === status)
    && (!outcome || (r.kind === 'resolution' && r.status === 'closed' && r.outcome === outcome)) && r.title.toLowerCase().includes(q.toLowerCase()))
  return (
    <Page title="Between" accent="meetings" sub="Circular resolutions let the board decide without waiting for a meeting. Reports keep the board informed in between."
      actions={can(me, 'manage') && <Menu trigger={<button className="btn"><Plus size={16} />Add resolution or report</button>} items={[{ label: 'Circular resolution', onClick: () => setForm('resolution') }, { label: 'Between meeting report', onClick: () => setForm('report') }]} />}>
      <div className="card row wrap" style={{ marginBottom: 16 }}>
        <input type="search" aria-label="Search between meetings" style={{ flex: 2, minWidth: 200 }} placeholder="Search" value={q} onChange={e => setQ(e.target.value)} />
        <select aria-label="Type" style={{ flex: 1 }} value={type} onChange={e => setType(e.target.value)}><option value="">All types</option><option value="resolution">Circular resolutions</option><option value="report">Reports</option><option value="fund_decision">Fund decision resolutions</option></select>
        <select aria-label="Status" style={{ flex: 1 }} value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option>{Object.entries(ST_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}<option value="sent">Sent (reports)</option></select>
        <select style={{ flex: 1 }} value={outcome} onChange={e => setOutcome(e.target.value)} aria-label="Outcome"><option value="">All outcomes</option><option value="approved">Approved</option><option value="not_approved">Not approved</option></select>
      </div>
      <div className="card flush pop">
        {rows.map(r => (
          <div key={r.id} className="lrow click" {...rowLink(() => nav(`/between/${r.id}`))}>
            <div className="grow"><div className="title">{r.title}</div>
              <div className="small muted">{r.status === 'draft' ? (r.kind === 'report' ? 'Report not sent yet' : 'Not started') : r.kind === 'report' ? `Report from ${personName(r.organiser)}, ${fmtDate(r.opens)}` : r.status === 'discussion' ? `Voting opens in ${until(r.opens)}` : r.status === 'voting' ? `Voting closes in ${until(r.closes)}` : `Voting closed ${fmtDate(r.closedAt ?? r.decisionDate ?? r.closes)}`} · {r.kind === 'fund_decision' ? `Fund decision resolution, ${r.fundItems?.length ?? 0} requests` /* Fund module addition */ : `${r.docs.length} ${r.docs.length === 1 ? 'document' : 'documents'}`}</div></div>
            {r.kind === 'report' ? <><Tag tone="soft">Report</Tag>{r.status === 'draft' && <Tag tone={ST_TONE.draft}>Draft</Tag>}</> : <><Tag tone={ST_TONE[r.status]}>{ST_LABEL[r.status]}</Tag>{r.status === 'closed' && !(r.kind === 'fund_decision' && !r.outcome) && <Tag tone={OUTCOME_TONE[r.outcome]}>{OUTCOME_LABEL[r.outcome]}</Tag>}</>}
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
  usePageTitle(r ? r.title || 'Untitled draft' : 'Not found')
  const [dlg, setDlg] = useState<'' | 'cast' | 'assist' | 'edit' | 'details' | 'close' | 'reopen'>('')
  const [comment, setComment] = useState('')
  useEffect(() => { syncResolutions() }, [id])
  if (!r) return <Empty title="Not found" action={<button className="btn small" onClick={() => nav('/between')}>Back to between meetings</button>} />
  if (!canSeeResolution(me, r)) return <Navigate to="/between" replace />
  // Fund module addition: a Fund decision resolution has its own item-by-item screen (src/fund/board).
  if (r.kind === 'fund_decision') return <FundResolution />
  const host = can(me, 'manage')
  const mayComment = r.voters.includes(me.id) || host
  const up = (fn: (x: Resolution) => void) => mutate(st => fn(st.resolutions.find(x => x.id === r.id)!))
  const mine = r.ballots.find(b => b.person === me.id)
  const pending = r.voters.filter(v => !r.ballots.some(b => b.person === v))
  const by = (c: string) => r.ballots.filter(b => b.choice === c).map(b => personName(b.person)).join(', ') || 'None'
  const report = r.kind === 'report'
  const draft = r.status === 'draft'
  // voting is open only until the close time, even before the automatic check has caught up
  const votingOpen = r.status === 'voting' && timeOf(r.closes) > Date.now()
  const rule = r.rule ?? { participation: s.settings.resParticipationPct, pass: s.settings.resPassPct }
  const emails = host ? s.emails.filter(e => e.resolutionId === r.id) : []
  const postComment = () => {
    const text = comment.trim()
    up(x => { x.comments.push({ id: uid(), by: me.id, at: nowISO(), text }) })
    log('Between meetings', `Commented on ${r.title}`)
    const others = [...new Set([...r.voters, r.organiser])].filter(v => v !== me.id)
    if (others.length) sendEmail('Resolution comment', others, `${personName(me.id)} commented on ${r.title}: "${text}"`, { resolutionId: r.id })
    setComment('')
  }
  const withdraw = r.outcome === 'approved' ? ' The approved decision will be taken out of the decisions register until voting closes again.' : ''
  return (
    <>
      <button className="link small row" style={{ gap: 4, marginBottom: 12, textDecoration: 'none' }} onClick={() => nav('/between')}><ArrowLeft size={14} />Back to between meetings</button>
      <div className="page-head">
        <div><div className="row" style={{ marginBottom: 10 }}>{report ? <><Tag tone="soft">Report</Tag>{draft && <Tag tone={ST_TONE.draft}>Draft</Tag>}</> : <Tag tone={ST_TONE[r.status]}>{ST_LABEL[r.status]}</Tag>}{r.status === 'closed' && !report && <Tag tone={OUTCOME_TONE[r.outcome]}>{OUTCOME_LABEL[r.outcome]}</Tag>}</div>
          <h1>{r.title || 'Untitled draft'}</h1><div className="sub">Organised by {personName(r.organiser)}{report && !draft && ` · sent ${fmtDateTime(r.opens)}`}{!report && r.closes && ` · voting ${fmtDateTime(r.opens)} to ${fmtDateTime(r.closedAt ?? r.closes)}`}{!report && r.closedAt && timeOf(r.closedAt) < timeOf(r.closes) && ' (closed before the scheduled time)'}</div></div>
        {host && <div className="row wrap">
          {draft && <button className="btn" onClick={() => setDlg('edit')}>{report ? 'Edit and send' : 'Edit and start'}</button>}
          {!report && r.status === 'discussion' && <button className="btn" onClick={() => openResolutionVoting(r.id)}>Open voting now</button>}
          {!report && r.status === 'voting' && <button className="btn ink" onClick={async () => { if (await confirmDialog('Close voting now?', `${pending.length} ${pending.length === 1 ? 'voter has' : 'voters have'} not voted yet.`, 'Close voting')) closeResolution(r.id, 'manual') }}>Close voting</button>}
          {!report && r.status === 'closed' && pending.length > 0 && <button className="btn ghost" onClick={() => setDlg('reopen')}>Reopen for non-voters</button>}
        </div>}
      </div>
      <div className="between-grid">
        <div className="stack">
          <div className="card stack"><h2 className="h3">{report ? 'Report' : 'Motion'}</h2>{stripHtml(r.motion) ? <Prose html={r.motion} /> : <p className="muted small">Not written yet.</p>}
            {r.docs.length > 0 && <div className="stack tight">{r.docs.map(d => <div key={d.id} className="docrow"><FileText size={15} /><span className="grow small bold">{d.name}</span><span className="tiny muted">{d.size}</span><button className="link small" onClick={() => toast('Document opened')}>Open</button></div>)}</div>}</div>
          {!report && r.status === 'closed' && (
            <div className="mcard decision"><div className="grow stack tight"><div className="bold">Decision: {r.title}</div>
              <div className="small">Supported: {by('support')}</div><div className="small">Opposed: {by('oppose')}</div><div className="small">Abstained: {by('abstain')}</div>
              <div className="small">Did not vote: {pending.map(personName).join(', ') || 'None'}</div>
              <div className="row small wrap"><Tag tone={OUTCOME_TONE[r.outcome]}>{OUTCOME_LABEL[r.outcome]}</Tag><span className="muted">{fmtDate(r.decisionDate)}</span>{r.auto ? <span className="muted">This outcome was calculated automatically.</span> : <span className="muted">This outcome was set by an administrator.</span>}</div>
              {r.reason && <div className="small">{r.reason}</div>}
              {r.outcome === 'approved' && <div className="tiny muted">Recorded in the decisions register and carried into the minutes of the next board meeting.</div>}</div></div>)}
          {!report && !draft && <div className="card stack"><h2 className="h3">Discussion</h2>
            <div className="thread">{r.comments.map(c => <div key={c.id} className="c"><Avatar id={c.by} size="sm" /><div><b>{personName(c.by)}</b> <span className="tiny muted">{ago(c.at)}</span><div>{c.text}</div></div></div>)}
              {r.comments.length === 0 && <p className="muted small">No comments yet.</p>}</div>
            {r.status !== 'closed' && mayComment && <div className="row top"><textarea style={{ minHeight: 44 }} placeholder="Add a comment for the other voters" aria-label="Comment" value={comment} onChange={e => setComment(e.target.value)} />
              <button className="btn small" disabled={!comment.trim()} onClick={postComment}>Post</button></div>}
            <p className="tiny muted">Voters and the organiser are emailed when a comment is posted.</p></div>}
          {emails.length > 0 && <div className="card flush"><div className="card-h"><h2 className="h3">Email history</h2></div>
            <table className="tbl"><thead><tr><th>Email</th><th>Sent</th><th>Recipients</th></tr></thead><tbody>
              {emails.map(e => { const n = (st: string) => e.recipients.filter(x => x.status === st).length; return <tr key={e.id}><td><div className="bold small">{e.type}</div><div className="tiny muted">{e.sender === 'system' ? 'Sent by the Initiative Hub automatically' : `Sent by ${fullName(s.people.find(p => p.id === e.sender))}`}</div></td><td className="small nowrap">{fmtDateTime(e.at)}</td>
                <td className="small">{e.recipients.length} · {n('Opened') + n('Clicked')} opened · {n('Clicked')} clicked{n('Bounced') ? ` · ${n('Bounced')} bounced` : ''}</td></tr> })}</tbody></table></div>}
        </div>
        {!report && !draft && <div className="card stack">
          <h2 className="h3">Voting</h2>
          {r.status === 'discussion' && <div className="alert info">Voting opens in <b>{until(r.opens)}</b>. Voters can read the papers and discuss now.</div>}
          {r.status === 'voting' && <div className="alert warn"><span className="grow">{votingOpen ? <>Voting closes in <b>{until(r.closes)}</b></> : <b>The close time has passed. Voting is closing.</b>}</span>
            {host && votingOpen && <button className="btn ghost small" onClick={() => setDlg('close')}>Change close time</button>}</div>}
          {r.status === 'pending' && <div className="alert warn"><div className="grow"><b>Outcome pending.</b> Voting closed {fmtDateTime(r.closedAt)} and an administrator sets the outcome.
            {host && <div className="row" style={{ marginTop: 8 }}><button className="btn teal small" onClick={() => setResolutionOutcome(r.id, 'approved')}>Approved</button><button className="btn ghost small" onClick={() => setResolutionOutcome(r.id, 'not_approved')}>Not approved</button></div>}</div></div>}
          <Tally ballots={r.ballots} voters={r.voters} />
          {r.voters.includes(me.id) && <div><b>My vote:</b> {mine ? `You ${CHOICE_LABEL[mine.choice].toLowerCase()}.` : 'You have not voted yet.'}</div>}
          {votingOpen && <div className="row wrap">
            {r.voters.includes(me.id) && !mine && <button className="btn" onClick={() => setDlg('cast')}>Cast your vote</button>}
            {host && <button className="btn ghost small" disabled={!pending.length} onClick={() => setDlg('assist')}>Help voters ({pending.length} pending)</button>}</div>}
          <button className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => setDlg('details')}>See details</button>
          <p className="tiny muted">Valid when at least {rule.participation}% of the voters take part. {r.status === 'closed' ? (r.auto ? `Passed only if support was above ${rule.pass}% of the votes for or against (abstentions are not counted).` : 'The outcome was set by an administrator.') : s.settings.resAuto ? `Passes when support is above ${rule.pass}% of the votes for or against (abstentions are not counted).` : 'The outcome is set by an administrator.'}</p>
        </div>}
        {report && <div className="card stack"><h2 className="h3">{draft ? 'Recipients' : 'Sent to'}</h2>{r.voters.map(v => <div key={v} className="row"><Avatar id={v} size="sm" />{personName(v)}</div>)}
          {r.voters.length === 0 && <p className="muted small">No recipients chosen yet.</p>}
          <p className="tiny muted">{draft ? 'Not sent yet. ' : ''}Reports are for information. They do not flow into the minutes.</p></div>}
        {!report && draft && <div className="card stack"><h2 className="h3">Voters</h2>{r.voters.map(v => <div key={v} className="row"><Avatar id={v} size="sm" />{personName(v)}</div>)}<p className="tiny muted">Not started. Voters are emailed when the resolution starts.</p></div>}
      </div>
      {dlg === 'cast' && <BallotModal title="Cast your vote" onCast={(p, c, t) => castResolutionBallot(r.id, p, c, t)} onClose={() => setDlg('')} />}
      {dlg === 'assist' && <BallotModal title="Help a voter" assisted voters={pending} onCast={(p, c, t) => castResolutionBallot(r.id, p, c, t, me.id)} onClose={() => setDlg('')} />}
      {dlg === 'edit' && <ResolutionForm kind={r.kind} init={r} onClose={() => setDlg('')} />}
      {dlg === 'close' && <CloseTimeModal title="Change close time" intro="Voters are emailed the new close time." yes="Save close time" init={r.closes} opens={r.opens} onSave={v => changeResolutionClose(r.id, v)} onClose={() => setDlg('')} />}
      {dlg === 'reopen' && <CloseTimeModal title="Reopen for non-voters" yes="Reopen voting"
        intro={`Voting reopens for ${pending.map(personName).join(', ')}, who will be emailed. The current outcome (${OUTCOME_LABEL[r.outcome]}) is withdrawn and worked out again when voting closes.${withdraw} Choose a new close time.`}
        init={timeOf(r.closes) > Date.now() ? r.closes : toLocalInput(new Date(Date.now() + 3 * 86400000))} opens={r.opens} onSave={v => reopenResolution(r.id, v)} onClose={() => setDlg('')} />}
      {dlg === 'details' && <Modal title="Voting details" onClose={() => setDlg('')}>
        <table className="tbl"><thead><tr><th>Voter</th><th>Vote</th><th>Comment</th></tr></thead><tbody>
          {r.voters.map(v => { const b = r.ballots.find(x => x.person === v); return <tr key={v}><td>{personName(v)}</td><td>{b ? <Tag tone={b.choice === 'support' ? 'teal' : b.choice === 'oppose' ? 'hot' : 'yellow'}>{CHOICE_LABEL[b.choice]}</Tag> : <span className="muted">Pending</span>}</td>
            <td className="small">{b?.comment}{b?.enteredBy && <div className="tiny muted">Entered by {personName(b.enteredBy)}</div>}</td></tr> })}</tbody></table></Modal>}
    </>
  )
}
