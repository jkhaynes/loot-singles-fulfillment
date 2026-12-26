import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { fulfillmentTypeNames, fulfillmentTypeNouns } from '../orders/ordersApi'
import type { FulfillmentType } from '../orders/ordersApi'
import type { DashboardData } from './dashboardApi'

interface NothingReadyProps {
  data: DashboardData
  type: FulfillmentType
  isManager: boolean
  /** Something better to do than import, when there is. */
  children?: ReactNode
}

/** Says a type has nothing to pick, why, and what to do about it. */
export function NothingReady({ data, type, isManager, children }: NothingReadyProps) {
  const isImported = data.importedTypes.includes(type)
  return (
    <div className="empty">
      <p className="empty__title">No {fulfillmentTypeNouns[type].many} ready to pick</p>
      {!isImported && (
        <p>
          {fulfillmentTypeNames[type]} orders aren't being imported right now.
          {!isManager && ' A manager can turn them on.'}
        </p>
      )}
      {children ||
        (isImported ? (
          <Link className="btn" to="/import">
            Update orders
          </Link>
        ) : (
          isManager && (
            <Link className="btn" to="/import">
              Go to Import
            </Link>
          )
        ))}
    </div>
  )
}
