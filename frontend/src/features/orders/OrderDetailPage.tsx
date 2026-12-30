import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  getOrderDetail,
  releaseOrder,
  finishOrder,
  getOrderLabel,
  OrderNotStartedError,
  claimOrder,
  OrderAlreadyClaimedError,
  EmployeeHasActiveClaimError,
  forceReleaseOrder,
  recordPicked,
  reportIssue,
  orderStatusLabel,
  nonEnglishLanguage,
  pullLabel,
  OrderNotFoundError,
  OrderClosedError,
  NotYourClaimError,
  OrderAlreadyPackedError,
  undoPick,
} from './ordersApi'
import type { OrderClaimUpdate, OrderDetail, ReportIssueRequest } from './ordersApi'
import { useAuth } from '../auth/AuthContext'
import { computeProgress, groupOrderLines, pulledCardCount } from './orderGrouping'
import { countOf } from '../../components/countOf'
import { useIsPhone } from '../../components/useIsPhone'
import { getDashboard } from '../dashboard/dashboardApi'
import { ClaimProblemAlert } from './ClaimProblemAlert'
import { ClosedOrderAlert } from './ClosedOrderAlert'
import { FinishButton } from './FinishButton'
import { orderName, orderNameAndNumber } from './orderName'
import { FocusedPickView } from './FocusedPickView'
import type { SaveKind } from './FocusedPickView'
import { formatOrderTime } from './orderTime'
import { useOrderDeletion } from './useOrderDeletion'
import { FulfillmentTypeTag } from './FulfillmentTypeTag'
import { PickEnding } from './PickEnding'
import { PrintLabelButton } from '../labels/PrintLabelButton'
import type { LabelContent } from './ordersApi'
import { ReportIssueForm } from './ReportIssueForm'
import { startReport } from './reportDraft'
import type { OpenReport } from './reportDraft'
import { ReportedIssueDetails } from './ReportedIssueDetails'
import { LineCardImage } from './LineCardImage'
import { CardViewer } from './CardViewer'
import { LoadError, Loading } from '../../components/LoadState'
import './OrderDetailPage.css'

/**
 * The card whose image is open larger. It lives in the history entry, so the back button closes it
 * and a refresh keeps it (024).
 */
interface OpenCard {
  lineId: number
  shownSrc: string
}

/** What couldn't be done to the order as a whole. A phone says it beside the button to try again. */
type OrderFailure = 'release' | 'finish' | 'finish-nothing-picked'

function failureMessage(failure: OrderFailure, order: OrderDetail, isFocused: boolean): string {
  switch (failure) {
    case 'release':
      return isFocused
        ? "Couldn't release this order. Try again."
        : `Couldn't release ${orderNameAndNumber(order)}. Try refreshing the page.`
    case 'finish':
      return `Couldn't finish this order. ${isFocused ? 'Try again.' : 'Try refreshing the page.'}`
    case 'finish-nothing-picked':
      return 'Nothing has been picked on this order yet. To give it up, release it.'
  }
}

/** How the list says so. A phone's card and panels have their own words. */
const failedSaveMessages: Record<SaveKind, string> = {
  pick: "Couldn't record that pick. Try refreshing the page.",
  report: "Couldn't report that issue. Try refreshing the page.",
  undo: "Couldn't undo that pick. Try refreshing the page.",
}

type LoadState = 'loading' | 'loaded' | 'not-found' | 'error'

/* Shown when a line has no image, or none of its sources loads (PRD §17). */
const lineNoImage = (
  <div className="order-line__image order-line__image--none" aria-label="Card image unavailable">
    <span aria-hidden="true">No image</span>
  </div>
)

/**
 * Every order starts on a fresh page: the next order opens on this same route, and nothing of the
 * last one may carry over.
 */
export function OrderDetailPage() {
  const orderId = Number(useParams().orderId)
  const navigate = useNavigate()

  return (
    <OrderPage
      key={orderId}
      orderId={orderId}
      onStarted={(nextOrderId) => navigate(`/orders/${nextOrderId}`)}
    />
  )
}

interface OrderPageProps {
  orderId: number
  /** The next order is this person's and can be opened. */
  onStarted: (orderId: number) => void
}

function OrderPage({ orderId, onStarted }: OrderPageProps) {
  const navigate = useNavigate()
  const { employee } = useAuth()
  const [order, setOrder] = useState<OrderDetail | null>(null)
  /** The order as it now stands, for a reply that arrives after other changes to it. */
  const latestOrder = useRef<OrderDetail | null>(null)
  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [attempt, setAttempt] = useState(0)
  /**
   * How often the order was read again. A save begun before the last time has nothing left to say:
   * the page already shows what became of the order (027).
   */
  const rereads = useRef(0)
  /** A message, or a whole alert. */
  const [actionError, setActionError] = useState<ReactNode | null>(null)
  const [failure, setFailure] = useState<OrderFailure | null>(null)
  const [isClaiming, setIsClaiming] = useState(false)
  /** Non-null once the pick has ended; the ending screen replaces the picking view. */
  const [ending, setEnding] = useState<LabelContent | null>(null)
  const hasFinishBegun = useRef(false)
  const [isFinishing, setIsFinishing] = useState(false)
  // Outcome writes still in flight. Moving between cards never waits for one (016 FR-019a), so
  // Finish can be tapped before a report has committed — and a label read then sees the order as
  // it was before the report (BR-002).
  const pendingWrites = useRef(new Set<Promise<unknown>>())
  const [isReleasing, setIsReleasing] = useState(false)
  const [isForceReleasing, setIsForceReleasing] = useState(false)
  const [savingLineIds, setSavingLineIds] = useState<ReadonlySet<number>>(new Set())
  /** The line whose pick is being taken back. Until then the order can't be finished (027). */
  const [undoingLineId, setUndoingLineId] = useState<number | null>(null)
  /** The lines whose last save failed, oldest first, until the picker has seen it (027). */
  const [failedSaves, setFailedSaves] = useState<ReadonlyMap<number, SaveKind>>(new Map())
  /** Those whose failure the list still has to say. Hiding it there doesn't forget it (027). */
  const [unsaidOnList, setUnsaidOnList] = useState<ReadonlySet<number>>(new Set())
  /** Kept here, as typed, because turning a phone swaps its panel for the row's form and back. */
  const [openReport, setOpenReport] = useState<OpenReport | null>(null)

  const showOrder = useCallback((shown: OrderDetail | null) => {
    latestOrder.current = shown
    setOrder(shown)
  }, [])

  useEffect(() => {
    let cancelled = false

    getOrderDetail(orderId)
      .then((result) => {
        if (!cancelled) {
          showOrder(result)
          setLoadState('loaded')
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          // Also after a second read: nothing of the first one may stay beside the message.
          showOrder(null)
          setLoadState(error instanceof OrderNotFoundError ? 'not-found' : 'error')
        }
      })

    return () => {
      cancelled = true
    }
  }, [orderId, attempt, showOrder])

  function clearErrors() {
    setActionError(null)
    setFailure(null)
    // The list has one message at a time. On a phone each waits until the picker has seen it.
    if (!isFocused) setUnsaidOnList(new Set())
  }

  function forgetFailedSave(lineId: number) {
    setFailedSaves((failed) =>
      failed.has(lineId) ? new Map([...failed].filter(([id]) => id !== lineId)) : failed,
    )
  }

  function retry() {
    rereads.current += 1
    setFailedSaves(new Map())
    setLoadState('loading')
    setAttempt((count) => count + 1)
  }

  /**
   * The order changed while this page was open, and what it shows is no longer true. Returns
   * whether the error was that. A deleted order is gone for good (FR-018): the stale lines make
   * way for the not-found state. A closed one is read again, to say why it was closed (023), and
   * so is one whose claim was lost, to show who has it: trying again could never work (027).
   */
  function handleStaleOrder(error: unknown): boolean {
    if (error instanceof OrderClosedError || error instanceof NotYourClaimError) {
      // Whatever went wrong before is about the order as it was.
      clearErrors()
      retry()
      return true
    }
    if (!(error instanceof OrderNotFoundError)) return false
    setFailedSaves(new Map())
    showOrder(null)
    setLoadState('not-found')
    return true
  }

  /** The list, which says so when the release took the order off it. */
  function openList(left: OrderDetail, released: OrderClaimUpdate) {
    navigate('/orders', {
      state: released.closeReason ? { takenOff: orderNameAndNumber(left) } : null,
    })
  }

  /** Giving up an order without finishing it. */
  async function handleRelease() {
    if (!order) return

    setIsReleasing(true)
    clearErrors()
    try {
      // Back to the list so the picker can claim the next order (PO decision 2026-09-19).
      openList(order, await releaseOrder(order.orderId))
    } catch (error) {
      if (!handleStaleOrder(error)) setFailure('release')
    } finally {
      setIsReleasing(false)
    }
  }

  /**
   * Finishing a pick ends on a screen rather than a navigation (PRD §22).
   *
   * Distinct from handleRelease even though both give up the claim: releasing abandons an
   * order, finishing completes one. Only the second produces a sleeve that needs labelling.
   *
   * The label is fetched before the claim is released, so a failure on either side leaves the
   * picker where they were rather than half-finished with nothing to print.
   */
  async function handleFinish() {
    // A ref rather than state: a double tap lands both calls before React has re-rendered, so
    // isFinishing would still read false for the second. Without this the second release
    // answered 409 — the first had already given the claim up — and the screen reported a
    // failure over a finish that had worked.
    if (!order || hasFinishBegun.current || undoingLineId !== null) return
    hasFinishBegun.current = true
    setIsFinishing(true)
    clearErrors()
    const failedBefore = failedSaves

    // The label must describe every outcome the picker recorded, including one still being saved.
    // Settled, not resolved: a write that failed has already said so, and the label then reports
    // what the server actually holds.
    const rereadsBefore = rereads.current
    await Promise.allSettled(pendingWrites.current)
    if (rereads.current !== rereadsBefore) {
      // One of them was refused for good, so there is nothing left to finish.
      hasFinishBegun.current = false
      setIsFinishing(false)
      return
    }

    try {
      const label = await getOrderLabel(order.orderId)
      const released = await finishOrder(order.orderId)
      if (released.closeReason) {
        // Closed in between: the cards go back, so there is no sleeve to label.
        openList(order, released)
        return
      }
      setEnding(label)
      // One that failed while this was finishing has not been seen, and the ending screen says so.
      setFailedSaves((failed) => new Map([...failed].filter(([id]) => !failedBefore.has(id))))
      // Left set on success: the picking view is gone, and nothing should finish it again.
    } catch (error) {
      hasFinishBegun.current = false
      setIsFinishing(false)
      if (handleStaleOrder(error)) return
      setFailure(error instanceof OrderNotStartedError ? 'finish-nothing-picked' : 'finish')
    }
  }

  /**
   * Claiming is an explicit act on the order, so viewing one is always safe (FR-023, FR-024).
   * The endpoint and its exclusivity have existed since feature 013 — nothing here re-implements
   * the rule, it only surfaces the answer the server gives (Constitution VI).
   */
  async function handleClaim() {
    if (!order) return

    setIsClaiming(true)
    clearErrors()
    try {
      const claimed = await claimOrder(order.orderId)
      // Cards looked at before claiming don't move where picking starts.
      setPickingLineId(null)
      // Nor does a report left open when the order was lost.
      setOpenReport(null)
      showOrder({
        ...order,
        status: claimed.status,
        claimedByEmployeeId: claimed.claimedByEmployeeId,
        claimedByEmployeeName: claimed.claimedByEmployeeName,
      })
    } catch (error) {
      if (handleStaleOrder(error)) return
      if (error instanceof OrderAlreadyClaimedError) {
        setActionError(
          `${error.claimedByEmployeeName ?? 'Someone else'} claimed ${orderNameAndNumber(order)} first.`,
        )
      } else if (error instanceof EmployeeHasActiveClaimError) {
        // A dead end otherwise: the picker is told no, with nowhere to go (FR-027).
        // Without the name the message still leads to the order.
        const heldOrder = await getDashboard().then(
          (dashboard) => dashboard.activeClaim,
          () => null,
        )
        setActionError(<ClaimProblemAlert problem={{ order, error }} heldOrder={heldOrder} />)
      } else {
        setActionError(`Couldn't claim ${orderNameAndNumber(order)}. Try refreshing the page.`)
      }
    } finally {
      setIsClaiming(false)
    }
  }

  async function handleForceRelease() {
    if (!order) return

    setIsForceReleasing(true)
    clearErrors()
    try {
      const updated = await forceReleaseOrder(order.orderId)
      if (updated.closeReason) {
        openList(order, updated)
        return
      }
      showOrder({
        ...order,
        status: updated.status,
        claimedByEmployeeId: updated.claimedByEmployeeId,
        claimedByEmployeeName: updated.claimedByEmployeeName,
      })
    } catch (error) {
      if (handleStaleOrder(error)) return
      setActionError(
        `Couldn't force-release ${orderNameAndNumber(order)}. Try refreshing the page.`,
      )
    } finally {
      setIsForceReleasing(false)
    }
  }

  /**
   * Shows one saved line, and answers with the order as it now stands. Only that line: another
   * save may have finished since the server wrote this reply (027).
   *
   * Card images are resolved only when the order is opened. A recorded outcome cannot change
   * them, so the server leaves `imageUrl` null here, and the one already loaded is kept.
   */
  function showSavedLine(reply: OrderDetail, lineId: number): OrderDetail | null {
    const current = latestOrder.current
    const saved = reply.lines.find((line) => line.id === lineId)
    if (!current || !saved) return current

    const updated = {
      ...current,
      lines: current.lines.map((line) =>
        line.id === lineId ? { ...saved, imageUrl: saved.imageUrl ?? line.imageUrl } : line,
      ),
    }
    showOrder(updated)
    return updated
  }

  function tracked<T>(write: Promise<T>): Promise<T> {
    pendingWrites.current.add(write)
    const forget = () => pendingWrites.current.delete(write)
    write.then(forget, forget)
    return write
  }

  /**
   * Saves one line's outcome. Answers with the order as it then stands, or null when it wasn't
   * saved. Nothing is recorded once Finish has begun: it would be saved without the label knowing.
   */
  async function saveLine(
    lineId: number,
    send: (orderId: number) => Promise<OrderDetail>,
    kind: SaveKind,
  ): Promise<OrderDetail | null> {
    if (!order || hasFinishBegun.current) return null

    const rereadsBefore = rereads.current
    setSavingLineIds((ids) => new Set(ids).add(lineId))
    clearErrors()
    forgetFailedSave(lineId)
    try {
      const updated = showSavedLine(await tracked(send(order.orderId)), lineId)
      // Another line's form may be open by now, with a report half written.
      setOpenReport((open) => (open?.lineId === lineId ? null : open))
      return updated
    } catch (error) {
      if (rereads.current !== rereadsBefore) return null
      if (error instanceof OrderAlreadyPackedError) {
        // Its picker may still hold it, and would otherwise see no difference.
        setActionError(`${orderNameAndNumber(order)} can no longer be picked.`)
        retry()
      } else if (!handleStaleOrder(error)) {
        setFailedSaves((failed) => new Map(failed).set(lineId, kind))
        setUnsaidOnList((ids) => new Set(ids).add(lineId))
      }
      return null
    } finally {
      setSavingLineIds((ids) => new Set([...ids].filter((id) => id !== lineId)))
    }
  }

  const handlePicked = (lineId: number) =>
    saveLine(lineId, (id) => recordPicked(id, lineId), 'pick')

  async function handleUndoPick(lineId: number) {
    setUndoingLineId(lineId)
    const saved = await saveLine(lineId, (id) => undoPick(id, lineId), 'undo')
    setUndoingLineId(null)
    return saved
  }

  const handleReportIssue = (lineId: number, request: ReportIssueRequest) =>
    saveLine(lineId, (id) => reportIssue(id, lineId, request), 'report')

  // Once the pick has ended the claim is gone, whatever this page loaded earlier.
  const isMine =
    ending === null &&
    order !== null &&
    employee !== null &&
    order.claimedByEmployeeId === employee.employeeId
  const isSomeoneElses =
    order !== null &&
    employee !== null &&
    order.claimedByEmployeeId !== null &&
    order.claimedByEmployeeId !== employee.employeeId
  const canForceRelease = isSomeoneElses && employee.role === 'ManagerAdmin'
  // Closed on TCGplayer: its picker reads why, and can only let it go (023).
  const closeReason = isMine ? order.closeReason : null
  const canRecordOutcome = isMine && !closeReason
  // Offered only when the order is free: claiming one someone else holds is refused by the
  // server anyway, and offering a button known to fail is the dead end FR-027 removes.
  // Whether picking has produced anything to print. Deliberately not "is the order Picked":
  // a held order is NeedsAttention and still has a label (FR-009).
  const hasStartedPicking = order !== null && order.lines.some((line) => line.pickOutcome !== null)

  // A packed order has physically left, so there is nothing a claim could accomplish — unlike
  // a picked one, which stays claimable on purpose so a picker can revise lines before the
  // sleeve is sealed (feature 015). The server enforces this too; hiding the button only keeps
  // the app from offering something that cannot work (FR-045).
  const canClaim =
    order !== null &&
    employee !== null &&
    order.claimedByEmployeeId === null &&
    order.status !== 'packed'
  // Set-aware picking (PRD §13): one group per storage box, ordered for the walk.
  const setGroups = useMemo(() => groupOrderLines(order?.lines ?? []), [order?.lines])
  const progress = useMemo(() => computeProgress(setGroups), [setGroups])
  const pulledCards = pulledCardCount(setGroups)
  const untouchedProducts = progress.totalProducts - progress.resolvedProducts
  const openCard = (useLocation().state as { openCard?: OpenCard } | null)?.openCard
  const openLine = order?.lines.find((line) => line.id === openCard?.lineId)
  const openImage = (lineId: number, shownSrc: string) => {
    setPickingLineId(lineId)
    navigate('.', { state: { openCard: { lineId, shownSrc } satisfies OpenCard } })
  }
  /** Kept here because turning a phone swaps the picking view for the list and back. */
  const [pickingLineId, setPickingLineId] = useState(openCard?.lineId ?? null)
  /** The report was opened, typed in, or closed. */
  function changeReport(report: OpenReport | null) {
    if (report?.lineId !== openReport?.lineId) {
      // A failure to save says nothing about a new report, or about one given up. A pick that
      // failed is still to be tried again.
      const lineIds = [report?.lineId, openReport?.lineId]
      setFailedSaves(
        (failed) =>
          new Map([...failed].filter(([id, kind]) => kind !== 'report' || !lineIds.includes(id))),
      )
    }
    // The phone comes back to the card it was about.
    if (report) setPickingLineId(report.lineId)
    setOpenReport(report)
  }
  const isPhone = useIsPhone()
  // Picking on a phone is one card and one action (FR-029), and has a top line of its own (027).
  // Until the order is this person's to pick, a phone shows the whole of it, as a computer always
  // does (023).
  const isFocused = isPhone && loadState === 'loaded' && canRecordOutcome
  // A label that jammed, misprinted or fell off needs replacing without re-picking the order.
  // Offered once picking has produced something to print, held orders included: theirs is the
  // label most likely to be needed twice (FR-016).
  const canReprint = isPhone && hasStartedPicking && ending === null && !order.closeReason
  const labelButton = canReprint && (
    <PrintLabelButton
      orderId={order.orderId}
      className={isFocused ? 'btn btn--large' : 'btn btn--quiet btn--small'}
      onOrderGone={() => handleStaleOrder(new OrderNotFoundError())}
      onOrderClosed={retry}
    />
  )
  const failureText = failure && order ? failureMessage(failure, order, isFocused) : null
  const lastFailedSave = [...failedSaves].filter(([id]) => unsaidOnList.has(id)).at(-1)?.[1]
  const listMessage = lastFailedSave ? failedSaveMessages[lastFailedSave] : failureText
  const alertContent = actionError ?? (isFocused ? null : listMessage)
  // A computer deletes from the list, where several orders can be ticked (023).
  const canDelete = isPhone && order !== null && employee?.role === 'ManagerAdmin'
  const deletion = useOrderDeletion((result) =>
    navigate('/orders', { state: { deletion: result } }),
  )

  return (
    <main className={`page order-page${isFocused ? ' order-page--focused' : ''}`}>
      {!isFocused && (
        <div className="appbar">
          {/* The one way out, in every state. */}
          <Link to="/" className="btn btn--quiet btn--small">
            <span>
              <span aria-hidden="true">‹</span> Home
            </span>
          </Link>
          {order && <FulfillmentTypeTag type={order.fulfillmentType} />}
          {/* Claiming is THE action on an unclaimed order, so it lives in the dock. Releasing is
              rare and deliberate, so a small control up here is the right weight. */}
          {canRecordOutcome && (
            <button
              type="button"
              className="btn btn--quiet btn--small"
              onClick={handleRelease}
              disabled={isReleasing || isFinishing}
            >
              {isReleasing ? 'Releasing…' : 'Release'}
            </button>
          )}
          {canForceRelease && !isPhone && (
            <button
              type="button"
              className="btn btn--quiet btn--small"
              onClick={handleForceRelease}
              disabled={isForceReleasing}
            >
              {isForceReleasing ? 'Force-releasing…' : 'Force-Release'}
            </button>
          )}
          {labelButton}
        </div>
      )}

      {ending === null && !isFocused && (
        <header className="order-page__header">
          <div>
            <h1>{order ? orderName(order) : 'Order'}</h1>
            {order?.customerName && <p className="secondary">{order.tcgplayerOrderId}</p>}
            {order?.orderedAt && (
              <p className="small muted">
                Ordered <time dateTime={order.orderedAt}>{formatOrderTime(order.orderedAt)}</time>
              </p>
            )}
            {order && order.claimedByEmployeeId === null && (
              <p
                className="status"
                data-status={order.status}
                aria-label={`Order status: ${orderStatusLabel(order.status)}`}
              >
                {orderStatusLabel(order.status)}
              </p>
            )}
          </div>
          {order && <p className="next__cards">{countOf(progress.totalCards, 'card')}</p>}
        </header>
      )}

      {typeof alertContent === 'string' ? (
        <div role="alert" className="alert alert--danger">
          <p>{alertContent}</p>
        </div>
      ) : (
        alertContent
      )}

      {deletion.problem}

      {isSomeoneElses && (
        <div className="alert">
          <p>{order.claimedByEmployeeName} is picking this order.</p>
        </div>
      )}

      {closeReason && <ClosedOrderAlert reason={closeReason} />}

      {ending !== null ? (
        // The pick has ended. The picking view is gone deliberately: there is nothing left to
        // record here, and the claim has already been released (PRD §22).
        <PickEnding
          label={ending}
          customerName={order?.customerName ?? null}
          onStarted={onStarted}
        />
      ) : loadState === 'loading' ? (
        <Loading what="this order" />
      ) : loadState === 'not-found' ? (
        <div role="alert" className="alert alert--danger">
          <p>This order no longer exists. It may have been deleted.</p>
          <div>
            <Link to="/orders" className="btn">
              See orders
            </Link>
          </div>
        </div>
      ) : loadState === 'error' ? (
        <LoadError what="this order" onRetry={retry} />
      ) : isFocused ? (
        <FocusedPickView
          order={order}
          groups={setGroups}
          initialLineId={openReport?.lineId ?? pickingLineId}
          onLineChange={setPickingLineId}
          savingLineIds={savingLineIds}
          isFinishing={isFinishing}
          onPicked={handlePicked}
          onUndoPick={handleUndoPick}
          undoingLineId={undoingLineId}
          onReportIssue={handleReportIssue}
          openReport={openReport}
          onReportChange={changeReport}
          // Finishing releases the claim — one claim per employee is enforced server-side, so a
          // picker still holding a finished order could never start another.
          onCompleted={handleFinish}
          failedSaves={failedSaves}
          onFailureSeen={forgetFailedSave}
          finishError={failure === 'release' ? null : failureText}
          isReleasing={isReleasing}
          onRelease={handleRelease}
          releaseError={failure === 'release' ? failureText : null}
          onErrorLeft={(action) =>
            setFailure((current) =>
              current !== null && (current === 'release') === (action === 'release')
                ? null
                : current,
            )
          }
          labelButton={labelButton}
          onOpenImage={openImage}
        />
      ) : (
        <section className="order-lines" aria-label="Products to pick" inert={isFinishing}>
          {setGroups.map((group) => (
            <div
              key={`${group.game}\u0000${group.setName}`}
              className="stack"
              role="group"
              aria-label={`${group.game} · ${group.setName}`}
            >
              <header>
                <h2>{group.setName}</h2>
                <p className="small secondary">
                  {`${group.game} · ${group.productCount} ${group.productCount === 1 ? 'product' : 'products'} · `}
                  <strong
                    className={group.cardCount > group.productCount ? 'qty-high' : undefined}
                    data-emphasis={group.cardCount > group.productCount ? 'high' : undefined}
                  >
                    {`${group.cardCount} ${group.cardCount === 1 ? 'card' : 'cards'}`}
                  </strong>
                </p>
              </header>
              {group.lines.map((line) => (
                <article
                  key={line.id}
                  className={`row order-line${
                    line.pickOutcome === 'picked'
                      ? ' row--success'
                      : line.pickOutcome === 'hasIssue'
                        ? ' row--danger'
                        : ''
                  }`}
                  aria-label={`Product ${line.productName}`}
                >
                  {line.imageUrl !== null ? (
                    <LineCardImage
                      className="order-line__image"
                      imageUrl={line.imageUrl}
                      sizes="112px"
                      alt={line.productName}
                      placeholder={lineNoImage}
                      onOpen={(shownSrc) => openImage(line.id, shownSrc)}
                    />
                  ) : (
                    lineNoImage
                  )}
                  <div>
                    <h3>{line.productName}</h3>
                    {/* The variant stands out because the picture can't show it: holofoil and
                        non-holo look the same (PRD §16). */}
                    <p className="order-line__facts secondary">
                      <span>{line.collectorNumber ?? 'No number'}</span>
                      {line.variant !== null && <strong>{line.variant}</strong>}
                      <span>
                        {[line.condition, nonEnglishLanguage(line.language)]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      {line.rarity !== null && <span>{line.rarity}</span>}
                    </p>
                  </div>
                  {line.quantity > 1 ? (
                    <strong className="qty-pull" data-emphasis="high">
                      {line.quantity}
                    </strong>
                  ) : (
                    <span className="order-line__quantity">{line.quantity}</span>
                  )}
                  <div className="order-line__outcome">
                    {line.pickOutcome === 'hasIssue' && line.currentIssue ? (
                      // A reported row shows what was reported, by the rules the phone's sheet uses,
                      // and offers the two corrections in place of Picked and Report Issue. Picked
                      // used to sit here, replacing the report with no hint that it would, and Report
                      // Issue opened a blank form (018 FR-022-FR-024).
                      <div className="alert alert--warning" role="status">
                        <ReportedIssueDetails
                          issue={line.currentIssue}
                          className="order-line__issueFacts"
                        />
                        {canRecordOutcome && openReport?.lineId !== line.id && (
                          <div className="order-line__actions">
                            <button
                              type="button"
                              className="btn"
                              disabled={savingLineIds.has(line.id)}
                              onClick={() => handlePicked(line.id)}
                            >
                              Resolved
                            </button>
                            <button
                              type="button"
                              className="btn btn--quiet"
                              disabled={savingLineIds.has(line.id)}
                              onClick={() => changeReport(startReport(line.id, line.currentIssue))}
                            >
                              Edit report
                            </button>
                          </div>
                        )}
                      </div>
                    ) : !canRecordOutcome ? (
                      <p className="small secondary">
                        {line.pickOutcome === 'picked' ? 'Picked' : 'Not picked'}
                      </p>
                    ) : (
                      <div className="order-line__actions">
                        <button
                          type="button"
                          className="btn"
                          aria-pressed={line.pickOutcome === 'picked'}
                          disabled={savingLineIds.has(line.id)}
                          onClick={() => handlePicked(line.id)}
                        >
                          {line.pickOutcome === 'picked' ? (
                            <>
                              Picked <span aria-hidden="true">✓</span>
                            </>
                          ) : (
                            pullLabel(line.quantity)
                          )}
                        </button>
                        {openReport?.lineId !== line.id && (
                          <button
                            type="button"
                            className="btn btn--quiet"
                            disabled={savingLineIds.has(line.id)}
                            onClick={() => changeReport(startReport(line.id, null))}
                          >
                            Report issue
                          </button>
                        )}
                      </div>
                    )}
                    {canRecordOutcome && openReport?.lineId === line.id && (
                      <ReportIssueForm
                        report={openReport}
                        isSubmitting={savingLineIds.has(line.id)}
                        onChange={changeReport}
                        onCancel={() => changeReport(null)}
                        onSubmit={(request) => handleReportIssue(line.id, request)}
                      />
                    )}
                  </div>
                </article>
              ))}
            </div>
          ))}
        </section>
      )}

      {canRecordOutcome && !isFocused && loadState === 'loaded' && (
        <div className="dock">
          <p className="secondary">
            {pulledCards} of {countOf(progress.totalCards, 'card')} pulled
            {untouchedProducts > 0 && (
              <>
                {' · '}
                <span className="qty-high">
                  {countOf(untouchedProducts, 'product')} not looked at
                </span>
              </>
            )}
          </p>
          <FinishButton cardCount={pulledCards} isFinishing={isFinishing} onFinish={handleFinish} />
        </div>
      )}

      {closeReason && (
        <div className="dock">
          <button
            type="button"
            className="btn btn--primary btn--large btn--block"
            onClick={handleRelease}
            disabled={isReleasing}
          >
            {isReleasing ? 'Releasing…' : 'Release order'}
          </button>
        </div>
      )}

      {(canClaim || canDelete) &&
        !closeReason &&
        !isFocused &&
        ending === null &&
        loadState === 'loaded' && (
          <div className="dock">
            {canClaim && (
              <button
                type="button"
                className="btn btn--primary btn--large btn--block"
                onClick={handleClaim}
                disabled={isClaiming}
              >
                {isClaiming ? 'Claiming…' : 'Claim'}
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                className="btn btn--quiet"
                onClick={() => void deletion.ask([order])}
                disabled={deletion.isChecking || isClaiming}
              >
                Delete order
              </button>
            )}
          </div>
        )}
      {deletion.dialog}

      {/* Here rather than beside each image, so it outlives the switch between the two layouts
          when a phone is turned, and its touches never reach the picking view's swipe. */}
      {openCard && openLine?.imageUrl && ending === null && (
        <CardViewer
          key={openLine.id}
          name={openLine.productName}
          imageUrl={openLine.imageUrl}
          shownSrc={openCard.shownSrc}
          onClose={() => navigate(-1)}
        />
      )}
    </main>
  )
}
