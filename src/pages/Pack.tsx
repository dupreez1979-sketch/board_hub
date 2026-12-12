import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ChevronLeft, ChevronRight, Download, Eraser, Highlighter, Lock, MessageSquare, PanelLeft, PenLine, Pencil, Printer, Search, X, ZoomIn, ZoomOut } from 'lucide-react'
import { actionsForItem, allActions, can, canSeeMeeting, mutate, personName, toast, useMe, useStore } from '../store'
import { OUTCOME_LABEL, PURPOSE_LABEL, STAGE_LABEL, STATUS_LABEL, docLabel, fmtDate, fmtDateTime, fmtLongDate, fmtMins, fmtTime, fullName, schedule, stageIdx, toMins, uid } from '../lib'
import { Menu, Modal, Prose } from '../ui'
import type { Annotation, Meeting, PackPage } from '../types'

const Logo = () => <img src="/logos/initiative-pink.png" alt="National Children's Theatre Initiative" style={{ height: 52 }} />

function MetaTable({ m }: { m: Meeting }) {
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

export function AgendaBody({ m, simple }: { m: Meeting; simple?: boolean }) {
  const sch = schedule(m).map
  const draft = m.stage === 'draft_agenda'
  return (
    <>
      <Logo />
      <div className="doc-title">{draft ? 'Draft agenda' : 'Agenda'}</div>
      <div className="bold">{m.title}</div>
      <MetaTable m={m} />
      {m.notes && <p>{m.notes}</p>}
      {m.sections.map((sec, si) => (
        <div key={sec.id}>
          <div className="sec-h">{si + 1}. {sec.title}</div>
          {sec.items.map(it => (
            <div key={it.id} className="it">
              <div className="it-h"><span>{sch[it.id].num} {it.title}</span><span className="nowrap">{fmtMins(sch[it.id].start)} ({it.duration} min)</span></div>
              <div className="it-sub">{[it.presenters.map(personName).join(', '), it.purpose && PURPOSE_LABEL[it.purpose]].filter(Boolean).join(' · ')}</div>
              {!simple && it.description && <Prose html={it.description} />}
              {!simple && it.type === 'vote' && it.vote?.motion && <Prose html={it.vote.motion} />}
              {!simple && it.docs.length > 0 && <div className="tiny">Supporting documents: {it.docs.map((d, i) => `${docLabel(sch[it.id].num, i)} ${d.name}`).join('; ')}</div>}
            </div>
          ))}
        </div>
      ))}
      <div className="sec-h">Close</div>
      <div className="it"><div className="it-h"><span>Close the meeting</span><span>{fmtTime(m.close)}</span></div>
        {m.closeItem.nextMeetingId && <NextMeeting id={m.closeItem.nextMeetingId} />}{m.closeItem.note && <p>{m.closeItem.note}</p>}</div>
    </>
  )
}
const NextMeeting = ({ id }: { id: string }) => { const n = useStore(s => s.meetings.find(x => x.id === id)); return n ? <div className="it-sub">Next meeting: {n.title}, {fmtLongDate(n.date)}</div> : null }

export function MinutesBody({ m }: { m: Meeting }) {
  const s = useStore()
  const sch = schedule(m).map
  const raised = allActions(s).filter(a => a.meeting.id === m.id)
  const title = m.stage === 'confirmed' ? 'Confirmed minutes' : m.stage === 'review' ? 'Minutes in review' : 'Draft minutes'
  return (
    <>
      <Logo />
      <div className="doc-title">{title}</div>
      <div className="bold">{m.title}</div>
      <MetaTable m={m} />
      {m.stage === 'confirmed' && <p className="small"><b>Confirmed on {fmtDate(m.confirmedOn)}.</b>{m.correction && <> Confirmed with the following corrections: {m.correction}</>}</p>}
      {m.sections.map((sec, si) => (
        <div key={sec.id}>
          <div className="sec-h">{si + 1}. {sec.title}</div>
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
      <div className="sec-h">Close</div>
      <p>The meeting closed at {fmtTime(m.close)}.{m.closeItem.note && ` ${m.closeItem.note}`}</p>
      {m.closeItem.includeActions && raised.length > 0 && <>
        <div className="sec-h">Actions raised in this meeting</div>
        <table className="grid"><thead><tr><th>Action</th><th>Owner</th><th>Due</th></tr></thead><tbody>
          {raised.map(a => <tr key={a.minute.id}><td>{a.minute.title}</td><td>{a.minute.owners?.map(personName).join(', ')}</td><td className="nowrap">{fmtDate(a.minute.dueDate)}</td></tr>)}</tbody></table></>}
    </>
  )
}

function InterestsBody() {
  const s = useStore()
  return (<><div className="doc-title" style={{ fontSize: 22 }}>Register of interests</div><p className="small">Interests of directors and officers, including actual, potential or perceived conflicts.</p>
    <table className="grid"><thead><tr><th>Person</th><th>Organisation</th><th>Nature of interest</th><th>Notified</th></tr></thead><tbody>
      {s.interests.filter(i => !i.closed).map(i => <tr key={i.id}><td>{i.personId ? personName(i.personId) : i.personName}</td><td>{i.organisation}</td><td>{i.nature}</td><td className="nowrap">{fmtDate(i.notified)}</td></tr>)}</tbody></table></>)
}
function ActionsBody({ m, itemId }: { m: Meeting; itemId?: string }) {
  const s = useStore()
  const it = m.sections.flatMap(x => x.items).find(i => i.id === itemId)
  const rows = actionsForItem(s, it?.actionFilter)
  return (<><div className="doc-title" style={{ fontSize: 22 }}>Action list</div>
    <table className="grid"><thead><tr><th>Action</th><th>From</th><th>Owner</th><th>Due</th><th>Status</th></tr></thead><tbody>
      {rows.map(a => <tr key={a.minute.id}><td>{a.minute.title}</td><td>{a.num} {a.item.title}, {a.meeting.title}</td><td>{a.minute.owners?.map(personName).join(', ')}</td><td className="nowrap">{fmtDate(a.minute.dueDate)}</td><td>{STATUS_LABEL[a.minute.status ?? 'not_started']}</td></tr>)}
      {rows.length === 0 && <tr><td colSpan={5}>No actions match the filters for this item.</td></tr>}</tbody></table></>)
}

/** One page of the board pack. Uploaded papers are shown as placeholder pages in this prototype. */
function PackSheet({ m, pg, index, total, zoom, children }: { m: Meeting; pg: PackPage; index: number; total: number; zoom: number; children?: React.ReactNode }) {
  const s = useStore()
  const me = useMe()
  const item = m.sections.flatMap(x => x.items).find(i => i.id === pg.itemId)
  const ref = s.meetings.find(x => x.id === pg.refId)
  const docsIndex = useMemo(() => { const seen = new Set<string>(); return m.pack!.pages.map((p, i) => ({ p, i })).filter(({ p }) => p.kind === 'doc' && !seen.has(p.label!) && seen.add(p.label!)) }, [m.pack])
  return (
    <div className="sheet" id={`pg-${index}`} style={{ zoom }}>
      {pg.kind === 'doc' && <div className="stamp">{item?.title} · {pg.label}</div>}
      {pg.kind === 'cover' && <div style={{ paddingTop: 220 }}><img src="/logos/initiative-pink.png" alt="National Children's Theatre Initiative" style={{ height: 84 }} />
        <h1 style={{ fontSize: 64, marginTop: 40 }}>Board <em>pack</em></h1><div style={{ fontSize: 22, fontWeight: 600, marginTop: 18 }}>{m.title}</div><div style={{ fontSize: 17 }}>{fmtLongDate(m.date)}</div>
        <div className="small muted" style={{ marginTop: 40 }}>Confidential. Prepared for the board of the {s.settings.orgName}.</div></div>}
      {pg.kind === 'index' && <><div className="doc-title">Index</div>
        <table className="grid"><tbody>
          {[['Cover page', 1], ['Index', 2], ['Agenda', 3]].map(([t, n]) => <tr key={t}><td>{t}</td><td style={{ textAlign: 'right' }}>{n}</td></tr>)}
          <tr><td colSpan={2} className="bold" style={{ paddingTop: 16 }}>Attached documents</td></tr>
          {docsIndex.map(({ p, i }) => <tr key={i}><td><b>{p.label}</b> {p.title}</td><td style={{ textAlign: 'right' }}>{i + 1}</td></tr>)}
        </tbody></table></>}
      {pg.kind === 'agenda' && <AgendaBody m={m} />}
      {pg.kind === 'doc' && pg.generated === 'minutes' && ref && <MinutesBody m={ref} />}
      {pg.kind === 'doc' && pg.generated === 'interests' && <InterestsBody />}
      {pg.kind === 'doc' && pg.generated === 'actions' && <ActionsBody m={m} itemId={pg.itemId} />}
      {pg.kind === 'doc' && pg.generated && <p className="tiny muted" style={{ marginTop: 16 }}>Generated on {fmtDateTime(m.pack!.generatedAt)}</p>}
      {pg.kind === 'doc' && !pg.generated && <>
        <div className="doc-title" style={{ fontSize: 24 }}>{pg.title.replace(/\.[a-z]+$/i, '')}</div><p className="small muted">Page {pg.docPage} of this paper. Uploaded papers appear here in full once file storage is connected.</p>
        {Array.from({ length: 26 }, (_, i) => <div key={i} className="skel" style={{ width: `${[100, 96, 99, 91, 100, 62][(i + (pg.docPage ?? 0)) % 6]}%`, marginBottom: i % 6 === 5 ? 26 : 11 }} />)}</>}
      {s.settings.watermark && pg.kind !== 'cover' && <div className="wm">{fullName(me)}<br />Confidential</div>}
      <div className="foot"><span>{s.settings.shortName} · {m.title}</span><span>Page {index + 1} of {total}</span></div>
      {children}
    </div>
  )
}

const COLOURS = ['#ef476f', '#118ab2', '#073b4c', '#06d6a0']
function AnnotLayer({ k, page, tool, colour, active }: { k: string; page: number; tool: string; colour: string; active: boolean }) {
  const list = useStore(s => s.annotations[k]?.[page]) ?? []
  const ref = useRef<SVGSVGElement>(null)
  const [path, setPath] = useState('')
  const [pin, setPin] = useState<{ x: number; y: number } | null>(null)
  const [text, setText] = useState('')
  const pt = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * 794, y: ((e.clientY - r.top) / r.height) * 1123 } }
  const add = (a: Annotation) => mutate(s => { ((s.annotations[k] ??= {})[page] ??= []).push(a) })
  const drawing = active && (tool === 'pen' || tool === 'highlight')
  return (
    <div className="annot" style={{ pointerEvents: active ? 'auto' : 'none', cursor: active ? (tool === 'erase' ? 'not-allowed' : 'crosshair') : undefined }}>
      <svg ref={ref} viewBox="0 0 794 1123" preserveAspectRatio="none"
        onPointerDown={e => { if (drawing) { const p = pt(e); setPath(`M${p.x.toFixed(0)} ${p.y.toFixed(0)}`); (e.target as Element).setPointerCapture(e.pointerId) } else if (active && tool === 'comment') { setPin(pt(e)); setText('') } }}
        onPointerMove={e => { if (path) { const p = pt(e); setPath(d => `${d} L${p.x.toFixed(0)} ${p.y.toFixed(0)}`) } }}
        onPointerUp={() => { if (path) { if (path.includes('L')) add({ id: uid(), tool: tool as 'pen', colour, path }); setPath('') } }}>
        {list.filter(a => a.path).map(a => <path key={a.id} d={a.path} fill="none" stroke={a.tool === 'highlight' ? '#ffd166' : a.colour} strokeOpacity={a.tool === 'highlight' ? 0.5 : 1} strokeWidth={a.tool === 'highlight' ? 18 : 2.5} strokeLinecap="round" strokeLinejoin="round"
          style={{ pointerEvents: active && tool === 'erase' ? 'stroke' : 'none', cursor: 'pointer' }} onClick={() => mutate(s => { s.annotations[k][page] = s.annotations[k][page].filter(x => x.id !== a.id) })} />)}
        {path && <path d={path} fill="none" stroke={tool === 'highlight' ? '#ffd166' : colour} strokeOpacity={tool === 'highlight' ? 0.5 : 1} strokeWidth={tool === 'highlight' ? 18 : 2.5} strokeLinecap="round" />}
      </svg>
      {list.filter(a => a.text).map(a => <div key={a.id} className="pin" style={{ left: `${(a.x! / 794) * 100}%`, top: `${(a.y! / 1123) * 100}%`, pointerEvents: 'auto' }}
        onClick={() => active && tool === 'erase' && mutate(s => { s.annotations[k][page] = s.annotations[k][page].filter(x => x.id !== a.id) })}>{a.text}</div>)}
      {pin && <Modal title="Add a private note" onClose={() => setPin(null)} footer={<><button className="btn ghost small" onClick={() => setPin(null)}>Cancel</button>
        <button className="btn small" disabled={!text.trim()} onClick={() => { add({ id: uid(), tool: 'comment', colour, x: pin.x, y: pin.y, text }); setPin(null) }}>Add note</button></>}>
        <textarea autoFocus value={text} onChange={e => setText(e.target.value)} /><p className="tiny muted">Only you can see your notes, whatever anyone's access level.</p></Modal>}
    </div>
  )
}

export function PackReader() {
  const { id } = useParams()
  const nav = useNavigate()
  const me = useMe()
  const s = useStore()
  const m = s.meetings.find(x => x.id === id)
  const k = `${id}:${me.id}`
  const saved = s.packPos[k] ?? 0
  const [page, setPage] = useState(saved)
  const [outline, setOutline] = useState(true)
  const [zoom, setZoom] = useState(1)
  const [mode, setMode] = useState<'single' | 'double' | 'continuous'>('single')
  const [annot, setAnnot] = useState(false)
  const [tool, setTool] = useState('pen')
  const [colour, setColour] = useState(COLOURS[0])
  const [q, setQ] = useState('')
  const [resumed, setResumed] = useState(saved > 0)
  const wrap = useRef<HTMLDivElement>(null)
  useEffect(() => { mutate(st => { st.packPos[k] = page }) }, [page, k])
  if (!m?.pack || !(canSeeMeeting(me, m) || can(me, 'manage'))) return <Navigate to={`/meetings/${id}`} />
  const pages = m.pack.pages, total = pages.length
  const sch = schedule(m).map
  const go = (n: number) => { const p = Math.max(0, Math.min(total - 1, n)); setPage(p); if (mode === 'continuous') document.getElementById(`pg-${p}`)?.scrollIntoView({ block: 'start' }); else wrap.current?.scrollTo({ top: 0 }) }
  const groups: { title: string; entries: { label: string; title: string; first: number; last: number }[] }[] = [{ title: 'Front matter', entries: [] }]
  pages.forEach((p, i) => {
    if (p.kind !== 'doc') { groups[0].entries.push({ label: '', title: p.title, first: i, last: i }); return }
    const it = m.sections.flatMap(x => x.items).find(x => x.id === p.itemId)
    const gt = `${it ? sch[it.id].num : ''} ${it?.title ?? ''}`
    let g = groups.find(x => x.title === gt); if (!g) groups.push(g = { title: gt, entries: [] })
    const e = g.entries.find(x => x.label === p.label); if (e) e.last = i; else g.entries.push({ label: p.label!, title: p.title, first: i, last: i })
  })
  const match = (t: string) => !q || t.toLowerCase().includes(q.toLowerCase())
  const shown = mode === 'continuous' ? pages.map((_, i) => i) : mode === 'double' ? [page, page + 1].filter(i => i < total) : [page]
  const myNotes = Object.values(s.annotations[k] ?? {}).reduce((n, a) => n + a.length, 0)
  const T = ({ t, icon: I, label }: { t: string; icon: typeof PenLine; label: string }) => <button className={`iconbtn ${tool === t ? 'on' : ''}`} aria-label={label} title={label} onClick={() => setTool(t)}><I size={16} /></button>
  return (
    <div className="overlay">
      <div className="overlay-bar">
        <a className="back" onClick={() => nav(`/meetings/${m.id}`)}><ArrowLeft size={15} />{m.title} | {fmtDate(m.date)}</a>
        <div className="grow center ttl">Board pack {m.stage === 'confirmed' && <Lock size={14} />}</div>
        <span className="tiny" style={{ opacity: 0.7 }}>Version {m.pack.version}</span>
        <button className="iconbtn" aria-label="Close" onClick={() => nav(`/meetings/${m.id}`)}><X size={18} /></button>
      </div>
      <div className="overlay-bar light" style={{ background: 'var(--paper)', color: 'var(--ink)', borderBottom: '1px solid var(--line)', padding: '6px 14px' }}>
        <button className={`iconbtn ${outline ? 'on' : ''}`} style={{ color: outline ? undefined : 'var(--ink)' }} aria-label="Toggle outline" onClick={() => setOutline(o => !o)}><PanelLeft size={16} /></button>
        <button className="iconbtn" style={{ color: 'var(--ink)' }} aria-label="Previous page" disabled={page === 0} onClick={() => go(page - (mode === 'double' ? 2 : 1))}><ChevronLeft size={16} /></button>
        <input type="number" aria-label="Page number" min={1} max={total} value={page + 1} onChange={e => go(+e.target.value - 1)} style={{ width: 64, padding: '4px 6px', textAlign: 'center' }} /><span className="small">of {total}</span>
        <button className="iconbtn" style={{ color: 'var(--ink)' }} aria-label="Next page" disabled={page >= total - 1} onClick={() => go(page + (mode === 'double' ? 2 : 1))}><ChevronRight size={16} /></button>
        <button className="iconbtn" style={{ color: 'var(--ink)' }} aria-label="Zoom out" onClick={() => setZoom(z => Math.max(0.5, +(z - 0.1).toFixed(1)))}><ZoomOut size={16} /></button>
        <button className="link small" onClick={() => setZoom(1)} title="Reset zoom">{Math.round(zoom * 100)}%</button>
        <button className="iconbtn" style={{ color: 'var(--ink)' }} aria-label="Zoom in" onClick={() => setZoom(z => Math.min(2, +(z + 0.1).toFixed(1)))}><ZoomIn size={16} /></button>
        <select aria-label="Page layout" value={mode} onChange={e => setMode(e.target.value as typeof mode)} style={{ width: 150, padding: '4px 8px' }}><option value="single">Single page</option><option value="double">Two pages</option><option value="continuous">Continuous</option></select>
        <div className="grow" />
        {annot ? <>
          <T t="pen" icon={PenLine} label="Pen" /><T t="highlight" icon={Highlighter} label="Highlighter" /><T t="comment" icon={MessageSquare} label="Note" /><T t="erase" icon={Eraser} label="Eraser" />
          {COLOURS.map(c => <button key={c} aria-label={`Colour ${c}`} onClick={() => setColour(c)} style={{ width: 20, height: 20, borderRadius: '50%', background: c, border: colour === c ? '3px solid var(--yellow)' : '2px solid var(--ink)', cursor: 'pointer' }} />)}
          <Menu items={[{ label: `Delete my notes (${myNotes})`, danger: true, disabled: !myNotes, onClick: () => mutate(st => { delete st.annotations[k] }) }]} />
          <button className="btn small flat" onClick={() => setAnnot(false)}>Done</button>
        </> : <button className="btn ghost small flat" onClick={() => setAnnot(true)}><Pencil size={14} />Annotate</button>}
        <button className="btn ghost small flat" onClick={() => toast(s.settings.allowDownload ? `Board pack downloaded${myNotes ? ' with your notes' : ''}${s.settings.watermark ? `, watermarked for ${fullName(me)}` : ''}` : 'Downloads are turned off in Settings')}><Download size={14} />Download</button>
      </div>
      {resumed && <div className="demo-bar" style={{ padding: '6px 18px' }}>Picked up where you left off, at page {saved + 1}. <button className="link tiny" onClick={() => { go(0); setResumed(false) }}>Start from the top</button><button className="link tiny right" onClick={() => setResumed(false)}>Dismiss</button></div>}
      <div className={`reader ${outline ? '' : 'no-outline'}`}>
        {outline && <div className="outline">
          <div className="row" style={{ gap: 6, marginBottom: 6 }}><Search size={14} /><input type="search" placeholder="Find a paper" value={q} onChange={e => setQ(e.target.value)} style={{ padding: '5px 8px' }} /></div>
          {groups.map(g => g.entries.some(e => match(g.title + e.title)) && (
            <div key={g.title}><div className="grp">{g.title}</div>
              {g.entries.filter(e => match(g.title + e.title)).map(e => (
                <button key={e.first} className={`pg ${page >= e.first && page <= e.last ? 'on' : ''}`} onClick={() => go(e.first)}>
                  {e.label && <span className="docrow" style={{ border: 0, padding: 0, background: 'none' }}><span className="lab">{e.label}</span></span>}<span>{e.title}</span><span className="pn">{e.first + 1}{e.last > e.first ? ` to ${e.last + 1}` : ''}</span></button>))}
            </div>))}
        </div>}
        <div ref={wrap} className={`pagewrap ${mode === 'double' ? 'double' : ''}`}>
          {shown.map(i => <PackSheet key={i} m={m} pg={pages[i]} index={i} total={total} zoom={zoom}><AnnotLayer k={k} page={i} tool={tool} colour={colour} active={annot} /></PackSheet>)}
        </div>
      </div>
    </div>
  )
}

/** Preview of the agenda, simple agenda or minutes as a printable document. */
export function DocView() {
  const { id, kind } = useParams()
  const nav = useNavigate()
  const me = useMe()
  const s = useStore()
  const m = s.meetings.find(x => x.id === id)
  if (!m || !(canSeeMeeting(me, m) || can(me, 'manage')) || (kind === 'minutes' && stageIdx(m.stage) < 3)) return <Navigate to={`/meetings/${id}`} />
  const name = kind === 'minutes' ? STAGE_LABEL[stageIdx(m.stage) >= 3 ? m.stage : 'draft_minutes'].replace('Minutes confirmed', 'Confirmed minutes') : kind === 'simple' ? 'Simple agenda' : m.stage === 'draft_agenda' ? 'Draft agenda' : 'Agenda'
  return (
    <div className="overlay">
      <div className="overlay-bar">
        <a className="back" onClick={() => nav(-1)}><ArrowLeft size={15} />Back</a>
        <div className="grow center ttl">{name} {m.stage === 'confirmed' && <Lock size={14} />}</div>
        <button className="btn ghost small" onClick={() => window.print()}><Printer size={14} />Print</button>
        <button className="btn ghost small" onClick={() => toast(s.settings.allowDownload ? `${name} downloaded` : 'Downloads are turned off in Settings')}><Download size={14} />Download</button>
        <button className="iconbtn" aria-label="Close" onClick={() => nav(`/meetings/${m.id}`)}><X size={18} /></button>
      </div>
      <div className="pagewrap" style={{ flex: 1 }}>
        <div className="sheet">{kind === 'minutes' ? <MinutesBody m={m} /> : <AgendaBody m={m} simple={kind === 'simple'} />}
          {s.settings.watermark && <div className="wm">{fullName(me)}<br />Confidential</div>}</div>
      </div>
    </div>
  )
}
