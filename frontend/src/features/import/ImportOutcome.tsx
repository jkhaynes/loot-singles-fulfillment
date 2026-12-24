import { Link } from 'react-router-dom'
import { countOf } from '../../components/countOf'
import { fulfillmentTypeNouns } from '../orders/ordersApi'
import { isAlreadyImported } from './importApi'
import type { ImportOrderResult } from './importApi'

/** What came in, by type, and what didn't and why. */
export function ImportOutcome({ results }: { results: ImportOrderResult[] }) {
  const imported = results.filter((result) => result.outcome === 'succeeded')
  const alreadyImported = results.filter(isAlreadyImported)
  const notImported = results.filter(
    (result) => result.outcome === 'rejected' && !isAlreadyImported(result),
  )
  const pickups = imported.filter((result) => result.fulfillmentType === 'inStorePickup').length
  const shipping = imported.length - pickups

  return (
    <>
      {imported.length > 0 && (
        <div className="alert alert--success">
          <p>{countOf(imported.length, 'new order')}</p>
          <p>
            {[
              pickups > 0 && countOf(pickups, fulfillmentTypeNouns.inStorePickup.one),
              shipping > 0 && countOf(shipping, fulfillmentTypeNouns.shipping.one),
            ]
              .filter(Boolean)
              .join(', ')}
          </p>
        </div>
      )}
      {notImported.length > 0 && (
        <div role="alert" className="alert alert--warning">
          <p>{countOf(notImported.length, 'order')} not imported</p>
          {notImported.map((result, index) => (
            <p key={`${result.sourceOrderIdentifier ?? 'unknown'}-${index}`}>
              {/* The server's message names the order. */}
              {result.failureMessage ??
                `${result.sourceOrderIdentifier ?? 'Unknown order'}: Rejected`}
            </p>
          ))}
        </div>
      )}
      {alreadyImported.length > 0 && (
        <p className="secondary small">{alreadyImported.length} already imported</p>
      )}
      {imported.length > 0 && (
        <div className="import-next">
          <Link className="btn btn--primary" to="/">
            Go to Home
          </Link>
          <Link className="btn" to="/orders">
            See orders
          </Link>
        </div>
      )}
    </>
  )
}
