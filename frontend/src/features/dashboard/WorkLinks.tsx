import { Fragment } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangleIcon, CheckCircleIcon, ClockIcon } from '../../components/icons'
import { orderName } from '../orders/orderName'
import { pickingIssueTypeLabel } from '../orders/ordersApi'
import type { DashboardData } from './dashboardApi'

function describeFlagged(first: NonNullable<DashboardData['needsAttention']['first']>): string {
  if (first.productName === null) return orderName(first)
  const problem = first.issueType ? pickingIssueTypeLabel(first.issueType) : 'Not looked at'
  return `${orderName(first)} · ${first.productName}: ${problem}`
}

/** What else is going on in the store, each with its count and the page to open. */
export function WorkLinks({ data, employeeId }: { data: DashboardData; employeeId: number }) {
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
        detail={
          beingPicked.first.length > 0 &&
          beingPicked.first.map((order, index) => (
            <Fragment key={order.tcgplayerOrderId}>
              {index > 0 && <br />}
              <span>
                {order.employeeId === employeeId ? 'You are' : `${order.employeeName} is`} picking{' '}
                {orderName(order)}
              </span>
            </Fragment>
          ))
        }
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
  detail?: ReactNode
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
