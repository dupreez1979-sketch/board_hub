import { useEffect, useMemo, useState } from 'react'
import { BrowserRouter, NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import {
  CalendarDays, CheckSquare, ClipboardList, FileText, FolderOpen, Gavel, LayoutDashboard, Mail, Scale, Search, Settings as Cog, ShieldCheck,
  Users, UsersRound, CalendarRange, ChevronDown,
} from 'lucide-react'
import { allActions, can, canSeeFile, canSeeMeeting, canSeeResolution, isOverdue, mutate, openMeetingVotes, resetDemo, useMe, useStore, visibleDecisions } from './store'
import { ACCESS_LABEL, fmtDate, fullName, nowISO, stripHtml } from './lib'
import { Avatar, ConfirmHost, Menu, Modal, Shape, Tag, Toast } from './ui'
import Dashboard from './pages/Dashboard'
import { Meetings, MeetingPage, EmailHistory } from './pages/Meetings'
import AgendaEditor from './pages/AgendaEditor'
import { PackReader, DocView } from './pages/Pack'
import { Actions, Decisions } from './pages/Registers'
import { Between, BetweenDetail } from './pages/Between'
import { Documents, SignPage } from './pages/Documents'
import { People, Interests, Committees, Profile } from './pages/People'
import { WorkPlan, SettingsPage, AuditLog } from './pages/Admin'

function SignIn() {
  const [step, setStep] = useState<'password' | 'mfa'>('password')
  const [code, setCode] = useState('')
  return (
    <div className="auth">
      <div className="auth-art">
        <Shape name="star" size={120} colour="var(--hot)" style={{ top: 40, right: 50, transform: 'rotate(-12deg)' }} />
        <Shape name="blob" size={180} colour="var(--yellow)" style={{ bottom: -50, right: 90 }} />
        <img src="/logos/initiative-cream.png" alt="National Children's Theatre Initiative" style={{ width: 280 }} />
        <div>
          <h1>Board <em style={{ fontStyle: 'normal', color: 'var(--hot)' }}>Hub.</em></h1>
          <p style={{ fontSize: 17, maxWidth: '36ch', marginTop: 16, color: 'rgba(255,248,231,.85)' }}>
            Meetings, board packs, minutes and decisions for the board of the National Children's Theatre Initiative.
          </p>
        </div>
        <div className="tiny" style={{ color: 'rgba(255,248,231,.6)' }}>Theatre for Every Child.</div>
      </div>
      <div className="auth-form">
        <form className="box stack" onSubmit={e => { e.preventDefault(); step === 'password' ? setStep('mfa') : mutate(s => { s.signedIn = true; const p = s.people.find(x => x.id === s.userId); if (p) p.lastSignIn = nowISO() }) }}>
          {step === 'password' ? (
            <>
              <h2>Sign in</h2>
              <p className="muted">Access is by invitation only. Use the email address your invitation was sent to.</p>
              <div className="field"><label htmlFor="em">Email</label><input id="em" type="email" defaultValue="alex.morgan@example.org.au" required /></div>
              <div className="field"><label htmlFor="pw">Password</label><input id="pw" type="password" defaultValue="prototype-only" required /></div>
              <button className="btn" type="submit">Continue</button>
              <button type="button" className="link small" style={{ alignSelf: 'flex-start' }}>Forgot your password?</button>
            </>
          ) : (
            <>
              <h2>Two-step check</h2>
              <p className="muted">Enter the 6-digit code from your authenticator app. Every account uses two-step sign-in.</p>
              <div className="field"><label htmlFor="otp">Authentication code</label>
                <input id="otp" type="text" inputMode="numeric" maxLength={6} autoFocus value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} placeholder="000000" style={{ fontSize: 22, letterSpacing: '0.4em', textAlign: 'center' }} /></div>
              <button className="btn" type="submit">Verify and sign in</button>
              <button type="button" className="link small" style={{ alignSelf: 'flex-start' }}>Use a recovery code instead</button>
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
      .forEach(f => out.push({ type: 'Governance documents', title: f.name, sub: s.folders.find(x => x.id === f.folderId)?.name ?? 'Documents', to: '/documents' }))
    s.resolutions.filter(r => canSeeResolution(me, r)).forEach(r => out.push({ type: 'Between meetings', title: r.title, sub: r.kind === 'report' ? 'Report' : 'Circular resolution', to: `/between/${r.id}` }))
    visibleDecisions(s, me).forEach(d => out.push({ type: 'Decisions', title: d.title, sub: `${fmtDate(d.date)}. ${stripHtml(d.body).slice(0, 70)}`, to: '/decisions' }))
    const needle = q.trim().toLowerCase()
    return out.filter(r => (type === 'All' || r.type === type) && needle && (r.title + ' ' + r.sub).toLowerCase().includes(needle)).slice(0, 30)
  }, [q, type, s, me])
  const types = ['All', 'Meetings', 'Board packs', 'Meeting documents', 'Governance documents', 'Between meetings', 'Decisions']
  return (
    <Modal title="Search" onClose={onClose} wide>
      <input type="search" autoFocus placeholder="Search meetings, papers, documents and decisions" value={q} onChange={e => setQ(e.target.value)} />
      <div className="chips">{types.map(t => <button key={t} className={`chip ${type === t ? 'on' : ''}`} onClick={() => setType(t)}>{t}</button>)}</div>
      <div className="card flush" style={{ maxHeight: 360, overflowY: 'auto' }}>
        {results.length === 0 && <div className="empty" style={{ padding: 28 }}>{q ? 'Nothing matches that search.' : 'Start typing to search.'}</div>}
        {results.map((r, i) => (
          <div key={i} className="lrow click" onClick={() => { nav(r.to); onClose() }}>
            <div className="grow"><div className="title">{r.title}</div><div className="small muted">{r.sub}</div></div><Tag tone="soft">{r.type}</Tag>
          </div>
        ))}
      </div>
    </Modal>
  )
}

function Shell() {
  const me = useMe()
  const s = useStore()
  const nav = useNavigate()
  const [search, setSearch] = useState(false)
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); setSearch(true) } }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])
  const myActions = allActions(s).filter(a => a.minute.owners?.includes(me.id) && !['done', 'cancelled'].includes(a.minute.status ?? '')).length
  const toSign = s.files.filter(f => f.sign?.status === 'pending' && f.sign.signers.includes(me.id) && !f.sign.signed.includes(me.id)).length
  const openVotes = s.resolutions.filter(r => r.status === 'voting' && r.voters.includes(me.id) && !r.ballots.some(b => b.person === me.id)).length + openMeetingVotes(s, me).length
  const L = ({ to, icon: I, children, badge, end }: { to: string; icon: typeof Users; children: string; badge?: number; end?: boolean }) =>
    <NavLink to={to} end={end} className={({ isActive }) => (isActive ? 'on' : '')}><I size={17} />{children}{!!badge && <span className="badge">{badge}</span>}</NavLink>
  return (
    <div className="shell">
      <aside className="side">
        <div className="side-brand">
          <img src="/logos/initiative-cream.png" alt="National Children's Theatre Initiative" />
          <div className="app">Board Hub</div>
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
        <div className="demo-bar">
          <span>Prototype with sample data.</span>
          <span className="row" style={{ gap: 6 }}>Viewing as
            <select value={me.id} onChange={e => { mutate(st => { st.userId = e.target.value }); nav('/') }} style={{ width: 'auto', padding: '2px 6px', fontSize: 12, fontWeight: 600 }} aria-label="View as another person">
              {s.people.filter(p => !p.removed).map(p => <option key={p.id} value={p.id}>{fullName(p)} ({ACCESS_LABEL[p.access]}{p.boardMember && p.access !== 'director' && p.access !== 'chair' ? ', board member' : ''})</option>)}
            </select>
          </span>
          <button className="link tiny right" onClick={() => { resetDemo(); nav('/') }}>Reset sample data</button>
        </div>
        <header className="topbar">
          <button className="searchbtn" onClick={() => setSearch(true)}><Search size={15} />Search <span className="right"><kbd>Ctrl</kbd> <kbd>K</kbd></span></button>
          <div className="right" />
          <Menu trigger={<button className="row" style={{ background: 'none', border: 0, cursor: 'pointer', gap: 8, color: 'var(--ink)' }}>
            <Avatar id={me.id} /><span style={{ textAlign: 'left' }}><span className="bold" style={{ display: 'block', lineHeight: 1.2 }}>{fullName(me)}</span><span className="tiny muted">{ACCESS_LABEL[me.access]}</span></span><ChevronDown size={15} /></button>}
            items={[{ heading: 'Signed in with two-step check' }, { label: 'My profile and security', onClick: () => nav('/profile') }, 'sep', { label: 'Sign out', onClick: () => mutate(st => { st.signedIn = false }) }]} />
        </header>
        <main className="main">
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

export default function App() {
  const signedIn = useStore(s => s.signedIn)
  return (
    <BrowserRouter>
      {signedIn ? <Shell /> : <SignIn />}
      <ConfirmHost />
      <Toast />
    </BrowserRouter>
  )
}
