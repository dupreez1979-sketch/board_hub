// /fund/declare/:id: the declaration gate on its own, the target of declare tasks.
// Once the person has declared "No conflict", they go on to the application.
import { Navigate, useParams } from 'react-router-dom'
import { ApplicationGate } from '../DeclarationGate'
import { findApp, useFund, useFundCan } from '../store'

export default function DeclarePage() {
  const { id } = useParams()
  const f = useFund()
  const can = useFundCan()
  const app = findApp(id, f)
  const council = can('council') && !can('fundStaff') && !can('councilChair')
  const next = council && app?.state === 'in_assessment' ? `/fund/assess/${id}` : `/fund/applications/${id}`
  return <ApplicationGate app={app}><Navigate to={next} replace /></ApplicationGate>
}
