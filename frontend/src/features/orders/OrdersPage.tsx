import { useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  getOrders,
  claimOrder,
  deleteOrder,
  getDeletionSummary,
  deleteAllOrders,
  fulfillmentTypeNames,
  orderStatusNames,
  OrderAlreadyClaimedError,
  OrderAlreadyDeletedError,
  OrderClaimedBeforeError,
  EmployeeHasActiveClaimError,
} from './ordersApi'
import type { DeletionSummary, OrderListItem, OrderStatus } from './ordersApi'
import { useAuth } from '../auth/AuthContext'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import { OrderRow } from './OrderRow'
import { OrderRowMenu } from './OrderRowMenu'
import { OrderTypeTabs } from './OrderTypeTabs'
import { ordersOfType, ordersWithStatus } from './orderFilters'
import type { OrderTypeTab, StatusChoice } from './orderFilters'
import { StatusFilterButton, StatusFilterChips } from './StatusFilter'
import { LoadError, Loading } from '../../components/LoadState'
import { PageHeader } from '../../components/PageHeader'
import { useIsPhone } from '../../components/useIsPhone'
import { useLoad } from '../../components/useLoad'
import { useWorkCounts } from '../navigation/workCounts'
import './OrdersPage.css'

function countOf(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`
}

const typePlurals: Record<OrderTypeTab, string> = {
  all: 'orders',
  inStorePickup: 'pickups',
  shipping: 'shipping orders',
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
function useListChoice(onChange: () => void) {
  const [params, setParams] = useSearchParams()
  const type = params.get('type') ?? ''
  const status = params.get('status') ?? ''

  function choose(name: 'type' | 'status', value: string, everything: string) {
    onChange()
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

/** The delete-all warning line: how many deletable orders are claimed or have an open issue (FR-014). */
function deleteAllWarning(summary: DeletionSummary): string {
  const parts: string[] = []
  if (summary.claimedCount > 0) {
    parts.push(`${summary.claimedCount} ${summary.claimedCount === 1 ? 'is' : 'are'} claimed.`)
  }
  if (summary.withUnresolvedIssueCount > 0) {
    parts.push(
      summary.withUnresolvedIssueCount === 1
        ? '1 has an unresolved picking issue.'
        : `${summary.withUnresolvedIssueCount} have unresolved picking issues.`,
    )
  }
  return parts.join(' ')
}

export function OrdersPage() {
  const navigate = useNavigate()
  const { data: orders, setData: setOrders, hasError, reload } = useLoad(getOrders)
  const { refresh: refreshWorkCounts } = useWorkCounts()
  const [claimingOrderId, setClaimingOrderId] = useState<number | null>(null)
  const [claimError, setClaimError] = useState<ReactNode | null>(null)
  const { employee } = useAuth()
  const isPhone = useIsPhone()
  // A message about the list as it was says nothing about the one now chosen.
  const { tab, setTab, status, setStatus } = useListChoice(() => {
    setClaimError(null)
    clearDeletionMessages()
  })
  const isManagerAdmin = employee?.role === 'ManagerAdmin'
  const [orderToDelete, setOrderToDelete] = useState<OrderListItem | null>(null)
  const [deletionSummary, setDeletionSummary] = useState<DeletionSummary | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deletionNotice, setDeletionNotice] = useState<string | null>(null)
  const [deletionError, setDeletionError] = useState<string | null>(null)

  async function handleClaim({ orderId, tcgplayerOrderId }: OrderListItem) {
    setClaimingOrderId(orderId)
    setClaimError(null)
    try {
      await claimOrder(orderId)
      navigate(`/orders/${orderId}`)
    } catch (error) {
      if (error instanceof OrderAlreadyClaimedError) {
        setClaimError(
          <>
            <p>
              {error.claimedByEmployeeName ?? 'Someone else'} just started {tcgplayerOrderId}.
            </p>
            <p>Choose another order.</p>
          </>,
        )
        reload()
      } else if (error instanceof EmployeeHasActiveClaimError) {
        const held = orders?.find((order) => order.orderId === error.claimedOrderId)
        setClaimError(
          <>
            <p>
              You're already picking{' '}
              {error.claimedOrderId === null ? (
                'another order'
              ) : (
                <Link className="link" to={`/orders/${error.claimedOrderId}`}>
                  {held?.tcgplayerOrderId ?? 'another order'}
                </Link>
              )}
              .
            </p>
            <p>Finish or release it first.</p>
          </>,
        )
      } else {
        setClaimError(<p>Couldn't claim {tcgplayerOrderId}. Try again.</p>)
      }
      setClaimingOrderId(null)
    }
  }

  function removeOrder(orderId: number) {
    setOrders((current) => (current ?? []).filter((item) => item.orderId !== orderId))
  }

  function clearDeletionMessages() {
    setDeletionNotice(null)
    setDeletionError(null)
  }

  async function confirmDeleteOrder() {
    if (!orderToDelete || isDeleting) return
    const { orderId } = orderToDelete
    setIsDeleting(true)
    try {
      await deleteOrder(orderId)
      removeOrder(orderId)
    } catch (error) {
      if (error instanceof OrderAlreadyDeletedError) {
        removeOrder(orderId)
        setDeletionNotice('That order was already deleted.')
      } else if (error instanceof OrderClaimedBeforeError) {
        setOrders((current) =>
          (current ?? []).map((item) =>
            item.orderId === orderId
              ? { ...item, canDelete: false, deleteBlockedReason: 'claimed_before' }
              : item,
          ),
        )
        setDeletionError("Someone claimed this order, so it can't be deleted.")
      } else {
        setDeletionError("Couldn't delete this order. Try again.")
      }
    } finally {
      setIsDeleting(false)
      setOrderToDelete(null)
      refreshWorkCounts()
    }
  }

  async function startDeleteAll() {
    clearDeletionMessages()
    try {
      setDeletionSummary(await getDeletionSummary())
    } catch {
      setDeletionError("Couldn't check which orders can be deleted. Try again.")
    }
  }

  async function confirmDeleteAll() {
    if (!deletionSummary || isDeleting) return
    setIsDeleting(true)
    try {
      const result = await deleteAllOrders(deletionSummary.asOf)
      const deleted = `${countOf(result.deletedCount, 'order', 'orders')} deleted`
      setDeletionNotice(result.keptCount > 0 ? `${deleted} · ${result.keptCount} kept` : deleted)
      reload()
    } catch {
      setDeletionError("Couldn't delete the orders. Try again.")
    } finally {
      setIsDeleting(false)
      setDeletionSummary(null)
      refreshWorkCounts()
    }
  }

  const inTab = ordersOfType(orders ?? [], tab)
  const shown = ordersWithStatus(inTab, status)
  const hasOrders = !hasError && orders !== null && orders.length > 0

  const messages = (
    <>
      {claimError && (
        <div role="alert" className="alert alert--warning">
          {claimError}
        </div>
      )}
      {deletionError && (
        <div role="alert" className="alert alert--danger">
          <p>{deletionError}</p>
        </div>
      )}
      {deletionNotice && (
        <div role="status" className="alert alert--success">
          <p>{deletionNotice}</p>
        </div>
      )}
    </>
  )

  return (
    <main className="page">
      <PageHeader
        title="Orders"
        sub={hasOrders && 'Oldest customer order first, picked and packed orders last.'}
        pinned={hasOrders}
      >
        {isManagerAdmin && !isPhone && (
          <button type="button" className="btn btn--quiet" onClick={startDeleteAll}>
            Delete orders…
          </button>
        )}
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
            <OrderTypeTabs orders={orders} value={tab} onChange={setTab} />
            {!isPhone && <StatusFilterChips value={status} onChange={setStatus} />}
            {messages}
          </div>
          {shown.length > 0 ? (
            <div className={`orders--columns${isManagerAdmin ? ' orders--menu' : ''}`}>
              <div className="orders__head" aria-hidden="true">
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
                    onClaim={() => void handleClaim(order)}
                  >
                    {isManagerAdmin && !isPhone && (
                      <OrderRowMenu
                        order={order}
                        onDelete={() => {
                          clearDeletionMessages()
                          setOrderToDelete(order)
                        }}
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

      {orderToDelete && (
        <ConfirmationDialog
          title={`Delete order ${orderToDelete.tcgplayerOrderId}?`}
          keepLabel="Keep order"
          confirmLabel="Delete order"
          destructive
          busy={isDeleting}
          onKeep={() => setOrderToDelete(null)}
          onConfirm={confirmDeleteOrder}
        >
          {orderToDelete.claimedByEmployeeName && (
            <p>{orderToDelete.claimedByEmployeeName} is picking this order.</p>
          )}
          {orderToDelete.status === 'needsAttention' && (
            <p>This order has an unresolved picking issue.</p>
          )}
        </ConfirmationDialog>
      )}

      {deletionSummary && (
        <ConfirmationDialog
          title={`Delete ${countOf(deletionSummary.deletableCount, 'order', 'orders')}?`}
          keepLabel="Keep orders"
          confirmLabel="Delete orders"
          destructive
          confirmWord="DELETE"
          busy={isDeleting}
          onKeep={() => setDeletionSummary(null)}
          onConfirm={confirmDeleteAll}
        >
          {deletionSummary.keptCount > 0 && (
            <p>
              {deletionSummary.keptCount === 1
                ? "1 order will be kept because it's been claimed."
                : `${deletionSummary.keptCount} orders will be kept because they've been claimed.`}
            </p>
          )}
          {deleteAllWarning(deletionSummary) && <p>{deleteAllWarning(deletionSummary)}</p>}
        </ConfirmationDialog>
      )}
    </main>
  )
}
