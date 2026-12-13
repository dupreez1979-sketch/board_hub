// The Fund audit view (plan section 9, route /fund/audit). The Fund manager and the
// company secretary see every recorded action. The Council chair sees the
// declaration record for each application only. Nothing here can be edited.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { fmtDateTime } from '../../lib'
import { Empty, Page, Tag } from '../../ui'
import { CATEGORY_LABEL, DECL_LABEL, findApp, nameOf, useFund, useFundCan } from '../store'

export default function AuditPage() {
  const f = useFund()
  const can = useFundCan()
  const full = can('fundManager')
  const [area, setArea] = useState('')
  const [q, setQ] = useState('')
  const areas = useMemo(() => [...new Set(f.audit.map(a => a.area))].sort(), [f.audit])

  if (!full) {
    // Council chair: declaration record per application, no other activity.
    const byApp = [...new Set(f.declarations.map(d => d.applicationId))].map(id => ({ app: findApp(id, f), rows: f.declarations.filter(d => d.applicationId === id).sort((a, b) => a.attestedAt.localeCompare(b.attestedAt)) }))
      .filter(x => x.app).sort((a, b) => a.app!.reference.localeCompare(b.app!.reference))
    return (
      <Page title="Audit" sub="The declaration record for each application. Declarations are kept as made and are never edited.">
        <div className="stack">
          {byApp.length ? byApp.map(({ app, rows }) => (
            <div key={app!.id} className="card flush pop">
              <div className="card-h"><h3 className="applicant-text">{app!.card.projectTitle}</h3><span className="small muted">{app!.card.organisationName} · {app!.reference}</span></div>
              <table className="tbl">
                <thead><tr><th>Person</th><th>Declaration</th><th>Category</th><th>Declared</th><th>Resolved</th></tr></thead>
                <tbody>{rows.map(d => (
                  <tr key={d.id}>
                    <td className="bold">{nameOf(d.personId)}</td>
                    <td><Tag tone={d.choice === 'no_conflict' ? 'teal' : d.choice === 'unsure' ? 'yellow' : 'outline'}>{DECL_LABEL[d.choice]}</Tag></td>
                    <td className="small">{d.category ? CATEGORY_LABEL[d.category] : ''}</td>
                    <td className="small nowrap">{fmtDateTime(d.attestedAt)}</td>
                    <td className="small">{d.resolvedBy ? `${nameOf(d.resolvedBy)}: ${DECL_LABEL[d.resolution!]}` : ''}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )) : <div className="card pop"><Empty title="No declarations yet" /></div>}
        </div>
      </Page>
    )
  }

  const needle = q.trim().toLowerCase()
  const rows = f.audit.filter(a => (!area || a.area === area) && (!needle || `${a.text} ${nameOf(a.actor)}`.toLowerCase().includes(needle)))
    .slice().sort((a, b) => b.at.localeCompare(a.at))
  return (
    <Page title="Audit" sub="Every recorded action in the Fund, newest first. Entries are only ever added, never changed or removed. Board votes and director exclusions stay in the Board's own audit log.">
      <div className="row wrap" style={{ gap: 8, marginBottom: 14 }}>
        <input type="search" placeholder="Search the audit record" value={q} onChange={e => setQ(e.target.value)} style={{ maxWidth: 320 }} aria-label="Search the audit record" />
        <select value={area} onChange={e => setArea(e.target.value)} style={{ width: 'auto' }} aria-label="Area">
          <option value="">All areas</option>
          {areas.map(a => <option key={a} value={a}>{a}</option>)}
        </select>
        <span className="small muted right">{rows.length} {rows.length === 1 ? 'entry' : 'entries'}</span>
      </div>
      <div className="card flush pop">
        {rows.length ? (
          <table className="tbl">
            <thead><tr><th>When</th><th>Who</th><th>Area</th><th>What</th></tr></thead>
            <tbody>{rows.map(a => {
              const app = a.applicationId ? findApp(a.applicationId, f) : undefined
              return (
                <tr key={a.id}>
                  <td className="small nowrap">{fmtDateTime(a.at)}</td>
                  <td className="small nowrap">{nameOf(a.actor)}</td>
                  <td><Tag tone="soft">{a.area}</Tag></td>
                  <td className="small">{a.text}{app && <> · <Link className="link" to={`/fund/applications/${app.id}`}>{app.reference}</Link></>}</td>
                </tr>
              )
            })}</tbody>
          </table>
        ) : <Empty title="Nothing matches" />}
      </div>
    </Page>
  )
}
