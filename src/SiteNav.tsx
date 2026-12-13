// Shared navigation for every module. One menu model drives both the desktop sidebar and the
// phone menu. The phone menu follows the public website: a sticky bar with the logo and an
// outlined burger button, opening a full-width panel with large rows and accordion groups
// (one open at a time). Escape, a tap on a link, or a change of page closes it.
import { useEffect, useId, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { Check, ChevronDown, type LucideIcon } from 'lucide-react'
import { MODULES, MODULE_LIST, moduleForPath } from './modules'
import { ModuleSwitcher, useHasModule } from './fund/modules'

export interface NavChild { to: string; label: string; badge?: number }
export interface NavEntry {
  key: string
  to: string
  label: string
  icon: LucideIcon
  badge?: number
  end?: boolean
  /** Pages under this entry on the desktop (shown there as tabs on the page); on phones, the accordion's links. */
  children?: NavChild[]
}
export interface NavSection { heading?: string; entries: NavEntry[] }

const pathOf = (to: string) => to.split('?')[0]
const within = (pathname: string, to: string, end?: boolean) => {
  const p = pathOf(to)
  return end ? pathname === p : pathname === p || pathname.startsWith(p === '/' ? '/__never__' : `${p}/`)
}
/** Is this entry the current one? True on its own page, or on any of its children's pages. */
export const entryActive = (pathname: string, e: NavEntry) =>
  within(pathname, e.to, e.end) || !!e.children?.some(c => within(pathname, c.to))

/** Desktop sidebar: grouped links with small headings. */
export function SideNav({ sections, label }: { sections: NavSection[]; label: string }) {
  const { pathname } = useLocation()
  return (
    <nav className="nav" aria-label={label}>
      {sections.map((s, i) => (
        <div key={i} className="nav-sec">
          {s.heading && <div className="nav-h">{s.heading}</div>}
          {s.entries.map(e => {
            const I = e.icon
            const on = entryActive(pathname, e)
            return (
              <NavLink key={e.key} to={e.to} end={e.end} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}>
                <I size={17} />{e.label}{!!e.badge && <span className="badge">{e.badge}</span>}
              </NavLink>
            )
          })}
        </div>
      ))}
    </nav>
  )
}

/** Tabs at the top of a page that belongs to a grouped menu entry, so its sibling pages are one tap away. */
export function SectionTabs({ sections }: { sections: NavSection[] }) {
  const { pathname } = useLocation()
  const entry = sections.flatMap(s => s.entries).find(e => e.children && e.children.length > 1 && e.children.some(c => pathname === pathOf(c.to)))
  if (!entry?.children) return null
  return (
    <nav className="sectabs" aria-label={entry.label}>
      {entry.children.map(c => (
        <Link key={c.to} to={c.to} className={pathname === pathOf(c.to) ? 'on' : ''} aria-current={pathname === pathOf(c.to) ? 'page' : undefined}>
          {c.label}{!!c.badge && <span className="badge">{c.badge}</span>}
        </Link>
      ))}
    </nav>
  )
}

/** Phone and small tablet header, with the burger menu. Hidden on wide screens, where the sidebar shows. */
export function MobileHeader({ sections, actions }: { sections: NavSection[]; actions: { label: string; to?: string; onClick?: () => void; primary?: boolean }[] }) {
  const { pathname } = useLocation()
  const current = MODULES[moduleForPath(pathname)]
  const has = useHasModule()
  const held = MODULE_LIST.filter(m => has(m.access))
  const [open, setOpen] = useState(false)
  const [group, setGroup] = useState<string | null>(null)
  const id = useId()
  useEffect(() => { setOpen(false) }, [pathname])
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); document.getElementById(`${id}-burger`)?.focus() } }
    document.addEventListener('keydown', key)
    document.body.classList.add('mnav-open')
    return () => { document.removeEventListener('keydown', key); document.body.classList.remove('mnav-open') }
  }, [open, id])
  // Open the group that holds the current page when the menu opens.
  useEffect(() => {
    if (open) setGroup(sections.flatMap(s => s.entries).find(e => e.children && e.children.length > 1 && entryActive(pathname, e))?.key ?? null)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (k: string) => setGroup(g => (g === k ? null : k))
  const entries = sections.flatMap(s => s.entries)
  const total = entries.reduce((n, e) => n + (e.badge || 0), 0)

  return (
    <header className="mhead" style={{ background: current.colour }}>
      <div className="mhead-row">
        <Link to={current.home} className="mhead-brand" aria-label={`${current.name} home`}>
          <img src={import.meta.env.BASE_URL + 'logos/initiative-cream.png'} alt="" />
          <span className="mhead-mod" style={{ borderLeftColor: current.accent }}>{current.name}</span>
        </Link>
        <button type="button" id={`${id}-burger`} className="burger" aria-expanded={open} aria-controls={`${id}-menu`} aria-label={open ? 'Close menu' : `Open menu${total ? `, ${total} waiting` : ''}`} onClick={() => setOpen(!open)}>
          {open
            ? <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5 L19 19 M19 5 L5 19" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" fill="none" /></svg>
            : <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6 H20 M4 12 H20 M4 18 H20" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" fill="none" /></svg>}
          {!open && total > 0 && <span className="burger-dot" aria-hidden="true" />}
        </button>
      </div>
      {open && (
        <nav id={`${id}-menu`} className="mmenu" aria-label={`${current.name} menu`} onClick={e => { if ((e.target as Element).closest('a')) setOpen(false) }}>
          <div className="mmenu-inner">
            {entries.map(e => {
              const kids = e.children ?? []
              if (kids.length > 1) {
                const isOpen = group === e.key
                const badge = kids.reduce((n, c) => n + (c.badge || 0), 0) || e.badge
                return (
                  <div key={e.key} className="m-group">
                    <button type="button" className="m-toggle" aria-expanded={isOpen} aria-controls={`${id}-${e.key}`} onClick={() => toggle(e.key)}>
                      <span>{e.label}{!!badge && <span className="badge">{badge}</span>}</span><ChevronDown size={20} aria-hidden="true" />
                    </button>
                    {isOpen && (
                      <ul id={`${id}-${e.key}`} className="m-sub" style={{ borderLeftColor: current.accent }}>
                        {kids.map(c => <li key={c.to}><Link to={c.to} aria-current={pathname === pathOf(c.to) ? 'page' : undefined}>{c.label}{!!c.badge && <span className="badge">{c.badge}</span>}</Link></li>)}
                      </ul>
                    )}
                  </div>
                )
              }
              const on = entryActive(pathname, e)
              return <Link key={e.key} to={e.to} className="m-top" aria-current={on ? 'page' : undefined}>{e.label}{!!e.badge && <span className="badge">{e.badge}</span>}</Link>
            })}
            {held.length > 1 && (
              <div className="m-group">
                <button type="button" className="m-toggle" aria-expanded={group === '__mod'} aria-controls={`${id}-mod`} onClick={() => toggle('__mod')}>
                  <span>Switch module</span><ChevronDown size={20} aria-hidden="true" />
                </button>
                {group === '__mod' && (
                  <ul id={`${id}-mod`} className="m-sub m-mods" style={{ borderLeftColor: current.accent }}>
                    {held.map(m => (
                      <li key={m.id}><Link to={m.home} aria-current={m.id === current.id ? 'true' : undefined}>
                        <i style={{ background: m.colour, borderColor: m.accent }} aria-hidden="true" /><span className="grow">{m.name}<small>{m.desc}</small></span>{m.id === current.id && <Check size={16} aria-label="You are here" />}
                      </Link></li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <div className="m-actions">
              {actions.map(a => a.to
                ? <Link key={a.label} to={a.to} className={a.primary ? 'primary' : ''}>{a.label}</Link>
                : <button key={a.label} type="button" className={a.primary ? 'primary' : ''} onClick={() => { setOpen(false); a.onClick?.() }}>{a.label}</button>)}
            </div>
          </div>
        </nav>
      )}
    </header>
  )
}

/** Sidebar shell used by both modules: brand, switcher, grouped links and footer. */
export function SideBar({ sections, label, colour, className, foot }: { sections: NavSection[]; label: string; colour: string; className: string; foot?: ReactNode }) {
  return (
    <aside className={`side ${className}`} style={{ background: colour }}>
      <div className="side-brand">
        <img src={import.meta.env.BASE_URL + 'logos/initiative-cream.png'} alt="National Children's Theatre Initiative" />
        <div className="app">The Initiative Hub</div>
        <ModuleSwitcher />
      </div>
      <SideNav sections={sections} label={label} />
      <div className="side-foot">{foot ?? 'Theatre for Every Child.'}</div>
    </aside>
  )
}
