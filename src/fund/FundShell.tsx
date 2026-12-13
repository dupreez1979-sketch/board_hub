// The shell for the Children's Theatre Investment Fund module. It shows no board
// navigation, page or data. People with both modules switch with ModuleSwitcher.
import { useEffect, useMemo, useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import {
  BookOpen, CalendarRange, ChevronDown, ClipboardCheck, Files, FolderKanban, Home, Inbox, Landmark, ListChecks, Mic, Scale, Search, Send, Settings as Cog,
  ShieldCheck, UserRound, Users, MoreHorizontal, PieChart, HelpCircle,
} from 'lucide-react'
import { mutate, useStore } from '../store'
import { fullName } from '../lib'
import { Menu, Modal, Tag } from '../ui'
import type { Person } from '../types'
import type { FundCapName } from './types'
import { DemoBar, ModuleSwitcher } from './modules'
import { MODULES } from '../modules'
import { ROLE_LABEL, STAGE_NAME, canSeeApplication, registerAccess, canSeeCard, fundRolesOf, missingAcks, useFund, useFundCan, useMeId, usePeople, useTasks } from './store'
import FundHome, { FundOverview } from './pages/Home'
import HowPage from './pages/How'
import FundTasks from './pages/Tasks'
import AuditPage from './pages/Audit'
import { IntakeList, IntakeLoad, IntakeNew } from './pages/Intake'
import ApplicationsList from './pages/Applications'
import ApplicationRecord from './pages/Application'
import DeclarePage from './pages/Declare'
import { RoundPage, RoundsList } from './pages/Rounds'
import BoardSubmissions from './pages/BoardSubmissions'
import { StepUpHost } from './StepUp'
// Build step 3: Council screens
import AssessPage, { AssessList } from './pages/Assess'
import RegisterPage from './pages/Register'
import { ProjectPage, ProjectsList } from './pages/Projects'
import LibraryPage from './pages/Library'
import MeetingsPage from './pages/Meetings'
import { PitchSessionPage, PitchSessionsList } from './pages/Pitches'
import MePage from './pages/Me'
import PeoplePage from './pages/People'
// Build step 4: settings
import SettingsPage from './pages/Settings'
import './fund.css'

/** Who may open each Fund area. Anything not listed is open to everyone with the Fund module. */
const AREA_CAPS: Record<string, FundCapName[]> = {
  intake: ['fundStaff'],
  board: ['fundStaff', 'boardBridge'],
  applications: ['fundStaff', 'councilChair', 'boardLiaison', 'council'],
  assess: ['council'],
  settings: ['fundStaff', 'councilChair', 'boardLiaison'],
  audit: ['fundManager', 'councilChair'],
}

function Guard({ area, children }: { area: string; children: React.ReactNode }) {
  const can = useFundCan()
  const caps = AREA_CAPS[area]
  if (caps && !caps.some(c => can(c))) return <Navigate to="/fund" replace />
  return <>{children}</>
}

function FundSearch({ onClose }: { onClose: () => void }) {
  const f = useFund()
  const id = useMeId()
  const board = useStore(s => s.people)
  const nav = useNavigate()
  const [q, setQ] = useState('')
  // Module-scoped: Fund records only, and only what this person may see. Before
  // declaring, only the card fields are searchable.
  const results = useMemo(() => {
    const out: { type: string; title: string; sub: string; to: string }[] = []
    f.applications.filter(a => canSeeCard(id, a, f, board)).forEach(a => {
      const open = canSeeApplication(id, a, f, board)
      out.push({ type: 'Applications', title: a.card.projectTitle, sub: `${a.card.organisationName}${open ? ` · ${a.reference} · ${STAGE_NAME[a.stage]}` : ' · declare to open'}`, to: open ? `/fund/applications/${a.id}` : `/fund/declare/${a.id}` })
    })
    f.register.filter(r => registerAccess(id, r, f) !== 'hidden').forEach(r => out.push({ type: 'Register', title: `${r.registerNo}: ${r.projectTitle}`, sub: r.organisationName, to: '/fund/register' }))
    f.fundedProjects.forEach(p => out.push({ type: 'Funded projects', title: p.projectTitle, sub: `${p.grantReference} · ${f.organisations.find(o => o.id === p.organisationId)?.legalName ?? ''}`, to: `/fund/projects/${p.id}` }))
    f.library.filter(d => d.visibility === 'council' || fundRolesOf(id, f).some(r => r === 'fund_manager' || r === 'fund_officer'))
      .forEach(d => out.push({ type: 'Council library', title: d.name, sub: `${d.folder}, version ${d.version}`, to: '/fund/library' }))
    const needle = q.trim().toLowerCase()
    return needle ? out.filter(r => (r.title + ' ' + r.sub).toLowerCase().includes(needle)).slice(0, 30) : []
  }, [q, f, id, board])
  return (
    <Modal title="Search the Fund" onClose={onClose} wide>
      <input type="search" autoFocus placeholder="Search applications, register, funded projects and the Council library" value={q} onChange={e => setQ(e.target.value)} />
      <div className="card flush" style={{ maxHeight: 360, overflowY: 'auto' }}>
        {results.length === 0 && <div className="empty" style={{ padding: 28 }}>{q ? 'Nothing matches that search.' : 'Start typing to search the Fund.'}</div>}
        {results.map((r, i) => (
          <div key={i} className="lrow click" onClick={() => { nav(r.to); onClose() }}>
            <div className="grow"><div className="title">{r.title}</div><div className="small muted">{r.sub}</div></div><Tag tone="soft">{r.type}</Tag>
          </div>
        ))}
      </div>
    </Modal>
  )
}

export default function FundShell() {
  const id = useMeId()
  const people = usePeople()
  const me = people(id)
  const can = useFundCan()
  const f = useFund()
  const tasks = useTasks()
  const nav = useNavigate()
  const loc = useLocation()
  const [search, setSearch] = useState(false)
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); setSearch(true) } }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])
  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname])

  const staff = can('fundStaff'), council = can('council'), chair = can('councilChair'), liaison = can('boardLiaison'), bridge = can('boardBridge')
  const intakeWaiting = f.intake.filter(i => i.status === 'received' || i.status === 'needs_attention').length
  const toAssess = tasks.filter(t => t.kind === 'assess' || t.kind === 'declare').length
  const acks = council || liaison ? missingAcks(id, f).length : 0
  const readyForBoard = f.boardDrafts.filter(d => (staff && d.status === 'draft') || (bridge && d.status === 'ready')).length
  const pitchBadge = tasks.filter(t => t.to?.startsWith('/fund/pitches')).length
  const roleLabel = fundRolesOf(id, f).map(r => ROLE_LABEL[r]).join(', ')

  type NavKey = 'home' | 'tasks' | 'intake' | 'applications' | 'assess' | 'board' | 'pitches' | 'rounds' | 'overview' | 'register' | 'projects' | 'library' | 'meetings' | 'people' | 'me' | 'how' | 'settings' | 'audit'
  const NAV: Record<NavKey, { to: string; icon: typeof Users; children: string; badge?: number; end?: boolean }> = {
    home: { to: '/fund', icon: Home, children: 'Home', end: true },
    tasks: { to: '/fund/tasks', icon: ListChecks, children: 'Tasks', badge: tasks.length },
    intake: { to: '/fund/intake', icon: Inbox, children: 'Intake', badge: intakeWaiting },
    applications: { to: '/fund/applications', icon: Files, children: 'Applications' },
    assess: { to: '/fund/assess', icon: ClipboardCheck, children: 'My assessments', badge: toAssess },
    board: { to: '/fund/board', icon: Send, children: 'Board submissions', badge: readyForBoard },
    pitches: { to: '/fund/pitches', icon: Mic, children: 'Pitch sessions', badge: pitchBadge },
    rounds: { to: '/fund/rounds', icon: CalendarRange, children: 'Rounds' },
    overview: { to: '/fund/overview', icon: PieChart, children: 'Fund overview' },
    register: { to: '/fund/register', icon: Scale, children: 'Register' },
    projects: { to: '/fund/projects', icon: FolderKanban, children: 'Funded projects' },
    library: { to: '/fund/library', icon: BookOpen, children: 'Council library', badge: acks },
    meetings: { to: '/fund/meetings', icon: Landmark, children: 'Council meetings' },
    people: { to: '/fund/people', icon: Users, children: 'People and terms' },
    me: { to: '/fund/me', icon: UserRound, children: 'My details' },
    how: { to: '/fund/how', icon: HelpCircle, children: 'How a grant is decided' },
    settings: { to: '/fund/settings', icon: Cog, children: 'Settings' },
    audit: { to: '/fund/audit', icon: ShieldCheck, children: 'Audit' },
  }
  // Each role sees the few pages it uses most; everything else it may open sits under More.
  const allowed: NavKey[] = ['home', 'tasks',
    ...(staff ? ['intake'] as NavKey[] : []), ...((staff || chair || liaison) ? ['applications'] as NavKey[] : []), ...(council ? ['assess'] as NavKey[] : []),
    ...((staff || bridge) ? ['board'] as NavKey[] : []), ...((staff || council) ? ['pitches'] as NavKey[] : []), 'rounds', ...(staff ? ['overview'] as NavKey[] : []),
    'register', 'projects', 'library', 'meetings', 'people', 'me', 'how',
    ...((staff || chair || liaison) ? ['settings'] as NavKey[] : []), ...((can('fundManager') || chair) ? ['audit'] as NavKey[] : [])]
  const want: NavKey[] = staff ? ['home', 'tasks', 'intake', 'applications', 'pitches', 'board', 'rounds', 'overview']
    : chair ? ['home', 'tasks', 'assess', 'applications', 'pitches', 'meetings', 'library']
    : council ? ['home', 'tasks', 'assess', 'pitches', 'meetings', 'library', 'me']
    : liaison ? ['home', 'tasks', 'meetings', 'library', 'applications', 'me']
    : bridge ? ['home', 'tasks', 'board', 'register', 'rounds']
    : ['home', 'tasks', 'rounds', 'register']
  const primary = want.filter(k => allowed.includes(k))
  const more = allowed.filter(k => !primary.includes(k))
  const moreBadge = more.reduce((n, k) => n + (NAV[k].badge || 0), 0)
  const inMore = more.some(k => k !== 'home' && loc.pathname.startsWith(NAV[k].to))
  const [moreOpen, setMoreOpen] = useState(inMore)
  useEffect(() => { if (inMore) setMoreOpen(true) }, [inMore])

  const L = ({ to, icon: I, children, badge, end }: { to: string; icon: typeof Users; children: string; badge?: number; end?: boolean }) =>
    <NavLink to={to} end={end} className={({ isActive }) => (isActive ? 'on' : '')}><I size={17} />{children}{!!badge && <span className="badge">{badge}</span>}</NavLink>

  return (
    <div className="shell fund-shell">
      <aside className="side fund" style={{ background: MODULES.fund.colour }}>
        <div className="side-brand">
          <img src={import.meta.env.BASE_URL + 'logos/initiative-cream.png'} alt="National Children's Theatre Initiative" />
          <div className="app">The Initiative Hub</div>
          <ModuleSwitcher />
        </div>
        <nav className="nav" aria-label="Fund">
          {primary.map(k => <L key={k} {...NAV[k]} />)}
          {more.length > 0 && (
            <details className="navmore" open={moreOpen} onToggle={e => setMoreOpen((e.target as HTMLDetailsElement).open)}>
              <summary><MoreHorizontal size={17} />More{moreBadge ? <span className="badge">{moreBadge}</span> : null}</summary>
              {more.map(k => <L key={k} {...NAV[k]} />)}
            </details>
          )}
        </nav>
        <div className="side-foot">Theatre for Every Child.</div>
      </aside>
      <div className="mainwrap">
        <DemoBar />
        <header className="topbar">
          <button className="searchbtn" onClick={() => setSearch(true)}><Search size={15} />Search the Fund <span className="right"><kbd>Ctrl</kbd> <kbd>K</kbd></span></button>
          <div className="right" />
          <Menu trigger={<button className="row" style={{ background: 'none', border: 0, cursor: 'pointer', gap: 8, color: 'var(--ink)' }}>
            <span className="avatar">{me ? `${me.firstName[0]}${me.lastName[0]}` : '?'}</span>
            <span style={{ textAlign: 'left' }}><span className="bold" style={{ display: 'block', lineHeight: 1.2 }}>{fullName(me as Person | undefined)}</span><span className="tiny muted">{roleLabel}</span></span><ChevronDown size={15} /></button>}
            items={[{ heading: 'Signed in with two-step check' }, { label: 'My details and interests', onClick: () => nav('/fund/me') }, 'sep', { label: 'Sign out', onClick: () => mutate(st => { st.signedIn = false }) }]} />
        </header>
        <main className="main">
          <Routes>
            <Route index element={<FundHome />} />
            <Route path="tasks" element={<FundTasks />} />
            <Route path="intake" element={<Guard area="intake"><IntakeList /></Guard>} />
            <Route path="intake/new" element={<Guard area="intake"><IntakeNew /></Guard>} />
            <Route path="intake/:id" element={<Guard area="intake"><IntakeLoad /></Guard>} />
            <Route path="applications" element={<Guard area="applications"><ApplicationsList /></Guard>} />
            <Route path="applications/:id" element={<Guard area="applications"><ApplicationRecord /></Guard>} />
            <Route path="applications/:id/:tab" element={<Guard area="applications"><ApplicationRecord /></Guard>} />
            <Route path="declare/:id" element={<DeclarePage />} />
            <Route path="assess" element={<Guard area="assess"><AssessList /></Guard>} />
            <Route path="assess/:id" element={<Guard area="assess"><AssessPage /></Guard>} />
            <Route path="board" element={<Guard area="board"><BoardSubmissions /></Guard>} />
            <Route path="rounds" element={<RoundsList />} />
            <Route path="rounds/:id" element={<RoundPage />} />
            <Route path="register" element={<RegisterPage />} />
            <Route path="projects" element={<ProjectsList />} />
            <Route path="projects/:id" element={<ProjectPage />} />
            <Route path="library" element={<LibraryPage />} />
            <Route path="pitches" element={<PitchSessionsList />} />
            <Route path="pitches/:id" element={<PitchSessionPage />} />
            <Route path="meetings" element={<MeetingsPage />} />
            <Route path="me" element={<MePage />} />
            <Route path="people" element={<PeoplePage />} />
            <Route path="settings" element={<Guard area="settings"><SettingsPage /></Guard>} />
            <Route path="audit" element={<Guard area="audit"><AuditPage /></Guard>} />
            <Route path="overview" element={<Guard area="intake"><FundOverview /></Guard>} />
            <Route path="how" element={<HowPage />} />
            <Route path="*" element={<Navigate to="/fund" replace />} />
          </Routes>
        </main>
      </div>
      {search && <FundSearch onClose={() => setSearch(false)} />}
      <StepUpHost />
    </div>
  )
}

