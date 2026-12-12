// The shell for the Children's Theatre Investment Fund module. It shows no board
// navigation, page or data. People with both modules switch with ModuleSwitcher.
import { useEffect, useMemo, useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import {
  BookOpen, CalendarRange, ChevronDown, ClipboardCheck, Files, FolderKanban, Home, Inbox, Landmark, ListChecks, Scale, Search, Send, Settings as Cog,
  ShieldCheck, Users,
} from 'lucide-react'
import { mutate, useStore } from '../store'
import { fullName } from '../lib'
import { Menu, Modal, Tag } from '../ui'
import type { Person } from '../types'
import type { FundCapName } from './types'
import { DemoBar, ModuleSwitcher } from './modules'
import { ROLE_LABEL, STAGE_NAME, canSeeApplication, canSeeCard, fundRolesOf, missingAcks, useFund, useFundCan, useMeId, usePeople, useTasks } from './store'
import FundHome from './pages/Home'
import FundTasks from './pages/Tasks'
import Placeholder from './pages/Placeholder'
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
    f.register.forEach(r => out.push({ type: 'Register', title: `${r.registerNo}: ${r.projectTitle}`, sub: r.organisationName, to: '/fund/register' }))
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
  const roleLabel = fundRolesOf(id, f).map(r => ROLE_LABEL[r]).join(', ')

  const L = ({ to, icon: I, children, badge, end }: { to: string; icon: typeof Users; children: string; badge?: number; end?: boolean }) =>
    <NavLink to={to} end={end} className={({ isActive }) => (isActive ? 'on' : '')}><I size={17} />{children}{!!badge && <span className="badge">{badge}</span>}</NavLink>

  const ph = (title: string, area: string, sub: string) => <Guard area={area}><Placeholder title={title} sub={sub} /></Guard>

  return (
    <div className="shell">
      <aside className="side">
        <div className="side-brand">
          <img src="/logos/initiative-cream.png" alt="National Children's Theatre Initiative" />
          <div className="app fund">Children's Theatre Investment Fund</div>
          <ModuleSwitcher />
        </div>
        <nav className="nav" aria-label="Fund">
          <L to="/fund" icon={Home} end>Home</L>
          <L to="/fund/tasks" icon={ListChecks} badge={tasks.length}>Tasks</L>
          {staff && <L to="/fund/intake" icon={Inbox} badge={intakeWaiting}>Intake</L>}
          {(staff || chair || liaison) && <L to="/fund/applications" icon={Files}>Applications</L>}
          {council && <L to="/fund/assess" icon={ClipboardCheck} badge={toAssess}>My assessments</L>}
          {(staff || bridge) && <L to="/fund/board" icon={Send} badge={readyForBoard}>Board submissions</L>}
          <L to="/fund/rounds" icon={CalendarRange}>Rounds</L>
          <hr />
          <L to="/fund/register" icon={Scale}>Register</L>
          <L to="/fund/projects" icon={FolderKanban}>Funded projects</L>
          <L to="/fund/library" icon={BookOpen} badge={acks}>Council library</L>
          <L to="/fund/meetings" icon={Landmark}>Council meetings</L>
          <L to="/fund/people" icon={Users}>People</L>
          {(staff || chair || liaison || can('fundManager')) && <hr />}
          {(staff || chair || liaison) && <L to="/fund/settings" icon={Cog}>Settings</L>}
          {(can('fundManager') || chair) && <L to="/fund/audit" icon={ShieldCheck}>Audit</L>}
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
            items={[{ heading: 'Signed in with two-step check' }, { label: 'My profile and interests', onClick: () => nav('/fund/me') }, 'sep', { label: 'Sign out', onClick: () => mutate(st => { st.signedIn = false }) }]} />
        </header>
        <main className="main">
          <Routes>
            <Route index element={<FundHome />} />
            <Route path="tasks" element={<FundTasks />} />
            <Route path="intake/*" element={ph('Intake', 'intake', 'Expressions of interest waiting to be loaded. Only organisation, title, key people and partners show until you declare.')} />
            <Route path="applications/*" element={ph('Applications', 'applications', 'Applications you may see, after declaring on each one.')} />
            <Route path="declare/:id" element={ph('Declare your interests', 'declare', 'Declare on this application before you see more than its card.')} />
            <Route path="assess/*" element={ph('My assessments', 'assess', 'Applications assigned to you for assessment.')} />
            <Route path="board/*" element={ph('Board submissions', 'board', 'Recommendations ready to send to the Board, and batches already sent.')} />
            <Route path="rounds/*" element={ph('Rounds', 'rounds', 'Round timelines, applications in each round and the envelope remaining.')} />
            <Route path="register" element={ph('Council recommendations and Board decisions', 'register', 'Every Council recommendation and the Board\'s decision on it.')} />
            <Route path="projects/*" element={ph('Funded projects', 'projects', 'Projects the Board has funded.')} />
            <Route path="library" element={ph('Council library', 'library', 'The Council Charter, conflict of interest policy, assessment guide and other documents.')} />
            <Route path="meetings" element={ph('Council meetings', 'meetings', 'Records of Council meetings.')} />
            <Route path="me" element={ph('My profile and interests', 'me', 'Your standing interests, confirmations and acknowledgements.')} />
            <Route path="people" element={ph('People', 'people', 'Council members and their terms, and Fund staff.')} />
            <Route path="settings" element={ph('Settings', 'settings', 'Criteria versions, stage settings, eligibility tests and the change log.')} />
            <Route path="audit" element={ph('Audit', 'audit', 'The Fund audit view.')} />
            <Route path="*" element={<Navigate to="/fund" replace />} />
          </Routes>
        </main>
      </div>
      {search && <FundSearch onClose={() => setSearch(false)} />}
    </div>
  )
}

