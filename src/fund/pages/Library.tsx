// /fund/library: the Council library with required acknowledgements (build step 3).
// Council members acknowledge the Charter, conflict of interest policy,
// confidentiality undertaking, terms of reference, code of conduct and assessment
// guide before any application opens to them. A new version asks again.
import { useState } from 'react'
import { Download } from 'lucide-react'
import { fmtDate, fmtDateTime } from '../../lib'
import { toast } from '../../store'
import { Check, Menu, Modal, Page, Tag, confirmDialog } from '../../ui'
import type { LibraryDoc } from '../types'
import { LIBRARY_TEXT } from '../libraryText'
import { acknowledge, fundRolesOf, isCouncil, missingAcks, nameOf, uploadLibraryVersion, useFund, useFundCan, useMeId } from '../store'

const FOLDERS: LibraryDoc['folder'][] = ['Council governance', 'Assessment', 'Fund guidelines', 'Staff only']

export default function LibraryPage() {
  const f = useFund()
  const me = useMeId()
  const can = useFundCan()
  const staff = can('fundStaff'), chair = can('councilChair')
  const [reading, setReading] = useState<string | null>(null)
  const council = isCouncil(me, f)
  const outstanding = council ? missingAcks(me, f) : []
  const docs = f.library.filter(d => d.visibility === 'council' || staff)
  const myAck = (d: LibraryDoc) => f.acknowledgements.filter(a => a.personId === me && a.docId === d.id && a.version === d.version).sort((a, b) => b.at.localeCompare(a.at))[0]
  const councilPeople = [...new Set(f.roles.filter(r => ['council_chair', 'council_member', 'board_liaison'].includes(r.role)).map(r => r.personId))].filter(p => fundRolesOf(p, f).length)
  const required = f.library.filter(d => d.requiresAck)
  const upload = async (d: LibraryDoc) => {
    if (await confirmDialog(`Upload a new version of ${d.name}?`, d.requiresAck ? 'In this prototype the upload is simulated. Council members will need to acknowledge the new version before they can open applications again.' : 'In this prototype the upload is simulated.', 'Upload new version')) uploadLibraryVersion(d.id)
  }

  return (
    <Page title="Council library" sub="The Council's governing documents and the assessment guide. Documents marked required must be acknowledged before any application opens to you."
      actions={outstanding.length ? <button className="btn" onClick={() => setReading(outstanding[0].id)}>Acknowledge</button> : undefined}>
      <div className="stack">
        {outstanding.length > 0 && <div className="alert warn small">You have {outstanding.length} {outstanding.length === 1 ? 'document' : 'documents'} to acknowledge: {outstanding.map(d => d.name).join(', ')}. Until you do, no application opens to you.</div>}
        {FOLDERS.map(folder => {
          const list = docs.filter(d => d.folder === folder)
          if (!list.length) return null
          return (
            <div key={folder} className="card flush pop">
              <div className="card-h"><h3>{folder}</h3>{folder === 'Staff only' && <Tag tone="soft">Fund staff only</Tag>}</div>
              {list.map(d => {
                const ack = myAck(d)
                const canUpload = staff || (chair && d.visibility === 'council')
                return (
                  <div key={d.id} className="lrow">
                    <div className="grow">
                      <button className="link title" style={{ fontSize: 15 }} onClick={() => setReading(d.id)}>{d.name}</button>
                      <div className="small muted">Version {d.version} · {d.pages} pages · uploaded by {nameOf(d.uploadedBy)}, {fmtDate(d.uploadedAt)}</div>
                    </div>
                    {d.requiresAck && <Tag tone="soft">Required</Tag>}
                    {d.requiresAck && council && (ack ? <Tag tone="teal">Acknowledged {fmtDate(ack.at)}</Tag> : <Tag tone="yellow">To acknowledge</Tag>)}
                    <button className="btn ghost small" onClick={() => setReading(d.id)}>{d.requiresAck && council && !ack ? 'Read and acknowledge' : 'Read'}</button>
                    {canUpload && <Menu items={[{ label: 'Upload new version', onClick: () => upload(d) }]} trigger={<button className="btn ghost small" aria-label={`More for ${d.name}`}>More</button>} />}
                  </div>
                )
              })}
            </div>
          )
        })}
        {(staff || chair) && (
          <div className="card flush pop">
            <div className="card-h"><h3>Acknowledgement record</h3><span className="small muted">Current versions</span></div>
            <div style={{ overflowX: 'auto' }}>
              <table className="tbl">
                <thead><tr><th>Person</th>{required.map(d => <th key={d.id}>{d.name}</th>)}</tr></thead>
                <tbody>
                  {councilPeople.map(p => (
                    <tr key={p}>
                      <td className="bold nowrap">{nameOf(p)}</td>
                      {required.map(d => {
                        const a = f.acknowledgements.find(x => x.personId === p && x.docId === d.id && x.version === d.version)
                        return <td key={d.id} className="small nowrap">{a ? fmtDate(a.at) : <Tag tone="yellow">Outstanding</Tag>}</td>
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
      {reading && <Reader doc={f.library.find(d => d.id === reading)!} acked={!!myAck(f.library.find(d => d.id === reading)!)} council={council} onClose={() => setReading(null)} />}
    </Page>
  )
}

function Reader({ doc, acked, council, onClose }: { doc: LibraryDoc; acked: boolean; council: boolean; onClose: () => void }) {
  const [read, setRead] = useState(false)
  const needs = doc.requiresAck && council && !acked
  return (
    <Modal title={doc.name} onClose={onClose} wide
      footer={<>
        <button className="btn ghost small" onClick={() => toast('Download simulated. The real file is watermarked with your name, the time and a serial number.')}><Download size={14} />Download</button>
        <span className="right" />
        <button className={needs ? 'btn ghost small' : 'btn small'} onClick={onClose}>Close</button>
        {needs && <button className="btn small" disabled={!read} onClick={() => { acknowledge(doc.id); onClose() }}>Acknowledge</button>}
      </>}>
      <div className="small muted">Version {doc.version} · {doc.pages} pages · uploaded {fmtDateTime(doc.uploadedAt)}. Sample text for the prototype.</div>
      <div className="docread">{(LIBRARY_TEXT[doc.id] ?? [{ heading: doc.name, body: 'Document preview not available in the prototype.' }]).map(s => <div key={s.heading}><h4>{s.heading}</h4><p>{s.body}</p></div>)}</div>
      {needs && <Check checked={read} onChange={setRead}>I have read version {doc.version} of this document and will follow it.</Check>}
      {doc.requiresAck && council && acked && <div className="small"><Tag tone="teal">You have acknowledged this version</Tag></div>}
    </Modal>
  )
}
