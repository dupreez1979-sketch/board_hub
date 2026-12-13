// /fund/me: My details (build step 3). Own profile, the person's entries in the
// Council interests register (standing interests), the "confirm my interests"
// step at the start of a round, the annual eligibility declaration and
// acknowledgements. The Council interests register is separate from the Board's
// register and is never readable on the board side.
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { fmtDate, fmtDateTime, todayISO } from '../../lib'
import { Check, Empty, Field, Modal, Page, Tag } from '../../ui'
import type { ConflictCategory, StandingInterest } from '../types'
import {
  CATEGORY_LABEL, ROLE_LABEL, confirmInterests, declareEligibility, endStandingInterest, finYear, isCouncil, missingAcks, nextRound, saveStandingInterest,
  useFund, useFundCan, useMeId, usePeople,
} from '../store'

export default function MePage() {
  const f = useFund()
  const me = useMeId()
  const person = usePeople()(me)
  const can = useFundCan()
  const loc = useLocation()
  const nav = useNavigate()
  // Opened from a declaration gate: go back to that application once confirmed.
  const back = new URLSearchParams(loc.search).get('back')
  const council = can('council')
  const keepsRegister = council || can('fundStaff') || can('boardLiaison')
  const round = nextRound(f)
  const roundDone = round ? f.interestConfirmations.find(c => c.personId === me && c.context === 'round' && c.contextId === round.id) : undefined
  const confirmDue = council && !!round && !roundDone
  const year = finYear(todayISO())
  const elig = f.eligibilityDeclarations.filter(d => d.personId === me && d.year === year).sort((a, b) => b.declaredAt.localeCompare(a.declaredAt))[0]
  const interests = f.standingInterests.filter(s => s.personId === me).sort((a, b) => (a.toDate ? 1 : 0) - (b.toDate ? 1 : 0) || b.fromDate.localeCompare(a.fromDate))
  const myRoles = f.roles.filter(r => r.personId === me && r.startsOn <= todayISO() && (!r.endsOn || r.endsOn >= todayISO()))
  const history = f.interestConfirmations.filter(c => c.personId === me).sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt))
  const [editing, setEditing] = useState<StandingInterest | 'new' | null>(null)
  const [confirmOk, setConfirmOk] = useState(false)
  const [changed, setChanged] = useState(false)
  const [e1, setE1] = useState(false)
  const [e2, setE2] = useState(false)
  useEffect(() => { if (loc.hash === '#confirm') document.getElementById('confirm')?.scrollIntoView({ block: 'center' }) }, [loc.hash])
  const reviewOld = interests.some(s => !s.toDate && s.reviewedAt < new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10))

  return (
    <Page title="My details" sub="Your profile, your entries in the Council interests register, your confirmations and acknowledgements."
      actions={!confirmDue && keepsRegister && reviewOld ? <button className="btn" onClick={() => setEditing('new')}>Update my interests</button> : undefined}>
      <div className="stack">
        {confirmDue && round && (
          <div id="confirm" className="card pop stack">
            <div className="spread"><h3 style={{ fontSize: 15 }}>Confirm your interests for {round.name}</h3><Tag tone="yellow">Due by {fmtDate(round.cutoffDate)}</Tag></div>
            <div className="small">At the start of each round, check your entries in the Council interests register below. You cannot declare on this round's applications until you confirm.</div>
            <Check checked={changed} onChange={setChanged}>I have added or changed an entry for this round.</Check>
            <Check checked={confirmOk} onChange={setConfirmOk}>My entries below are complete and up to date.</Check>
            <div><button className="btn" disabled={!confirmOk} onClick={() => { confirmInterests('round', round.id, changed); setConfirmOk(false); if (back?.startsWith('/fund/')) nav(back) }}>Confirm my interests</button></div>
          </div>
        )}

        <div className="split">
          <div className="card flush pop">
            <div className="card-h"><h3>Profile</h3></div>
            <div className="kv">
              <div className="k">Name</div><div>{person ? `${person.firstName} ${person.lastName}` : ''}</div>
              <div className="k">Email</div><div>{person?.email}</div>
              <div className="k">Fund roles</div><div>{myRoles.map(r => <div key={r.role}>{ROLE_LABEL[r.role]}{r.endsOn ? `, term ${fmtDate(r.startsOn)} to ${fmtDate(r.endsOn)}` : ''}{r.appointedByRef ? <div className="tiny muted">Appointed by {r.appointedByRef}</div> : null}</div>)}</div>
              <div className="k">Two-step check</div><div><Tag tone="teal">On</Tag> <span className="small muted">Authenticator app (simulated)</span></div>
            </div>
          </div>
          <div className="stack">
            {council && (
              <div className="card pop stack tight">
                <div className="spread"><h3 style={{ fontSize: 15 }}>Annual eligibility declaration, {year}</h3>{elig ? <Tag tone="teal">Made {fmtDate(elig.declaredAt)}</Tag> : <Tag tone="yellow">Due</Tag>}</div>
                {elig ? <div className="small">You declared that you are not employed by a Children's Theatre Alliance member organisation, and that you do not work for or sit on the board of an applicant. Tell the Council chair and the company secretary straight away if this changes.</div> : (
                  <>
                    <Check checked={e1} onChange={setE1}>I am not employed by a Children's Theatre Alliance member organisation.</Check>
                    <Check checked={e2} onChange={setE2}>I do not work for, or sit on the board of, an organisation that has applied to the Fund.</Check>
                    <div><button className={confirmDue ? 'btn ghost' : 'btn'} disabled={!e1 || !e2} onClick={() => declareEligibility(year, e1, e2)}>Make declaration</button></div>
                    <div className="tiny muted">If either statement is not true, do not tick it. Tell the Council chair and the company secretary.</div>
                  </>
                )}
              </div>
            )}
            {isCouncil(me, f) && (
              <div className="card pop stack tight">
                <div className="spread"><h3 style={{ fontSize: 15 }}>Acknowledgements</h3>{missingAcks(me, f).length ? <Tag tone="yellow">{missingAcks(me, f).length} outstanding</Tag> : <Tag tone="teal">All acknowledged</Tag>}</div>
                {f.library.filter(d => d.requiresAck).map(d => {
                  const a = f.acknowledgements.find(x => x.personId === me && x.docId === d.id && x.version === d.version)
                  return <div key={d.id} className="spread small"><span>{d.name}, version {d.version}</span>{a ? <span className="muted">{fmtDate(a.at)}</span> : <Link className="link" to="/fund/library">Acknowledge</Link>}</div>
                })}
              </div>
            )}
          </div>
        </div>

        {keepsRegister && (
          <div className="card flush pop">
            <div className="card-h"><h3>My entries in the Council interests register</h3><button className="btn ghost small" onClick={() => setEditing('new')}>Add an interest</button></div>
            {interests.length ? (
              <table className="tbl">
                <thead><tr><th>Organisation</th><th>Category</th><th>Description</th><th>Since</th><th>Last reviewed</th><th /></tr></thead>
                <tbody>
                  {interests.map(s => (
                    <tr key={s.id} style={s.toDate ? { color: 'var(--ink-soft)' } : undefined}>
                      <td className="bold">{s.organisationName}{s.abn && <div className="tiny muted">ABN {s.abn}</div>}</td>
                      <td className="small">{CATEGORY_LABEL[s.category]}</td>
                      <td className="small">{s.description}</td>
                      <td className="small nowrap">{fmtDate(s.fromDate)}{s.toDate && <div><Tag tone="outline">Ended {fmtDate(s.toDate)}</Tag></div>}</td>
                      <td className="small nowrap">{fmtDate(s.reviewedAt)}</td>
                      <td className="nowrap">{!s.toDate && <span className="row" style={{ gap: 6 }}><button className="btn ghost small" onClick={() => setEditing(s)}>Edit</button><button className="btn ghost small" onClick={() => endStandingInterest(s.id)}>Mark as ended</button></span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <Empty title="No standing interests recorded">Add any employment, board seat, contract, close relationship or Alliance link with an organisation that might apply to the Fund.</Empty>}
            <div className="small muted" style={{ padding: '10px 20px', borderTop: '1px solid var(--line)' }}>The Initiative Hub compares these entries with the organisation, key people and partners on the applications you are assigned to. A match is a prompt for staff to check, not a decision: you still declare on each application. This register is separate from the Board's register of interests.</div>
          </div>
        )}

        {history.length > 0 && (
          <div className="card flush pop">
            <div className="card-h"><h3>My confirmations</h3></div>
            {history.map(c => (
              <div key={c.id} className="lrow">
                <div className="grow small">{c.context === 'round' ? `Round: ${f.rounds.find(r => r.id === c.contextId)?.name ?? c.contextId}` : c.context === 'meeting' ? `Council meeting of ${fmtDate(f.councilMeetings.find(m => m.id === c.contextId)?.meetingDate)}` : `Annual review ${c.contextId}`}</div>
                <span className="small muted">{c.changesMade ? 'With changes' : 'No changes'}</span>
                <span className="small muted nowrap">{fmtDateTime(c.confirmedAt)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      {editing && <InterestModal si={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Page>
  )
}

function InterestModal({ si, onClose }: { si?: StandingInterest; onClose: () => void }) {
  const [o, setO] = useState({ organisationName: si?.organisationName ?? '', abn: si?.abn ?? '', category: (si?.category ?? 'employment') as ConflictCategory, description: si?.description ?? '', fromDate: si?.fromDate ?? todayISO() })
  return (
    <Modal title={si ? 'Edit interest' : 'Add an interest'} onClose={onClose}
      footer={<><button className="btn ghost small" onClick={onClose}>Cancel</button><button className="btn small" onClick={() => saveStandingInterest({ ...o, abn: o.abn || undefined, id: si?.id }) && onClose()}>Save interest</button></>}>
      <div className="grid2">
        <Field label="Organisation"><input type="text" value={o.organisationName} onChange={e => setO({ ...o, organisationName: e.target.value })} autoFocus /></Field>
        <Field label="ABN (optional)"><input type="text" value={o.abn} onChange={e => setO({ ...o, abn: e.target.value })} /></Field>
        <Field label="Category"><select value={o.category} onChange={e => setO({ ...o, category: e.target.value as ConflictCategory })}>{(Object.keys(CATEGORY_LABEL) as ConflictCategory[]).map(c => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></Field>
        <Field label="Since"><input type="date" value={o.fromDate} onChange={e => setO({ ...o, fromDate: e.target.value })} /></Field>
      </div>
      <Field label="Description" hint="Seen by you, the Council chair, the company secretary and Fund staff. Never shown on the board side."><textarea rows={2} value={o.description} onChange={e => setO({ ...o, description: e.target.value })} /></Field>
    </Modal>
  )
}

