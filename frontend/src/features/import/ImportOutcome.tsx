import { Link } from 'react-router-dom'
import { countOf } from '../../components/countOf'
import { fulfillmentTypeNouns } from '../orders/ordersApi'
import { ClosedOrders } from './ClosedOrders'
import { importSources, isAlreadyImported } from './importApi'
import type { ImportSnapshot, ImportSource } from './importApi'

/** What came in, by type, what left, and what didn't come in and why. */
export function ImportOutcome({
  snapshot,
  source,
}: {
  snapshot: ImportSnapshot
  source: ImportSource
}) {
  const { status, results, closed, reopenedCount } = snapshot
  const imported = results.filter((result) => result.outcome === 'succeeded')
  const alreadyImported = results.filter(isAlreadyImported)
  const notImported = results.filter(
    (result) => result.outcome === 'rejected' && !isAlreadyImported(result),
  )
  const pickups = imported.filter((result) => result.fulfillmentType === 'inStorePickup').length
  const shipping = imported.length - pickups
  const isCancelled = status === 'cancelled'
  // Only a run that got to the end can say that nothing is new.
  const isNothingNew =
    status === 'completed' && !snapshot.attemptFailureCode && imported.length === 0
  const isNothingChanged = source === 'tcgplayer' && closed.length === 0 && reopenedCount === 0

  return (
    <>
      {isCancelled && (
        <div role="alert" className="alert alert--warning">
          <p>{importSources[source].name} cancelled.</p>
          <p>
            {imported.length > 0
              ? `${countOf(imported.length, 'order')} came in before it stopped.`
              : 'No orders came in.'}{' '}
            Press {importSources[source].start} to try again.
          </p>
        </div>
      )}
      {isNothingNew && (
        <div className="alert">
          <p>{isNothingChanged ? 'Nothing has changed.' : 'No new orders.'}</p>
          {isNothingChanged && (
            <p>No new orders, and nothing was finished or cancelled on TCGplayer.</p>
          )}
        </div>
      )}
      {!isCancelled && imported.length > 0 && (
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
      <ClosedOrders orders={closed} />
      {reopenedCount > 0 && (
        <div className="alert">
          <p>
            {reopenedCount === 1 ? '1 order is' : `${reopenedCount} orders are`} open again on
            TCGplayer
          </p>
          <p>Back on the list.</p>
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
      {alreadyImported.length > 0 && !isCancelled && (
        <p className="secondary small">
          {alreadyImported.length} already {source === 'tcgplayer' ? 'here' : 'imported'}
        </p>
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
