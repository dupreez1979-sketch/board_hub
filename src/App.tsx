import { useEffect, useMemo, useState } from 'react'
import { BrowserRouter, HashRouter, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import {
  CalendarDays, CheckSquare, ClipboardList, FileText, FolderOpen, Gavel, LayoutDashboard, Mail, Scale, Search, Settings as Cog, ShieldCheck,
  Users, UsersRound, CalendarRange, ChevronDown, Menu as MenuIcon,
} from 'lucide-react'
import { allActions, allDecisions, can, canSeeFile, canSeeMeeting, canSeeResolution, get, isOverdue, log, mutate, openMeetingVotes, personName, rebuildStalePacks, resetDemo, sendDueReminders, syncResolutions, toast, useMe, useStore, visibleActions, visibleDecisions } from './store'
import { ACCESS_LABEL, fmtDate, fullName, nowISO, stripHtml } from './lib'
import { Avatar, ConfirmHost, Menu, Modal, Shape, Tag, Toast, anyModalOpen, confirmDialog, rowLink, usePageTitle } from './ui'
import Dashboard from './pages/Dashboard'
import { Meetings, MeetingPage, EmailHistory } from './pages/Meetings'
import AgendaEditor from './pages/AgendaEditor'
import { PackReader, DocView } from './pages/Pack'
import { Actions, Decisions } from './pages/Registers'
import { Between, BetweenDetail } from './pages/Between'
import { Documents, SignPage, docsLink } from './pages/Documents'
import { People, Interests, Committees, Profile } from './pages/People'
import { WorkPlan, SettingsPage, AuditLog } from './pages/Admin'
// Fund module: shell, module guard, switcher and demo bar live in src/fund
import FundShell from './fund/FundShell'
import { DemoBar, ModuleSwitcher, RequireModule } from './fund/modules'

function signIn() {
  mutate(s => { s.signedIn = true; const p = s.people.find(x => x.id === s.userId); if (p) p.lastSignIn = nowISO() })
  log('Security', 'Signed in with two-step sign-in')
}
function signOut(why?: string) {
  log('Security', why ? `Signed out automatically after ${why}` : 'Signed out')
  mutate(st => { st.signedIn = false })
}

function SignIn() {
  const [step, setStep] = useState<'password' | 'mfa' | 'recovery'>('password')
  const [code, setCode] = useState('')
  const [recovery, setRecovery] = useState('')
  const [note, setNote] = useState('')
  usePageTitle('Sign in')
  const codeOk = step === 'mfa' ? code.length === 6 : step === 'recovery' ? recovery.replace(/[^a-z0-9]/gi, '').length >= 8 : true
  const submit = () => {
    if (step === 'password') { setStep('mfa'); setNote(''); return }
    if (!codeOk) { setNote(step === 'mfa' ? 'Enter all 6 digits of the code.' : 'Enter the whole recovery code, for example ABCD-1234.'); return }
    signIn()
  }
  return (
    <div className="auth">
      <div className="auth-art">
        <Shape name="star" size={120} colour="var(--hot)" style={{ top: 40, right: 50, transform: 'rotate(-12deg)' }} />
        <Shape name="blob" size={180} colour="var(--yellow)" style={{ bottom: -50, right: 90 }} />
        <img src={import.meta.env.BASE_URL + 'logos/initiative-cream.png'} alt="National Children's Theatre Initiative" style={{ width: 280 }} />
        <div>
          <h1>The Initiative <em style={{ fontStyle: 'normal', color: 'var(--hot)' }}>Hub.</em></h1>
          <p style={{ fontSize: 17, maxWidth: '36ch', marginTop: 16, color: 'rgba(255,248,231,.85)' }}>
            The private workspace of the National Children's Theatre Initiative, for the Board, the Investment Fund and the Advisory Council.
          </p>
        </div>
        <div className="tiny" style={{ color: 'rgba(255,248,231,.6)' }}>Theatre for Every Child.</div>
      </div>
      <div className="auth-form">
        <form className="box stack" noValidate={step !== 'password'} onSubmit={e => { e.preventDefault(); submit() }}>
          {step === 'password' ? (
            <>
              <h2>Sign in</h2>
              <p className="muted">Access is by invitation only. Use the email address your invitation was sent to.</p>
              <div className="field"><label htmlFor="em">Email</label><input id="em" type="email" defaultValue="alex.morgan@example.org.au" required /></div>
              <div className="field"><label htmlFor="pw">Password</label><input id="pw" type="password" defaultValue="prototype-only" required /></div>
              <button className="btn" type="submit">Continue</button>
              <button type="button" className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => setNote('Prototype: in the real product we would email you a link to set a new password. Nothing is sent here.')}>Forgot your password?</button>
              {note && <div className="alert info tiny" role="status">{note}</div>}
            </>
          ) : step === 'mfa' ? (
            <>
              <h2>Two-step sign-in</h2>
              <p className="muted">Enter the 6-digit code from your authenticator app. Every account uses two-step sign-in.</p>
              <div className="field"><label htmlFor="otp">Authentication code</label>
                <input id="otp" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code} aria-invalid={!!note} aria-describedby={note ? 'otp-err' : undefined}
                  onChange={e => { setCode(e.target.value.replace(/\D/g, '')); setNote('') }} placeholder="000000" style={{ fontSize: 22, letterSpacing: '0.4em', textAlign: 'center' }} /></div>
              {note && <div className="small" id="otp-err" role="alert" style={{ color: '#a31a3e' }}>{note}</div>}
              <button className="btn" type="submit">Verify and sign in</button>
              <button type="button" className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => { setStep('recovery'); setNote('') }}>Use a recovery code instead</button>
            </>
          ) : (
            <>
              <h2>Use a recovery code</h2>
              <p className="muted">Enter one of the recovery codes you saved when you set up two-step sign-in. Each code works once.</p>
              <div className="field"><label htmlFor="rc">Recovery code</label>
                <input id="rc" type="text" autoFocus value={recovery} maxLength={20} aria-invalid={!!note} aria-describedby={note ? 'rc-err' : undefined} onChange={e => { setRecovery(e.target.value); setNote('') }} placeholder="ABCD-1234" /></div>
              {note && <div className="small" id="rc-err" role="alert" style={{ color: '#a31a3e' }}>{note}</div>}
              <button className="btn" type="submit">Sign in</button>
              <button type="button" className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => { setStep('mfa'); setNote('') }}>Use my authenticator app instead</button>
            </>
          )}
          <div className="alert info tiny">Prototype: any details will sign you in. No real data is stored.</div>
        </form>
      </div>
    </div>
  )
}

function SearchModal({ onClose }: { onClose: () => void }) {
  const s = useStore()
  const me = useMe()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [type, setType] = useState('All')
  const results = useMemo(() => {
    const out: { type: string; title: string; sub: string; to: string }[] = []
    const visible = s.meetings.filter(m => canSeeMeeting(me, m))
    visible.forEach(m => {
      out.push({ type: 'Meetings', title: m.title, sub: fmtDate(m.date), to: `/meetings/${m.id}` })
      m.sections.forEach(sec => sec.items.forEach(it => {
        it.docs.forEach(d => out.push({ type: 'Meeting documents', title: d.name, sub: `${m.title}, ${it.title}`, to: `/meetings/${m.id}` }))
      }))
      if (m.pack) out.push({ type: 'Board packs', title: `Board pack: ${m.title}`, sub: fmtDate(m.date), to: `/meetings/${m.id}/pack` })
    })
    s.files.filter(f => canSeeFile(s.folders, me, f))
      .forEach(f => out.push({ type: 'Governance documents', title: f.name, sub: s.folders.find(x => x.id === f.folderId)?.name ?? 'All documents', to: docsLink(f.folderId, f.id) }))
    s.resolutions.filter(r => canSeeResolution(me, r)).forEach(r => {
      const kind = r.kind === 'report' ? 'Report' : 'Circular resolution'
      out.push({ type: 'Between meetings', title: r.title, sub: kind, to: `/between/${r.id}` })
      r.docs.forEach(d => out.push({ type: 'Between meetings', title: d.name, sub: `Document in the ${kind.toLowerCase()} ${r.title}`, to: `/between/${r.id}` }))
    })
    visibleActions(s, me).forEach(a => out.push({ type: 'Actions', title: a.minute.title, sub: `${a.minute.owners?.map(personName).join(', ') || 'Unassigned'}. ${a.meeting.title}, ${a.num} ${a.item.title}`, to: `/meetings/${a.meeting.id}/view/minutes` }))
    visibleDecisions(s, me).forEach(d => out.push({ type: 'Decisions', title: d.title, sub: `${fmtDate(d.date)}. ${stripHtml(d.body).slice(0, 70)}`, to: d.resolutionId ? `/between/${d.resolutionId}` : `/meetings/${d.meetingId}/view/minutes` }))
    const needle = q.trim().toLowerCase()
    return needle ? out.filter(r => (type === 'All' || r.type === type) && (r.title + ' ' + r.sub).toLowerCase().includes(needle)) : []
  }, [q, type, s, me])
  const LIMIT = 30
  const types = ['All', 'Meetings', 'Board packs', 'Meeting documents', 'Governance documents', 'Between meetings', 'Actions', 'Decisions']
  const open = (to: string) => { nav(to); onClose() }
  // arrow keys move from the search box into the results and between them
  const rows = (el: HTMLElement) => [...(el.closest('.modal')?.querySelectorAll<HTMLElement>('.search-results [role=link]') ?? [])]
  const arrows = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const list = rows(e.currentTarget)
    if (!list.length) return
    e.preventDefault()
    const i = list.indexOf(document.activeElement as HTMLElement)
    const next = e.key === 'ArrowDown' ? Math.min(i + 1, list.length - 1) : i - 1
    if (next < 0) (e.currentTarget.closest('.modal')?.querySelector('input[type=search]') as HTMLElement | null)?.focus()
    else list[next].focus()
  }
  return (
    <Modal title="Search" onClose={onClose} wide>
      <input type="search" autoFocus aria-label="Search" placeholder="Search meetings, papers, documents, actions and decisions" value={q} onChange={e => setQ(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && results[0]) { e.preventDefault(); open(results[0].to) } else arrows(e) }} />
      <div className="chips">{types.map(t => <button key={t} className={`chip ${type === t ? 'on' : ''}`} aria-pressed={type === t} onClick={() => setType(t)}>{t}</button>)}</div>
      <div className="card flush search-results" style={{ maxHeight: 360, overflowY: 'auto' }} onKeyDown={arrows} aria-live="polite">
        {results.length === 0 && <div className="empty" style={{ padding: 28 }}>{q.trim() ? 'Nothing matches that search.' : 'Start typing to search.'}</div>}
        {results.slice(0, LIMIT).map((r, i) => (
          <div key={i} className="lrow click" {...rowLink(() => open(r.to))}>
            <div className="grow"><div className="title">{r.title}</div><div className="small muted">{r.sub}</div></div><Tag tone="soft">{r.type}</Tag>
          </div>
        ))}
        {results.length > LIMIT && <div className="small muted" style={{ padding: '10px 16px' }}>Showing the first {LIMIT} of {results.length} results. Type more of a word, or choose a type above, to narrow the search.</div>}
      </div>
    </Modal>
  )
}

function Shell() {
  const me = useMe()
  const s = useStore()
  const nav = useNavigate()
  const [search, setSearch] = useState(false)
  const [navOpen, setNavOpen] = useState(false)
  const loc = useLocation()
  useEffect(() => { setNavOpen(false) }, [loc.pathname])
  // sign out after the period of inactivity set in Settings
  const timeout = s.settings.sessionTimeoutMins
  useEffect(() => {
    let last = Date.now()
    const touch = () => { last = Date.now() }
    const evs = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    evs.forEach(e => window.addEventListener(e, touch, { passive: true }))
    const t = window.setInterval(() => {
      if (Date.now() - last >= timeout * 60000 && get().signedIn) { signOut(`${timeout} minutes without activity`); toast('You were signed out after a period of inactivity') }
    }, 15000)
    return () => { evs.forEach(e => window.removeEventListener(e, touch)); window.clearInterval(t) }
  }, [timeout])
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); if (!anyModalOpen()) setSearch(true) } }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])
  const myActions = allActions(s).filter(a => a.minute.owners?.includes(me.id) && !['done', 'cancelled'].includes(a.minute.status ?? '')).length
  const toSign = s.files.filter(f => f.sign?.status === 'pending' && f.sign.signers.includes(me.id) && !f.sign.signed.includes(me.id)).length
  const openVotes = s.resolutions.filter(r => r.status === 'voting' && r.voters.includes(me.id) && !r.ballots.some(b => b.person === me.id)).length + openMeetingVotes(s, me).length
  const L = ({ to, icon: I, children, badge, end }: { to: string; icon: typeof Users; children: string; badge?: number; end?: boolean }) =>
    <NavLink to={to} end={end} className={({ isActive }) => (isActive ? 'on' : '')}><I size={17} />{children}{!!badge && <span className="badge">{badge}</span>}</NavLink>
  return (
    <div className={`shell ${navOpen ? 'nav-open' : ''}`}>
      {navOpen && <div className="side-scrim" onClick={() => setNavOpen(false)} aria-hidden="true" />}
      <a className="skip" href="#main" onClick={e => { e.preventDefault(); const m = document.getElementById('main'); m?.focus() }}>Skip to main content</a>
      <aside className="side governance" id="main-nav">
        <div className="side-brand">
          <img src={import.meta.env.BASE_URL + 'logos/initiative-cream.png'} alt="National Children's Theatre Initiative" />
          <div className="app">The Initiative Hub</div>
          <div className="modname">Governance</div>
          <ModuleSwitcher />{/* Fund module: Board / Fund switcher for people with both */}
        </div>
        <nav className="nav" aria-label="Main">
          <L to="/" icon={LayoutDashboard} end badge={toSign}>Dashboard</L>
          <L to="/meetings" icon={CalendarDays}>Meetings</L>
          <L to="/actions" icon={CheckSquare} badge={myActions}>Actions</L>
          <L to="/decisions" icon={Gavel}>Decisions</L>
          <L to="/between" icon={Mail} badge={openVotes}>Between meetings</L>
          <hr />
          <L to="/documents" icon={FolderOpen}>Documents</L>
          <L to="/interests" icon={Scale}>Interests</L>
          <L to="/people" icon={Users}>People</L>
          <L to="/committees" icon={UsersRound}>Committees</L>
          <L to="/workplan" icon={CalendarRange}>Annual work plan</L>
          {can(me, 'admin') && <><hr /><L to="/audit" icon={ShieldCheck}>Audit log</L><L to="/settings" icon={Cog}>Settings</L></>}
        </nav>
        <div className="side-foot">Theatre for Every Child.</div>
      </aside>
      <div className="mainwrap">
        {/* Fund module: shared demo bar with the Fund people in the "Viewing as" picker */}
        <DemoBar />
        <header className="topbar">
          <button className="iconbtn navbtn" aria-label={navOpen ? 'Close menu' : 'Open menu'} aria-expanded={navOpen} aria-controls="main-nav" onClick={() => setNavOpen(v => !v)}><MenuIcon size={18} /></button>
          <button className="searchbtn" onClick={() => setSearch(true)}><Search size={15} />Search <span className="right"><kbd>Ctrl</kbd> <kbd>K</kbd></span></button>
          <div className="right" />
          <Menu trigger={<button className="row" style={{ background: 'none', border: 0, cursor: 'pointer', gap: 8, color: 'var(--ink)' }}>
            <Avatar id={me.id} /><span style={{ textAlign: 'left' }}><span className="bold" style={{ display: 'block', lineHeight: 1.2 }}>{fullName(me)}</span><span className="tiny muted">{ACCESS_LABEL[me.access]}</span></span><ChevronDown size={15} /></button>}
            items={[{ heading: 'Signed in with two-step sign-in' }, { label: 'My profile and security', onClick: () => nav('/profile') }, 'sep', { label: 'Sign out', onClick: () => signOut() }]} />
        </header>
        <main className="main" id="main" tabIndex={-1}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/meetings" element={<Meetings />} />
            <Route path="/meetings/:id" element={<MeetingPage />} />
            <Route path="/meetings/:id/emails" element={<EmailHistory />} />
            <Route path="/meetings/:id/agenda" element={<AgendaEditor />} />
            <Route path="/meetings/:id/pack" element={<PackReader />} />
            <Route path="/meetings/:id/view/:kind" element={<DocView />} />
            <Route path="/actions" element={<Actions />} />
            <Route path="/decisions" element={<Decisions />} />
            <Route path="/between" element={<Between />} />
            <Route path="/between/:id" element={<BetweenDetail />} />
            <Route path="/documents" element={<Documents />} />
            <Route path="/documents/sign/:fileId" element={<SignPage />} />
            <Route path="/people" element={<People />} />
            <Route path="/interests" element={<Interests />} />
            <Route path="/committees" element={<Committees />} />
            <Route path="/workplan" element={<WorkPlan />} />
            <Route path="/profile" element={<Profile />} />
            {/* both pages explain the restriction themselves to people without admin access */}
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/audit" element={<AuditLog />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </main>
      </div>
      {search && <SearchModal onClose={() => setSearch(false)} />}
    </div>
  )
}

// The shareable review copy is served from one file inside a frame, so it uses hash addresses (#/fund).
const Router = import.meta.env.VITE_SHARE ? HashRouter : BrowserRouter

export default function App() {
  const signedIn = useStore(s => s.signedIn)
  // a board pack left out of date rebuilds itself once the agenda has been quiet for 30 minutes
  useEffect(() => { rebuildStalePacks(); const t = window.setInterval(rebuildStalePacks, 60000); return () => window.clearInterval(t) }, [])
  // circular resolutions open and close themselves at their scheduled times
  useEffect(() => { syncResolutions(); const t = window.setInterval(syncResolutions, 20000); return () => window.clearInterval(t) }, [])
  // action owners and meeting attendees are reminded automatically, by the number of days set in Settings
  useEffect(() => { const run = () => { if (get().signedIn) sendDueReminders() }; const first = window.setTimeout(run, 1000); const t = window.setInterval(run, 60 * 60000); return () => { window.clearTimeout(first); window.clearInterval(t) } }, [])
  return (
    <Router>
      {signedIn ? (
        // Fund module: each shell is guarded by its module. Fund-only people typing a board URL land on /fund; directors typing /fund land on the board.
        <Routes>
          <Route path="/fund/*" element={<RequireModule module="fund"><FundShell /></RequireModule>} />
          <Route path="*" element={<RequireModule module="board"><Shell /></RequireModule>} />
        </Routes>
      ) : <SignIn />}
      <ConfirmHost />
      <Toast />
    </Router>
  )
}
