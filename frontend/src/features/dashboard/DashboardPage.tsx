import { useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { AuthenticatedEmployee } from '../auth/authApi'
import { getDashboard } from './dashboardApi'
import {
  pickNextOrder,
  NoOrdersAvailableError,
  EmployeeHasActiveClaimError,
} from '../orders/ordersApi'
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  ClockIcon,
  ShoppingBagIcon,
} from '../../components/icons'
import { LoadError, Loading } from '../../components/LoadState'
import { useLoad } from '../../components/useLoad'
import { useIsPhone } from '../../components/useIsPhone'
import { PageHeader } from '../../components/PageHeader'
import { firstNameOf } from '../auth/firstName'
import './DashboardPage.css'

export interface DashboardPageProps {
  employee: AuthenticatedEmployee
}

function greetingForHour(hour: number): string {
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

export function DashboardPage({ employee }: DashboardPageProps) {
  const navigate = useNavigate()
  const isPhone = useIsPhone()
  const { data, hasError, reload } = useLoad(getDashboard)
  const [isPickingNext, setIsPickingNext] = useState(false)
  const [pickNextError, setPickNextError] = useState<ReactNode | null>(null)

  const firstName = firstNameOf(employee)
  const readyCount = data?.ready.count ?? 0

  async function handlePickNext() {
    setIsPickingNext(true)
    setPickNextError(null)
    try {
      const claimed = await pickNextOrder()
      navigate(`/orders/${claimed.orderId}`)
    } catch (error) {
      if (error instanceof NoOrdersAvailableError) {
        setPickNextError('No orders are currently available to pick.')
      } else if (error instanceof EmployeeHasActiveClaimError) {
        setPickNextError(
          error.claimedOrderId !== null ? (
            <>
              You already have <Link to={`/orders/${error.claimedOrderId}`}>an order claimed</Link>{' '}
              — release it before picking another.
            </>
          ) : (
            'You already have an order claimed. Release it before picking another.'
          ),
        )
      } else {
        setPickNextError("Couldn't pick the next order. Try again.")
      }
    } finally {
      setIsPickingNext(false)
    }
  }

  const header = isPhone ? (
    <PageHeader title="Home">
      <span className="secondary">{firstName}</span>
    </PageHeader>
  ) : (
    <PageHeader title={`${greetingForHour(new Date().getHours())}, ${firstName}`} />
  )

  if (hasError || !data) {
    return (
      <main className="page">
        {header}
        {hasError ? <LoadError what="orders" onRetry={reload} /> : <Loading what="orders" />}
      </main>
    )
  }

  return (
    <main className="page">
      {header}

      {pickNextError && (
        <div role="alert" className="alert alert--danger">
          <p>{pickNextError}</p>
        </div>
      )}

      {/* Holding an order is a state to reflect, not an error to report after the fact
          (FR-026). Offering Pick Next here would produce a request known to fail. */}
      {data.activeClaim ? (
        <Link
          to={`/orders/${data.activeClaim.orderId}`}
          className="btn btn--primary btn--large btn--block"
        >
          {`Resume ${data.activeClaim.tcgplayerOrderId} · ${data.activeClaim.productCount} products · ${data.activeClaim.totalQuantity} cards`}
        </Link>
      ) : (
        <button
          type="button"
          className="btn btn--primary btn--large btn--block"
          onClick={handlePickNext}
          disabled={isPickingNext}
        >
          {isPickingNext ? 'Picking…' : 'Pick Next Order'}
        </button>
      )}

      <div className="stats">
        <Stat status="ready" icon={<ShoppingBagIcon />} label="Ready to Pick" value={readyCount} />
        <Stat
          status="inProgress"
          icon={<ClockIcon />}
          label="In Progress"
          value={data.inProgress.count}
        />
        <Stat
          status="needsAttention"
          icon={<AlertTriangleIcon />}
          label="Needs Attention"
          value={data.needsAttention.count}
        >
          {data.needsAttention.orders.map((order) => (
            <p key={order.orderId} className="stat__detail">
              <Link className="link" to={`/orders/${order.orderId}`}>
                {order.tcgplayerOrderId}
              </Link>
              {` · ${order.flaggedProductNames.join(', ')}`}
            </p>
          ))}
        </Stat>

        {/* Counts sleeves still on the shelf, not orders ever picked (017 FR-036). The old
            number only ever grew, which answered nobody's question; this one falls when an order
            is packed. A packed order drops out for free, because its status is Packed. */}
        <Stat
          status="picked"
          icon={<CheckCircleIcon />}
          label="Awaiting Packing"
          value={data.picked.count}
          to="/packing"
        />
      </div>

      <section className="card stack">
        <h2>Available Orders</h2>
        {readyCount > 0 ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Order #</th>
                  <th scope="col">Products</th>
                  <th scope="col">Quantity</th>
                </tr>
              </thead>
              <tbody>
                {data.ready.orders.map((order) => (
                  <tr key={order.orderId}>
                    <td>
                      <Link className="link" to={`/orders/${order.orderId}`}>
                        {order.tcgplayerOrderId}
                      </Link>
                    </td>
                    <td>{order.productCount}</td>
                    <td
                      className={order.totalQuantity > 1 ? 'qty-high' : undefined}
                      data-emphasis={order.totalQuantity > 1 ? 'high' : undefined}
                    >
                      {order.totalQuantity}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            <p>No orders ready to pick right now.</p>
            <Link className="btn" to="/import">
              Go to Import
            </Link>
          </div>
        )}
      </section>
    </main>
  )
}

function Stat({
  status,
  icon,
  label,
  value,
  to,
  children,
}: {
  status: 'ready' | 'inProgress' | 'needsAttention' | 'picked'
  icon: ReactNode
  label: string
  value: number
  to?: string
  children?: ReactNode
}) {
  const facts = (
    <>
      <p className="stat__label">{label}</p>
      <p className="stat__value">{value}</p>
    </>
  )
  return (
    <article className="stat" aria-label={label}>
      <span className="stat__icon" data-status={status}>
        {icon}
      </span>
      <div>
        {to ? (
          <Link className="dashboard-stat__link" to={to}>
            {facts}
          </Link>
        ) : (
          facts
        )}
        {children}
      </div>
    </article>
  )
}
