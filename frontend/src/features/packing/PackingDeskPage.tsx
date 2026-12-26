import { useCallback, useEffect, useState } from 'react'
import { ScanBox } from './ScanBox'
import { WaitingRow } from './WaitingRow'
import { PrintLabelButton } from '../labels/PrintLabelButton'
import {
  awaitingPageSize,
  getAwaitingPacking,
  markPacked,
  packingSlipUrl,
  resolvePackingCode,
  OrderAlreadyPackedError,
  OrderHasUnresolvedIssueError,
  OrderIsPickupError,
  OrderNotPickedError,
  PackingOrderNotFoundError,
} from './packingApi'
import type { PackingView } from './packingApi'
import { LoadError, Loading } from '../../components/LoadState'
import { PageHeader } from '../../components/PageHeader'
import { useWorkCounts } from '../navigation/workCounts'
import './PackingDeskPage.css'

/**
 * The packing desk (PRD §22.1, US2).
 *
 * A desktop surface: packing is a seated job at a bench, not one-handed at a storage box. Scanning
 * is the way in; the list underneath exists for a label that fell off and for seeing how much work
 * is waiting, not to be clicked through row by row.
 */
export function PackingDeskPage() {
  const [order, setOrder] = useState<PackingView | null>(null)
  const [awaiting, setAwaiting] = useState<PackingView[]>([])
  const [error, setError] = useState<string | null>(null)
  const [isBusy, setIsBusy] = useState(false)
  const [queueState, setQueueState] = useState<'loading' | 'loaded' | 'error'>('loading')
  const { waitingToBePacked, refresh: refreshWorkCounts } = useWorkCounts()
  // A full list may be only the start of what is waiting; the navigation's count is all of it.
  const waitingCount =
    awaiting.length < awaitingPageSize ? awaiting.length : (waitingToBePacked ?? awaiting.length)

  const refreshAwaiting = useCallback(async () => {
    try {
      setAwaiting(await getAwaitingPacking())
      setQueueState('loaded')
    } catch {
      // The queue is a convenience and must not take the scan box down with it — but an
      // empty list and a failed load look identical, and "nothing is waiting" is a lie worth
      // avoiding. Say which happened.
      setAwaiting([])
      setQueueState('error')
    }
  }, [])

  useEffect(() => {
    void refreshAwaiting()
  }, [refreshAwaiting])

  async function handleScan(code: string) {
    setIsBusy(true)
    setError(null)
    setOrder(null)
    try {
      setOrder(await resolvePackingCode(code))
    } catch (caught) {
      setError(
        caught instanceof PackingOrderNotFoundError
          ? `No order matches "${code}". Check the label, or type the order number.`
          : "Couldn't look that order up. Try again.",
      )
    } finally {
      setIsBusy(false)
    }
  }

  async function handleMarkPacked() {
    if (order === null) return

    setIsBusy(true)
    setError(null)
    try {
      setOrder(await markPacked(order.orderId))
    } catch (caught) {
      if (caught instanceof OrderHasUnresolvedIssueError) {
        setError(
          `This order can't be packed yet: ${caught.unresolvedProducts.join(', ')} still needs a manager. The sleeve belongs in the review area.`,
        )
      } else if (caught instanceof OrderAlreadyPackedError) {
        setError('This order has already been packed.')
      } else if (caught instanceof OrderIsPickupError) {
        setError('This is an in-store pickup. It goes in the pickup bin on the front desk.')
      } else if (caught instanceof OrderNotPickedError) {
        setError('This order has not finished picking yet.')
      } else if (caught instanceof PackingOrderNotFoundError) {
        // FR-018: the order was deleted while it sat on the desk.
        setOrder(null)
        setError('This order no longer exists. It may have been deleted.')
      } else {
        setError("Couldn't mark that order packed. Try again.")
      }
    } finally {
      // After a refusal too: it means someone else changed the order.
      refreshWorkCounts()
      await refreshAwaiting()
      setIsBusy(false)
    }
  }

  return (
    <main className="page">
      <PageHeader
        title="Packing"
        sub="Scan a sleeve's label to print its packing slip and record it as packed."
      />

      <ScanBox onSubmit={handleScan} isBusy={isBusy} />

      {error !== null && (
        <div role="alert" className="alert alert--danger">
          <p>{error}</p>
        </div>
      )}

      {order !== null && (
        <section className="card packing-desk__order" aria-label={`Order ${order.orderId}`}>
          <div className="packing-desk__identity">
            <h2>Order {order.orderId}</h2>
            <p className="packing-desk__tcg">{order.tcgplayerOrderId}</p>
          </div>

          <dl className="packing-desk__facts">
            <div>
              <dt>Cards</dt>
              <dd className="packing-desk__count">{order.cardCount}</dd>
            </div>
            <div>
              <dt>Picked by</dt>
              {/* Every contributor, not a truncated list — only the label is size-constrained. */}
              <dd>{order.pickedBy.map((person) => person.displayName).join(', ') || '—'}</dd>
            </div>
            <div>
              <dt>Picked</dt>
              <dd>{order.pickedAt === null ? '—' : new Date(order.pickedAt).toLocaleString()}</dd>
            </div>
          </dl>

          {!order.canPack && (
            <div className="alert alert--warning packing-desk__blocked" role="status">
              <p>{order.blockedReason}</p>
              {order.unresolvedProducts.length > 0 && (
                <ul>
                  {order.unresolvedProducts.map((product) => (
                    <li key={product}>{product}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="packing-desk__actions">
            {order.hasPackingSlip ? (
              <a
                className="btn btn--primary btn--large"
                href={packingSlipUrl(order.orderId)}
                target="_blank"
                rel="noreferrer"
              >
                Print packing slip
              </a>
            ) : (
              // Normal, not an error: orders from TCGplayer's own feed are all like this. A pickup
              // needs no slip, so for one there is nothing to say.
              order.fulfillmentType === 'shipping' && (
                <p className="packing-desk__noSlip small secondary">
                  No packing slip is stored for this order. Print it from TCGplayer using the order
                  number above.
                </p>
              )
            )}

            {order.canPack && (
              <button
                type="button"
                className="btn btn--large"
                onClick={handleMarkPacked}
                disabled={isBusy}
              >
                Mark packed
              </button>
            )}

            {/* The other half of FR-016: a sleeve can arrive at the bench with its label
                missing, and the desk is where that gets noticed. */}
            <PrintLabelButton orderId={order.orderId} className="btn btn--large">
              Print label again
            </PrintLabelButton>
          </div>
        </section>
      )}

      <section className="stack" aria-label="Waiting to be packed">
        <h2>{`Waiting to be packed${queueState === 'loaded' ? ` · ${waitingCount}` : ''}`}</h2>
        {queueState === 'loading' ? (
          <Loading what="the orders waiting to be packed" />
        ) : queueState === 'error' ? (
          <LoadError
            what="the orders waiting to be packed"
            onRetry={() => {
              setQueueState('loading')
              void refreshAwaiting()
            }}
          />
        ) : awaiting.length === 0 ? (
          <p className="secondary">Nothing is waiting to be packed.</p>
        ) : (
          <div className="orders--columns">
            <div className="orders__head" aria-hidden="true">
              <span>Order</span>
              <span>Type</span>
              <span>Cards</span>
              <span>Ordered</span>
              <span>TCGplayer order</span>
            </div>
            <ul className="orders">
              {awaiting.map((waiting) => (
                <WaitingRow key={waiting.orderId} order={waiting} />
              ))}
            </ul>
          </div>
        )}
      </section>
    </main>
  )
}
