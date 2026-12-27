import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  getOrders,
  fulfillmentTypeNames,
  fulfillmentTypeNouns,
  orderStatusNames,
} from './ordersApi'
import type { OrderStatus } from './ordersApi'
import { useAuth } from '../auth/AuthContext'
import { ClaimProblemAlert } from './ClaimProblemAlert'
import { useClaim } from './useClaim'
import { orderNameAndNumber } from './orderName'
import { OrderRow } from './OrderRow'
import { SelectBox } from './SelectBox'
import { Toast } from '../../components/Toast'
import { DeletedToast, KeptOrdersAlert } from './DeletionResult'
import type { OrderDeletion } from './deletionApi'
import { useOrderDeletion } from './useOrderDeletion'
import { OrderTypeTabs } from './OrderTypeTabs'
import { ordersOfType, ordersWithStatus } from './orderFilters'
import type { OrderTypeTab, StatusChoice } from './orderFilters'
import { StatusFilterButton, StatusFilterChips } from './StatusFilter'
import { LoadError, Loading } from '../../components/LoadState'
import { PageHeader } from '../../components/PageHeader'
import { useIsPhone } from '../../components/useIsPhone'
import { useLoad } from '../../components/useLoad'
import { useWorkCounts } from '../navigation/workCounts'

const typePlurals: Record<OrderTypeTab, string> = {
  all: 'orders',
  inStorePickup: fulfillmentTypeNouns.inStorePickup.many,
  shipping: fulfillmentTypeNouns.shipping.many,
}

// Finishes "No pickups are …".
const statusPhrases: Record<OrderStatus, string> = {
  ready: 'ready',
  inProgress: 'in progress',
  needsAttention: 'waiting for attention',
  picked: 'picked',
  packed: 'packed',
}

/** The tab and status in the address, so going back to the list shows it as it was left. */
function useListChoice() {
  const [params, setParams] = useSearchParams()
  const type = params.get('type') ?? ''
  const status = params.get('status') ?? ''

  function choose(name: 'type' | 'status', value: string, everything: string) {
    setParams(
      (current) => {
        if (value === everything) current.delete(name)
        else current.set(name, value)
        return current
      },
      { replace: true },
    )
  }

  return {
    tab: (Object.hasOwn(typePlurals, type) ? type : 'all') as OrderTypeTab,
    setTab: (tab: OrderTypeTab) => choose('type', tab, 'all'),
    status: (Object.hasOwn(orderStatusNames, status) ? status : 'any') as StatusChoice,
    setStatus: (next: StatusChoice) => choose('status', next, 'any'),
  }
}

/** What an order's own page did before it opened this list. */
interface Arrival {
  deletion?: OrderDeletion
  /** The number of an order closed on TCGplayer, which its release took off the list. */
  takenOff?: string
}

function useArrival() {
  const location = useLocation()
  const navigate = useNavigate()
  const [arrival] = useState(() => location.state as Arrival | null)

  // Said once: the browser would keep it for a refresh or a step back.
  useEffect(() => {
    if (arrival) navigate({ search: location.search }, { replace: true, state: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return arrival
}

export function OrdersPage() {
  const { data: orders, hasError, reload } = useLoad(getOrders)
  const { refresh: refreshWorkCounts } = useWorkCounts()
  const { claim, claimingOrderId, problem, clearProblem } = useClaim(reload)
  const { employee } = useAuth()
  const isPhone = useIsPhone()
  const [tickedIds, setTickedIds] = useState<ReadonlySet<number>>(new Set())
  const arrival = useArrival()
  const [deletion, setDeletion] = useState(arrival?.deletion ?? null)
  const [takenOff, setTakenOff] = useState(arrival?.takenOff ?? null)
  const clearTakenOff = useCallback(() => setTakenOff(null), [])
  const clearDeletedCount = useCallback(
    () => setDeletion((current) => current && { ...current, deletedCount: 0 }),
    [],
  )
  const {
    ask: askToDelete,
    isChecking,
    problem: deletionProblem,
    cancel: cancelDeletion,
    dialog: deletionDialog,
  } = useOrderDeletion((result) => {
    setDeletion(result)
    setTickedIds(new Set())
    refreshWorkCounts()
    void reload()
  })
  const { tab, setTab, status, setStatus } = useListChoice()

  // A question about deleting is about the orders that were ticked when it was asked.
  function select(orderIds: Iterable<number>) {
    setTickedIds(new Set(orderIds))
    cancelDeletion()
  }

  // Ticks and messages are about the list as it was, however it changed: a tab, a filter, a link
  // or a step back.
  const choice = `${tab} ${status}`
  const [lastChoice, setLastChoice] = useState(choice)
  if (choice !== lastChoice) {
    setLastChoice(choice)
    select([])
    clearProblem()
    setDeletion(null)
  }
  const canSelect = employee?.role === 'ManagerAdmin' && !isPhone

  const inTab = ordersOfType(orders ?? [], tab)
  const shown = ordersWithStatus(inTab, status)
  const ticked = shown.filter((order) => tickedIds.has(order.orderId))
  const hasOrders = !hasError && orders !== null && orders.length > 0

  const heldOrder = orders?.find((order) => order.claimedByEmployeeId === employee?.employeeId)

  const messages = (
    <>
      {problem && (
        <ClaimProblemAlert problem={problem} heldOrderNumber={heldOrder?.tcgplayerOrderId} />
      )}
      {deletionProblem}
      {deletion && deletion.kept.length > 0 && <KeptOrdersAlert kept={deletion.kept} />}
    </>
  )

  return (
    <main className="page">
      <PageHeader
        title="Orders"
        sub={hasOrders && 'Oldest customer order first, picked and packed orders last.'}
        pinned={hasOrders}
      >
        {hasOrders && isPhone && (
          <StatusFilterButton
            listName={tab === 'all' ? 'Orders' : fulfillmentTypeNames[tab]}
            orders={inTab}
            value={status}
            onChange={setStatus}
          />
        )}
      </PageHeader>

      {!hasOrders && messages}
      {hasError ? (
        <LoadError what="orders" onRetry={reload} />
      ) : orders === null ? (
        <Loading what="orders" />
      ) : orders.length === 0 ? (
        <div className="card empty">
          <p className="empty__title">No orders yet</p>
          <p>Orders show up here after an import.</p>
          <Link className="btn btn--primary" to="/import">
            Go to Import
          </Link>
        </div>
      ) : (
        <div>
          <div className="sticky stack">
            <OrderTypeTabs
              counts={{
                inStorePickup: ordersOfType(orders, 'inStorePickup').length,
                shipping: ordersOfType(orders, 'shipping').length,
              }}
              value={tab}
              onChange={setTab}
            />
            {canSelect && ticked.length > 0 ? (
              <div className="select-bar" role="status">
                <strong>{ticked.length} selected</strong>
                <button
                  type="button"
                  className="btn btn--danger-quiet btn--small"
                  disabled={isChecking}
                  onClick={() => {
                    setDeletion(null)
                    void askToDelete(ticked)
                  }}
                >
                  Delete
                </button>
                <button
                  type="button"
                  className="btn btn--quiet btn--small"
                  onClick={() => select([])}
                >
                  Clear
                </button>
              </div>
            ) : (
              !isPhone && <StatusFilterChips value={status} onChange={setStatus} />
            )}
            {messages}
          </div>
          {shown.length > 0 ? (
            <div className={`orders--columns${canSelect ? ' orders--select' : ''}`}>
              <div className="orders__head">
                {canSelect && (
                  <SelectBox
                    label="Select every order shown"
                    checked={ticked.length === shown.length}
                    onChange={(checked) =>
                      select(checked ? shown.map((order) => order.orderId) : [])
                    }
                  />
                )}
                <span>Order</span>
                <span>Type</span>
                <span>Cards</span>
                <span>Ordered</span>
                <span>Status</span>
              </div>
              <div className="orders">
                {shown.map((order) => (
                  <OrderRow
                    key={order.orderId}
                    order={order}
                    isMine={order.claimedByEmployeeId === employee?.employeeId}
                    isClaiming={claimingOrderId === order.orderId}
                    isClaimDisabled={claimingOrderId !== null}
                    onClaim={() => void claim(order)}
                  >
                    {canSelect && (
                      <SelectBox
                        label={`Select ${orderNameAndNumber(order)}`}
                        checked={tickedIds.has(order.orderId)}
                        onChange={(checked) =>
                          select(
                            checked
                              ? [...tickedIds, order.orderId]
                              : [...tickedIds].filter((id) => id !== order.orderId),
                          )
                        }
                      />
                    )}
                  </OrderRow>
                ))}
              </div>
            </div>
          ) : (
            <div className="empty">
              <p className="empty__title">
                No {typePlurals[tab]}
                {status !== 'any' && ` are ${statusPhrases[status]}`}
              </p>
              {status !== 'any' && (
                <button type="button" className="btn" onClick={() => setStatus('any')}>
                  Show any status
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {deletionDialog}
      {takenOff && <Toast onDone={clearTakenOff}>{takenOff} released and taken off the list</Toast>}
      {deletion && deletion.deletedCount > 0 && (
        <DeletedToast count={deletion.deletedCount} onDone={clearDeletedCount} />
      )}
    </main>
  )
}
