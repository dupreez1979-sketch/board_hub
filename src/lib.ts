import type { AccessLevel, ActionStatus, Meeting, Outcome, Person, Purpose, Stage } from './types'

export const uid = () => Math.random().toString(36).slice(2, 10)
export const todayISO = () => new Date().toISOString().slice(0, 10)
export const nowISO = () => new Date().toISOString()

const d = (iso: string) => new Date(iso.length === 10 ? iso + 'T00:00:00' : iso)
export const fmtDate = (iso?: string) => (iso ? d(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : '')
export const fmtLongDate = (iso?: string) => (iso ? d(iso).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '')
export const fmtDateTime = (iso?: string) =>
  iso ? d(iso).toLocaleString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''
export const monthShort = (iso: string) => d(iso).toLocaleDateString('en-AU', { month: 'short' })
export const dayNum = (iso: string) => d(iso).getDate()
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export const toMins = (hm: string) => {
  const [h, m] = hm.split(':').map(Number)
  return h * 60 + m
}
export const fmtTime = (hm: string) => fmtMins(toMins(hm))
export const fmtMins = (mins: number) => {
  const h = Math.floor(mins / 60) % 24
  const m = mins % 60
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
}
export const fmtDuration = (mins: number) => {
  if (mins <= 0) return '0 min'
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return [h ? `${h} hr` : '', m ? `${m} min` : ''].filter(Boolean).join(' ')
}
export const ago = (iso: string) => {
  const diff = (Date.now() - d(iso).getTime()) / 86400000
  if (diff < 1) return 'today'
  if (diff < 2) return 'yesterday'
  if (diff < 31) return `${Math.floor(diff)} days ago`
  return fmtDate(iso)
}

export const fullName = (p?: Person) => (p ? `${p.firstName} ${p.lastName}` : 'Unknown')
export const initials = (p?: Person) => (p ? `${p.firstName[0] ?? ''}${p.lastName[0] ?? ''}`.toUpperCase() : '?')

export const ACCESS_LABEL: Record<AccessLevel, string> = {
  administrator: 'Administrator',
  chair: 'Chair',
  secretary: 'Company Secretary',
  director: 'Director',
  senior_executive: 'Senior Executive',
  guest: 'Guest',
}

export const STAGES: Stage[] = ['none', 'draft_agenda', 'published', 'draft_minutes', 'review', 'confirmed']
export const STAGE_LABEL: Record<Stage, string> = {
  none: 'No agenda',
  draft_agenda: 'Draft agenda',
  published: 'Agenda published',
  draft_minutes: 'Draft minutes',
  review: 'Minutes in review',
  confirmed: 'Minutes confirmed',
}
export const STAGE_TONE: Record<Stage, string> = {
  none: 'outline',
  draft_agenda: 'yellow',
  published: 'blue',
  draft_minutes: 'yellow',
  review: 'violet',
  confirmed: 'teal',
}
export const stageIdx = (s: Stage) => STAGES.indexOf(s)

export const PURPOSE_LABEL: Record<Purpose, string> = {
  '': 'None selected',
  noting: 'For noting',
  decision: 'For decision',
  discussion: 'For discussion',
  information: 'For information',
}
export const PURPOSE_TONE: Record<Purpose, string> = { '': 'outline', noting: 'outline', decision: 'ink', discussion: 'blue', information: 'teal' }

export const STATUS_LABEL: Record<ActionStatus, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  on_hold: 'On hold',
  done: 'Done',
  cancelled: 'Cancelled',
}
export const OUTCOME_LABEL: Record<Outcome, string> = { '': 'No outcome', approved: 'Approved', not_approved: 'Not approved' }
export const OUTCOME_TONE: Record<Outcome, string> = { '': 'outline', approved: 'teal', not_approved: 'hot' }

/** Numbering and start times for every agenda item, calculated from the meeting start. */
export function schedule(m: Meeting) {
  let t = toMins(m.start)
  const map: Record<string, { num: string; start: number }> = {}
  m.sections.forEach((s, si) =>
    s.items.forEach((it, ii) => {
      map[it.id] = { num: `${si + 1}.${ii + 1}`, start: t }
      t += it.duration || 0
    }),
  )
  return { map, end: t }
}

export const docLabel = (num: string, i: number) => `${num} ${String.fromCharCode(97 + i)}`
export const isPast = (m: Meeting) => m.date < todayISO()
export const stripHtml = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
export const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0)
