import { useEffect, useRef, useState, type ReactNode } from 'react'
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

export function Page({ title, accent, sub, actions, children }: { title: string; accent?: string; sub?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{title} {accent && <em>{accent}</em>}</h1>
          {sub && <div className="sub">{sub}</div>}
        </div>
        {actions && <div className="row wrap">{actions}</div>}
      </div>
      {children}
    </>
  )
}

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="modal-back" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-h"><h2>{title}</h2><button className="iconbtn" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <div className="modal-b">{children}</div>
        {footer && <div className="modal-f">{footer}</div>}
      </div>
    </div>
  )
}

export type MenuItem = { label: string; onClick?: () => void; disabled?: boolean; danger?: boolean; hint?: string } | 'sep' | { heading: string }
export function Menu({ trigger, items, left }: { trigger?: ReactNode; items: MenuItem[]; left?: boolean }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])
  return (
    <div className="menu" ref={ref} onClick={e => e.stopPropagation()}>
      <span onClick={() => setOpen(o => !o)}>{trigger ?? <button className="iconbtn" aria-label="More options"><MoreHorizontal size={18} /></button>}</span>
      {open && (
        <div className={`menu-pop ${left ? 'left' : ''}`} role="menu">
          {items.map((it, i) =>
            it === 'sep' ? <div key={i} className="menu-sep" /> :
            'heading' in it ? <div key={i} className="menu-label">{it.heading}</div> :
            <button key={i} role="menuitem" className={`menu-item ${it.danger ? 'danger' : ''}`} disabled={it.disabled} title={it.disabled ? it.hint : undefined}
              onClick={() => { setOpen(false); it.onClick?.() }}>
              <span>{it.label}{it.disabled && it.hint && <span className="hint">{it.hint}</span>}</span>
            </button>)}
        </div>
      )}
    </div>
  )
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map(t => (
        <button key={t.id} role="tab" aria-selected={value === t.id} className={`tab ${value === t.id ? 'on' : ''}`} onClick={() => onChange(t.id)}>
          {t.label}{t.count !== undefined && <span className="n">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <div className="field"><label>{label}</label>{children}{hint && <span className="hint">{hint}</span>}</div>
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
  return <div className="empty"><Shape name="spark" /><h3>{title}</h3><div>{children}</div>{action && <div style={{ marginTop: 14 }}>{action}</div>}</div>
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

export function PeoplePicker({ value, onChange, options, placeholder = 'Add a person' }: { value: string[]; onChange: (v: string[]) => void; options?: Person[]; placeholder?: string }) {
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
      <select value="" onChange={e => e.target.value && onChange([...value, e.target.value])}>
        <option value="">{placeholder}</option>
        {opts.filter(p => !value.includes(p.id)).map(p => <option key={p.id} value={p.id}>{fullName(p)} ({p.position})</option>)}
      </select>
    </div>
  )
}

export function PersonSelect({ value, onChange, options, none = 'Select a person' }: { value?: string; onChange: (v: string) => void; options?: Person[]; none?: string }) {
  const all = useStore(s => s.people).filter(p => !p.removed)
  return (
    <select value={value ?? ''} onChange={e => onChange(e.target.value)}>
      <option value="">{none}</option>
      {(options ?? all).map(p => <option key={p.id} value={p.id}>{fullName(p)}</option>)}
    </select>
  )
}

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
    <Modal title={q.title} onClose={() => close(false)} footer={<><button className="btn ghost small" onClick={() => close(false)}>Cancel</button><button className="btn small" onClick={() => close(true)}>{q.yes}</button></>}>
      <p>{q.text}</p>
    </Modal>
  )
}
