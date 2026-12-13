import { MODULES, HUB_NAME, moduleForPath } from './modules'
import { useLocation } from 'react-router-dom'
import { cloneElement, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactElement, type ReactNode } from 'react'
import { Bold, Italic, List, ListOrdered, MoreHorizontal, Underline, X } from 'lucide-react'
import { useStore } from './store'
import { dayNum, fullName, initials, monthShort } from './lib'
import type { Person } from './types'

export function Tag({ tone = '', children }: { tone?: string; children: ReactNode }) {
  return <span className={`tag ${tone}`}>{children}</span>
}

export function Avatar({ id, size = '', alt }: { id?: string; size?: 'sm' | 'lg' | ''; alt?: boolean }) {
  const p = useStore(s => s.people.find(x => x.id === id))
  return <span className={`avatar ${size} ${alt ? 'alt' : ''}`} title={fullName(p)}>{initials(p)}</span>
}
export function PersonChip({ id }: { id?: string }) {
  const p = useStore(s => s.people.find(x => x.id === id))
  return <span className="row" style={{ gap: 8 }}><Avatar id={id} size="sm" /><span>{fullName(p)}</span></span>
}

export function DateBlock({ date }: { date: string }) {
  return <div className="dateblock"><div className="m">{monthShort(date)}</div><div className="d">{dayNum(date)}</div></div>
}

/** Small label above each page title naming the module, in the module's colour. */
export function ModuleLabel() {
  const id = moduleForPath(useLocation().pathname)
  const m = MODULES[id]
  return <div className={`modlabel ${id}`} style={{ color: m.colour, borderColor: m.accent }}>{m.full}</div>
}

// Sets the browser tab title, so tabs, history and screen readers can tell pages apart.
export function usePageTitle(title?: string) {
  const path = useLocation().pathname
  useEffect(() => {
    if (!title) return
    const prev = document.title
    const mod = MODULES[moduleForPath(path)]
    document.title = `${title} · ${mod.name} · ${HUB_NAME}`
    return () => { document.title = prev }
  }, [title, path])
}

export function Page({ title, accent, sub, actions, children, tabTitle }: { title: string; accent?: string; sub?: ReactNode; actions?: ReactNode; children: ReactNode; tabTitle?: string }) {
  usePageTitle(tabTitle ?? (title.startsWith('Welcome') ? 'Home' : accent ? `${title} ${accent}` : title))
  return (
    <>
      <div className="page-head">
        <div>
          <ModuleLabel />
          <h1>{title} {accent && <em>{accent}</em>}</h1>
          {sub && <div className="sub">{sub}</div>}
        </div>
        {actions && <div className="row wrap">{actions}</div>}
      </div>
      {children}
    </>
  )
}

// Props that let a clickable row or card be reached with Tab and opened with Enter or Space.
export function rowLink(onOpen: () => void, role: 'link' | 'button' = 'link') {
  return {
    role,
    tabIndex: 0,
    onClick: onOpen,
    onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => {
      if (e.target !== e.currentTarget) return
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen() }
    },
  }
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'
const focusables = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => el.offsetParent !== null || el === document.activeElement)
// open dialogs, newest last: only the top one answers Escape and keeps focus
const modalStack: string[] = []
export const anyModalOpen = () => modalStack.length > 0

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const id = useId()
  const ref = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  // read on the first render, before a field in the dialog takes focus with autoFocus
  const [opener] = useState(() => document.activeElement as HTMLElement | null)
  useEffect(() => {
    modalStack.push(id)
    // move focus into the dialog unless a field in it already took focus
    const box = ref.current
    if (box && !box.contains(document.activeElement)) (focusables(box).find(el => !el.matches('.modal-h .iconbtn')) ?? box).focus()
    const h = (e: KeyboardEvent) => {
      if (modalStack[modalStack.length - 1] !== id || !ref.current) return
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeRef.current(); return }
      if (e.key === 'Tab') {
        const els = focusables(ref.current)
        if (!els.length) { e.preventDefault(); ref.current.focus(); return }
        const first = els[0], last = els[els.length - 1], cur = document.activeElement as HTMLElement | null
        if (!ref.current.contains(cur)) { e.preventDefault(); first.focus() }
        else if (e.shiftKey && (cur === first || cur === ref.current)) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus() }
      }
    }
    window.addEventListener('keydown', h)
    return () => {
      window.removeEventListener('keydown', h)
      const i = modalStack.indexOf(id)
      if (i >= 0) modalStack.splice(i, 1)
      // give focus back to the control that opened the dialog
      if (opener && opener.isConnected && opener !== document.body) window.setTimeout(() => { if (opener.isConnected && !modalStack.length) opener.focus() }, 0)
    }
  }, [id, opener])
  // a click on the backdrop does not close the dialog, so a half-filled form is never lost by accident
  return (
    <div className="modal-back">
      <div ref={ref} tabIndex={-1} className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={`${id}-t`}>
        <div className="modal-h"><h2 id={`${id}-t`}>{title}</h2><button className="iconbtn" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <div className="modal-b">{children}</div>
        {footer && <div className="modal-f">{footer}</div>}
      </div>
    </div>
  )
}

export type MenuItem = { label: string; onClick?: () => void; disabled?: boolean; danger?: boolean; hint?: string } | 'sep' | { heading: string }
export function Menu({ trigger, items, left, label }: { trigger?: ReactNode; items: MenuItem[]; left?: boolean; label?: string }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<React.CSSProperties>({})
  const ref = useRef<HTMLDivElement>(null)
  const trig = useRef<HTMLElement | null>(null)
  const pop = useRef<HTMLDivElement>(null)
  const id = useId()
  const items$ = () => [...(pop.current?.querySelectorAll<HTMLButtonElement>('.menu-item:not(:disabled)') ?? [])]
  const close = (refocus = true) => { setOpen(false); if (refocus) trig.current?.focus() }
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    // the list is placed against the window, so it closes rather than drifting when the page scrolls
    const s = (e: Event) => { if (!pop.current?.contains(e.target as Node)) setOpen(false) }
    const r = () => setOpen(false)
    document.addEventListener('mousedown', h)
    window.addEventListener('scroll', s, true)
    window.addEventListener('resize', r)
    return () => { document.removeEventListener('mousedown', h); window.removeEventListener('scroll', s, true); window.removeEventListener('resize', r) }
  }, [open])
  // position the list against the window so table cells and cards with hidden overflow cannot clip it
  useLayoutEffect(() => {
    if (!open || !trig.current) return
    const t = trig.current.getBoundingClientRect()
    const h = pop.current?.offsetHeight ?? 0
    const w = pop.current?.offsetWidth ?? 210
    const below = t.bottom + 6 + h <= window.innerHeight - 8 || t.top - 6 - h < 8
    const top = below ? t.bottom + 6 : t.top - 6 - h
    // a right-aligned list is anchored by its right edge, so it grows leftwards whatever its final width
    setPos(left ? { position: 'fixed', top, left: Math.max(8, Math.min(t.left, window.innerWidth - w - 8)), right: 'auto' }
      : { position: 'fixed', top, right: Math.max(8, window.innerWidth - t.right), left: 'auto' })
  }, [open, left])
  const onTriggerKey = (e: ReactKeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); setOpen(true)
      window.setTimeout(() => { const els = items$(); (e.key === 'ArrowDown' ? els[0] : els[els.length - 1])?.focus() }, 0)
    } else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); close() }
  }
  const onPopKey = (e: ReactKeyboardEvent) => {
    const els = items$()
    const i = els.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() }
    else if (e.key === 'ArrowDown') { e.preventDefault(); els[(i + 1) % els.length]?.focus() }
    else if (e.key === 'ArrowUp') { e.preventDefault(); els[(i - 1 + els.length) % els.length]?.focus() }
    else if (e.key === 'Home') { e.preventDefault(); els[0]?.focus() }
    else if (e.key === 'End') { e.preventDefault(); els[els.length - 1]?.focus() }
    else if (e.key === 'Tab') setOpen(false)
  }
  const base = isValidElement(trigger) ? trigger as ReactElement<Record<string, unknown>> : <button className="iconbtn" aria-label={label ? `More options for ${label}` : 'More options'}><MoreHorizontal size={18} /></button>
  const own = base.props.onClick as ((e: React.MouseEvent) => void) | undefined
  const triggerEl = cloneElement(base, {
    ref: (el: HTMLElement | null) => { trig.current = el },
    'aria-haspopup': 'menu', 'aria-expanded': open, 'aria-controls': open ? id : undefined,
    onClick: (e: React.MouseEvent) => { own?.(e); setOpen(o => !o) },
    onKeyDown: onTriggerKey,
  })
  return (
    <div className="menu" ref={ref} onClick={e => e.stopPropagation()}
      onBlur={e => { if (open && !ref.current?.contains(e.relatedTarget as Node) && e.relatedTarget) setOpen(false) }}>
      {triggerEl}
      {open && (
        <div ref={pop} id={id} className={`menu-pop ${left ? 'left' : ''}`} role="menu" aria-label={label} style={pos} onKeyDown={onPopKey}>
          {items.map((it, i) =>
            it === 'sep' ? <div key={i} className="menu-sep" role="separator" /> :
            'heading' in it ? <div key={i} className="menu-label" role="presentation">{it.heading}</div> :
            <button key={i} role="menuitem" tabIndex={-1} className={`menu-item ${it.danger ? 'danger' : ''}`} disabled={it.disabled} title={it.disabled ? it.hint : undefined}
              onClick={() => { close(); it.onClick?.() }}>
              <span>{it.label}{it.disabled && it.hint && <span className="hint">{it.hint}</span>}</span>
            </button>)}
        </div>
      )}
    </div>
  )
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  // arrow keys move between tabs, and only the selected tab is a Tab stop
  const onKey = (e: ReactKeyboardEvent) => {
    const i = tabs.findIndex(t => t.id === value)
    const next = e.key === 'ArrowRight' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' ? (i - 1 + tabs.length) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1
    if (next < 0) return
    e.preventDefault()
    onChange(tabs[next].id)
    window.setTimeout(() => ref.current?.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus(), 0)
  }
  return (
    <div className="tabs" role="tablist" ref={ref} onKeyDown={onKey}>
      {tabs.map(t => (
        <button key={t.id} role="tab" aria-selected={value === t.id} tabIndex={value === t.id ? 0 : -1} className={`tab ${value === t.id ? 'on' : ''}`} onClick={() => onChange(t.id)}>
          {t.label}{t.count !== undefined && <span className="n">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

const FIELD_TAGS = ['input', 'select', 'textarea']
// The label is tied to its control: a plain input, select or textarea (or a picker that passes the id on) gets an id,
// and anything else is grouped under the label, so every field has an accessible name.
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  const auto = useId()
  const hintId = `${auto}-h`
  if (isValidElement(children) && (FIELD_TAGS.includes(children.type as string) || (children.type as { passesId?: boolean }).passesId)) {
    const el = children as ReactElement<{ id?: string; 'aria-describedby'?: string }>
    const id = el.props.id ?? auto
    const described = [el.props['aria-describedby'], hint ? hintId : undefined].filter(Boolean).join(' ') || undefined
    return <div className="field"><label htmlFor={id}>{label}</label>{cloneElement(el, { id, 'aria-describedby': described })}{hint && <span className="hint" id={hintId}>{hint}</span>}</div>
  }
  return <div className="field" role="group" aria-labelledby={`${auto}-l`}><label id={`${auto}-l`}>{label}</label>{children}{hint && <span className="hint">{hint}</span>}</div>
}
export function Check({ checked, onChange, children, disabled }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; disabled?: boolean }) {
  return <label className="check"><input type="checkbox" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} /><span>{children}</span></label>
}

const SHAPES: Record<string, string> = {
  star: 'M50 6 L62 38 L96 40 L68 60 L78 94 L50 74 L22 94 L32 60 L4 40 L38 38 Z',
  blob: 'M52 8 C78 6 96 26 92 52 C88 80 70 96 44 92 C18 88 4 68 8 44 C12 22 28 10 52 8 Z',
  spark: 'M50 4 C54 34 66 46 96 50 C66 54 54 66 50 96 C46 66 34 54 4 50 C34 46 46 34 50 4 Z',
}
export function Shape({ name = 'star', size = 56, colour = 'var(--yellow)', style }: { name?: string; size?: number; colour?: string; style?: React.CSSProperties }) {
  return <svg className="shape" viewBox="0 0 100 100" width={size} height={size} style={{ color: colour, ...style }} aria-hidden="true"><path d={SHAPES[name]} fill="currentColor" /></svg>
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty"><Shape name="spark" /><p className="empty-t">{title}</p><div>{children}</div>{action && <div style={{ marginTop: 14 }}>{action}</div>}</div>
}

export function RichText({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { if (ref.current && ref.current.innerHTML !== value) ref.current.innerHTML = value }, [value])
  const cmd = (c: string) => { document.execCommand(c); ref.current && onChange(ref.current.innerHTML) }
  return (
    <div className="rt">
      <div className="rt-bar">
        <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => cmd('bold')} aria-label="Bold"><Bold size={14} /></button>
        <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => cmd('italic')} aria-label="Italic"><Italic size={14} /></button>
        <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => cmd('underline')} aria-label="Underline"><Underline size={14} /></button>
        <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => cmd('insertUnorderedList')} aria-label="Bulleted list"><List size={14} /></button>
        <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => cmd('insertOrderedList')} aria-label="Numbered list"><ListOrdered size={14} /></button>
      </div>
      <div ref={ref} className="rt-body prose" contentEditable suppressContentEditableWarning data-ph={placeholder}
        onInput={e => onChange((e.target as HTMLDivElement).innerHTML)} />
    </div>
  )
}
export const Prose = ({ html }: { html: string }) => <div className="prose" dangerouslySetInnerHTML={{ __html: html }} />

export function PeoplePicker({ value, onChange, options, placeholder = 'Add a person', id }: { value: string[]; onChange: (v: string[]) => void; options?: Person[]; placeholder?: string; id?: string }) {
  const all = useStore(s => s.people).filter(p => !p.removed)
  const opts = options ?? all
  return (
    <div className="stack tight">
      {value.length > 0 && (
        <div className="chips">
          {value.map(id => {
            const p = all.find(x => x.id === id)
            return <span key={id} className="chip">{fullName(p)}<button type="button" onClick={() => onChange(value.filter(v => v !== id))} aria-label={`Remove ${fullName(p)}`}><X size={13} /></button></span>
          })}
        </div>
      )}
      <select id={id} value="" onChange={e => e.target.value && onChange([...value, e.target.value])}>
        <option value="">{placeholder}</option>
        {opts.filter(p => !value.includes(p.id)).map(p => <option key={p.id} value={p.id}>{fullName(p)} ({p.position})</option>)}
      </select>
    </div>
  )
}

export function PersonSelect({ value, onChange, options, none = 'Select a person', id }: { value?: string; onChange: (v: string) => void; options?: Person[]; none?: string; id?: string }) {
  const all = useStore(s => s.people).filter(p => !p.removed)
  return (
    <select id={id} value={value ?? ''} onChange={e => onChange(e.target.value)}>
      <option value="">{none}</option>
      {(options ?? all).map(p => <option key={p.id} value={p.id}>{fullName(p)}</option>)}
    </select>
  )
}

PeoplePicker.passesId = true
PersonSelect.passesId = true

export function Toast() {
  const t = useStore(s => s.toast)
  return t ? <div className="toast" role="status">{t.text}</div> : null
}

// A small promise-based confirm dialog so screens do not use the browser's own.
let ask: ((q: { title: string; text: string; yes: string }) => Promise<boolean>) | null = null
export const confirmDialog = (title: string, text: string, yes = 'Confirm') => ask?.({ title, text, yes }) ?? Promise.resolve(false)
export function ConfirmHost() {
  const [q, setQ] = useState<{ title: string; text: string; yes: string; done: (v: boolean) => void } | null>(null)
  useEffect(() => { ask = o => new Promise(done => setQ({ ...o, done })); return () => { ask = null } }, [])
  if (!q) return null
  const close = (v: boolean) => { q.done(v); setQ(null) }
  return (
    <Modal title={q.title} onClose={() => close(false)} footer={<><button className="btn ghost small" autoFocus onClick={() => close(false)}>Cancel</button><button className="btn small" onClick={() => close(true)}>{q.yes}</button></>}>
      <p>{q.text}</p>
    </Modal>
  )
}
