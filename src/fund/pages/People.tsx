// /fund/people: People and terms (build step 3). Council members see the Council
// list (names, roles and terms only, no contact details). The Fund manager also
// sees Fund staff and access requests, and raises a request for a new Council
// member; only the admin group creates accounts, and the Board appoints members.
import { useState } from 'react'
import { fmtDate, todayISO } from '../../lib'
import { useStore } from '../../store'
import { Empty, Field, Modal, Page, Tag } from '../../ui'
import type { AccessRequest, FundRole } from '../types'
import { ROLE_LABEL, hasModule, nameOf, requestCouncilMember, useFund, useFundCan } from '../store'

const COUNCIL_ROLES: FundRole[] = ['council_chair', 'council_member', 'board_liaison']
const STAFF_ROLES: FundRole[] = ['fund_manager', 'fund_officer']

export default function PeoplePage() {
  const f = useFund()
  const board = useStore(s => s.people)
  const can = useFundCan()
  const manager = can('fundManager')
  const [asking, setAsking] = useState(false)
  const today = todayISO()
  const soon = new Date(Date.now() + 183 * 86400000).toISOString().slice(0, 10)
  const council = f.roles.filter(r => COUNCIL_ROLES.includes(r.role) && (!r.endsOn || r.endsOn >= today))
    .sort((a, b) => COUNCIL_ROLES.indexOf(a.role) - COUNCIL_ROLES.indexOf(b.role) || nameOf(a.personId).localeCompare(nameOf(b.personId)))
  const staff = f.roles.filter(r => STAFF_ROLES.includes(r.role) && (!r.endsOn || r.endsOn >= today))
  const requests = f.accessRequests

  return (
    <Page title="People and terms" sub="Members of the Children's Theatre Advisory Council and their terms. The Board appoints every Council member."
      actions={manager ? <button className="btn" onClick={() => setAsking(true)}>Request new Council member</button> : undefined}>
      <div className="stack">
        <div className="card flush pop">
          <div className="card-h"><h3>Children's Theatre Advisory Council</h3><span className="small muted">{council.filter(r => r.role !== 'board_liaison').length} members</span></div>
          <table className="tbl">
            <thead><tr><th>Name</th><th>Role</th><th>Term</th><th>Appointed by</th><th /></tr></thead>
            <tbody>
              {council.map(r => {
                const starting = r.startsOn > today
                const ending = !!r.endsOn && r.endsOn <= soon
                return (
                  <tr key={r.personId + r.role}>
                    <td className="bold">{nameOf(r.personId)}</td>
                    <td className="small">{ROLE_LABEL[r.role]}{r.role === 'board_liaison' && <div className="tiny muted">A director who attends as a non-assessing liaison</div>}</td>
                    <td className="small nowrap">{fmtDate(r.startsOn)} to {r.endsOn ? fmtDate(r.endsOn) : 'no end date'}</td>
                    <td className="small">{r.appointedByRef ?? 'Not recorded'}</td>
                    <td>{starting ? <Tag tone="blue">Starts {fmtDate(r.startsOn)}</Tag> : ending ? <Tag tone="yellow">Term ends {fmtDate(r.endsOn)}</Tag> : <Tag tone="teal">Current</Tag>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {manager && (
          <div className="card flush pop">
            <div className="card-h"><h3>Fund staff</h3><span className="small muted">Fund manager view</span></div>
            <table className="tbl">
              <thead><tr><th>Name</th><th>Fund role</th><th>Module access</th></tr></thead>
              <tbody>
                {staff.map(r => (
                  <tr key={r.personId + r.role}>
                    <td className="bold">{nameOf(r.personId)}</td>
                    <td className="small">{ROLE_LABEL[r.role]}</td>
                    <td className="small">{hasModule(r.personId, 'board', f, board) ? 'Board and Fund' : 'Fund only'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {(manager || can('boardBridge')) && (
          <div className="card flush pop">
            <div className="card-h"><h3>Access requests</h3></div>
            {requests.length ? (
              <table className="tbl">
                <thead><tr><th>Name</th><th>Role</th><th>Term</th><th>Board appointment</th><th>Requested</th><th>Status</th></tr></thead>
                <tbody>
                  {requests.map(r => (
                    <tr key={r.id}>
                      <td className="bold">{r.fullName}<div className="tiny muted">{r.email}</div></td>
                      <td className="small">{ROLE_LABEL[r.role]}</td>
                      <td className="small nowrap">{fmtDate(r.termStart)} to {fmtDate(r.termEnd)}</td>
                      <td className="small">{r.appointedByRef}</td>
                      <td className="small nowrap">{nameOf(r.requestedBy)}, {fmtDate(r.requestedAt)}</td>
                      <td>{r.status === 'requested' ? <Tag tone="yellow">Waiting for the company secretary</Tag> : r.status === 'created' ? <Tag tone="teal">Account created</Tag> : <Tag tone="outline">Withdrawn</Tag>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <Empty title="No open requests">The Fund manager requests an account once the Board has appointed a new member. The company secretary creates it.</Empty>}
          </div>
        )}
      </div>
      {asking && <RequestModal onClose={() => setAsking(false)} />}
    </Page>
  )
}

function RequestModal({ onClose }: { onClose: () => void }) {
  const [o, setO] = useState<Omit<AccessRequest, 'id' | 'requestedBy' | 'requestedAt' | 'status'>>({ fullName: '', email: '', role: 'council_member', appointedByRef: '', termStart: todayISO(), termEnd: '' })
  return (
    <Modal title="Request a new Council member account" onClose={onClose}
      footer={<><button className="btn ghost small" onClick={onClose}>Cancel</button><button className="btn small" onClick={() => requestCouncilMember(o) && onClose()}>Send request</button></>}>
      <p className="small">The Board appoints Council members. Once it has, send this request to the company secretary, who creates the account. Nobody can grant access to themselves.</p>
      <div className="grid2">
        <Field label="Full name"><input type="text" value={o.fullName} onChange={e => setO({ ...o, fullName: e.target.value })} autoFocus /></Field>
        <Field label="Email"><input type="email" value={o.email} onChange={e => setO({ ...o, email: e.target.value })} /></Field>
        <Field label="Role"><select value={o.role} onChange={e => setO({ ...o, role: e.target.value as AccessRequest['role'] })}><option value="council_member">Council member</option><option value="council_chair">Council chair</option></select></Field>
        <Field label="Board appointment reference"><input type="text" placeholder="For example: Board meeting of 17 February 2027, item 5.1" value={o.appointedByRef} onChange={e => setO({ ...o, appointedByRef: e.target.value })} /></Field>
        <Field label="Term starts"><input type="date" value={o.termStart} onChange={e => setO({ ...o, termStart: e.target.value })} /></Field>
        <Field label="Term ends"><input type="date" value={o.termEnd} onChange={e => setO({ ...o, termEnd: e.target.value })} /></Field>
      </div>
    </Modal>
  )
}
