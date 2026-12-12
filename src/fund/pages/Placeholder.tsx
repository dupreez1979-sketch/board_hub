import { useNavigate } from 'react-router-dom'
import { Empty, Page } from '../../ui'

/** Stand-in for a Fund screen that a later build step adds. */
export default function Placeholder({ title, sub }: { title: string; sub: string }) {
  const nav = useNavigate()
  return (
    <Page title={title} sub={sub}>
      <div className="card pop">
        <Empty title="Coming in the next build step" action={<button className="btn ghost small" onClick={() => nav('/fund')}>Back to Fund home</button>}>
          This screen is planned in section 9 of the Fund plan and is not in the prototype yet.
        </Empty>
      </div>
    </Page>
  )
}
