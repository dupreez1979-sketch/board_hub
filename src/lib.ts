import type { AccessLevel, ActionStatus, Meeting, Outcome, Person, Purpose, Stage } from './types'

export const uid = () => Math.random().toString(36).slice(2, 10)
/** Today's date in the browser's own time zone, as YYYY-MM-DD. */
export const todayISO = () => isoDate(new Date())
/** A date as YYYY-MM-DD in the browser's own time zone (never UTC, which is a day behind in Australia each morning). */
export const isoDate = (t: Date) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
/** A YYYY-MM-DD date moved by a number of days. */
export const addDays = (iso: string, n: number) => { const t = new Date(iso + 'T00:00:00'); t.setDate(t.getDate() + n); return isoDate(t) }
/** Whole days from today to a YYYY-MM-DD date: 0 today, negative when it has passed. */
export const daysUntil = (iso: string) => Math.round((new Date(iso.slice(0, 10) + 'T00:00:00').getTime() - new Date(todayISO() + 'T00:00:00').getTime()) / 86400000)
export const nowISO = () => new Date().toISOString()
/** A date and time as a datetime-local field shows it, in the browser's own time zone. An empty or broken value gives ''. */
export const toLocalInput = (v?: string | Date) => {
  if (!v) return ''
  const t = new Date(v)
  if (Number.isNaN(t.getTime())) return ''
  const p = (n: number) => String(n).padStart(2, '0')
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}T${p(t.getHours())}:${p(t.getMinutes())}`
}
/** Milliseconds for a stored date and time, or NaN when it is empty or broken. */
export const timeOf = (v?: string) => (v ? new Date(v).getTime() : NaN)

const d = (iso: string) => new Date(iso.length === 10 ? iso + 'T00:00:00' : iso)
export const fmtDate = (iso?: string) => (iso ? d(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : '')
export const fmtLongDate = (iso?: string) => (iso ? d(iso).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '')
export const fmtDateTime = (iso?: string) =>
  iso ? d(iso).toLocaleString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', ...(iso.length > 10 ? { timeZone: 'Australia/Sydney' } : {}) }) : ''
export const monthShort = (iso: string) => d(iso).toLocaleDateString('en-AU', { month: 'short' })
export const dayNum = (iso: string) => d(iso).getDate()
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** Minutes after midnight for a time such as "17:30". An empty or broken time gives NaN. */
export const toMins = (hm: string) => {
  if (!/^\d{1,2}:\d{2}/.test(hm ?? '')) return NaN
  const [h, m] = hm.split(':').map(Number)
  return h * 60 + m
}
export const fmtTime = (hm: string) => fmtMins(toMins(hm))
/** A clock time from minutes after midnight. Times past midnight are marked as the next day. */
export const fmtMins = (mins: number) => {
  if (!Number.isFinite(mins)) return 'not set'
  const r = Math.round(mins)
  const h = Math.floor(r / 60) % 24
  const m = r % 60
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}${r >= 1440 ? ' (next day)' : ''}`
}
/** Longest duration allowed for one agenda item, in minutes. */
export const MAX_ITEM_MINS = 480
export const fmtDuration = (mins: number) => {
  if (!Number.isFinite(mins)) return 'not set'
  mins = Math.round(mins)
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
export function schedule(m: Pick<Meeting, 'start' | 'sections'>) {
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
