import { Link } from 'react-router-dom'
import type { AuthenticatedEmployee } from '../auth/authApi'
import { firstNameOf } from '../auth/firstName'
import { LoadError, Loading } from '../../components/LoadState'
import { PageHeader } from '../../components/PageHeader'
import { useIsPhone } from '../../components/useIsPhone'
import { useLoad } from '../../components/useLoad'
import { ClaimProblemAlert } from '../orders/ClaimProblemAlert'
import { orderNameAndNumber } from '../orders/orderName'
import { fulfillmentTypeNames, fulfillmentTypes } from '../orders/ordersApi'
import { useClaim } from '../orders/useClaim'
import { getDashboard } from './dashboardApi'
import type { NextOrder } from './dashboardApi'
import { HeldOrderCard } from './HeldOrderCard'
import { NextHead } from './NextHead'
import { NextOrderCard } from './NextOrderCard'
import { NothingReady } from './NothingReady'
import { PhoneWork } from './PhoneWork'
import { useHomeTab } from './useHomeTab'
import { WorkLinks } from './WorkLinks'

export interface DashboardPageProps {
  employee: AuthenticatedEmployee
}

function greetingForHour(hour: number): string {
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

export function DashboardPage({ employee }: DashboardPageProps) {
  const isPhone = useIsPhone()
  const { data, hasError, reload } = useLoad(getDashboard)
  const { claim, claimingOrderId, problem, clearProblem } = useClaim(reload)
  const [tab, setTab] = useHomeTab()

  const firstName = firstNameOf(employee)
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

  const startButton = (order: NextOrder) => (
    <button
      type="button"
      className="btn btn--primary btn--large btn--block"
      aria-label={`Start picking ${orderNameAndNumber(order)}, ${fulfillmentTypeNames[order.fulfillmentType]}`}
      disabled={claimingOrderId !== null}
      onClick={() => void claim(order)}
    >
      {claimingOrderId === order.orderId ? 'Starting…' : 'Start picking'}
    </button>
  )
  const isManager = employee.role === 'ManagerAdmin'

  return (
    <main className="page">
      {header}

      {problem && (
        <ClaimProblemAlert
          problem={problem}
          heldOrderNumber={data.activeClaim?.tcgplayerOrderId}
          advice={
            data.readyToPick[problem.order.fulfillmentType].next
              ? 'The next one is ready below.'
              : undefined
          }
        />
      )}

      {!data.hasOrders ? (
        <div className="card empty">
          <p className="empty__title">No orders yet</p>
          <p>Get the store's open orders from TCGplayer to start picking.</p>
          <Link className="btn btn--primary" to="/import">
            Go to Import
          </Link>
        </div>
      ) : (
        <>
          {data.activeClaim ? (
            <HeldOrderCard order={data.activeClaim} />
          ) : isPhone ? (
            <PhoneWork
              data={data}
              isManager={isManager}
              tab={tab}
              onTabChange={(next) => {
                clearProblem()
                setTab(next)
              }}
              startButton={startButton}
            />
          ) : (
            <div className="lanes">
              {fulfillmentTypes.map((type) => {
                const { count, next } = data.readyToPick[type]
                const heading = `${count} ready to pick`
                return next ? (
                  <NextOrderCard key={type} order={next} heading={heading}>
                    {startButton(next)}
                  </NextOrderCard>
                ) : (
                  <section key={type} className="next" aria-label={fulfillmentTypeNames[type]}>
                    <NextHead heading={heading} type={type} />
                    <NothingReady data={data} type={type} isManager={isManager} />
                  </section>
                )
              })}
            </div>
          )}
          <WorkLinks data={data} employeeId={employee.employeeId} />
        </>
      )}
    </main>
  )
}
