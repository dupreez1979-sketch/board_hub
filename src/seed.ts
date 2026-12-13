import type {
  AgendaItem, Committee, Doc, EmailLog, FileDoc, Folder, Interest, ItemType, Location, Meeting, Minute, Person, Purpose, Resolution,
  Section, Settings, Topic, AuditEntry,
} from './types'
import { uid } from './lib'

// All people and records below are fictional sample data for the prototype.
const P = (id: string, firstName: string, lastName: string, position: string, access: Person['access'], boardMember: boolean, extra: Partial<Person> = {}): Person => ({
  id, firstName, lastName, position, access, boardMember, invited: 'active', mfa: true,
  email: `${firstName}.${lastName}@example.org.au`.toLowerCase(), ...extra,
})
// sample last sign-in times, a few days apart, so the access review has something to show
const signedInDaysAgo = (days: number) => new Date(Date.now() - days * 86400000 - 3.5 * 3600000).toISOString()

export const people: Person[] = [
  P('p_chair', 'Margaret', 'Holloway', 'Chair', 'chair', true, { tenureStart: '2025-03-01', tenureEnd: '2028-02-28', lastSignIn: signedInDaysAgo(1) }),
  P('p_dep', 'Daniel', 'Okafor', 'Deputy Chair', 'director', true, { tenureStart: '2025-03-01', tenureEnd: '2027-01-20', lastSignIn: signedInDaysAgo(3) }),
  P('p_tre', 'Priya', 'Raman', 'Treasurer', 'director', true, { tenureStart: '2025-06-01', tenureEnd: '2028-05-31', lastSignIn: signedInDaysAgo(6) }),
  P('p_d1', 'Thomas', 'Nguyen', 'Director', 'director', true, { tenureStart: '2025-06-01', tenureEnd: '2028-05-31', lastSignIn: signedInDaysAgo(12) }),
  P('p_d2', 'Eleanor', 'Whitfield', 'Director', 'director', true, { tenureStart: '2026-02-01', tenureEnd: '2029-01-31', lastSignIn: signedInDaysAgo(25) }),
  P('p_d3', 'Hannah', 'Kowalski', 'Director', 'director', true, { tenureStart: '2026-02-01', tenureEnd: '2029-01-31', mfa: false, invited: 'invited' }),
  P('p_sec', 'Grace', 'Fitzgerald', 'Company Secretary', 'secretary', false, { lastSignIn: signedInDaysAgo(2) }),
  P('p_ceo', 'Alex', 'Morgan', 'Chief Executive Officer', 'administrator', false, { accountOwner: true, lastSignIn: signedInDaysAgo(0) }),
  P('p_gm', 'Olivia', 'Chen', 'General Manager', 'senior_executive', false, { lastSignIn: signedInDaysAgo(4) }),
  P('p_fin', 'Marcus', 'Bell', 'Finance Manager', 'guest', false, { lastSignIn: signedInDaysAgo(40) }),
]

export const locations: Location[] = [
  { id: 'l1', name: 'Initiative office', detail: 'Level 2, 1 Harbour Street, Sydney NSW 2000', timeZone: 'Australia/Sydney', isDefault: true },
  { id: 'l2', name: 'Online', detail: 'Video meeting', timeZone: 'Australia/Sydney' },
]

const doc = (name: string, pages: number, by = 'p_sec', at = '2026-11-24T09:30:00'): Doc => ({ id: uid(), name, size: `${(pages * 0.21 + 0.1).toFixed(1)} MB`, pages, source: 'upload', by, at })

export const item = (title: string, o: Partial<AgendaItem> = {}): AgendaItem => ({
  id: uid(), type: 'standard' as ItemType, title, description: '', purpose: '' as Purpose, presenters: [], duration: 10, docs: [], minutes: [], ...o,
})
export const section = (title: string, items: AgendaItem[]): Section => ({ id: uid(), title, items })
const note = (body: string): Minute => ({ id: uid(), kind: 'note', title: '', body })
const decision = (title: string, body: string, date: string, mover: string, seconder: string): Minute =>
  ({ id: uid(), kind: 'decision', title, body, decisionDate: date, outcome: 'approved', mover, seconder })
const action = (title: string, body: string, due: string, owners: string[], status: Minute['status'] = 'not_started', extra: Partial<Minute> = {}): Minute =>
  ({ id: uid(), kind: 'action', title, body, dueDate: due, owners, status, updates: [], ...extra })

const baseMeeting = (o: Partial<Meeting> & Pick<Meeting, 'id' | 'title' | 'date'>): Meeting => ({
  start: '17:00', close: '19:00', locationId: 'l1', videoUrl: 'https://meet.example.org.au/initiative-board', remoteOnly: false, adminId: 'p_sec',
  attendees: people.map(p => p.id), apologies: [], guests: '', notes: '', stage: 'none', sections: [],
  closeItem: { nextMeetingId: '', includeActions: true, note: '' }, agendaLog: [], viewedBy: [], createdBy: 'p_sec', ...o,
})

const standing = (o: { confirm?: string[]; minutes?: boolean; date: string }) => {
  const m = !!o.minutes
  return [
    section('Opening', [
      item('Acknowledgement of Country and welcome', { presenters: ['p_chair'], duration: 5, purpose: 'noting', minutes: m ? [note('<p>The Chair opened the meeting, acknowledged the Traditional Custodians of the land and welcomed all attendees.</p>')] : [] }),
      item('Confirm previous minutes', { type: 'confirm_minutes', presenters: ['p_chair'], duration: 5, purpose: 'decision', confirmIds: o.confirm ?? [] }),
      item('Register of interests', { type: 'interests', presenters: ['p_sec'], duration: 5, purpose: 'noting', minutes: m ? [note('<p>No new interests were declared.</p>')] : [] }),
    ]),
    section('Matters for decision', [
      item('2027 budget', {
        presenters: ['p_tre', 'p_fin'], duration: 25, purpose: 'decision', docs: [doc('2027 Budget paper.pdf', 6), doc('2027 Budget workbook.xlsx', 1)],
        description: '<p>The Treasurer presents the proposed 2027 budget for approval.</p>',
        minutes: m ? [
          note('<p>The Treasurer presented the proposed budget. Directors discussed the reserves position and the timing of philanthropic income.</p>'),
          decision('Approve the 2027 budget', '<p>The Board approved the 2027 budget as presented.</p>', o.date, 'p_tre', 'p_dep'),
          action('Circulate the final budget to funders', '<p>Send the approved budget summary to core funders.</p>', '2027-01-29', ['p_ceo'], 'in_progress', {
            updates: [{ id: uid(), by: 'p_ceo', at: '2026-12-09T10:00:00', text: 'Summary drafted. Waiting on the Treasurer to review.' }],
          }),
        ] : [],
      }),
      item('Strategic plan 2027 to 2031', { presenters: ['p_ceo'], duration: 20, purpose: 'discussion', docs: [doc('Strategic plan draft.pdf', 8)],
        minutes: m ? [note('<p>The Board discussed the draft plan and asked for clearer measures under the social infrastructure agenda.</p>'),
          action('Revise strategic plan measures', '<p>Update the measures of success and bring the plan back to the next meeting.</p>', '2026-12-05', ['p_ceo', 'p_gm'])] : [] }),
    ]),
    section('Reports', [
      item('Chief Executive Officer report', { presenters: ['p_ceo'], duration: 15, purpose: 'noting', docs: [doc('CEO report.pdf', 4)], minutes: m ? [note('<p>The report was taken as read. The Board noted progress on the Early Years Pilot.</p>')] : [] }),
      item('Finance report', { presenters: ['p_fin'], duration: 10, purpose: 'noting', docs: [doc('Finance report.pdf', 5)], minutes: m ? [note('<p>The Board noted the year to date position.</p>')] : [] }),
      item('Actions from previous meetings', { type: 'action_list', presenters: ['p_sec'], duration: 10, purpose: 'noting', actionFilter: { overdue: true, completedSince: '2026-10-14', dueBefore: '2027-02-17' } }),
    ]),
    section('Other business', [item('Other business', { presenters: ['p_chair'], duration: 5 })]),
  ]
}

export const meetings: Meeting[] = [
  baseMeeting({
    id: 'm_oct', title: 'October Board Meeting', date: '2026-10-14', stage: 'confirmed', sections: standing({ minutes: true, date: '2026-10-14' }),
    apologies: ['p_d3'], attendees: people.filter(p => p.id !== 'p_d3').map(p => p.id), confirmedOn: '2026-12-02', confirmedInId: 'm_dec',
    viewedBy: ['p_chair', 'p_dep', 'p_tre', 'p_d1', 'p_d2', 'p_sec', 'p_ceo'],
  }),
  baseMeeting({
    id: 'm_dec', title: 'December Board Meeting', date: '2026-12-02', stage: 'review', sections: standing({ minutes: true, confirm: ['m_oct'], date: '2026-12-02' }),
    confirmAtId: 'm_feb', viewedBy: ['p_chair', 'p_dep', 'p_tre', 'p_d1', 'p_sec', 'p_ceo'],
  }),
  baseMeeting({ id: 'm_feb', title: 'February Board Meeting', date: '2027-02-17', stage: 'draft_agenda', sections: standing({ confirm: ['m_dec'], date: '2027-02-17' }) }),
  baseMeeting({ id: 'm_apr', title: 'April Board Meeting', date: '2027-04-21' }),
  baseMeeting({
    id: 'm_far', title: 'Finance, Audit and Risk Committee', committeeId: 'c1', date: '2027-02-03', start: '16:00', close: '17:00', locationId: 'l2', remoteOnly: true,
    attendees: ['p_tre', 'p_d1', 'p_ceo', 'p_fin', 'p_sec'],
  }),
]
// The October minutes were confirmed in December; the action from October is done.
{
  const oct = meetings[0]
  oct.sections[1].items[1].minutes[1] = action('Revise strategic plan measures', '<p>Update the measures of success and bring the plan back to the next meeting.</p>', '2026-11-20', ['p_ceo', 'p_gm'], 'done', { completedAt: '2026-11-18' })
  // the budget was approved in December; in October the Board considered the first draft only
  oct.sections[1].items[0].minutes[1] = note('<p>The Board considered the first draft and asked for a revised reserves scenario before the budget comes back for approval in December.</p>')
  oct.sections[1].items[0].minutes[2] = action('Confirm audit timetable', '<p>Agree dates with the auditor for the 2026 audit.</p>', '2026-11-30', ['p_fin'], 'not_started')
  const dec = meetings[1]
  dec.sections[0].items[1].confirmResults = { m_oct: { result: 'confirmed' } }
  dec.sections[0].items[1].minutes = [decision('Minutes of the October Board Meeting', '<p>The minutes were confirmed as presented.</p>', '2026-12-02', 'p_d1', 'p_d2')]
}

export const interests: Interest[] = [
  { id: uid(), personId: 'p_chair', organisation: 'Holloway Family Foundation', nature: 'Trustee. The foundation funds arts education programs.', notified: '2025-03-12' },
  { id: uid(), personId: 'p_dep', organisation: 'Riverside Performing Arts Centre', nature: 'Board member of a presenting venue.', notified: '2025-03-12' },
  { id: uid(), personId: 'p_tre', organisation: 'Raman & Co Chartered Accountants', nature: 'Partner. The firm provides no services to the Initiative.', notified: '2025-06-18' },
  { id: uid(), personId: 'p_d1', organisation: 'State Arts Advisory Panel', nature: 'Panel member, appointed by the Minister.', notified: '2025-08-20' },
  { id: uid(), personId: 'p_d2', organisation: 'Little Lantern Theatre', nature: 'Spouse is the Artistic Director.', notified: '2026-02-11' },
  { id: uid(), personId: 'p_ceo', organisation: 'Children\'s Theatre Alliance', nature: 'Member of the steering group.', notified: '2025-03-12' },
  { id: uid(), personId: 'p_d1', organisation: 'Northside Youth Orchestra', nature: 'Former treasurer.', notified: '2025-06-18', closed: '2026-06-30' },
]

export const folders: Folder[] = [
  { id: 'f1', parentId: null, name: 'Constitution and policies', boardOnly: false },
  { id: 'f2', parentId: null, name: 'Board only', boardOnly: true },
  { id: 'f3', parentId: null, name: 'Strategic plan', boardOnly: false },
  { id: 'f4', parentId: 'f1', name: 'Policies', boardOnly: false },
]
const file = (folderId: string | null, name: string, pages: number, at: string): FileDoc =>
  ({ id: uid(), folderId, name, pages, size: `${(pages * 0.18 + 0.1).toFixed(1)} MB`, by: 'p_sec', at, versions: [{ at, by: 'p_sec' }] })
export const files: FileDoc[] = [
  file('f1', 'Constitution.pdf', 24, '2026-03-02T10:00:00'),
  file('f1', 'Board charter.pdf', 9, '2026-03-02T10:05:00'),
  file('f4', 'Conflict of interest policy.pdf', 5, '2026-04-11T14:00:00'),
  file('f4', 'Privacy policy.pdf', 6, '2026-04-11T14:02:00'),
  file('f4', 'Delegations of authority.pdf', 4, '2026-05-20T09:00:00'),
  file('f2', 'Chief Executive Officer performance review.pdf', 7, '2026-11-05T16:00:00'),
  file('f3', 'Strategic plan 2027 to 2031.pdf', 18, '2026-11-20T11:00:00'),
  { ...file(null, 'Director consent form.pdf', 2, '2026-12-01T09:00:00'), sign: { status: 'pending', signers: ['p_ceo', 'p_chair'], signed: [], requestedBy: 'p_sec', at: '2026-12-10T09:00:00',
    fields: [
      { id: uid(), signer: 'p_ceo', type: 'signature', x: 12, y: 62 }, { id: uid(), signer: 'p_ceo', type: 'date', x: 12, y: 74 },
      { id: uid(), signer: 'p_chair', type: 'signature', x: 56, y: 62 }, { id: uid(), signer: 'p_chair', type: 'date', x: 56, y: 74 },
    ] } },
]

const board = people.filter(p => p.boardMember).map(p => p.id)
export const resolutions: Resolution[] = [
  {
    id: 'r1', kind: 'resolution', title: 'Interim 2027 budget', organiser: 'p_sec', opens: '2026-12-10T09:00:00', closes: '2026-12-18T17:00:00', reminderHours: 24,
    motion: '<p>That the Board approves the interim 2027 budget as circulated, to apply from 1 January 2027 until the full budget is adopted.</p>',
    voters: board, docs: [doc('Interim 2027 budget.pdf', 3, 'p_sec', '2026-12-09T15:00:00')], status: 'voting', outcome: '',
    ballots: [
      { person: 'p_chair', choice: 'support', at: '2026-12-10T10:12:00' }, { person: 'p_tre', choice: 'support', at: '2026-12-10T11:40:00', comment: 'Consistent with the December discussion.' },
      { person: 'p_d1', choice: 'support', at: '2026-12-11T08:05:00' },
    ],
    comments: [
      { id: uid(), by: 'p_dep', at: '2026-12-09T18:20:00', text: 'Can we confirm the interim budget excludes the new touring commitments?' },
      { id: uid(), by: 'p_ceo', at: '2026-12-09T19:02:00', text: 'Yes. Touring commitments are held until the full budget comes to the February meeting.' },
    ],
  },
  {
    id: 'r2', kind: 'resolution', title: 'Appointment of auditor', organiser: 'p_sec', opens: '2026-09-01T09:00:00', closes: '2026-09-08T17:00:00', reminderHours: 24,
    motion: '<p>That the Board appoints Bright & Lowe as auditor for the 2026 financial year.</p>', voters: board, docs: [], status: 'closed', outcome: 'approved', auto: true, decisionDate: '2026-09-05',
    ballots: board.map((p, i) => ({ person: p, choice: i === 5 ? 'abstain' : 'support', at: '2026-09-04T10:00:00' }) as const), comments: [],
  },
  {
    id: 'r3', kind: 'report', title: 'November operations update', organiser: 'p_ceo', opens: '2026-11-16T09:00:00', closes: '', reminderHours: 0,
    motion: '<p>A short update between meetings: Early Years Pilot enrolments, funding conversations and recruitment.</p>', voters: board, docs: [doc('November operations update.pdf', 3, 'p_ceo', '2026-11-16T09:00:00')],
    status: 'closed', outcome: '', ballots: [], comments: [],
  },
]

export const emails: EmailLog[] = [
  { id: uid(), meetingId: 'm_dec', type: 'Board pack notice', at: '2026-11-25T16:02:00', sender: 'p_sec', message: 'The board pack for the December Board Meeting is ready to read.',
    recipients: people.slice(0, 8).map((p, i) => ({ person: p.id, status: (['Opened', 'Clicked', 'Opened', 'Delivered', 'Clicked', 'Opened', 'Opened', 'Clicked'] as const)[i] })) },
  { id: uid(), meetingId: 'm_dec', type: 'Automatic meeting reminder', at: '2026-12-01T09:00:00', sender: 'system', message: 'Reminder: the December Board Meeting is tomorrow at 5:00 pm.',
    recipients: people.slice(0, 8).map(p => ({ person: p.id, status: 'Delivered' as const })) },
]

export const audit: AuditEntry[] = [
  { id: uid(), at: '2026-12-10T09:00:00', actor: 'p_sec', area: 'Documents', text: 'Requested signatures on Director consent form.pdf' },
  { id: uid(), at: '2026-12-02T19:20:00', actor: 'p_sec', area: 'Meetings', text: 'Finished draft minutes for December Board Meeting' },
  { id: uid(), at: '2026-12-02T17:10:00', actor: 'p_sec', area: 'Meetings', text: 'Confirmed minutes of October Board Meeting' },
  { id: uid(), at: '2026-11-25T16:00:00', actor: 'p_sec', area: 'Meetings', text: 'Published agenda for December Board Meeting' },
  { id: uid(), at: '2026-02-01T10:00:00', actor: 'p_ceo', area: 'People', text: 'Added Hannah Kowalski as Director', person: 'p_d3' },
  { id: uid(), at: '2026-02-01T09:55:00', actor: 'p_ceo', area: 'People', text: 'Added Eleanor Whitfield as Director', person: 'p_d2' },
]

export const topics: Topic[] = [
  { id: uid(), month: 1, title: 'Adopt annual budget', notes: 'Full budget for the year.' },
  { id: uid(), month: 1, title: 'Review register of interests', notes: '' },
  { id: uid(), month: 3, title: 'Approve audited financial statements', notes: 'Auditor attends.' },
  { id: uid(), month: 3, title: 'Chief Executive Officer performance review', notes: 'Board only session.' },
  { id: uid(), month: 5, title: 'Risk register review', notes: '' },
  { id: uid(), month: 7, title: 'Strategy day', notes: 'Half day workshop.' },
  { id: uid(), month: 9, title: 'Board evaluation', notes: '' },
  { id: uid(), month: 11, title: 'Set meeting calendar for next year', notes: '' },
]

export const committees: Committee[] = [
  { id: 'c1', name: 'Finance, Audit and Risk Committee', purpose: 'Oversees financial reporting, audit and risk management.', members: ['p_tre', 'p_d1', 'p_ceo', 'p_fin'], chair: 'p_tre' },
  { id: 'c2', name: 'Nominations Committee', purpose: 'Leads director recruitment, succession and board evaluation.', members: ['p_chair', 'p_dep', 'p_d2'], chair: 'p_chair' },
]

export const settings: Settings = {
  orgName: "National Children's Theatre Initiative", shortName: 'The Initiative', country: 'Australia', pdfLanguage: 'Australian English',
  quorumPct: 50, voteAuto: true, votePassPct: 50, nonVotesSupport: false, resParticipationPct: 75, resAuto: true, resPassPct: 50,
  allowDownload: true, watermark: true, destroyNotes: true, deleteOldVersions: false, actionReminderDays: 7, meetingReminderDays: 7, sessionTimeoutMins: 30, requireMfa: true,
}

export const TEMPLATES: Record<string, { name: string; blurb: string; build: () => Section[] }> = {
  standard: {
    name: 'Standard board meeting',
    blurb: 'A balanced agenda: opening formalities, decisions first, then reports.',
    build: () => [
      section('Opening', [
        item('Acknowledgement of Country and welcome', { duration: 5, purpose: 'noting', tip: 'Note apologies and confirm a quorum is present before moving on.' }),
        item('Confirm previous minutes', { type: 'confirm_minutes', duration: 5, purpose: 'decision', confirmIds: [] }),
        item('Register of interests', { type: 'interests', duration: 5, purpose: 'noting' }),
      ]),
      section('Matters for decision', [item('Decision paper', { duration: 20, purpose: 'decision', tip: 'Put decisions early while energy is high. Each paper should state the recommendation on its first page.' })]),
      section('Matters for discussion', [item('Discussion topic', { duration: 20, purpose: 'discussion', tip: 'Frame the topic as one or two questions for the board to answer.' })]),
      section('Reports', [
        item('Chief Executive Officer report', { duration: 15, purpose: 'noting', tip: 'Take the report as read and use the time for questions.' }),
        item('Finance report', { duration: 10, purpose: 'noting' }),
        item('Actions from previous meetings', { type: 'action_list', duration: 10, purpose: 'noting', actionFilter: { overdue: true, completedSince: '', dueBefore: '' } }),
        item('Health and safety review', { duration: 5, purpose: 'noting', tip: 'Incidents, near misses and safety matters since the last meeting, including child safety at performances and workshops.' }),
        item('Board annual work plan', { duration: 5, purpose: 'noting', tip: 'Check progress against the annual work plan and note what is coming up at the next meeting.' }),
      ]),
      section('Other business', [item('Other business', { duration: 5 })]),
    ],
  },
  strategy: {
    name: 'Strategy-focused meeting',
    blurb: 'Most of the time goes to strategy. Routine reports are grouped for noting.',
    build: () => [
      section('Opening', [
        item('Acknowledgement of Country and welcome', { duration: 5, purpose: 'noting' }),
        item('Our purpose', { duration: 5, purpose: 'information', tip: 'Open with a short story that shows the purpose in action: theatre for every child.' }),
        item('Confirm previous minutes', { type: 'confirm_minutes', duration: 5, purpose: 'decision', confirmIds: [] }),
        item('Register of interests', { type: 'interests', duration: 5, purpose: 'noting' }),
      ]),
      section('Strategy', [
        item('Strategic question for this meeting', { duration: 40, purpose: 'discussion', tip: 'Choose one question that matters over the next three years and give it real time.' }),
        item('Changes in our environment', { duration: 15, purpose: 'discussion', tip: 'Funding, policy and sector shifts the board should know about.' }),
      ]),
      section('Board business', [
        item('Decisions required', { duration: 15, purpose: 'decision' }),
        item('Board development', { duration: 10, purpose: 'information', tip: 'A short learning item: governance practice, the sector, or a site visit report.' }),
      ]),
      section('Reports for noting', [
        item('Management reports', { duration: 10, purpose: 'noting', tip: 'Taken as read. Questions by exception only.' }),
        item('Actions from previous meetings', { type: 'action_list', duration: 5, purpose: 'noting', actionFilter: { overdue: true, completedSince: '', dueBefore: '' } }),
        item('Health and safety review', { duration: 5, purpose: 'noting', tip: 'Incidents, near misses and safety matters since the last meeting.' }),
        item('Board annual work plan', { duration: 5, purpose: 'noting', tip: 'Check progress against the annual work plan.' }),
      ]),
      section('Directors only', [item('Directors only session', { duration: 10, purpose: 'discussion', tip: 'Time without management present. Minute outcomes only.' })]),
    ],
  },
}
