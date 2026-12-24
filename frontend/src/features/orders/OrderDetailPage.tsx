import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  getOrderDetail,
  releaseOrder,
  getOrderLabel,
  pickNextOrder,
  NoOrdersAvailableError,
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
} from './ordersApi'
import type { OrderDetail, ReportIssueRequest } from './ordersApi'
import { useAuth } from '../auth/AuthContext'
import { computeProgress, groupOrderLines } from './orderGrouping'
import { useIsPhone } from '../../components/useIsPhone'
import { FocusedPickView } from './FocusedPickView'
import { formatOrderTime } from './orderTime'
import { FulfillmentTypeTag } from './FulfillmentTypeTag'
import { PickEnding } from './PickEnding'
import { PrintLabelButton } from '../labels/PrintLabelButton'
import type { LabelContent } from './ordersApi'
import { ReportIssueForm } from './ReportIssueForm'
import { ReportedIssueDetails } from './ReportedIssueDetails'
import { LineCardImage } from './LineCardImage'
import { LoadError, Loading } from '../../components/LoadState'
import './OrderDetailPage.css'

type LoadState = 'loading' | 'loaded' | 'not-found' | 'error'

/* Shown when a line has no image, or none of its sources loads (PRD §17). */
const lineNoImage = (
  <div className="order-line__image order-line__image--none" aria-label="Card image unavailable">
    <span aria-hidden="true">No image</span>
  </div>
)

export function OrderDetailPage() {
  const { orderId } = useParams()
  const navigate = useNavigate()
  const { employee } = useAuth()
  const [order, setOrder] = useState<OrderDetail | null>(null)
  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [attempt, setAttempt] = useState(0)
  const [actionError, setActionError] = useState<ReactNode | null>(null)
  const [isClaiming, setIsClaiming] = useState(false)
  /** Non-null once the pick has ended; the ending screen replaces the picking view. */
  const [ending, setEnding] = useState<LabelContent | null>(null)
  const isFinishing = useRef(false)
  // Outcome writes still in flight. Moving between cards never waits for one (016 FR-019a), so
  // Finish can be tapped before a report has committed — and a label read then sees the order as
  // it was before the report (BR-002).
  const pendingWrites = useRef(new Set<Promise<unknown>>())
  const [isReleasing, setIsReleasing] = useState(false)
  const [isForceReleasing, setIsForceReleasing] = useState(false)
  const [recordingLineId, setRecordingLineId] = useState<number | null>(null)
  const [issueFormLineId, setIssueFormLineId] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    // Next order navigates to this same route, so the page stays mounted and only the id changes.
    // The finish guard belongs to one order; carried over, the next order's Finish did nothing.
    isFinishing.current = false

    getOrderDetail(Number(orderId))
      .then((result) => {
        if (!cancelled) {
          setOrder(result)
          setLoadState('loaded')
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadState(error instanceof OrderNotFoundError ? 'not-found' : 'error')
        }
      })

    return () => {
      cancelled = true
    }
  }, [orderId, attempt])

  function retry() {
    setLoadState('loading')
    setAttempt((count) => count + 1)
  }

  /**
   * An order deleted while this page is open is gone for good (FR-018): drop the stale lines for
   * the not-found state rather than leave the picker acting on them behind a generic error.
   * Returns whether the error was that.
   */
  function showIfDeleted(error: unknown): boolean {
    if (!(error instanceof OrderNotFoundError)) return false
    setOrder(null)
    setLoadState('not-found')
    return true
  }

  /** Giving up an order without finishing it. Unchanged since feature 013. */
  async function handleRelease() {
    if (!order) return

    setIsReleasing(true)
    setActionError(null)
    try {
      await releaseOrder(order.orderId)
      // Back to the list so the picker can claim the next order (PO decision 2026-09-19).
      navigate('/orders')
    } catch (error) {
      if (showIfDeleted(error)) return
      setActionError("Couldn't release this order. Try refreshing the page.")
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
    // isReleasing would still read false for the second. Without this the second release
    // answered 409 — the first had already given the claim up — and the screen reported a
    // failure over a finish that had worked.
    if (!order || isFinishing.current) return
    isFinishing.current = true

    // The label must describe every outcome the picker recorded, including one still being saved.
    // Settled, not resolved: a write that failed has already said so, and the label then reports
    // what the server actually holds.
    await Promise.allSettled(pendingWrites.current)

    setIsReleasing(true)
    setActionError(null)
    try {
      const label = await getOrderLabel(order.orderId)
      await releaseOrder(order.orderId)
      setEnding(label)
      // Left set on success: the picking view is gone, and nothing should finish it again.
    } catch (error) {
      isFinishing.current = false
      if (showIfDeleted(error)) return
      setActionError("Couldn't finish this order. Try refreshing the page.")
    } finally {
      setIsReleasing(false)
    }
  }

  /** The fast path off the ending screen: claim and open the next order, as Pick Next does. */
  async function handleNextOrder() {
    setActionError(null)
    try {
      const next = await pickNextOrder()
      setEnding(null)
      navigate(`/orders/${next.orderId}`)
    } catch (error) {
      // Said, as Pick Next says it (FR-007). Moving the picker to Browse Orders without a word
      // left them to work out why the next order never came.
      setActionError(
        error instanceof NoOrdersAvailableError
          ? 'No orders are currently available to pick.'
          : "Couldn't start the next order. Try again from Home.",
      )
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
    setActionError(null)
    try {
      const claimed = await claimOrder(order.orderId)
      setOrder({
        ...order,
        status: claimed.status,
        claimedByEmployeeId: claimed.claimedByEmployeeId,
        claimedByEmployeeName: claimed.claimedByEmployeeName,
      })
    } catch (error) {
      if (showIfDeleted(error)) return
      if (error instanceof OrderAlreadyClaimedError) {
        setActionError(
          error.claimedByEmployeeName !== null
            ? `${error.claimedByEmployeeName} claimed this order first.`
            : 'Someone else claimed this order first.',
        )
      } else if (error instanceof EmployeeHasActiveClaimError) {
        // A dead end otherwise: the picker is told no, with nowhere to go (FR-027).
        setActionError(
          error.claimedOrderId !== null ? (
            <>
              You already have <Link to={`/orders/${error.claimedOrderId}`}>an order claimed</Link>.
              Finish or release it before claiming another.
            </>
          ) : (
            'You already have an order claimed. Finish or release it before claiming another.'
          ),
        )
      } else {
        setActionError("Couldn't claim this order. Try refreshing the page.")
      }
    } finally {
      setIsClaiming(false)
    }
  }

  async function handleForceRelease() {
    if (!order) return

    setIsForceReleasing(true)
    setActionError(null)
    try {
      const updated = await forceReleaseOrder(order.orderId)
      setOrder({
        ...order,
        status: updated.status,
        claimedByEmployeeId: updated.claimedByEmployeeId,
        claimedByEmployeeName: updated.claimedByEmployeeName,
      })
    } catch (error) {
      if (showIfDeleted(error)) return
      setActionError("Couldn't force-release this order. Try refreshing the page.")
    } finally {
      setIsForceReleasing(false)
    }
  }

  /**
   * Card images are resolved only when the order is opened — a recorded outcome cannot change
   * them, so the server leaves `imageUrl` null on these responses rather than re-resolving every
   * line against the catalog providers on every tap. Carry over the ones already loaded.
   */
  function withLoadedImages(updated: OrderDetail, previous: OrderDetail): OrderDetail {
    const imageUrlsByLineId = new Map(previous.lines.map((line) => [line.id, line.imageUrl]))
    return {
      ...updated,
      lines: updated.lines.map((line) => ({
        ...line,
        imageUrl: line.imageUrl ?? imageUrlsByLineId.get(line.id) ?? null,
      })),
    }
  }

  function tracked<T>(write: Promise<T>): Promise<T> {
    pendingWrites.current.add(write)
    const forget = () => pendingWrites.current.delete(write)
    write.then(forget, forget)
    return write
  }

  async function handlePicked(lineId: number) {
    if (!order) return

    setRecordingLineId(lineId)
    setActionError(null)
    try {
      setOrder(withLoadedImages(await tracked(recordPicked(order.orderId, lineId)), order))
      setIssueFormLineId(null)
    } catch (error) {
      if (showIfDeleted(error)) return
      setActionError("Couldn't record that pick. Try refreshing the page.")
    } finally {
      setRecordingLineId(null)
    }
  }

  async function handleReportIssue(lineId: number, request: ReportIssueRequest) {
    if (!order) return

    setRecordingLineId(lineId)
    setActionError(null)
    try {
      setOrder(withLoadedImages(await tracked(reportIssue(order.orderId, lineId, request)), order))
      setIssueFormLineId(null)
    } catch (error) {
      if (showIfDeleted(error)) return
      setActionError("Couldn't report that issue. Try refreshing the page.")
    } finally {
      setRecordingLineId(null)
    }
  }

  const canRelease =
    order !== null && employee !== null && order.claimedByEmployeeId === employee.employeeId
  const canForceRelease =
    order !== null &&
    employee !== null &&
    employee.role === 'ManagerAdmin' &&
    order.claimedByEmployeeId !== null &&
    order.claimedByEmployeeId !== employee.employeeId
  const canRecordOutcome = canRelease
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
  const confirmedLineCount =
    order?.lines.filter((line) => line.pickOutcome === 'picked').length ?? 0
  // Set-aware picking (PRD §13): one group per storage box, ordered for the walk.
  const setGroups = useMemo(() => groupOrderLines(order?.lines ?? []), [order?.lines])
  const progress = useMemo(() => computeProgress(setGroups, null), [setGroups])
  const isPhone = useIsPhone()
  // Picking on a phone is one card and one action (FR-029): the order's own title, status and
  // second progress line pushed the record button below the fold. Until the order is this
  // person's to pick, a phone shows the whole of it, as a computer always does (023).
  const isFocused = isPhone && loadState === 'loaded' && canRecordOutcome

  return (
    <main
      className={`page order-page${isFocused || ending !== null ? ' order-page--focused' : ''}`}
    >
      {/* Once the pick has ended there is no bar and no header. The claim has been released, so a
          Release button would answer 409 not_your_claim; the progress line describes work that is
          over; and the ending screen has its own print action. An earlier build hid the phone's
          header by making isFocused false, which swapped in the desktop header and its Release
          button instead of removing anything (PRD §22). */}
      {ending === null && (
        <div className="appbar">
          {/* The one way out, on every card and in every state. */}
          <Link to="/" className="btn btn--quiet btn--small">
            <span>
              <span aria-hidden="true">‹</span> Home
            </span>
          </Link>
          {/* On a phone the card is the page, so the bar says which order it belongs to. */}
          <span className="order-page__code">
            {isFocused && order ? order.tcgplayerOrderId.split('-').at(-1) : ''}
          </span>
          {order && <FulfillmentTypeTag type={order.fulfillmentType} />}
          {/* Claiming is THE action on an unclaimed order, so it lives in the dock. Releasing is
              rare and deliberate, so a small control up here is the right weight. */}
          {canRelease && (
            <button
              type="button"
              className="btn btn--quiet btn--small"
              onClick={handleRelease}
              disabled={isReleasing}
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
          {/* A label that jammed, misprinted or fell off needs replacing without re-picking
              the order. Offered once picking has produced something to print, held orders
              included — theirs is the label most likely to be needed twice (FR-016). */}
          {isPhone && hasStartedPicking && (
            <PrintLabelButton
              orderId={order!.orderId}
              className="btn btn--quiet btn--small"
              onOrderGone={() => showIfDeleted(new OrderNotFoundError())}
            />
          )}
        </div>
      )}

      {ending === null && !isFocused && (
        <header className="order-page__header">
          <div>
            <h1>{order ? order.tcgplayerOrderId : 'Order'}</h1>
            {order?.orderedAt && (
              <p className="small muted">
                Ordered <time dateTime={order.orderedAt}>{formatOrderTime(order.orderedAt)}</time>
              </p>
            )}
            {order && (
              <p
                className="status"
                data-status={order.status}
                aria-label={`Order status: ${orderStatusLabel(order.status)}`}
              >
                {order.claimedByEmployeeName
                  ? `${orderStatusLabel(order.status)} · Picking by ${order.claimedByEmployeeName}`
                  : orderStatusLabel(order.status)}
              </p>
            )}
          </div>
          {order && (
            <div className="order-page__progress">
              {/* Physical cards as well as products: a line of three is three cards to pull,
                  not one (PRD §18, FR-021). */}
              <p className="order-page__cards">
                {`${progress.accountedCards} of ${progress.totalCards} cards accounted for`}
              </p>
              <p className="small secondary">
                {`${confirmedLineCount} of ${order.lines.length} lines confirmed`}
              </p>
            </div>
          )}
        </header>
      )}

      {actionError && (
        <div role="alert" className="alert alert--danger">
          <p>{actionError}</p>
        </div>
      )}

      {ending !== null ? (
        // The pick has ended. The picking view is gone deliberately: there is nothing left to
        // record here, and the claim has already been released (PRD §22).
        <PickEnding
          label={ending}
          onNextOrder={handleNextOrder}
          onBackToHome={() => navigate('/')}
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
          groups={setGroups}
          recordingLineId={recordingLineId}
          onPicked={handlePicked}
          onReportIssue={handleReportIssue}
          // Finishing releases the claim — one claim per employee is enforced server-side, so a
          // picker still holding a finished order could never start another.
          onCompleted={handleFinish}
        />
      ) : (
        <section className="order-lines" aria-label="Products to pick">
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
                        {canRecordOutcome && issueFormLineId !== line.id && (
                          <div className="order-line__actions">
                            <button
                              type="button"
                              className="btn"
                              disabled={recordingLineId === line.id}
                              onClick={() => handlePicked(line.id)}
                            >
                              Resolved
                            </button>
                            <button
                              type="button"
                              className="btn btn--quiet"
                              disabled={recordingLineId === line.id}
                              onClick={() => setIssueFormLineId(line.id)}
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
                          disabled={recordingLineId === line.id}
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
                        {issueFormLineId !== line.id && (
                          <button
                            type="button"
                            className="btn btn--quiet"
                            disabled={recordingLineId === line.id}
                            onClick={() => setIssueFormLineId(line.id)}
                          >
                            Report issue
                          </button>
                        )}
                      </div>
                    )}
                    {canRecordOutcome && issueFormLineId === line.id && (
                      <ReportIssueForm
                        lineId={line.id}
                        isSubmitting={recordingLineId === line.id}
                        // Edit report starts from the report being changed; a first report starts
                        // blank, as it always has (018 FR-023).
                        initial={line.pickOutcome === 'hasIssue' ? line.currentIssue : null}
                        onCancel={() => setIssueFormLineId(null)}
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

      {canClaim && !isFocused && ending === null && loadState === 'loaded' && (
        <div className="dock">
          <button
            type="button"
            className="btn btn--primary btn--large btn--block"
            onClick={handleClaim}
            disabled={isClaiming}
          >
            {isClaiming ? 'Claiming…' : 'Claim'}
          </button>
        </div>
      )}
    </main>
  )
}
