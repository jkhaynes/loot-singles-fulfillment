import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangleIcon, CheckCircleIcon, ClockIcon } from '../../components/icons'
import { pickingIssueTypeLabel } from '../orders/ordersApi'
import type { DashboardData } from './dashboardApi'

function describeFlagged(first: NonNullable<DashboardData['needsAttention']['first']>): string {
  if (first.productName === null) return first.tcgplayerOrderId
  const problem = first.issueType ? pickingIssueTypeLabel(first.issueType) : 'Not looked at'
  return `${first.tcgplayerOrderId} · ${first.productName}: ${problem}`
}

/** What else is going on in the store, each with its count and the page to open. */
export function WorkLinks({ data }: { data: DashboardData }) {
  const { needsAttention, beingPicked, waitingToBePacked } = data
  return (
    <div className="link-rows">
      <WorkLink
        to="/orders?status=needsAttention"
        icon={<AlertTriangleIcon data-status="needsAttention" />}
        title="Needs attention"
        detail={needsAttention.first && describeFlagged(needsAttention.first)}
        count={needsAttention.count}
      />
      <WorkLink
        to="/orders?status=inProgress"
        icon={<ClockIcon data-status="inProgress" />}
        title="Being picked"
        detail={beingPicked.first
          .map(({ employeeName, tcgplayerOrderId }) => `${employeeName} · ${tcgplayerOrderId}`)
          .join(', ')}
        count={beingPicked.count}
      />
      <WorkLink
        to="/packing"
        icon={<CheckCircleIcon data-status="picked" />}
        title="Waiting to be packed"
        count={waitingToBePacked}
      />
    </div>
  )
}

interface WorkLinkProps {
  to: string
  icon: ReactNode
  title: string
  detail?: string | null
  count: number
}

function WorkLink({ to, icon, title, detail, count }: WorkLinkProps) {
  return (
    <Link className="link-row" to={to}>
      {icon}
      <span>
        <span className="link-row__title">{title}</span>
        {detail && (
          <>
            <br />
            <span className="small secondary">{detail}</span>
          </>
        )}
      </span>
      <span className="link-row__value">{count}</span>
    </Link>
  )
}
