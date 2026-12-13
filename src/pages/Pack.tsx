import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ChevronLeft, ChevronRight, Download, Eraser, FileSpreadsheet, Highlighter, Lock, MessageSquare, PanelLeft, PenLine, Pencil, Printer, Search, X, ZoomIn, ZoomOut } from 'lucide-react'
import { buildPack, can, canSeeMeeting, download, itemPapers, mutate, pageKey, personName, publishAgenda, resolutionsCarriedInto, useMe, useStore, type PackPos } from '../store'
import { OUTCOME_LABEL, PURPOSE_LABEL, STAGE_LABEL, STATUS_LABEL, fmtDate, fmtDateTime, fmtLongDate, fmtMins, fmtTime, fullName, nowISO, schedule, stageIdx, stripHtml, uid } from '../lib'
import { Menu, Modal, Prose, confirmDialog, usePageTitle, anyModalOpen } from '../ui'
import type { Annotation, Interest, Meeting, Pack, PackAction, PackPage, PackSnapshot } from '../types'

/** A meeting as a document shows it: live, or frozen in a board pack. */
type MC = PackSnapshot['meeting']

const Logo = () => <img src={import.meta.env.BASE_URL + 'logos/initiative-pink.png'} alt="National Children's Theatre Initiative" style={{ height: 52 }} />

function MetaTable({ m }: { m: MC }) {
  const s = useStore()
  const loc = s.locations.find(l => l.id === m.locationId)
  const ppl = (ids: string[], board: boolean) => ids.filter(i => !!s.people.find(p => p.id === i)?.boardMember === board).map(personName).join(', ') || 'None'
  return (
    <table className="meta"><tbody>
      <tr><td>Meeting</td><td>{m.title}</td></tr>
      <tr><td>Date</td><td>{fmtLongDate(m.date)}</td></tr>
      <tr><td>Time</td><td>{fmtTime(m.start)} to {fmtTime(m.close)}</td></tr>
      <tr><td>Location</td><td>{m.remoteOnly ? 'Online' : `${loc?.name}, ${loc?.detail}`}{m.videoUrl && <div className="tiny">{m.videoUrl}</div>}</td></tr>
      <tr><td>Board members</td><td>{ppl(m.attendees, true)}</td></tr>
      <tr><td>Attendees</td><td>{[ppl(m.attendees, false), m.guests].filter(x => x && x !== 'None').join(', ') || 'None'}</td></tr>
      <tr><td>Apologies</td><td>{m.apologies.map(personName).join(', ') || 'None'}</td></tr>
    </tbody></table>
  )
}

/** The agenda. In a board pack, refs are the minutes frozen in the pack, so paper titles match the pack. */
export function AgendaBody({ m, simple, refs = [] }: { m: MC; simple?: boolean; refs?: Pick<Meeting, 'id' | 'title'>[] }) {
  const live = useStore(s => s.meetings)
  const meetings = refs.length ? [...refs, ...live] : live
  const sch = schedule(m).map
  const draft = m.stage === 'draft_agenda'
  return (
    <>
      <Logo />
      <h2 className="doc-title">{draft ? (simple ? 'Draft simple agenda' : 'Draft agenda') : simple ? 'Simple agenda' : 'Agenda'}</h2>
      <div className="bold">{m.title}</div>
      <MetaTable m={m} />
      {m.notes && <p>{m.notes}</p>}
      {m.sections.map((sec, si) => (
        <div key={sec.id}>
          <h3 className="sec-h">{si + 1}. {sec.title}</h3>
          {sec.items.map(it => (
            <div key={it.id} className="it">
              <div className="it-h"><span>{sch[it.id].num} {it.title}</span><span className="nowrap">{fmtMins(sch[it.id].start)} ({it.duration} min)</span></div>
              <div className="it-sub">{[it.presenters.map(personName).join(', '), it.purpose && PURPOSE_LABEL[it.purpose]].filter(Boolean).join(' · ')}</div>
              {!simple && it.description && <Prose html={it.description} />}
              {!simple && it.type === 'vote' && it.vote?.motion && <Prose html={it.vote.motion} />}
              {!simple && (() => { const papers = itemPapers(it, sch[it.id].num, meetings); return papers.length > 0 && <div className="tiny">Supporting documents: {papers.map(p => `${p.label} ${p.title}${p.linked ? ' (spreadsheet, linked from the board pack index)' : ''}`).join('; ')}</div> })()}
            </div>
          ))}
        </div>
      ))}
      <h3 className="sec-h">Close</h3>
      <div className="it"><div className="it-h"><span>Close the meeting</span><span>{fmtTime(m.close)}</span></div>
        {m.closeItem.nextMeetingId && <NextMeeting id={m.closeItem.nextMeetingId} />}{m.closeItem.note && <p>{m.closeItem.note}</p>}</div>
    </>
  )
}
const NextMeeting = ({ id }: { id: string }) => { const n = useStore(s => s.meetings.find(x => x.id === id)); return n ? <div className="it-sub">Next meeting: {n.title}, {fmtLongDate(n.date)}</div> : null }

export function MinutesBody({ m }: { m: MC }) {
  const sch = schedule(m).map
  // read from the meeting itself, so minutes frozen in a board pack list the actions as they were
  const raised = m.sections.flatMap(sec => sec.items.flatMap(it => it.minutes.filter(x => x.kind === 'action').map(minute => ({ minute }))))
  const title = m.stage === 'confirmed' ? 'Confirmed minutes' : m.stage === 'review' ? 'Minutes in review' : 'Draft minutes'
  // approved circular resolutions decided since the last board meeting are recorded in these minutes
  const meetings = useStore(s => s.meetings), resolutions = useStore(s => s.resolutions)
  // confirmed minutes are the official record, so they never gain a decision made after they were confirmed
  const circular = resolutionsCarriedInto({ meetings, resolutions }, m).filter(r => m.stage !== 'confirmed' || !m.confirmedOn || (r.decisionDate ?? '') <= m.confirmedOn)
  return (
    <>
      <Logo />
      <h2 className="doc-title">{title}</h2>
      <div className="bold">{m.title}</div>
      <MetaTable m={m} />
      {m.stage === 'confirmed' && <p className="small"><b>Confirmed on {fmtDate(m.confirmedOn)}.</b>{m.correction && <> Confirmed with the following corrections: {m.correction}</>}</p>}
      {m.sections.map((sec, si) => (
        <div key={sec.id}>
          <h3 className="sec-h">{si + 1}. {sec.title}</h3>
          {sec.items.map(it => (
            <div key={it.id} className="it">
              <div className="it-h"><span>{sch[it.id].num} {it.title}</span></div>
              <div className="it-sub">{it.presenters.map(personName).join(', ')}</div>
              {it.minutes.map(mi => (
                <div key={mi.id} className={`min ${mi.kind}`}>
                  {mi.kind !== 'note' && <b>{mi.kind === 'decision' ? 'Decision' : 'Action'}: {mi.title}</b>}
                  <Prose html={mi.body} />
                  {mi.kind === 'decision' && <div className="tiny">{[OUTCOME_LABEL[mi.outcome ?? ''], mi.mover && `Moved: ${personName(mi.mover)}`, mi.seconder && `Seconded: ${personName(mi.seconder)}`, fmtDate(mi.decisionDate)].filter(Boolean).join(' · ')}</div>}
                  {mi.kind === 'action' && <div className="tiny">Owner: {mi.owners?.map(personName).join(', ') || 'Unassigned'} · Due {fmtDate(mi.dueDate) || 'not set'}</div>}
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
      {circular.length > 0 && <>
        <h3 className="sec-h">Circular resolutions passed since the last meeting</h3>
        {circular.map(r => (
          <div key={r.id} className="min decision">
            <b>Decision: {r.title}</b>
            <Prose html={r.motion} />
            <div className="tiny">{[OUTCOME_LABEL[r.outcome], 'Passed by circular resolution', `Supported: ${r.ballots.filter(b => b.choice === 'support').map(b => personName(b.person)).join(', ') || 'None'}`, fmtDate(r.decisionDate)].join(' · ')}</div>
          </div>
        ))}
      </>}
      <h3 className="sec-h">Close</h3>
      <p>The meeting closed at {fmtTime(m.close)}.{m.closeItem.note && ` ${m.closeItem.note}`}</p>
      {m.closeItem.nextMeetingId && <NextMeeting id={m.closeItem.nextMeetingId} />}
      {m.closeItem.includeActions && raised.length > 0 && <>
        <h3 className="sec-h">Actions raised in this meeting</h3>
        <table className="grid"><thead><tr><th>Action</th><th>Owner</th><th>Due</th></tr></thead><tbody>
          {raised.map(a => <tr key={a.minute.id}><td>{a.minute.title}</td><td>{a.minute.owners?.map(personName).join(', ')}</td><td className="nowrap">{fmtDate(a.minute.dueDate)}</td></tr>)}</tbody></table></>}
    </>
  )
}

function InterestsBody({ rows }: { rows: Interest[] }) {
  return (<><h2 className="doc-title" style={{ fontSize: 22 }}>Register of interests</h2><p className="small">Interests of directors and officers, including actual, potential or perceived conflicts.</p>
    <table className="grid"><thead><tr><th>Person</th><th>Organisation</th><th>Nature of interest</th><th>Notified</th></tr></thead><tbody>
      {rows.map(i => <tr key={i.id}><td>{i.personId ? personName(i.personId) : i.personName}</td><td>{i.organisation}</td><td>{i.nature}</td><td className="nowrap">{fmtDate(i.notified)}</td></tr>)}
      {rows.length === 0 && <tr><td colSpan={4}>No interests were recorded when this pack was built.</td></tr>}</tbody></table></>)
}
function ActionsBody({ rows }: { rows: PackAction[] }) {
  return (<><h2 className="doc-title" style={{ fontSize: 22 }}>Action list</h2>
    <table className="grid"><thead><tr><th>Action</th><th>From</th><th>Owner</th><th>Due</th><th>Completed</th><th>Status</th></tr></thead><tbody>
      {rows.map(a => <tr key={a.id}><td><b>{a.title}</b>{a.body && <div className="tiny">{stripHtml(a.body)}</div>}</td><td>{a.from}</td><td>{a.owners.map(personName).join(', ')}</td><td className="nowrap">{fmtDate(a.dueDate)}</td><td className="nowrap">{a.status === 'done' ? fmtDate(a.completedAt) : ''}</td><td>{STATUS_LABEL[a.status ?? 'not_started']}</td></tr>)}
      {rows.length === 0 && <tr><td colSpan={6}>No actions matched the filters for this item when this pack was built.</td></tr>}</tbody></table></>)
}

/** The watermark on every page: the reader's name and the time the document was opened. */
function Watermark({ at }: { at: string }) {
  const me = useMe()
  const on = useStore(s => s.settings.watermark)
  return on ? <div className="wm">{fullName(me)}<br />{fmtDateTime(at)}<br />Confidential</div> : null
}

/** One page of the board pack, drawn from the content frozen in the pack. Uploaded papers are shown as placeholder pages in this prototype. */
function PackSheet({ pack, snap, pg, index, zoom, openedAt, onAgenda, onLink, children }: { pack: Pack; snap: PackSnapshot; pg: PackPage; index: number; zoom: number; openedAt: string; onAgenda: () => void; onLink: (i: number) => void; children?: React.ReactNode }) {
  const settings = useStore(s => s.settings)
  const pm = snap.meeting
  const item = pm.sections.flatMap(x => x.items).find(i => i.id === pg.itemId)
  const ref = pg.refId ? snap.refs[pg.refId] : undefined
  const docsIndex = useMemo(() => { const seen = new Set<string>(); return pack.pages.map((p, i) => ({ p, i })).filter(({ p }) => p.kind === 'doc' && !seen.has(p.label!) && seen.add(p.label!)) }, [pack])
  const org = settings.shortName.trim() || settings.orgName
  return (
    <div className="sheet" id={`pg-${index}`} style={{ zoom }}>
      {pg.kind === 'doc' && <div className="stamp">{item?.title} · {pg.label} · <button className="link tiny noprint" onClick={onAgenda}>Agenda</button></div>}
      {pg.kind === 'cover' && <div style={{ paddingTop: 220 }}><img src={import.meta.env.BASE_URL + 'logos/initiative-pink.png'} alt="National Children's Theatre Initiative" style={{ height: 84 }} />
        <h2 className="cover-t" style={{ fontSize: 64, marginTop: 40 }}>Board <em>pack</em></h2><div style={{ fontSize: 22, fontWeight: 600, marginTop: 18 }}>{pm.title}</div><div style={{ fontSize: 17 }}>{fmtLongDate(pm.date)}</div>
        <div className="small muted" style={{ marginTop: 40 }}>Confidential. Prepared for the board of the {settings.orgName}. Version {pack.version}, built {fmtDateTime(pack.generatedAt)}.</div></div>}
      {pg.kind === 'index' && <><h2 className="doc-title">Index</h2>
        <table className="grid"><tbody>
          {[['Cover page', 1], ['Index', 2], ['Agenda', 3]].map(([t, n]) => <tr key={t}><td>{t}</td><td style={{ textAlign: 'right' }}>{n}</td></tr>)}
          <tr><td colSpan={2} className="bold" style={{ paddingTop: 16 }}>Attached documents</td></tr>
          {docsIndex.map(({ p, i }) => <tr key={i}><td><b>{p.label}</b> {p.title}</td><td style={{ textAlign: 'right' }}>{i + 1}</td></tr>)}
          {!!pack.links?.length && <><tr><td colSpan={2} className="bold" style={{ paddingTop: 16 }}>Spreadsheets</td></tr>
            <tr><td colSpan={2} className="tiny muted">Spreadsheets are not merged into the pack. Download them here.</td></tr>
            {pack.links.map((l, i) => <tr key={l.docId}><td><b>{l.label}</b> {l.title}</td><td style={{ textAlign: 'right' }}><button className="link small" onClick={() => onLink(i)}>Download</button></td></tr>)}</>}
        </tbody></table></>}
      {pg.kind === 'agenda' && <AgendaBody m={pm} refs={Object.entries(snap.refs).map(([id, r]) => ({ id, title: r.title }))} />}
      {pg.kind === 'doc' && pg.generated === 'minutes' && ref && <MinutesBody m={ref} />}
      {pg.kind === 'doc' && pg.generated === 'interests' && <InterestsBody rows={snap.interests} />}
      {pg.kind === 'doc' && pg.generated === 'actions' && <ActionsBody rows={snap.actions[pg.itemId ?? ''] ?? []} />}
      {pg.kind === 'doc' && pg.generated && <p className="tiny muted" style={{ marginTop: 16 }}>Generated on {fmtDateTime(pack.generatedAt)}</p>}
      {pg.kind === 'doc' && !pg.generated && <>
        <h2 className="doc-title" style={{ fontSize: 24 }}>{pg.title.replace(/\.[a-z]+$/i, '')}</h2><p className="small muted">Page {pg.docPage} of this paper. Uploaded papers appear here in full once file storage is connected.</p>
        {Array.from({ length: 26 }, (_, i) => <div key={i} className="skel" style={{ width: `${[100, 96, 99, 91, 100, 62][(i + (pg.docPage ?? 0)) % 6]}%`, marginBottom: i % 6 === 5 ? 26 : 11 }} />)}</>}
      {pg.kind !== 'cover' && <Watermark at={openedAt} />}
      <div className="foot"><span>{org} · {pm.title}</span><span>Page {index + 1} of {pack.pages.length}</span></div>
      {children}
    </div>
  )
}

const COLOURS = [{ c: '#ef476f', n: 'Pink' }, { c: '#118ab2', n: 'Blue' }, { c: '#073b4c', n: 'Ink' }, { c: '#06d6a0', n: 'Green' }]
/** Private notes and drawings on one page. pk is the page's content key, so notes follow their paper when the pack is rebuilt. */
function AnnotLayer({ k, pk, tool, colour, active }: { k: string; pk: string; tool: string; colour: string; active: boolean }) {
  const list = useStore(s => s.annotations[k]?.[pk]) ?? []
  const ref = useRef<SVGSVGElement>(null)
  const [path, setPath] = useState('')
  const [pin, setPin] = useState<{ x: number; y: number; id?: string } | null>(null)
  const [text, setText] = useState('')
  const [open, setOpen] = useState('')
  const pt = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * 794, y: ((e.clientY - r.top) / r.height) * 1123 } }
  const add = (a: Annotation) => mutate(s => { ((s.annotations[k] ??= {})[pk] ??= []).push(a) })
  const remove = (id: string) => mutate(s => { if (s.annotations[k]?.[pk]) s.annotations[k][pk] = s.annotations[k][pk].filter(x => x.id !== id) })
  const save = () => {
    if (!pin) return
    if (pin.id) mutate(s => { const a = s.annotations[k]?.[pk]?.find(x => x.id === pin.id); if (a) a.text = text.trim() })
    else add({ id: uid(), tool: 'comment', colour, x: pin.x, y: pin.y, text: text.trim() })
    setPin(null)
  }
  const drawing = active && (tool === 'pen' || tool === 'highlight')
  return (
    <div className="annot" style={{ pointerEvents: active ? 'auto' : 'none', cursor: active ? (tool === 'erase' ? 'not-allowed' : 'crosshair') : undefined }}>
      <svg ref={ref} viewBox="0 0 794 1123" preserveAspectRatio="none"
        onPointerDown={e => { if (drawing) { const p = pt(e); setPath(`M${p.x.toFixed(0)} ${p.y.toFixed(0)}`); (e.target as Element).setPointerCapture(e.pointerId) } else if (active && tool === 'comment') { setPin(pt(e)); setText('') } }}
        onPointerMove={e => { if (path) { const p = pt(e); setPath(d => `${d} L${p.x.toFixed(0)} ${p.y.toFixed(0)}`) } }}
        onPointerUp={() => { if (path) { if (path.includes('L')) add({ id: uid(), tool: tool as 'pen', colour, path }); setPath('') } }}>
        {list.filter(a => a.path).map(a => <path key={a.id} d={a.path} fill="none" stroke={a.colour} strokeOpacity={a.tool === 'highlight' ? 0.35 : 1} strokeWidth={a.tool === 'highlight' ? 18 : 2.5} strokeLinecap="round" strokeLinejoin="round"
          style={{ pointerEvents: active && tool === 'erase' ? 'stroke' : 'none', cursor: 'pointer' }} onClick={() => remove(a.id)} />)}
        {path && <path d={path} fill="none" stroke={colour} strokeOpacity={tool === 'highlight' ? 0.35 : 1} strokeWidth={tool === 'highlight' ? 18 : 2.5} strokeLinecap="round" />}
      </svg>
      {list.filter(a => a.text).map(a => {
        const right = a.x! > 794 * 0.6, low = a.y! > 1123 * 0.75
        const pos: React.CSSProperties = { ...(right ? { right: `${100 - (a.x! / 794) * 100}%` } : { left: `${(a.x! / 794) * 100}%` }), ...(low ? { bottom: `${100 - (a.y! / 1123) * 100}%` } : { top: `${(a.y! / 1123) * 100}%` }), borderLeftColor: a.colour, pointerEvents: 'auto' }
        return <button key={a.id} className={`pin ${open === a.id ? 'open' : ''} ${right ? 'right' : ''}`} style={pos} title={open === a.id ? undefined : a.text}
          aria-label={active && tool === 'erase' ? `Delete note: ${a.text}` : active ? `Edit note: ${a.text}` : `Note: ${a.text}`} aria-expanded={open === a.id}
          onClick={() => { if (active && tool === 'erase') remove(a.id); else if (active) { setPin({ x: a.x!, y: a.y!, id: a.id }); setText(a.text ?? '') } else setOpen(o => o === a.id ? '' : a.id) }}>
          <MessageSquare size={12} style={{ flex: 'none', marginTop: 2 }} /><span>{a.text}</span></button>
      })}
      {pin && <Modal title={pin.id ? 'Edit your note' : 'Add a private note'} onClose={() => setPin(null)} footer={<>
        {pin.id && <button className="btn ghost small" style={{ marginRight: 'auto' }} onClick={() => { remove(pin.id!); setPin(null) }}>Delete note</button>}
        <button className="btn ghost small" onClick={() => setPin(null)}>Cancel</button>
        <button className="btn small" disabled={!text.trim()} onClick={save}>{pin.id ? 'Save note' : 'Add note'}</button></>}>
        <label className="label" htmlFor="note-text">Note</label>
        <textarea id="note-text" autoFocus value={text} placeholder="Write a note to yourself about this page" onChange={e => setText(e.target.value)} /><p className="tiny muted">Only you can see your notes, whatever anyone's access level.</p></Modal>}
    </div>
  )
}

/** Where to open the pack: the saved position when it still fits, otherwise the same paper page in the new version, otherwise the nearest page. */
function resumeAt(raw: PackPos | number | undefined, pack: Pack | undefined, old: boolean) {
  const none = { page: 0, changed: false, found: false, resumed: false }
  if (!pack || old || raw === undefined) return none
  const last = pack.pages.length - 1
  const pos: PackPos = typeof raw === 'number' ? { page: raw, version: pack.version } : raw
  const clamp = (n: number) => Math.max(0, Math.min(last, n))
  if (pos.version === pack.version) return { page: clamp(pos.page), changed: false, found: true, resumed: clamp(pos.page) > 0 }
  const byKey = pos.key ? pack.pages.findIndex(p => pageKey(p) === pos.key) : -1
  return { page: byKey >= 0 ? byKey : clamp(pos.page), changed: true, found: byKey >= 0, resumed: true }
}

export function PackReader() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const me = useMe()
  const s = useStore()
  const m = s.meetings.find(x => x.id === id)
  usePageTitle(m && `Board pack: ${m.title}`)
  const k = `${id}:${me.id}`
  // ?v= opens an earlier version, when it is still kept
  const v = Number(params.get('v') || 0)
  const old = v && m?.pack && v !== m.pack.version ? m.packHistory?.find(p => p.version === v) : undefined
  const pack = old ?? m?.pack
  const snap = useMemo(() => pack?.snap ?? (m && pack ? buildPack(m).snap! : undefined), [pack, m])
  const pages = pack?.pages ?? []
  const total = pages.length
  const [start] = useState(() => resumeAt(s.packPos[k], pack, !!old))
  // the reading position belongs to the person who opened the reader; ignore the brief moment after "Viewing as" changes
  const openedKey = useRef(k)
  const [page, setPage] = useState(start.page)
  const cur = Math.max(0, Math.min(total - 1, page))
  const [pageText, setPageText] = useState(String(cur + 1))
  const [outline, setOutline] = useState(() => window.innerWidth > 900)
  const prefs = s.readerPrefs[me.id] ?? { mode: 'single', zoom: 1 }
  const setPrefs = (p: Partial<typeof prefs>) => mutate(st => { st.readerPrefs[me.id] = { ...prefs, ...p } })
  const mode = prefs.mode
  const [annot, setAnnot] = useState(false)
  const [tool, setTool] = useState('pen')
  const [colour, setColour] = useState(COLOURS[0].c)
  const [q, setQ] = useState('')
  const [banner, setBanner] = useState(start.resumed)
  const [openedAt] = useState(nowISO)
  const [ww, setWw] = useState(0)
  const wrap = useRef<HTMLDivElement>(null)
  useEffect(() => setPageText(String(cur + 1)), [cur])
  useEffect(() => { if (pack && !old && k === openedKey.current) mutate(st => { st.packPos[k] = { page: cur, version: pack.version, key: pageKey(pack.pages[cur]) } }) }, [cur, k, pack?.version, old])
  // 'Viewed by' on the meeting page counts people who opened the board pack, not people who opened the meeting page
  const canRead = !!m?.pack && (canSeeMeeting(me, m) || can(me, 'manage'))
  useEffect(() => { if (canRead && m && !m.viewedBy.includes(me.id)) mutate(st => { st.meetings.find(x => x.id === m.id)?.viewedBy.push(me.id) }) }, [canRead, m?.id, me.id])
  useEffect(() => { const el = wrap.current; if (!el) return; const ro = new ResizeObserver(() => setWw(el.clientWidth)); ro.observe(el); return () => ro.disconnect() }, [canRead])
  // in continuous layout, open at the current page and follow the page in view
  useEffect(() => { if (mode === 'continuous') document.getElementById(`pg-${cur}`)?.scrollIntoView({ block: 'start' }) }, [mode, canRead]) // eslint-disable-line react-hooks/exhaustive-deps
  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  useEffect(() => { const h = (e: KeyboardEvent) => keys.current(e); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h) }, [])
  if (!m?.pack || !pack || !snap || !canRead) return <Navigate to={`/meetings/${id}`} />
  const pm = snap.meeting
  const sch = schedule(pm).map
  const go = (n: number) => { const p = Math.max(0, Math.min(total - 1, n)); setPage(p); if (mode === 'continuous') document.getElementById(`pg-${p}`)?.scrollIntoView({ block: 'start' }); else wrap.current?.scrollTo({ top: 0 }) }
  // two-page spreads are fixed pairs: pages 1 and 2, 3 and 4, and so on
  const spread = cur - (cur % 2)
  const prev = () => go(mode === 'double' ? spread - 2 : cur - 1)
  const next = () => go(mode === 'double' ? spread + 2 : cur + 1)
  const atStart = mode === 'double' ? spread === 0 : cur === 0
  const atEnd = mode === 'double' ? spread + 2 >= total : cur >= total - 1
  keys.current = e => {
    const t = e.target as HTMLElement
    if (anyModalOpen() || t.closest('.modal-back, .menu')) return
    // Escape leaves the reader, even from the find box
    if (e.key === 'Escape') { e.preventDefault(); nav(`/meetings/${m.id}`); return }
    if (t.closest('input, textarea, select, [contenteditable]')) return
    const map: Record<string, () => void> = { ArrowRight: next, ArrowLeft: prev, PageDown: next, PageUp: prev, Home: () => go(0), End: () => go(total - 1) }
    if (!map[e.key]) return
    e.preventDefault()
    const fwd = e.key === 'ArrowRight' || e.key === 'PageDown', back = e.key === 'ArrowLeft' || e.key === 'PageUp'
    if (!(fwd && atEnd) && !(back && atStart)) map[e.key]()
  }
  const onScroll = () => {
    if (mode !== 'continuous' || !wrap.current) return
    const top = wrap.current.getBoundingClientRect().top + 80
    let best = 0
    for (let i = 0; i < total; i++) { const el = document.getElementById(`pg-${i}`); if (!el) continue; if (el.getBoundingClientRect().top <= top) best = i; else break }
    if (best !== cur) setPage(best)
  }
  const fitZoom = ww ? Math.max(0.4, Math.min(2, +((ww - 60 - (mode === 'double' ? 24 : 0)) / (794 * (mode === 'double' ? 2 : 1))).toFixed(2))) : 1
  const zoom = prefs.fit ? fitZoom : prefs.zoom
  const commitPage = () => { const n = parseInt(pageText, 10); if (n >= 1 && n <= total) go(n - 1); else setPageText(String(cur + 1)) }

  type Entry = { label: string; title: string; first: number; last: number; link?: number }
  const groups: { title: string; entries: Entry[] }[] = [{ title: 'Front matter', entries: [] }]
  pages.forEach((p, i) => { if (p.kind !== 'doc') groups[0].entries.push({ label: '', title: p.title, first: i, last: i }) })
  const items = pm.sections.flatMap(x => x.items)
  items.forEach(it => {
    const entries: Entry[] = []
    pages.forEach((p, i) => {
      if (p.kind !== 'doc' || p.itemId !== it.id) return
      const e = entries.find(x => x.label === p.label); if (e) e.last = i; else entries.push({ label: p.label!, title: p.title, first: i, last: i })
    })
    ;(pack.links ?? []).forEach((l, li) => { if (l.itemId === it.id) entries.push({ label: l.label, title: l.title, first: -1, last: -1, link: li }) })
    if (entries.length) groups.push({ title: `${sch[it.id].num} ${it.title}`, entries })
  })
  const match = (g: string, e: Entry) => !q.trim() || `${g} ${e.label} ${e.title}`.toLowerCase().includes(q.trim().toLowerCase())
  const shown = mode === 'continuous' ? pages.map((_, i) => i) : mode === 'double' ? [spread, spread + 1].filter(i => i < total) : [cur]
  const myNotes = Object.values(s.annotations[k] ?? {}).reduce((n, a) => n + a.length, 0)
  const allowed = s.settings.allowDownload
  const what = `board pack version ${pack.version} for ${m.title}`
  const dlLink = (i: number) => { const l = pack.links![i]; download(`${l.label} ${l.title} from the ${m.title} board pack`, { spreadsheet: true }) }
  const deleteNotes = async () => {
    if (await confirmDialog('Delete all your notes in this pack?', `This removes all ${myNotes} of your private notes and drawings, on every page of this board pack. This cannot be undone.`, 'Delete my notes'))
      mutate(st => { delete st.annotations[k] })
  }
  const managePack = can(me, 'manage') && m.stage === 'published'
  const T = ({ t, icon: I, label }: { t: string; icon: typeof PenLine; label: string }) => <button className={`iconbtn ${tool === t ? 'on' : ''}`} aria-label={label} aria-pressed={tool === t} title={label} onClick={() => setTool(t)}><I size={16} /></button>
  const dlButton = <button className="btn ghost small flat" disabled={!allowed} title={allowed ? undefined : 'Downloads are turned off in Settings'}><Download size={14} />Download</button>
  return (
    <div className={`overlay ${allowed ? '' : 'print-blocked'}`}>
      <div className="overlay-bar">
        <button type="button" className="back" onClick={() => nav(`/meetings/${m.id}`)}><ArrowLeft size={15} /><span className="ellipsis">Back to {m.title} | {fmtDate(m.date)}</span></button>
        <h1 className="grow center ttl">Board pack<span className="sr-only">: {m.title}</span> {m.stage === 'confirmed' && <Lock size={14} aria-label="Locked" />}</h1>
        <span className="tiny nowrap" style={{ opacity: 0.8 }}>Version {pack.version}</span>
        <button className="iconbtn" aria-label="Close" onClick={() => nav(`/meetings/${m.id}`)}><X size={18} /></button>
      </div>
      <div className="overlay-bar light reader-tools">
        <button className={`iconbtn ${outline ? 'on' : ''}`} aria-label="Toggle outline" aria-pressed={outline} onClick={() => setOutline(o => !o)}><PanelLeft size={16} /></button>
        <span className="row" style={{ gap: 4 }}>
          <button className="iconbtn" aria-label="Previous page" disabled={atStart} onClick={prev}><ChevronLeft size={16} /></button>
          <input type="text" inputMode="numeric" aria-label="Page number" value={pageText} onChange={e => setPageText(e.target.value.replace(/\D/g, ''))} onFocus={e => e.target.select()}
            onKeyDown={e => { if (e.key === 'Enter') commitPage(); if (e.key === 'Escape') setPageText(String(cur + 1)) }} onBlur={commitPage} style={{ width: 52, padding: '4px 6px', textAlign: 'center' }} /><span className="small nowrap">of {total}</span>
          <button className="iconbtn" aria-label="Next page" disabled={atEnd} onClick={next}><ChevronRight size={16} /></button>
        </span>
        <span className="row" style={{ gap: 4 }}>
          <button className="iconbtn" aria-label="Zoom out" onClick={() => setPrefs({ fit: false, zoom: Math.max(0.5, +(zoom - 0.1).toFixed(1)) })}><ZoomOut size={16} /></button>
          <button className="link small" onClick={() => setPrefs({ fit: false, zoom: 1 })} title="Reset zoom">{Math.round(zoom * 100)}%</button>
          <button className="iconbtn" aria-label="Zoom in" onClick={() => setPrefs({ fit: false, zoom: Math.min(2, +(zoom + 0.1).toFixed(1)) })}><ZoomIn size={16} /></button>
          <button className={`btn ghost small flat ${prefs.fit ? 'on' : ''}`} aria-pressed={!!prefs.fit} onClick={() => setPrefs({ fit: !prefs.fit })}>Fit width</button>
        </span>
        <select aria-label="Page layout" value={mode} onChange={e => setPrefs({ mode: e.target.value as typeof mode })} style={{ width: 140, padding: '4px 8px' }}><option value="single">Single page</option><option value="double">Two pages</option><option value="continuous">Continuous</option></select>
        <div className="grow" />
        {annot ? <span className="row wrap" style={{ gap: 6 }}>
          <T t="pen" icon={PenLine} label="Pen" /><T t="highlight" icon={Highlighter} label="Highlighter" /><T t="comment" icon={MessageSquare} label="Note" /><T t="erase" icon={Eraser} label="Eraser" />
          {tool !== 'erase' && COLOURS.map(({ c, n }) => <button key={c} aria-label={`${n} colour`} aria-pressed={colour === c} title={n} onClick={() => setColour(c)} style={{ width: 20, height: 20, borderRadius: '50%', background: c, border: colour === c ? '3px solid var(--yellow)' : '2px solid var(--ink)', cursor: 'pointer', flex: 'none' }} />)}
          <Menu label="my notes" items={[{ label: `Delete my notes (${myNotes})`, danger: true, disabled: !myNotes, hint: 'You have no notes in this pack', onClick: deleteNotes }]} />
          <button className="btn small flat" onClick={() => setAnnot(false)}>Done</button>
        </span> : <button className="btn ghost small flat" onClick={() => setAnnot(true)}><Pencil size={14} />Annotate</button>}
        {!allowed ? dlButton : myNotes ? <Menu trigger={dlButton} items={[{ label: 'Download without my notes', onClick: () => download(what) }, { label: `Download with my notes (${myNotes})`, onClick: () => download(what, { notes: true }) }]} />
          : <button className="btn ghost small flat" onClick={() => download(what)}><Download size={14} />Download</button>}
      </div>
      {old && <div className="demo-bar" style={{ padding: '6px 18px' }}>You are reading version {old.version}, which was replaced{old.supersededAt ? ` on ${fmtDateTime(old.supersededAt)}` : ''}. <button className="link tiny" onClick={() => nav(`/meetings/${m.id}/pack`)}>Open the current version ({m.pack.version})</button></div>}
      {!old && pack.stale && <div className="demo-bar" style={{ padding: '6px 18px' }}>The agenda has changed since this board pack was built. You are reading version {pack.version} as it was built on {fmtDateTime(pack.generatedAt)}. An updated pack will follow.
        {managePack && <button className="link tiny" onClick={() => publishAgenda(m.id, 'rebuild')}>Rebuild now</button>}</div>}
      {banner && <div className="demo-bar" style={{ padding: '6px 18px' }}>
        {start.changed ? (start.found ? `The board pack has changed since you last read it. This is version ${pack.version}, opened at the page you were reading, now page ${start.page + 1}.`
          : `The board pack has changed since you last read it. This is version ${pack.version}, and the page you were reading is no longer in it, so it opens at page ${start.page + 1}.`)
          : `Picked up where you left off, at page ${start.page + 1}.`}
        <button className="link tiny" onClick={() => { go(0); setBanner(false) }}>Start from the top</button><button className="link tiny right" onClick={() => setBanner(false)}>Dismiss</button></div>}
      <div className={`reader ${outline ? '' : 'no-outline'}`}>
        {outline && <div className="outline">
          <div className="row" style={{ gap: 6, marginBottom: 6 }}><Search size={14} /><input type="search" aria-label="Find a paper" placeholder="Find a paper, such as 2.1 a" value={q} onChange={e => setQ(e.target.value)} style={{ padding: '5px 8px' }} /></div>
          {groups.map(g => g.entries.some(e => match(g.title, e)) && (
            <div key={g.title}><div className="grp">{g.title}</div>
              {g.entries.filter(e => match(g.title, e)).map(e => e.link !== undefined ? (
                <button key={`l${e.link}`} className="pg" title="Spreadsheets are not merged into the pack. Download it. Spreadsheets can always be downloaded." onClick={() => dlLink(e.link!)}>
                  <span className="docrow" style={{ border: 0, padding: 0, background: 'none' }}><span className="lab">{e.label}</span></span><span>{e.title}</span><span className="pn row" style={{ gap: 4 }}><FileSpreadsheet size={12} />Download</span></button>
              ) : (
                <button key={e.first} className={`pg ${cur >= e.first && cur <= e.last ? 'on' : ''}`} aria-current={cur >= e.first && cur <= e.last ? 'page' : undefined} onClick={() => go(e.first)}>
                  {e.label && <span className="docrow" style={{ border: 0, padding: 0, background: 'none' }}><span className="lab">{e.label}</span></span>}<span>{e.title}</span><span className="pn">{e.first + 1}{e.last > e.first ? ` to ${e.last + 1}` : ''}</span></button>))}
            </div>))}
          {groups.every(g => !g.entries.some(e => match(g.title, e))) && <p className="small muted" style={{ padding: 6 }}>No paper matches. Search by number, letter or title, such as 3.2 a.</p>}
        </div>}
        <div ref={wrap} className={`pagewrap ${mode === 'double' ? 'double' : ''}`} onScroll={onScroll}>
          {shown.map(i => <PackSheet key={i} pack={pack} snap={snap} pg={pages[i]} index={i} zoom={zoom} openedAt={openedAt} onAgenda={() => go(2)} onLink={dlLink}>
            <AnnotLayer k={k} pk={pageKey(pages[i])} tool={tool} colour={colour} active={annot} /></PackSheet>)}
        </div>
      </div>
    </div>
  )
}

const DOC_KINDS = ['agenda', 'simple', 'minutes']
/** Preview of the agenda, simple agenda or minutes as a printable document. */
export function DocView() {
  const { id, kind = '' } = useParams()
  const nav = useNavigate()
  const me = useMe()
  const s = useStore()
  const [openedAt] = useState(nowISO)
  const m = s.meetings.find(x => x.id === id)
  usePageTitle(m && `${kind === 'minutes' ? 'Minutes' : kind === 'simple' ? 'Simple agenda' : 'Agenda'}: ${m.title}`)
  // the agenda views need a built agenda, the minutes need minute taking to have started, and other view names are not documents
  if (!m || !(canSeeMeeting(me, m) || can(me, 'manage')) || !DOC_KINDS.includes(kind) || stageIdx(m.stage) < (kind === 'minutes' ? 3 : 1)) return <Navigate to={`/meetings/${id}`} />
  const name = kind === 'minutes' ? STAGE_LABEL[m.stage].replace('Minutes confirmed', 'Confirmed minutes') : kind === 'simple' ? (m.stage === 'draft_agenda' ? 'Draft simple agenda' : 'Simple agenda') : m.stage === 'draft_agenda' ? 'Draft agenda' : 'Agenda'
  const allowed = s.settings.allowDownload
  const off = allowed ? undefined : 'Downloads and printing are turned off in Settings'
  const what = `${name.toLowerCase()} for ${m.title}`
  return (
    <div className={`overlay ${allowed ? '' : 'print-blocked'}`}>
      <div className="overlay-bar">
        <button type="button" className="back" onClick={() => nav(`/meetings/${m.id}`)}><ArrowLeft size={15} /><span className="ellipsis">Back to {m.title} | {fmtDate(m.date)}</span></button>
        <h1 className="grow center ttl">{name}<span className="sr-only">: {m.title}</span> {m.stage === 'confirmed' && <Lock size={14} aria-label="Locked" />}</h1>
        <button className="btn ghost small" disabled={!allowed} title={off} onClick={() => { if (download(what, { print: true })) window.print() }}><Printer size={14} />Print</button>
        <button className="btn ghost small" disabled={!allowed} title={off} onClick={() => download(what)}><Download size={14} />Download</button>
        <button className="iconbtn" aria-label="Close" onClick={() => nav(`/meetings/${m.id}`)}><X size={18} /></button>
      </div>
      <div className="pagewrap" style={{ flex: 1 }}>
        <div className="sheet">{kind === 'minutes' ? <MinutesBody m={m} /> : <AgendaBody m={m} simple={kind === 'simple'} />}
          <Watermark at={openedAt} /></div>
      </div>
    </div>
  )
}
