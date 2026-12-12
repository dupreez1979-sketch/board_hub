import { useRef, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ChevronRight, FileText, Folder as FolderIcon, Lock, Plus, X } from 'lucide-react'
import { can, canSeeFile, canSeeFolder, log, mutate, personName, sendEmail, toast, useMe, useStore } from '../store'
import { docLabel, fmtDate, fmtDateTime, fullName, nowISO, schedule, stageIdx, todayISO, uid } from '../lib'
import { Check, DateBlock, Empty, Field, Menu, Modal, Page, PeoplePicker, Tabs, Tag, confirmDialog } from '../ui'
import type { FileDoc, SignField, Signature } from '../types'

export function Documents() {
  const me = useMe()
  const s = useStore()
  const nav = useNavigate()
  const [tab, setTab] = useState<'gov' | 'meet'>('gov')
  const [cur, setCur] = useState<string | null>(null)
  const [sort, setSort] = useState<'custom' | 'date'>('custom')
  const [dlg, setDlg] = useState<null | { t: 'folder' } | { t: 'rename' | 'move' | 'versions'; file?: FileDoc; folderId?: string }>(null)
  const [name, setName] = useState('')
  const [boardOnly, setBoardOnly] = useState(false)
  const [dest, setDest] = useState('')
  const [open, setOpen] = useState('')
  const [q, setQ] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const admin = can(me, 'admin')
  const visible = (fid: string | null) => canSeeFolder(s.folders, me, fid)
  const folders = s.folders.filter(f => f.parentId === cur && visible(f.id))
  const files = s.files.filter(f => f.folderId === cur && canSeeFile(s.folders, me, f))
  if (sort === 'date') files.sort((a, b) => b.at.localeCompare(a.at))
  const crumbs: { id: string | null; name: string }[] = []
  for (let f = s.folders.find(x => x.id === cur); f; f = s.folders.find(x => x.id === f!.parentId)) crumbs.unshift({ id: f.id, name: f.name })
  const copy = (path = '/documents') => { navigator.clipboard?.writeText(location.origin + path); toast('Link copied. Only people with access can open it.') }
  const save = () => {
    if (!dlg) return
    if (dlg.t === 'folder') { mutate(st => { st.folders.push({ id: uid(), parentId: cur, name, boardOnly }) }); log('Documents', `Added folder ${name}`) }
    if (dlg.t === 'rename') mutate(st => { const x = dlg.file ? st.files.find(f => f.id === dlg.file!.id) : st.folders.find(f => f.id === dlg.folderId); if (x) x.name = name })
    if (dlg.t === 'move') mutate(st => { if (dlg.file) st.files.find(f => f.id === dlg.file!.id)!.folderId = dest || null; else st.folders.find(f => f.id === dlg.folderId)!.parentId = dest || null })
    setDlg(null)
  }
  const delFile = async (f: FileDoc) => { if (await confirmDialog('Delete this document?', `"${f.name}" and its earlier versions will be removed.`, 'Delete')) { mutate(st => { st.files = st.files.filter(x => x.id !== f.id) }); log('Documents', `Deleted ${f.name}`) } }
  const delFolder = async (id: string, n: string) => { if (await confirmDialog('Delete this folder?', `"${n}" and everything inside it will be removed.`, 'Delete')) mutate(st => { st.folders = st.folders.filter(x => x.id !== id); st.files = st.files.filter(x => x.folderId !== id) }) }
  const meetings = s.meetings.filter(m => (can(me, 'manage') || m.attendees.includes(me.id)) && stageIdx(m.stage) >= (can(me, 'manage') ? 1 : 2) && m.title.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.date.localeCompare(a.date))

  return (
    <Page title="Documents" actions={tab === 'gov' && admin && <>
      <select aria-label="Sort" value={sort} onChange={e => setSort(e.target.value as 'custom')} style={{ width: 160 }}><option value="custom">Custom order</option><option value="date">By date</option></select>
      <Menu trigger={<button className="btn"><Plus size={16} />Add</button>} items={[{ label: 'Add folder', onClick: () => { setName(''); setBoardOnly(false); setDlg({ t: 'folder' }) } }, { label: 'Upload files', onClick: () => fileRef.current?.click() }]} /></>}>
      <input ref={fileRef} type="file" hidden multiple onChange={e => { const names = [...(e.target.files ?? [])].map(f => f.name); mutate(st => names.forEach(n => st.files.push({ id: uid(), folderId: cur, name: n, pages: 3, size: '0.6 MB', by: st.userId, at: nowISO(), versions: [{ at: nowISO(), by: st.userId }] }))); toast(`${names.length} uploaded`); e.target.value = '' }} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'gov', label: 'Governance documents' }, { id: 'meet', label: 'Meeting documents' }]} />
      {tab === 'gov' ? (
        <div className="card flush pop">
          <div className="card-h"><div className="row" style={{ gap: 6 }}>
            <button className="link" onClick={() => setCur(null)}>All documents</button>
            {crumbs.map(c => <span key={c.id} className="row" style={{ gap: 6 }}><ChevronRight size={14} /><button className="link" onClick={() => setCur(c.id)}>{c.name}</button></span>)}</div></div>
          {folders.map(f => (
            <div key={f.id} className="lrow click" onClick={() => setCur(f.id)}>
              <FolderIcon size={20} fill="var(--yellow)" /><div className="grow title">{f.name}</div>
              {f.boardOnly && <Tag tone="violet"><Lock size={11} />Board only</Tag>}
              <span className="small muted">{s.files.filter(x => x.folderId === f.id).length} files</span>
              <Menu items={[{ label: 'Open', onClick: () => setCur(f.id) }, { label: 'Copy link', onClick: () => copy() }, ...(admin ? [{ label: 'Rename', onClick: () => { setName(f.name); setDlg({ t: 'rename', folderId: f.id }) } }, { label: 'Move to folder', onClick: () => { setDest(''); setDlg({ t: 'move', folderId: f.id }) } }, 'sep' as const, { label: 'Delete', danger: true, onClick: () => delFolder(f.id, f.name) }] : [])]} />
            </div>))}
          {files.map(f => (
            <div key={f.id} className="lrow">
              <FileText size={20} /><div className="grow"><div className="title">{f.name}</div><div className="small muted">{personName(f.by)} · {fmtDate(f.at)} · {f.size}{f.versions.length > 1 ? ` · version ${f.versions.length}` : ''}</div></div>
              {f.sign?.status === 'complete' && <Tag tone="teal"><Lock size={11} />Signed</Tag>}
              {f.sign?.status === 'pending' && <Tag tone="yellow">Signatures {f.sign.signed.length} of {f.sign.signers.length}</Tag>}
              {f.sign?.status === 'pending' && f.sign.signers.includes(me.id) && !f.sign.signed.includes(me.id) && <button className="btn small" onClick={() => nav(`/documents/sign/${f.id}`)}>Sign</button>}
              <Menu items={[{ label: 'Open', onClick: () => nav(`/documents/sign/${f.id}`) }, { label: 'Copy link', onClick: () => copy(`/documents/sign/${f.id}`) },
                { label: 'Download', disabled: !s.settings.allowDownload, hint: 'Downloads are turned off', onClick: () => { toast(`${f.name} downloaded${s.settings.watermark ? `, watermarked for ${fullName(me)}` : ''}`); log('Documents', `Downloaded ${f.name}`) } },
                { label: 'Versions', onClick: () => setDlg({ t: 'versions', file: f }) },
                ...(admin ? [{ label: 'Upload new version', disabled: f.sign?.status === 'complete', hint: 'Signed documents are locked', onClick: () => { mutate(st => { const x = st.files.find(y => y.id === f.id)!; x.versions.push({ at: nowISO(), by: st.userId }); x.at = nowISO() }); toast('New version uploaded') } },
                  { label: 'Rename', onClick: () => { setName(f.name); setDlg({ t: 'rename', file: f }) } }, { label: 'Move to folder', onClick: () => { setDest(''); setDlg({ t: 'move', file: f }) } },
                  { label: f.sign ? 'Signature status' : 'Request signatures', onClick: () => nav(`/documents/sign/${f.id}`) }, 'sep' as const, { label: 'Delete', danger: true, onClick: () => delFile(f) }] : [])]} />
            </div>))}
          {folders.length + files.length === 0 && <Empty title="This folder is empty">{admin ? 'Add a folder or upload files.' : 'Nothing has been added here yet.'}</Empty>}
        </div>
      ) : (
        <>
          <input type="search" placeholder="Search meetings" value={q} onChange={e => setQ(e.target.value)} style={{ marginBottom: 16, maxWidth: 360 }} />
          <div className="card flush pop">
            {meetings.map(m => { const sch = schedule(m).map; const docs = m.sections.flatMap(sec => sec.items.flatMap(it => it.docs.map((d, i) => ({ d, label: docLabel(sch[it.id].num, i) })))); return (
              <div key={m.id}>
                <div className="lrow"><DateBlock date={m.date} /><div className="grow"><div className="title">{m.title}</div>
                  <button className="link small" onClick={() => setOpen(open === m.id ? '' : m.id)}>{docs.length} agenda {docs.length === 1 ? 'document' : 'documents'}</button></div>
                  <button className="btn ghost small flat" onClick={() => nav(`/meetings/${m.id}/view/agenda`)}>Agenda</button>
                  {m.pack && <button className="btn ghost small flat" onClick={() => nav(`/meetings/${m.id}/pack`)}>Board pack</button>}
                  {stageIdx(m.stage) >= 3 && <button className="btn ghost small flat" onClick={() => nav(`/meetings/${m.id}/view/minutes`)}>Minutes</button>}</div>
                {open === m.id && docs.map(({ d, label }) => <div key={d.id} className="lrow" style={{ padding: '8px 20px 8px 88px', background: 'var(--cream)' }}><span className="docrow" style={{ border: 0, padding: 0, background: 'none' }}><span className="lab">{label}</span></span><span className="grow small bold">{d.name}</span><span className="tiny muted">{d.size}</span></div>)}
              </div>) })}
            {meetings.length === 0 && <Empty title="No meeting documents">Papers appear here once agendas are published.</Empty>}
          </div>
        </>
      )}
      {dlg && dlg.t !== 'versions' && <Modal title={dlg.t === 'folder' ? 'Add a folder' : dlg.t === 'rename' ? 'Rename' : 'Move to folder'} onClose={() => setDlg(null)}
        footer={<><button className="btn ghost small" onClick={() => setDlg(null)}>Cancel</button><button className="btn small" disabled={dlg.t !== 'move' && !name.trim()} onClick={save}>Save</button></>}>
        {dlg.t !== 'move' && <Field label="Name"><input type="text" maxLength={256} autoFocus value={name} onChange={e => setName(e.target.value)} /></Field>}
        {dlg.t === 'folder' && <Check checked={boardOnly} onChange={setBoardOnly}><b>Board only.</b> Visible to board members, the Chair and the Company Secretary. Management and guests cannot see it.</Check>}
        {dlg.t === 'move' && <Field label="Destination"><select value={dest} onChange={e => setDest(e.target.value)}><option value="">All documents (top level)</option>{s.folders.filter(f => f.id !== dlg.folderId && visible(f.id)).map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></Field>}
      </Modal>}
      {dlg?.t === 'versions' && dlg.file && <Modal title="Versions" onClose={() => setDlg(null)}>
        <p className="bold">{dlg.file.name}</p>
        {[...dlg.file.versions].reverse().map((v, i, arr) => <div key={i} className="row"><Tag tone={i === 0 ? 'teal' : 'soft'}>Version {arr.length - i}</Tag><span>{fmtDateTime(v.at)} by {personName(v.by)}</span></div>)}
      </Modal>}
    </Page>
  )
}

// ---------- electronic signatures ----------
function SignaturePad({ onSave, onClose }: { onSave: (sig: Signature) => void; onClose: () => void }) {
  const me = useMe()
  const saved = useStore(s => s.signatures[me.id]) ?? []
  const [mode, setMode] = useState<'saved' | 'draw' | 'type'>(saved.length ? 'saved' : 'draw')
  const [typed, setTyped] = useState(fullName(me))
  const [dirty, setDirty] = useState(false)
  const cv = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const pos = (e: React.PointerEvent) => { const r = cv.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const }
  const keep = (sig: Signature) => { mutate(s => { (s.signatures[me.id] ??= []).push(sig) }); onSave(sig) }
  return (
    <Modal title="Your signature" onClose={onClose} footer={<><button className="btn ghost small" onClick={onClose}>Cancel</button>
      {mode === 'draw' && <button className="btn small" disabled={!dirty} onClick={() => keep({ id: uid(), kind: 'draw', data: cv.current!.toDataURL() })}>Use this signature</button>}
      {mode === 'type' && <button className="btn small" disabled={!typed.trim()} onClick={() => keep({ id: uid(), kind: 'type', data: typed })}>Use this signature</button>}</>}>
      <div className="chips">{saved.length > 0 && <button className={`chip ${mode === 'saved' ? 'on' : ''}`} onClick={() => setMode('saved')}>Saved</button>}
        <button className={`chip ${mode === 'draw' ? 'on' : ''}`} onClick={() => setMode('draw')}>Draw</button><button className={`chip ${mode === 'type' ? 'on' : ''}`} onClick={() => setMode('type')}>Type</button></div>
      {mode === 'saved' && saved.map(sig => <button key={sig.id} className="card" style={{ cursor: 'pointer', textAlign: 'left' }} onClick={() => onSave(sig)}><SigView sig={sig} /></button>)}
      {mode === 'draw' && <><canvas ref={cv} width={500} height={160} style={{ border: '1px solid var(--edge)', borderRadius: 6, background: 'var(--paper)', width: '100%', touchAction: 'none', cursor: 'crosshair' }}
        onPointerDown={e => { drawing.current = true; const c = cv.current!.getContext('2d')!; c.lineWidth = 2.5; c.lineCap = 'round'; c.strokeStyle = '#073b4c'; c.beginPath(); const r = cv.current!.getBoundingClientRect(); const [x, y] = pos(e); c.moveTo(x * (500 / r.width), y * (160 / r.height)) }}
        onPointerMove={e => { if (!drawing.current) return; const c = cv.current!.getContext('2d')!; const r = cv.current!.getBoundingClientRect(); const [x, y] = pos(e); c.lineTo(x * (500 / r.width), y * (160 / r.height)); c.stroke(); setDirty(true) }}
        onPointerUp={() => { drawing.current = false }} onPointerLeave={() => { drawing.current = false }} />
        <button className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => { cv.current!.getContext('2d')!.clearRect(0, 0, 500, 160); setDirty(false) }}>Clear</button></>}
      {mode === 'type' && <><input type="text" value={typed} onChange={e => setTyped(e.target.value)} /><div className="card sig-type">{typed}</div></>}
    </Modal>
  )
}
const SigView = ({ sig }: { sig: Signature }) => sig.kind === 'draw' ? <img src={sig.data} alt="Signature" style={{ height: 44 }} /> : <span className="sig-type">{sig.data}</span>

export function SignPage() {
  const { fileId } = useParams()
  const nav = useNavigate()
  const me = useMe()
  const s = useStore()
  const f = s.files.find(x => x.id === fileId)
  const [fields, setFields] = useState<SignField[]>([])
  const [signer, setSigner] = useState('')
  const [ftype, setFtype] = useState<SignField['type']>('signature')
  const [signers, setSigners] = useState<string[]>([])
  const [send, setSend] = useState(false)
  const [comment, setComment] = useState('')
  const [pad, setPad] = useState('')
  const [agree, setAgree] = useState(false)
  // board-only documents open only for people who can see board-only material, whatever link they followed
  if (!f || !canSeeFile(s.folders, me, f)) return <Navigate to="/documents" replace />
  const admin = can(me, 'admin')
  const req = f.sign
  const setup = !req && admin
  const iSign = !!req && req.status === 'pending' && req.signers.includes(me.id) && !req.signed.includes(me.id)
  const shown = setup ? fields : req?.fields ?? []
  const myDone = iSign && req!.fields.filter(x => x.signer === me.id).every(x => x.value)
  const upF = (fid: string, value: string) => mutate(st => { st.files.find(x => x.id === f.id)!.sign!.fields.find(x => x.id === fid)!.value = value })
  const place = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!setup || !signer || e.target !== e.currentTarget) return
    const r = e.currentTarget.getBoundingClientRect()
    setFields([...fields, { id: uid(), signer, type: ftype, x: Math.min(68, ((e.clientX - r.left) / r.width) * 100), y: Math.min(90, ((e.clientY - r.top) / r.height) * 100) }])
  }
  const clickField = (fd: SignField) => {
    if (!iSign || fd.signer !== me.id || fd.value) return
    if (fd.type === 'signature') setPad(fd.id)
    else upF(fd.id, fd.type === 'date' ? fmtDate(todayISO()) : fullName(me))
  }
  const finish = () => {
    mutate(st => { const r = st.files.find(x => x.id === f.id)!.sign!; r.signed.push(me.id); if (r.signers.every(x => r.signed.includes(x))) { r.status = 'complete'; st.files.find(x => x.id === f.id)!.versions.push({ at: nowISO(), by: me.id }) } })
    log('Signatures', `Signed ${f.name}`); toast('Signed. Thank you.'); nav('/documents')
  }
  const TYPE: Record<SignField['type'], string> = { signature: 'Signature', date: 'Date signed', name: 'Name' }
  return (
    <div className="overlay">
      <div className="overlay-bar">
        <a className="back" onClick={() => nav('/documents')}><ArrowLeft size={15} />Documents</a>
        <div className="grow center ttl">{f.name}</div>
        {req?.status === 'complete' && <Tag tone="teal"><Lock size={11} />Signed and locked</Tag>}
        {setup && <button className="btn small" disabled={!fields.length} onClick={() => { setSigners([...new Set(fields.map(x => x.signer))]); setSend(true) }}>Send for signature</button>}
        <button className="iconbtn" aria-label="Close" onClick={() => nav('/documents')}><X size={18} /></button>
      </div>
      {myDone && <div className="demo-bar" style={{ padding: '10px 18px', gap: 16 }}><b>Almost done.</b>
        <Check checked={agree} onChange={setAgree}>I agree that the signatures above are the electronic representation of my signature for all purposes.</Check>
        <button className="btn small right" disabled={!agree} onClick={finish}>Agree and finish</button></div>}
      <div className={`reader ${setup || (req && admin) ? '' : 'no-outline'}`}>
        {setup && <div className="outline stack">
          <h3>Request signatures</h3>
          <Field label="1. Select a signer"><select value={signer} onChange={e => setSigner(e.target.value)}><option value="">Choose a person</option>{s.people.filter(p => !p.removed && canSeeFile(s.folders, p, f)).map(p => <option key={p.id} value={p.id}>{fullName(p)}</option>)}</select></Field>
          <div className="field"><label>2. Choose a field</label><div className="chips">{(Object.keys(TYPE) as SignField['type'][]).map(t => <button key={t} className={`chip ${ftype === t ? 'on' : ''}`} onClick={() => setFtype(t)}>{TYPE[t]}</button>)}</div></div>
          <p className="small muted">3. Click on the page to place the field for that signer. Repeat for each signer.</p>
          {fields.length > 0 && <div className="stack tight">{fields.map(x => <div key={x.id} className="docrow"><span className="grow small">{TYPE[x.type]}: {personName(x.signer)}</span><button className="iconbtn" aria-label="Remove field" onClick={() => setFields(fields.filter(y => y.id !== x.id))}><X size={14} /></button></div>)}</div>}
        </div>}
        {req && admin && !setup && <div className="outline stack">
          <h3>Signature status</h3>
          {req.signers.map(p => <div key={p} className="row"><span className="grow">{personName(p)}</span>{req.signed.includes(p) ? <Tag tone="teal">Signed</Tag> : <Tag tone="yellow">Waiting</Tag>}</div>)}
          {req.status === 'pending' && <><button className="btn ghost small" onClick={() => sendEmail('Signature reminder', req.signers.filter(p => !req.signed.includes(p)), `Reminder: ${f.name} is waiting for your signature.`)}>Send reminder</button>
            <button className="link small" onClick={async () => { if (await confirmDialog('Cancel this signature request?', 'Pending requests are removed and any signatures already made are discarded.', 'Cancel request')) mutate(st => { delete st.files.find(x => x.id === f.id)!.sign }) }}>Cancel request</button></>}
          <p className="tiny muted">Requested by {personName(req.requestedBy)} on {fmtDate(req.at)}. When everyone has signed, the signed version replaces the original and is locked.</p>
        </div>}
        <div className="pagewrap">
          <div className="sheet" onClick={place} style={{ cursor: setup && signer ? 'copy' : undefined }}>
            <div style={{ pointerEvents: 'none' }}>
              <img src="/logos/initiative-pink.png" alt="" style={{ height: 52 }} />
              <div className="doc-title" style={{ fontSize: 26 }}>{f.name.replace(/\.[a-z]+$/i, '')}</div>
              <p className="small muted">Preview page. The uploaded document appears here in full once file storage is connected.</p>
              {Array.from({ length: 20 }, (_, i) => <div key={i} className="skel" style={{ width: `${[100, 96, 99, 91, 100, 62][i % 6]}%`, marginBottom: i % 6 === 5 ? 26 : 11 }} />)}
            </div>
            {shown.map(fd => { const mineF = fd.signer === me.id; return (
              <div key={fd.id} className={`sigfield ${fd.value ? 'done' : iSign && mineF ? 'mine' : setup ? '' : 'other'}`} style={{ left: `${fd.x}%`, top: `${fd.y}%`, height: fd.type === 'signature' ? '7%' : '4%' }} onClick={e => { e.stopPropagation(); clickField(fd) }}>
                {fd.value ? (fd.type === 'signature' ? <SigView sig={JSON.parse(fd.value)} /> : fd.value) : <>{TYPE[fd.type]}: {personName(fd.signer)}{iSign && mineF && ' (click)'}</>}
              </div>) })}
          </div>
        </div>
      </div>
      {pad && <SignaturePad onClose={() => setPad('')} onSave={sig => { upF(pad, JSON.stringify(sig)); setPad('') }} />}
      {send && <Modal title="Send for signature" onClose={() => setSend(false)} footer={<><button className="btn ghost small" onClick={() => setSend(false)}>Back</button>
        <button className="btn small" onClick={() => { mutate(st => { st.files.find(x => x.id === f.id)!.sign = { status: 'pending', fields, signers, signed: [], requestedBy: me.id, at: nowISO() } }); sendEmail('Signature request', signers, comment || `${f.name} is ready for your signature.`); log('Signatures', `Requested signatures on ${f.name}`); nav('/documents') }}>Send</button></>}>
        <Field label="Signers"><PeoplePicker value={signers} onChange={setSigners} options={s.people.filter(p => !p.removed && canSeeFile(s.folders, p, f))} /></Field>
        <Field label="Comment (optional)" hint={`${comment.length} of 500 characters`}><textarea maxLength={500} value={comment} onChange={e => setComment(e.target.value)} /></Field>
        <div className="alert info small">Each signer gets a personal link and can sign only their own fields.</div>
      </Modal>}
    </div>
  )
}
