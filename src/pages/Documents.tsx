import { useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ChevronRight, FileText, Folder as FolderIcon, GripVertical, Lock, Plus, X } from 'lucide-react'
import { can, canSeeFile, canSeeFolder, docLabels, folderBranch, isLocked, log, mutate, personName, sendEmail, toast, useMe, useStore } from '../store'
import { fmtDate, fmtDateTime, fullName, nowISO, stageIdx, todayISO, uid } from '../lib'
import { Check, DateBlock, Empty, Field, Menu, Modal, Page, PeoplePicker, Tabs, Tag, confirmDialog, rowLink, usePageTitle } from '../ui'
import type { FileDoc, SignField, Signature } from '../types'

const SORT_KEY = 'board-hub-document-sort'
// file types the document library accepts (simulated upload)
const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.rtf,.odt,.ods,.odp,.jpg,.jpeg,.png'
const ALLOWED = new RegExp(`(${ACCEPT.split(',').map(x => x.replace('.', '\\.')).join('|')})$`, 'i')
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const docsLink = (folderId: string | null, fileId?: string) => {
  const p = new URLSearchParams()
  if (folderId) p.set('folder', folderId)
  if (fileId) p.set('file', fileId)
  const q = p.toString()
  return `/documents${q ? `?${q}` : ''}`
}
export { docsLink }

export function Documents() {
  const me = useMe()
  const s = useStore()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const tab: 'gov' | 'meet' = params.get('tab') === 'meet' ? 'meet' : 'gov'
  const setTab = (t: 'gov' | 'meet') => setParams(t === 'meet' ? { tab: 'meet' } : {})
  const visible = (fid: string | null) => canSeeFolder(s.folders, me, fid)
  // the open folder lives in the address, so links, refresh and Back keep your place
  const want = params.get('folder')
  const cur = want && s.folders.some(f => f.id === want) && visible(want) ? want : null
  const setCur = (id: string | null) => setParams(id ? { folder: id } : {})
  const highlight = params.get('file')
  const [sort, setSortState] = useState<'custom' | 'date'>(() => (localStorage.getItem(SORT_KEY) === 'date' ? 'date' : 'custom'))
  const setSort = (v: 'custom' | 'date') => { setSortState(v); localStorage.setItem(SORT_KEY, v) }
  const [dlg, setDlg] = useState<null | { t: 'folder' } | { t: 'rename' | 'move' | 'versions'; file?: FileDoc; folderId?: string }>(null)
  const [name, setName] = useState('')
  const [boardOnly, setBoardOnly] = useState(false)
  const [dest, setDest] = useState('')
  const [open, setOpen] = useState('')
  const [q, setQ] = useState('')
  const [drag, setDrag] = useState('')
  const [verFor, setVerFor] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const verRef = useRef<HTMLInputElement>(null)
  const admin = can(me, 'admin')
  const folders = s.folders.filter(f => f.parentId === cur && visible(f.id))
  const files = s.files.filter(f => f.folderId === cur && canSeeFile(s.folders, me, f))
  if (sort === 'date') files.sort((a, b) => b.at.localeCompare(a.at))
  const custom = admin && sort === 'custom'
  const crumbs: { id: string | null; name: string }[] = []
  for (let f = s.folders.find(x => x.id === cur); f && crumbs.length < 50; f = s.folders.find(x => x.id === f!.parentId)) crumbs.unshift({ id: f.id, name: f.name })
  const curName = crumbs.length ? crumbs[crumbs.length - 1].name : 'All documents'
  useEffect(() => { if (highlight) document.getElementById(`doc-${highlight}`)?.scrollIntoView({ block: 'center' }) }, [highlight])
  const countIn = (fid: string) => { const br = folderBranch(s.folders, fid); return s.files.filter(x => x.folderId && br.has(x.folderId) && canSeeFile(s.folders, me, x)).length }
  const copy = (path: string) => { navigator.clipboard?.writeText(location.origin + path); toast('Link copied. Only people with access can open it.') }
  const save = () => {
    if (!dlg) return
    if (dlg.t === 'folder') { mutate(st => { st.folders.push({ id: uid(), parentId: cur, name, boardOnly }) }); log('Documents', `Added folder ${name}${boardOnly ? ' (board only)' : ''}`) }
    if (dlg.t === 'rename') {
      const old = dlg.file ? dlg.file.name : s.folders.find(f => f.id === dlg.folderId)?.name
      if (dlg.file && isLocked(dlg.file)) return setDlg(null)
      mutate(st => { const x = dlg.file ? st.files.find(f => f.id === dlg.file!.id) : st.folders.find(f => f.id === dlg.folderId); if (x) x.name = name })
      if (old !== name) log('Documents', `Renamed ${dlg.file ? 'document' : 'folder'} ${old} to ${name}`)
    }
    if (dlg.t === 'move') {
      const to = dest || null
      const toName = to ? s.folders.find(f => f.id === to)?.name : 'All documents'
      if (dlg.file) {
        mutate(st => { st.files.find(f => f.id === dlg.file!.id)!.folderId = to })
        log('Documents', `Moved ${dlg.file.name} to ${toName}`)
      } else if (dlg.folderId && !(to && folderBranch(s.folders, dlg.folderId).has(to))) {
        mutate(st => { st.folders.find(f => f.id === dlg.folderId)!.parentId = to })
        log('Documents', `Moved folder ${s.folders.find(f => f.id === dlg.folderId)?.name} to ${toName}`)
      }
    }
    setDlg(null)
  }
  const upload = (list: File[]) => {
    const ok = list.filter(x => ALLOWED.test(x.name))
    const skipped = list.length - ok.length
    const added: string[] = [], versioned: string[] = []
    mutate(st => ok.forEach(file => {
      const same = st.files.find(x => x.folderId === cur && x.name.toLowerCase() === file.name.toLowerCase())
      // a file with the same name becomes a new version, unless the existing one is in a signing process
      if (same && !same.sign) { same.versions.push({ at: nowISO(), by: st.userId }); same.at = nowISO(); same.by = st.userId; versioned.push(same.name); return }
      let n = file.name
      const dot = n.lastIndexOf('.')
      for (let i = 2; st.files.some(x => x.folderId === cur && x.name.toLowerCase() === n.toLowerCase()); i++) n = `${file.name.slice(0, dot)} (${i})${file.name.slice(dot)}`
      st.files.push({ id: uid(), folderId: cur, name: n, pages: 3, size: '0.6 MB', by: st.userId, at: nowISO(), versions: [{ at: nowISO(), by: st.userId }] })
      added.push(n)
    }))
    added.forEach(n => log('Documents', `Uploaded ${n} to ${curName}`))
    versioned.forEach(n => log('Documents', `Uploaded a new version of ${n}`))
    const parts = [added.length && `${plural(added.length, 'document')} uploaded`, versioned.length && `${plural(versioned.length, 'document')} with the same name added as a new version`,
      skipped && `${plural(skipped, 'file')} skipped because that file type is not accepted`].filter(Boolean)
    toast(parts.length ? `${parts.join('. ')}.` : 'Nothing was uploaded.')
  }
  const newVersion = () => {
    const f = s.files.find(x => x.id === verFor)
    if (!f || f.sign) return
    mutate(st => { const x = st.files.find(y => y.id === f.id)!; x.versions.push({ at: nowISO(), by: st.userId }); x.at = nowISO(); x.by = st.userId })
    log('Documents', `Uploaded a new version of ${f.name}`); toast('New version uploaded')
  }
  const delFile = async (f: FileDoc) => {
    if (isLocked(f)) return
    if (await confirmDialog('Delete this document?', `"${f.name}" and its earlier versions will be removed.${f.sign ? ' Its signature request is cancelled.' : ''}`, 'Delete')) {
      mutate(st => { st.files = st.files.filter(x => x.id !== f.id) }); log('Documents', `Deleted ${f.name}`)
    }
  }
  const delFolder = async (id: string, n: string) => {
    const br = folderBranch(s.folders, id)
    const inside = s.files.filter(x => x.folderId && br.has(x.folderId))
    if (inside.some(x => x.sign)) { toast('This folder holds signed documents or documents waiting for signatures. Move them out before deleting the folder.'); return }
    const subs = br.size - 1
    if (await confirmDialog('Delete this folder?', `"${n}" and everything inside it will be removed: ${plural(subs, 'subfolder')} and ${plural(inside.length, 'document')}.`, 'Delete')) {
      mutate(st => { st.folders = st.folders.filter(x => !br.has(x.id)); st.files = st.files.filter(x => !(x.folderId && br.has(x.folderId))) })
      log('Documents', `Deleted folder ${n} with ${plural(subs, 'subfolder')} and ${plural(inside.length, 'document')}`)
    }
  }
  // custom order: the folder's files keep their slots in storage and are refilled in the new order
  const reorder = (id: string, to: number) => {
    const ids = files.map(f => f.id)
    const from = ids.indexOf(id)
    if (from < 0 || to < 0 || to >= ids.length || from === to) return
    ids.splice(to, 0, ...ids.splice(from, 1))
    const set = new Set(ids)
    mutate(st => { const byId = new Map(st.files.map(f => [f.id, f])); let k = 0; st.files = st.files.map(f => (set.has(f.id) ? byId.get(ids[k++])! : f)) })
    log('Documents', `Changed the order of documents in ${curName}`)
  }
  const needle = q.trim().toLowerCase()
  const meetings = s.meetings.filter(m => (can(me, 'manage') || m.attendees.includes(me.id)) && stageIdx(m.stage) >= (can(me, 'manage') ? 1 : 2)).sort((a, b) => b.date.localeCompare(a.date))
    .map(m => { const labels = docLabels(m, s.meetings); return { m, docs: m.sections.flatMap(sec => sec.items.flatMap(it => it.docs.map(d => ({ d, label: labels[d.id] })))).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true })) } })
    .filter(({ m, docs }) => !needle || m.title.toLowerCase().includes(needle) || docs.some(({ d }) => d.name.toLowerCase().includes(needle)))

  return (
    <Page title="Documents" actions={tab === 'gov' && <>
      <select aria-label="Sort" value={sort} onChange={e => setSort(e.target.value as 'custom')} style={{ width: 160 }}><option value="custom">Custom order</option><option value="date">By date</option></select>
      {admin && <Menu trigger={<button className="btn"><Plus size={16} />Add folder or files</button>} items={[{ label: 'Add folder', onClick: () => { setName(''); setBoardOnly(false); setDlg({ t: 'folder' }) } }, { label: 'Upload files', onClick: () => fileRef.current?.click() }]} />}</>}>
      <input ref={fileRef} type="file" hidden multiple accept={ACCEPT} onChange={e => { upload([...(e.target.files ?? [])]); e.target.value = '' }} />
      <input ref={verRef} type="file" hidden accept={ACCEPT} onChange={e => { if (e.target.files?.length) newVersion(); e.target.value = ''; setVerFor('') }} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'gov', label: 'Governance documents' }, { id: 'meet', label: 'Meeting documents' }]} />
      {tab === 'gov' ? (
        <div className="card flush pop">
          <div className="card-h"><div className="row wrap" style={{ gap: 6 }}>
            <button className="link" onClick={() => setCur(null)}>All documents</button>
            {crumbs.map(c => <span key={c.id} className="row wrap-any" style={{ gap: 6 }}><ChevronRight size={14} /><button className="link" onClick={() => setCur(c.id)}>{c.name}</button></span>)}</div></div>
          {folders.map(f => (
            <div key={f.id} className="lrow click" {...rowLink(() => setCur(f.id))}>
              <FolderIcon size={20} fill="var(--yellow)" style={{ flex: 'none' }} /><div className="grow title">{f.name}</div>
              {f.boardOnly && <Tag tone="violet"><Lock size={11} />Board only</Tag>}
              <span className="small muted nowrap">{plural(countIn(f.id), 'file')}</span>
              <Menu label={f.name} items={[{ label: 'Open', onClick: () => setCur(f.id) }, { label: 'Copy link', onClick: () => copy(docsLink(f.id)) }, ...(admin ? [{ label: 'Rename', onClick: () => { setName(f.name); setDlg({ t: 'rename', folderId: f.id }) } }, { label: 'Move to folder', onClick: () => { setDest(''); setDlg({ t: 'move', folderId: f.id }) } }, 'sep' as const, { label: 'Delete', danger: true, onClick: () => delFolder(f.id, f.name) }] : [])]} />
            </div>))}
          {files.map((f, i) => (
            <div key={f.id} id={`doc-${f.id}`} className={`lrow ${drag === f.id ? 'dragging' : ''}`} style={highlight === f.id ? { background: 'var(--tint-blue)' } : undefined}
              draggable={custom} onDragStart={() => setDrag(f.id)} onDragEnd={() => setDrag('')} onDragOver={e => custom && drag && e.preventDefault()}
              onDrop={() => { if (drag) reorder(drag, i); setDrag('') }}>
              {custom && <span className="grip" title="Drag to change the order" aria-hidden="true"><GripVertical size={15} /></span>}
              <FileText size={20} style={{ flex: 'none' }} /><div className="grow"><div className="title">{f.name}</div><div className="small muted">{personName(f.by)} · {fmtDate(f.at)} · {f.size}{f.versions.length > 1 ? ` · version ${f.versions.length}` : ''}</div></div>
              {f.sign?.status === 'complete' && <Tag tone="teal"><Lock size={11} />Signed</Tag>}
              {f.sign?.status === 'pending' && <Tag tone="yellow">Signatures {f.sign.signed.length} of {f.sign.signers.length}</Tag>}
              {f.sign?.status === 'pending' && f.sign.signers.includes(me.id) && !f.sign.signed.includes(me.id) && <button className="btn small" onClick={() => nav(`/documents/sign/${f.id}`)}>Sign</button>}
              <Menu label={f.name} items={[{ label: 'Open', onClick: () => nav(`/documents/sign/${f.id}`) }, { label: 'Copy link', onClick: () => copy(`/documents/sign/${f.id}`) },
                { label: 'Download', disabled: !s.settings.allowDownload, hint: 'Downloads are turned off', onClick: () => { toast(`${f.name} downloaded${s.settings.watermark ? `, watermarked for ${fullName(me)}` : ''}`); log('Documents', `Downloaded ${f.name}`) } },
                { label: 'Versions', onClick: () => setDlg({ t: 'versions', file: f }) },
                ...(admin ? [
                  { label: 'Upload new version', disabled: !!f.sign, hint: isLocked(f) ? 'Signed documents are locked' : 'Signatures are in progress. Cancel the request first.', onClick: () => { setVerFor(f.id); verRef.current?.click() } },
                  { label: 'Rename', disabled: isLocked(f), hint: 'Signed documents are locked', onClick: () => { setName(f.name); setDlg({ t: 'rename', file: f }) } },
                  { label: 'Move to folder', onClick: () => { setDest(f.folderId ?? ''); setDlg({ t: 'move', file: f }) } },
                  ...(custom ? [{ label: 'Move up', disabled: i === 0, onClick: () => reorder(f.id, i - 1) }, { label: 'Move down', disabled: i === files.length - 1, onClick: () => reorder(f.id, i + 1) }] : []),
                  { label: f.sign ? 'Signature status' : 'Request signatures', onClick: () => nav(`/documents/sign/${f.id}`) }, 'sep' as const,
                  { label: 'Delete', danger: true, disabled: isLocked(f), hint: 'Signed documents are locked', onClick: () => delFile(f) }] : [])]} />
            </div>))}
          {folders.length + files.length === 0 && <Empty title="This folder is empty">{admin ? 'Add a folder or upload files.' : 'Nothing has been added here yet.'}</Empty>}
        </div>
      ) : (
        <>
          <input type="search" placeholder="Search meetings and documents" aria-label="Search meetings and documents" value={q} onChange={e => setQ(e.target.value)} style={{ marginBottom: 16, maxWidth: 360 }} />
          <div className="card flush pop">
            {meetings.map(({ m, docs }) => {
              const hits = needle && !m.title.toLowerCase().includes(needle) ? docs.filter(({ d }) => d.name.toLowerCase().includes(needle)) : docs
              const isOpen = open === m.id || (!!needle && hits.length < docs.length)
              const openDoc = () => nav(m.pack ? `/meetings/${m.id}/pack` : `/meetings/${m.id}/view/agenda`)
              return (
              <div key={m.id}>
                <div className="lrow wrap-sm"><DateBlock date={m.date} /><div className="grow"><div className="title">{m.title}</div>
                  <button className="link small" aria-expanded={isOpen} onClick={() => setOpen(open === m.id ? '' : m.id)}>{plural(docs.length, 'agenda document')}</button></div>
                  <button className="btn ghost small flat" onClick={() => nav(`/meetings/${m.id}/view/agenda`)}>Agenda</button>
                  {m.pack && <button className="btn ghost small flat" onClick={() => nav(`/meetings/${m.id}/pack`)}>Board pack</button>}
                  {stageIdx(m.stage) >= 3 && <button className="btn ghost small flat" onClick={() => nav(`/meetings/${m.id}/view/minutes`)}>Minutes</button>}</div>
                {isOpen && (open === m.id ? docs : hits).map(({ d, label }) => (
                  <button key={d.id} className="lrow click subdoc" onClick={openDoc} title={m.pack ? 'Open in the board pack' : 'Open the agenda'}>
                    <span className="docrow" style={{ border: 0, padding: 0, background: 'none' }}><span className="lab">{label}</span></span>
                    <span className="grow"><span className="small bold">{d.name}</span><span className="tiny muted" style={{ display: 'block' }}>{personName(d.by)} · {fmtDate(d.at)}</span></span><span className="tiny muted">{d.size}</span>
                  </button>))}
              </div>) })}
            {meetings.length === 0 && (needle ? <Empty title="Nothing matches that search">Try another meeting title or document name.</Empty> : <Empty title="No meeting documents">Papers appear here once agendas are published.</Empty>)}
          </div>
        </>
      )}
      {dlg && dlg.t !== 'versions' && <Modal title={dlg.t === 'folder' ? 'Add a folder' : dlg.t === 'rename' ? 'Rename' : 'Move to folder'} onClose={() => setDlg(null)}
        footer={<><button className="btn ghost small" onClick={() => setDlg(null)}>Cancel</button><button className="btn small" disabled={dlg.t !== 'move' && !name.trim()} onClick={save}>Save</button></>}>
        {dlg.t !== 'move' && <Field label="Name"><input type="text" maxLength={256} autoFocus value={name} onChange={e => setName(e.target.value)} /></Field>}
        {dlg.t === 'folder' && <Check checked={boardOnly} onChange={setBoardOnly}><b>Board only.</b> Visible to board members, the Chair and the Company Secretary. Management and guests cannot see it.</Check>}
        {dlg.t === 'move' && <Field label="Destination" hint={dlg.folderId ? 'A folder cannot move into itself or into one of its own subfolders.' : undefined}><select value={dest} onChange={e => setDest(e.target.value)}><option value="">All documents (top level)</option>
          {s.folders.filter(f => !(dlg.folderId && folderBranch(s.folders, dlg.folderId).has(f.id)) && visible(f.id)).map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></Field>}
      </Modal>}
      {dlg?.t === 'versions' && dlg.file && <Modal title="Versions" onClose={() => setDlg(null)}>
        <p className="bold wrap-any">{dlg.file.name}</p>
        {[...dlg.file.versions].reverse().map((v, i, arr) => <div key={i} className="row wrap"><Tag tone={i === 0 ? 'teal' : 'soft'}>Version {arr.length - i}</Tag><span className="grow">{fmtDateTime(v.at)} by {personName(v.by)}{v.label ? `. ${v.label}` : ''}{i === 0 ? ' (current)' : ''}</span>
          <button className="btn ghost small" disabled={!s.settings.allowDownload} title={s.settings.allowDownload ? undefined : 'Downloads are turned off'} onClick={() => { toast(`Version ${arr.length - i} of ${dlg.file!.name} downloaded`); log('Documents', `Downloaded version ${arr.length - i} of ${dlg.file!.name}`) }}>Download</button></div>)}
      </Modal>}
    </Page>
  )
}

// ---------- electronic signatures ----------
function SignaturePad({ onSave, onClose }: { onSave: (sig: Signature) => void; onClose: () => void }) {
  const me = useMe()
  const saved = useStore(s => s.signatures[me.id]) ?? []
  const [mode, setMode] = useState<'saved' | 'draw' | 'type' | 'image'>(saved.length ? 'saved' : 'draw')
  const [typed, setTyped] = useState(fullName(me))
  const [img, setImg] = useState('')
  const [dirty, setDirty] = useState(false)
  const [remember, setRemember] = useState(true)
  const cv = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const pos = (e: React.PointerEvent) => { const r = cv.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const }
  // saving is the signer's choice, and an identical signature is never saved twice
  const keep = (sig: Signature) => {
    if (remember) mutate(s => { const list = (s.signatures[me.id] ??= []); if (!list.some(x => x.kind === sig.kind && x.data === sig.data)) list.push(sig) })
    onSave(sig)
  }
  const pickImage = (file?: File) => { if (!file) return; const r = new FileReader(); r.onload = () => setImg(String(r.result)); r.readAsDataURL(file) }
  return (
    <Modal title="Your signature" onClose={onClose} footer={<><button className="btn ghost small" onClick={onClose}>Cancel</button>
      {mode === 'draw' && <button className="btn small" disabled={!dirty} onClick={() => keep({ id: uid(), kind: 'draw', data: cv.current!.toDataURL() })}>Use this signature</button>}
      {mode === 'type' && <button className="btn small" disabled={!typed.trim()} onClick={() => keep({ id: uid(), kind: 'type', data: typed.trim() })}>Use this signature</button>}
      {mode === 'image' && <button className="btn small" disabled={!img} onClick={() => keep({ id: uid(), kind: 'image', data: img })}>Use this signature</button>}</>}>
      <div className="chips">{saved.length > 0 && <button className={`chip ${mode === 'saved' ? 'on' : ''}`} onClick={() => setMode('saved')}>Saved</button>}
        <button className={`chip ${mode === 'draw' ? 'on' : ''}`} onClick={() => setMode('draw')}>Draw</button>
        <button className={`chip ${mode === 'image' ? 'on' : ''}`} onClick={() => setMode('image')}>Upload an image</button>
        <button className={`chip ${mode === 'type' ? 'on' : ''}`} onClick={() => setMode('type')}>Type</button></div>
      {mode === 'saved' && saved.map(sig => <div key={sig.id} className="row"><button className="card grow" style={{ cursor: 'pointer', textAlign: 'left' }} onClick={() => onSave(sig)}><SigView sig={sig} /></button>
        <button className="iconbtn" aria-label="Remove this saved signature" onClick={() => mutate(s => { s.signatures[me.id] = (s.signatures[me.id] ?? []).filter(x => x.id !== sig.id) })}><X size={15} /></button></div>)}
      {mode === 'draw' && <><canvas ref={cv} width={500} height={160} style={{ border: '1px solid var(--edge)', borderRadius: 6, background: 'var(--paper)', width: '100%', touchAction: 'none', cursor: 'crosshair' }}
        onPointerDown={e => { drawing.current = true; const c = cv.current!.getContext('2d')!; c.lineWidth = 2.5; c.lineCap = 'round'; c.strokeStyle = '#073b4c'; c.beginPath(); const r = cv.current!.getBoundingClientRect(); const [x, y] = pos(e); c.moveTo(x * (500 / r.width), y * (160 / r.height)) }}
        onPointerMove={e => { if (!drawing.current) return; const c = cv.current!.getContext('2d')!; const r = cv.current!.getBoundingClientRect(); const [x, y] = pos(e); c.lineTo(x * (500 / r.width), y * (160 / r.height)); c.stroke(); setDirty(true) }}
        onPointerUp={() => { drawing.current = false }} onPointerLeave={() => { drawing.current = false }} />
        <button className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => { cv.current!.getContext('2d')!.clearRect(0, 0, 500, 160); setDirty(false) }}>Clear</button></>}
      {mode === 'image' && <><Field label="Image of your signature" hint="A PNG or JPEG file, ideally on a white or clear background."><input type="file" accept="image/png,image/jpeg" onChange={e => pickImage(e.target.files?.[0])} /></Field>
        {img && <div className="card"><img src={img} alt="Uploaded signature" style={{ maxHeight: 80, maxWidth: '100%' }} /></div>}</>}
      {mode === 'type' && <><input type="text" aria-label="Type your name" value={typed} onChange={e => setTyped(e.target.value)} /><div className="card sig-type">{typed}</div></>}
      {mode !== 'saved' && <Check checked={remember} onChange={setRemember}>Save this signature for next time</Check>}
    </Modal>
  )
}
const SigView = ({ sig }: { sig: Signature }) => sig.kind === 'type' ? <span className="sig-type">{sig.data}</span> : <img src={sig.data} alt="Signature" style={{ maxHeight: '100%', maxWidth: '100%' }} />

// each signer's fields get their own colour while fields are placed, so they are easy to tell apart
const SIGNER_COLOURS = ['#073b4c', '#7b3fc4', '#8a4b08', '#2c6e8f', '#5b6b2e', '#8c2f5d']
const TYPE: Record<SignField['type'], string> = { signature: 'Signature', date: 'Date signed', name: 'Name' }
const size = (fd: SignField) => ({ w: fd.w ?? 30, h: fd.h ?? (fd.type === 'signature' ? 7 : 4) })
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function SignPage() {
  const { fileId } = useParams()
  const nav = useNavigate()
  const me = useMe()
  const s = useStore()
  const f = s.files.find(x => x.id === fileId)
  usePageTitle(f?.name)
  // fields placed while setting up a request are kept as a draft on this device, so a refresh or Back does not lose them
  const draftKey = `board-hub-sign-draft-${fileId}`
  const [fields, setFields] = useState<SignField[]>(() => { try { return JSON.parse(sessionStorage.getItem(draftKey) ?? '[]') } catch { return [] } })
  useEffect(() => { if (fields.length) sessionStorage.setItem(draftKey, JSON.stringify(fields)); else sessionStorage.removeItem(draftKey) }, [fields, draftKey])
  const [signer, setSigner] = useState('')
  const [ftype, setFtype] = useState<SignField['type']>('signature')
  const [signers, setSigners] = useState<string[]>([])
  const [send, setSend] = useState(false)
  const [greeting, setGreeting] = useState('Dear')
  const [nameTok, setNameTok] = useState<'first name' | 'full name'>('first name')
  const [comment, setComment] = useState('')
  const [pad, setPad] = useState('')
  const [agree, setAgree] = useState(false)
  // a signer's entries stay a private draft until they agree and finish
  const [vals, setVals] = useState<Record<string, string>>({})
  const moving = useRef<null | { id: string; mode: 'move' | 'size'; x0: number; y0: number; w: number; h: number; fx: number; fy: number; fw: number; fh: number }>(null)
  // board-only documents open only for people who can see board-only material, whatever link they followed
  if (!f || !canSeeFile(s.folders, me, f)) return <Navigate to="/documents" replace />
  const admin = can(me, 'admin')
  const req = f.sign
  const setup = !req && admin
  const iSign = !!req && req.status === 'pending' && req.signers.includes(me.id) && !req.signed.includes(me.id)
  const shown: SignField[] = setup ? fields : (req?.fields ?? []).map(x => (!x.value && iSign && x.signer === me.id && vals[x.id] ? { ...x, value: vals[x.id] } : x))
  const myFields = iSign ? req!.fields.filter(x => x.signer === me.id) : []
  const myDone = iSign && myFields.some(x => x.type === 'signature') && myFields.every(x => x.value || vals[x.id])
  const back = () => nav(`/documents${f.folderId ? `?folder=${f.folderId}` : ''}`)
  const fieldSigners = [...new Set(fields.map(x => x.signer))]
  const colour = (p: string) => SIGNER_COLOURS[Math.max(0, fieldSigners.indexOf(p)) % SIGNER_COLOURS.length]
  const place = (e: React.MouseEvent<HTMLDivElement>, page: number) => {
    if (!setup || !signer || e.target !== e.currentTarget) return
    const r = e.currentTarget.getBoundingClientRect()
    const fd: SignField = { id: uid(), signer, type: ftype, page, x: 0, y: 0 }
    const { w, h } = size(fd)
    setFields([...fields, { ...fd, w, h, x: clamp(((e.clientX - r.left) / r.width) * 100, 0, 100 - w), y: clamp(((e.clientY - r.top) / r.height) * 100, 0, 100 - h) }])
  }
  const update = (id: string, patch: Partial<SignField>) => setFields(list => list.map(x => (x.id === id ? { ...x, ...patch } : x)))
  const startMove = (e: React.PointerEvent, fd: SignField, mode: 'move' | 'size') => {
    if (!setup) return
    e.stopPropagation(); e.preventDefault()
    const sheet = (e.currentTarget as HTMLElement).closest('.sheet')!.getBoundingClientRect()
    const { w, h } = size(fd)
    moving.current = { id: fd.id, mode, x0: e.clientX, y0: e.clientY, w: sheet.width, h: sheet.height, fx: fd.x, fy: fd.y, fw: w, fh: h };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const onMove = (e: React.PointerEvent) => {
    const m = moving.current
    if (!m) return
    const dx = ((e.clientX - m.x0) / m.w) * 100, dy = ((e.clientY - m.y0) / m.h) * 100
    if (m.mode === 'move') update(m.id, { x: clamp(m.fx + dx, 0, 100 - m.fw), y: clamp(m.fy + dy, 0, 100 - m.fh) })
    else { const w = clamp(m.fw + dx, 10, 100 - m.fx), h = clamp(m.fh + dy, 3, Math.min(30, 100 - m.fy)); update(m.id, { w, h }) }
  }
  const keyMove = (e: React.KeyboardEvent, fd: SignField) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!setup || !d) return
    e.preventDefault()
    const { w, h } = size(fd)
    if (e.shiftKey) update(fd.id, { w: clamp(w + d[0], 10, 100 - fd.x), h: clamp(h + d[1], 3, Math.min(30, 100 - fd.y)) })
    else update(fd.id, { x: clamp(fd.x + d[0], 0, 100 - w), y: clamp(fd.y + d[1], 0, 100 - h) })
  }
  const clickField = (fd: SignField) => {
    if (!iSign || fd.signer !== me.id || req!.fields.find(x => x.id === fd.id)?.value) return
    if (vals[fd.id]) { const v = { ...vals }; delete v[fd.id]; setVals(v); setAgree(false); return }
    if (fd.type === 'signature') setPad(fd.id)
    else setVals({ ...vals, [fd.id]: fd.type === 'date' ? fmtDate(todayISO()) : fullName(me) })
  }
  const finish = () => {
    let complete = false
    mutate(st => {
      const x = st.files.find(y => y.id === f.id)!, r = x.sign!
      r.fields.forEach(fd => { if (fd.signer === me.id && vals[fd.id]) fd.value = vals[fd.id] })
      r.signed.push(me.id)
      if (r.signers.every(p => r.signed.includes(p))) {
        complete = true
        r.status = 'complete'; r.completedAt = nowISO()
        x.versions.push({ at: nowISO(), by: me.id, label: 'Signed version, locked' }); x.at = nowISO()
      }
    })
    log('Signatures', `Signed ${f.name}`)
    if (complete) {
      const admins = s.people.filter(p => !p.removed && can(p, 'admin') && canSeeFile(s.folders, p, f)).map(p => p.id)
      sendEmail('Signatures complete', [...new Set([req!.requestedBy, ...admins])], `Everyone has signed ${f.name}. The signed version now replaces the original and is locked.`)
      log('Signatures', `All signatures complete on ${f.name}. The signed version replaces the original and is locked.`)
    }
    toast(complete ? 'Signed. Everyone has now signed, and the document is locked.' : 'Signed. Thank you.'); back()
  }
  const remindedToday = !!req?.remindedAt && req.remindedAt.slice(0, 10) === todayISO()
  const remind = () => {
    if (!req || remindedToday) return
    const waiting = req.signers.filter(p => !req.signed.includes(p))
    mutate(st => { st.files.find(x => x.id === f.id)!.sign!.remindedAt = nowISO() })
    sendEmail('Signature reminder', waiting, `Reminder: ${f.name} is waiting for your signature.`)
    log('Signatures', `Sent a signature reminder for ${f.name} to ${plural(waiting.length, 'person', 'people')}`)
  }
  const cancel = async () => {
    if (!req || !await confirmDialog('Cancel this signature request?', 'Pending requests are removed and any signatures already made are discarded. Signers are told by email.', 'Cancel request')) return
    mutate(st => { delete st.files.find(x => x.id === f.id)!.sign })
    sendEmail('Signature request cancelled', req.signers, `The signature request for ${f.name} has been cancelled. You do not need to do anything.`)
    log('Signatures', `Cancelled the signature request on ${f.name}`)
  }
  // signers chosen in the Send dialog: only people who have fields, and removing someone removes their fields
  const keepFields = fields.filter(x => signers.includes(x.signer))
  const noSig = signers.filter(p => !keepFields.some(x => x.signer === p && x.type === 'signature'))
  const dropped = fieldSigners.filter(p => !signers.includes(p))
  const message = `${greeting.trim() || 'Dear'} {${nameTok}},\n\n${f.name} is ready for your signature.${comment.trim() ? `\n\n${comment.trim()}` : ''}`
  const doSend = () => {
    if (!signers.length || noSig.length) return
    mutate(st => { st.files.find(x => x.id === f.id)!.sign = { status: 'pending', fields: keepFields, signers, signed: [], requestedBy: me.id, at: nowISO() } })
    sendEmail('Signature request', signers, message)
    log('Signatures', `Requested signatures on ${f.name} from ${signers.map(p => personName(p)).join(', ')}`)
    setFields([]); sessionStorage.removeItem(draftKey); back()
  }
  const pages = Math.max(1, f.pages || 1)
  return (
    <div className="overlay">
      <div className="overlay-bar">
        <button type="button" className="back" onClick={back}><ArrowLeft size={15} />Back to documents</button>
        <h1 className="grow center ttl">{f.name}</h1>
        {req?.status === 'complete' && <Tag tone="teal"><Lock size={11} />Signed and locked</Tag>}
        {setup && <button className="btn small" disabled={!fields.some(x => x.type === 'signature')} title={fields.some(x => x.type === 'signature') ? undefined : 'Place at least one signature field'} onClick={() => { setSigners(fieldSigners); setSend(true) }}>Send for signature</button>}
        <button className="iconbtn" aria-label="Close" onClick={back}><X size={18} /></button>
      </div>
      {myDone && <div className="demo-bar sign-bar"><b>Almost done.</b>
        <Check checked={agree} onChange={setAgree}>I agree that the signatures above are the electronic representation of my signature for all purposes.</Check>
        <button className="btn small right" disabled={!agree} onClick={finish}>Agree and finish</button></div>}
      {iSign && !myDone && <div className="demo-bar sign-bar">Fill in each of your fields to sign. Nothing is shared until you agree and finish.</div>}
      <div className={`reader ${setup || (req && admin) ? '' : 'no-outline'}`}>
        {setup && <div className="outline stack">
          <h2 className="h3">Request signatures</h2>
          <Field label="1. Select a signer"><select value={signer} onChange={e => setSigner(e.target.value)}><option value="">Choose a person</option>{s.people.filter(p => !p.removed && canSeeFile(s.folders, p, f)).map(p => <option key={p.id} value={p.id}>{fullName(p)}</option>)}</select></Field>
          <div className="field"><label>2. Choose a field</label><div className="chips">{(Object.keys(TYPE) as SignField['type'][]).map(t => <button key={t} className={`chip ${ftype === t ? 'on' : ''}`} onClick={() => setFtype(t)}>{TYPE[t]}</button>)}</div></div>
          <p className="small muted">3. Click on any page to place the field for that signer. Drag a field to move it, or drag its corner to resize it. Each signer needs at least one signature field.</p>
          {fields.length > 0 && <div className="stack tight">{fields.map(x => <div key={x.id} className="docrow"><span className="swatch" style={{ background: colour(x.signer) }} /><span className="grow small">{TYPE[x.type]}: {personName(x.signer)}{pages > 1 ? `, page ${x.page ?? 1}` : ''}</span><button className="iconbtn" aria-label="Remove field" onClick={() => setFields(fields.filter(y => y.id !== x.id))}><X size={14} /></button></div>)}
            <button className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => setFields([])}>Remove all fields</button></div>}
        </div>}
        {req && admin && !setup && <div className="outline stack">
          <h2 className="h3">Signature status</h2>
          {req.signers.map(p => <div key={p} className="row"><span className="grow">{personName(p)}</span>{req.signed.includes(p) ? <Tag tone="teal">Signed</Tag> : <Tag tone="yellow">Waiting</Tag>}</div>)}
          {req.status === 'pending' && <><button className="btn ghost small" disabled={remindedToday} title={remindedToday ? 'A reminder was already sent today' : undefined} onClick={remind}>Send reminder</button>
            {req.remindedAt && <p className="tiny muted">Last reminder sent {fmtDateTime(req.remindedAt)}.</p>}
            <button className="link small" onClick={cancel}>Cancel request</button></>}
          <p className="tiny muted">Requested by {personName(req.requestedBy)} on {fmtDate(req.at)}. {req.status === 'complete' ? `Everyone signed by ${fmtDate(req.completedAt ?? f.at)}. The signed version replaced the original and is locked.` : 'When everyone has signed, the signed version replaces the original and is locked.'}</p>
        </div>}
        <div className="pagewrap">
          {Array.from({ length: pages }, (_, pi) => { const page = pi + 1; return (
            <div key={page} className="sheet" onClick={e => place(e, page)} style={{ cursor: setup && signer ? 'copy' : undefined }} aria-label={`Page ${page} of ${pages}`}>
              <div style={{ pointerEvents: 'none' }}>
                {page === 1 && <><img src={import.meta.env.BASE_URL + 'logos/initiative-pink.png'} alt="" style={{ height: 52 }} />
                  <div className="doc-title" style={{ fontSize: 26 }}>{f.name.replace(/\.[a-z]+$/i, '')}</div>
                  <p className="small muted">Preview page. The uploaded document appears here in full once file storage is connected.</p></>}
                {Array.from({ length: page === 1 ? 20 : 26 }, (_, i) => <div key={i} className="skel" style={{ width: `${[100, 96, 99, 91, 100, 62][i % 6]}%`, marginBottom: i % 6 === 5 ? 26 : 11 }} />)}
              </div>
              <div className="foot" style={{ pointerEvents: 'none' }}><span /><span>Page {page} of {pages}</span></div>
              {shown.filter(fd => (fd.page ?? 1) === page).map(fd => { const mineF = fd.signer === me.id; const { w, h } = size(fd); const draft = !!vals[fd.id] && !req?.fields.find(x => x.id === fd.id)?.value; return (
                <div key={fd.id} role={setup || (iSign && mineF) ? 'button' : undefined} tabIndex={setup || (iSign && mineF && !fd.value) ? 0 : undefined}
                  aria-label={`${TYPE[fd.type]} for ${personName(fd.signer)}`}
                  className={`sigfield ${fd.value && !draft ? 'done' : draft ? 'done draft' : iSign && mineF ? 'mine' : setup ? 'setup' : 'other'}`}
                  style={{ left: `${fd.x}%`, top: `${fd.y}%`, width: `${w}%`, height: `${h}%`, ...(setup ? { borderColor: colour(fd.signer), color: colour(fd.signer) } : {}) }}
                  onClick={e => { e.stopPropagation(); clickField(fd) }} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clickField(fd) } else keyMove(e, fd) }}
                  onPointerDown={e => startMove(e, fd, 'move')} onPointerMove={onMove} onPointerUp={() => { moving.current = null }}>
                  {fd.value ? (fd.type === 'signature' ? <SigView sig={JSON.parse(fd.value)} /> : fd.value) : <>{TYPE[fd.type]}: {personName(fd.signer)}{iSign && mineF && ' (click)'}</>}
                  {setup && <span className="handle" aria-hidden="true" onPointerDown={e => startMove(e, fd, 'size')} />}
                </div>) })}
            </div>) })}
        </div>
      </div>
      {pad && <SignaturePad onClose={() => setPad('')} onSave={sig => { setVals({ ...vals, [pad]: JSON.stringify(sig) }); setPad('') }} />}
      {send && <Modal title="Send for signature" onClose={() => setSend(false)} footer={<><button className="btn ghost small" onClick={() => setSend(false)}>Back</button>
        <button className="btn small" disabled={!signers.length || noSig.length > 0} onClick={doSend}>Send</button></>}>
        <Field label={`Signers (${signers.length})`} hint="Only people with fields on the document can sign. To add someone, go back and place their fields.">
          <PeoplePicker value={signers} onChange={setSigners} placeholder="Add back a signer" options={s.people.filter(p => fieldSigners.includes(p.id))} /></Field>
        {dropped.length > 0 && <div className="alert info small">The fields for {dropped.map(p => personName(p)).join(', ')} are left off the request.</div>}
        {noSig.length > 0 && <div className="alert warn small">{noSig.map(p => personName(p)).join(', ')} {noSig.length === 1 ? 'has' : 'have'} no signature field. Go back and place one, or remove them.</div>}
        {!signers.length && <div className="alert warn small">Choose at least one signer.</div>}
        <div className="grid2">
          <Field label="Greeting"><input type="text" maxLength={40} value={greeting} onChange={e => setGreeting(e.target.value)} /></Field>
          <Field label="Name"><select value={nameTok} onChange={e => setNameTok(e.target.value as 'first name')}><option value="first name">First name</option><option value="full name">Full name</option></select></Field>
        </div>
        <Field label="Comment (optional)" hint={`${comment.length} of 500 characters`}><textarea maxLength={500} value={comment} onChange={e => setComment(e.target.value)} /></Field>
        <div className="card small" style={{ whiteSpace: 'pre-line' }}><span className="tiny muted" style={{ display: 'block' }}>Preview</span>{message.replace(`{${nameTok}}`, signers[0] ? (nameTok === 'first name' ? s.people.find(p => p.id === signers[0])?.firstName ?? '' : personName(signers[0])) : `[${nameTok}]`)}</div>
        <div className="alert info small">Each signer gets a personal link and can sign only their own fields.</div>
      </Modal>}
    </div>
  )
}
