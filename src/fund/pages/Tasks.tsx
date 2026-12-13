import { useNavigate } from 'react-router-dom'
import { fmtDate, todayISO } from '../../lib'
import { Empty, Page, Tag } from '../../ui'
import type { FundTask, TaskKind } from '../types'
import { useTasks } from '../store'

export const TASK_KIND_LABEL: Record<TaskKind, string> = {
  declare: 'Declare', assess: 'Assess', confirm_interests: 'Interests', acknowledge: 'Acknowledge', load: 'Intake', letter: 'Letter', finalise: 'Recommendation',
  mark_ready: 'Board submission', resolve_unsure: 'Conflict', confirm_exclusion: 'Conflict', open_for_voting: 'Send to the Board', screen: 'Screening',
  schedule_pitch: 'Pitch session', reply_invite: 'Invitation', record_attendance: 'Pitch session', plan_meeting: 'Council meeting',
}

export function TaskRow({ t }: { t: FundTask }) {
  const nav = useNavigate()
  const overdue = !!t.dueOn && t.dueOn < todayISO()
  return (
    <div className="lrow click" onClick={() => nav(t.to)}>
      <div className="grow">
        <div className="title">{t.title}</div>
        <div className="small muted">{t.detail}</div>
      </div>
      <Tag tone="soft">{TASK_KIND_LABEL[t.kind]}</Tag>
      {t.dueOn && (overdue ? <Tag tone="hot">Overdue {fmtDate(t.dueOn)}</Tag> : <span className="small muted" style={{ whiteSpace: 'nowrap' }}>Due {fmtDate(t.dueOn)}</span>)}
    </div>
  )
}

export default function FundTasks() {
  const tasks = useTasks()
  return (
    <Page title="Tasks" sub="Everything waiting on you in the Fund. Email reminders link here, never to an application.">
      <div className="card flush pop">
        {tasks.length ? tasks.map(t => <TaskRow key={t.id} t={t} />) : <Empty title="All clear">Nothing is waiting on you.</Empty>}
      </div>
    </Page>
  )
}
