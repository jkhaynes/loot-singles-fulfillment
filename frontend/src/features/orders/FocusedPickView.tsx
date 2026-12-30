import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { countOf } from '../../components/countOf'
import { Sheet } from '../../components/Sheet'
import {
  advanceFrom,
  computeProgress,
  groupOrderLines,
  nextUnresolvedAfter,
  pulledCardCount,
  setGroupOf,
} from './orderGrouping'
import type { Advance, SetGroup } from './orderGrouping'
import { OrderFinish } from './OrderFinish'
import { ReportIssueForm } from './ReportIssueForm'
import { ReportedIssueDetails } from './ReportedIssueDetails'
import { nonEnglishLanguage, pickingIssueTypeLabel, pullLabel } from './ordersApi'
import type { OrderDetail, PickingIssueDetail, ReportIssueRequest } from './ordersApi'
import { LineCardImage } from './LineCardImage'
import { cardName } from './cardName'
import { orderName } from './orderName'
import { OrderPanel } from './OrderPanel'
import { PickStrip } from './PickStrip'
import { PickTopLine } from './PickTopLine'
import './FocusedPickView.css'

/**
 * Picking one card at a time (016-mobile-picking, PRD §8, §12, §18).
 *
 * Only for the person holding the order. Everyone else sees the whole order, on any size (023).
 *
 * Two rules shape the screen:
 *
 * 1. Moving never records anything (FR-011). Only the record button and the issue form do.
 * 2. Moving is never blocked (FR-019a). Advancing is looking, not deciding, so nothing
 *    outstanding stops it. Everything gets checked once, on the final review.
 *
 * A saved pick does move the picker on, since nothing is left to do on that card (025).
 *
 * One card, one action, one way out. A new set highlights the set's own line rather than taking a
 * screen of its own, because most sets hold a single card and an interstitial between every card is
 * all ceremony and no content.
 */

/** What a save was recording. */
export type SaveKind = 'pick' | 'report' | 'undo'

export interface FocusedPickViewProps {
  order: OrderDetail
  groups: SetGroup[]
  /** The card to start on, for a phone turned away from this view and back; null is the first. */
  initialLineId: number | null
  onLineChange: (lineId: number) => void
  /** The cards being saved right now. Only these say so. */
  savingLineIds: ReadonlySet<number>
  isFinishing: boolean
  /** Resolves to the order as it stands once the pick is saved, or to null when it wasn't. */
  onPicked: (lineId: number) => Promise<OrderDetail | null>
  /** Resolves as `onPicked` does. */
  onUndoPick: (lineId: number) => Promise<OrderDetail | null>
  /** The line whose pick is being taken back. */
  undoingLineId: number | null
  /** Resolves as `onPicked` does. */
  onReportIssue: (lineId: number, request: ReportIssueRequest) => Promise<OrderDetail | null>
  /** The picker has completed the order from the final review. */
  onCompleted: () => void
  /** The lines whose last save failed. */
  failedSaves: ReadonlyMap<number, SaveKind>
  /** The picker has seen that this line's save failed, and gone on. */
  onFailureSeen: (lineId: number) => void
  /** Why the last try to finish, or to release, failed. */
  finishError: string | null
  releaseError: string | null
  /** The picker has left the place where one of those was shown. */
  onErrorLeft: (action: 'finish' | 'release') => void
  isReleasing: boolean
  onRelease: () => void
  /** Prints the order's label, once there is one to print. */
  labelButton: ReactNode
  onOpenImage: (lineId: number, shownSrc: string) => void
}

/** Minimum horizontal travel before a drag counts as a swipe rather than a tap. */
const SWIPE_THRESHOLD_PX = 50

/**
 * How long the main button ignores taps after it moves the picker on. The next card's button, or
 * Finish, sits where the first tap landed, so the second half of a double tap would record a card
 * nobody has seen, or finish the order (025).
 */
const DOUBLE_TAP_MS = 500

/* Shown when a line has no image, or none of its sources loads (PRD §17). */
const noImage = (
  <div className="focused-pick__placeholder">
    <span>No image</span>
  </div>
)

/** Past this length a name takes the smaller of its two sizes. */
const LONG_NAME = 40

const failedSaveMessages: Record<Exclude<SaveKind, 'undo'>, string> = {
  pick: "Couldn't save this pick. Try again.",
  report: "Couldn't save this issue. Try again.",
}

/** How long a saved pick can be taken back. */
const UNDO_MS = 5000

/** Only some phones can. The rest, every iPhone among them, simply don't. */
const vibrate = (pattern: number | number[]) => navigator.vibrate?.(pattern)

export function FocusedPickView({
  order,
  groups,
  initialLineId,
  onLineChange,
  savingLineIds,
  isFinishing,
  onPicked,
  onUndoPick,
  undoingLineId,
  onReportIssue,
  onCompleted,
  failedSaves,
  onFailureSeen,
  finishError,
  releaseError,
  onErrorLeft,
  isReleasing,
  onRelease,
  labelButton,
  onOpenImage,
}: FocusedPickViewProps) {
  const orderedLines = useMemo(() => groups.flatMap((group) => group.lines), [groups])

  const [currentLineId, setCurrentLineId] = useState<number | null>(
    () => initialLineId ?? orderedLines[0]?.id ?? null,
  )
  const [isReviewing, setIsReviewing] = useState(false)
  const [isOrderPanelOpen, setIsOrderPanelOpen] = useState(
    // The phone was turned away and back while a release was running or had failed.
    isReleasing || releaseError !== null,
  )
  const [isReportingIssue, setIsReportingIssue] = useState(false)
  /** The reported-issue sheet, opened only from the issue's name (018 FR-009). */
  const [isShowingIssue, setIsShowingIssue] = useState(false)
  /** Moving to this card changed the set, so its line says so until the picker leaves the card. */
  const [isNewSet, setIsNewSet] = useState(false)
  /** The line just picked, while its pick can still be taken back (027). */
  const [undoableLineId, setUndoableLineId] = useState<number | null>(null)
  /** Lines whose card said "New set" when it was picked, and says so again after an undo. */
  const pickedInNewSet = useRef(new Set<number>())
  const [touchStartX, setTouchStartX] = useState<number | null>(null)
  /** Counts moves, so a pick that saves late can tell the picker has moved since. */
  const moves = useRef(0)
  /** When the main button last moved the picker on; long ago once they move by hand. */
  const movedOnAt = useRef(-Infinity)

  // Turning the phone takes this view away. A pick still saving then has no one to move.
  useEffect(
    () => () => {
      moves.current += 1
    },
    [],
  )

  useEffect(() => {
    if (undoableLineId === null) return
    const timer = setTimeout(() => setUndoableLineId(null), UNDO_MS)
    return () => clearTimeout(timer)
  }, [undoableLineId])

  const currentIndex = orderedLines.findIndex((line) => line.id === currentLineId)
  const line = orderedLines[currentIndex] ?? orderedLines[0]

  if (!line) return null

  const set = setGroupOf(groups, line.id)
  const failedUndo = orderedLines.find((each) => failedSaves.get(each.id) === 'undo')
  // One reported since has no pick to take back, and once finishing begins it is too late.
  const justPicked = isFinishing
    ? undefined
    : orderedLines.find(
        (each) => each.id === (undoingLineId ?? undoableLineId) && each.pickOutcome === 'picked',
      )
  /** Said above the main button before anything about this card. */
  const hasOtherMessage = Boolean(finishError || failedUndo || justPicked)

  function leaveCard() {
    moves.current += 1
    movedOnAt.current = -Infinity
    // Not when something else covered it.
    if (!isReviewing && !isOrderPanelOpen && !hasOtherMessage) onFailureSeen(line.id)
    if (failedUndo) onFailureSeen(failedUndo.id)
    setIsReportingIssue(false)
    setIsShowingIssue(false)
    setIsNewSet(false)
  }

  function goTo(lineId: number, entersSet = false) {
    onErrorLeft('finish')
    leaveCard()
    setCurrentLineId(lineId)
    onLineChange(lineId)
    setIsNewSet(entersSet)
    setIsReviewing(false)
  }

  function openReview() {
    leaveCard()
    setIsReviewing(true)
  }

  function follow(advance: Advance) {
    // Past the last card: the review, which is the only screen that interrupts.
    if (advance.kind === 'order-end') {
      openReview()
      return
    }

    goTo(advance.line.id, advance.enteringSet !== null)
  }

  // Reported with no report to show can't happen, but would leave nothing to press (018 BR-001).
  const currentIssue = line.pickOutcome === 'hasIssue' ? line.currentIssue : null
  /** Where the main button leads. A reported card leads to the very next one, as Next does. */
  const ahead = currentIssue ? advanceFrom(groups, line.id) : nextUnresolvedAfter(groups, line.id)

  function goNext() {
    follow(advanceFrom(groups, line.id))
  }

  /** The main button's own moves, which a second tap must not act on. */
  function moveOn(advance: Advance) {
    follow(advance)
    movedOnAt.current = performance.now()
  }

  const hasJustMovedOn = () => performance.now() - movedOnAt.current < DOUBLE_TAP_MS

  /** Records the pick, then moves on. A card already picked has nothing to save. */
  async function pick() {
    if (hasJustMovedOn()) return
    if (line.pickOutcome === 'picked') {
      moveOn(ahead)
      return
    }

    const movesBefore = moves.current
    setUndoableLineId(null)
    const saved = await onPicked(line.id)
    // Not saved, and the page says so.
    if (!saved) return
    if (isNewSet) pickedInNewSet.current.add(line.id)
    else pickedInNewSet.current.delete(line.id)
    setUndoableLineId(line.id)
    // The picker has gone elsewhere, and stays there.
    if (moves.current !== movesBefore) {
      vibrate(30)
      return
    }
    const advance = nextUnresolvedAfter(groupOrderLines(saved.lines), line.id)
    moveOn(advance)
    vibrate(advance.kind === 'line' && advance.enteringSet ? [30, 60, 30] : 30)
  }

  /** Takes the pick back, and the picker to its card as it was. */
  async function undo(lineId: number) {
    setUndoableLineId(null)
    const saved = await onUndoPick(lineId)
    // Not undone, and the page says so.
    if (!saved) return
    goTo(lineId, pickedInNewSet.current.has(lineId))
    movedOnAt.current = performance.now()
  }

  function finish() {
    if (hasJustMovedOn() || undoingLineId !== null) return
    setUndoableLineId(null)
    if (failedUndo) onFailureSeen(failedUndo.id)
    onCompleted()
  }

  function goPrevious() {
    const previous = orderedLines[currentIndex - 1]
    if (previous) goTo(previous.id, setGroupOf(groups, previous.id) !== set)
  }

  const pulled = pulledCardCount(groups)
  const total = computeProgress(groups).totalCards

  function closeOrderPanel() {
    onErrorLeft('release')
    setIsOrderPanelOpen(false)
  }

  // On a card and on the review alike.
  const topLine = (
    <PickTopLine
      name={orderName(order)}
      progress={isReviewing ? null : { lines: orderedLines, currentLineId: line.id, pulled, total }}
      onOpenPanel={() => setIsOrderPanelOpen(true)}
    />
  )
  const orderPanel = isOrderPanelOpen && (
    <OrderPanel
      order={order}
      pulled={pulled}
      total={total}
      labelButton={labelButton}
      isReleasing={isReleasing}
      isFinishing={isFinishing}
      releaseError={releaseError}
      onSeeWholeOrder={() => {
        closeOrderPanel()
        if (!isReviewing) openReview()
      }}
      onRelease={onRelease}
      onClose={closeOrderPanel}
    />
  )

  function closeIssue() {
    onFailureSeen(line.id)
    setIsShowingIssue(false)
  }

  /** A pick that failed is still to be tried again, whether or not the card is reported. */
  function forgetFailedReport() {
    if (failedSaves.get(line.id) === 'report') onFailureSeen(line.id)
  }

  function openReport() {
    forgetFailedReport()
    setIsReportingIssue(true)
  }

  function closeReport() {
    forgetFailedReport()
    setIsReportingIssue(false)
  }

  // Shown only while the product is still reported (018 research §2): a correction that saves
  // takes the sheet away with the report, and one that fails leaves both where they were.
  const issue = isShowingIssue ? currentIssue : null
  const failedSave = failedSaves.get(line.id)
  const failedSaveMessage =
    failedSave && failedSave !== 'undo' ? failedSaveMessages[failedSave] : null
  // Its panel says it instead, while that is open.
  const isSaidInPanel = failedSave === 'report' ? isReportingIssue : issue !== null

  /** Another card that wasn't saved, the oldest first. */
  const otherFailedId = [...failedSaves.keys()].find((id) => isReviewing || id !== line.id)
  const otherFailed = orderedLines.find((each) => each.id === otherFailedId)

  /** The one thing to say above the main button, when that isn't what comes next. */
  let message: ReactNode = null
  if (finishError) {
    message = <PickStrip error={finishError} />
  } else if (failedUndo) {
    message = (
      <PickStrip error={`Couldn't undo. ${cardName(failedUndo)} is still picked.`}>
        <button
          type="button"
          className="btn btn--quiet btn--small"
          onClick={() => undo(failedUndo.id)}
        >
          Try again
        </button>
      </PickStrip>
    )
  } else if (justPicked) {
    message = (
      <PickStrip isDone>
        <b>✓</b>
        <span>
          Picked {justPicked.quantity > 1 && `all ${justPicked.quantity} · `}
          {cardName(justPicked)}
        </span>
        <button
          type="button"
          className="btn btn--quiet btn--small"
          disabled={undoingLineId !== null}
          onClick={() => undo(justPicked.id)}
        >
          {undoingLineId === null ? 'Undo' : 'Undoing…'}
        </button>
      </PickStrip>
    )
  } else if (!isReviewing && failedSaveMessage && !isSaidInPanel) {
    message = <PickStrip error={failedSaveMessage} />
  } else if (otherFailed) {
    message = (
      <PickStrip error={`Couldn't save ${cardName(otherFailed)}.`}>
        <button
          type="button"
          className="btn btn--quiet btn--small"
          onClick={() => goTo(otherFailed.id)}
        >
          Go to it
        </button>
      </PickStrip>
    )
  }

  if (isReviewing) {
    return (
      <div className="focused-pick">
        {topLine}
        <OrderFinish
          isFinishing={isFinishing}
          message={message}
          groups={groups}
          onReturnToLine={(lineId) => goTo(lineId)}
          onComplete={finish}
          onBackToCards={() => goTo(line.id)}
        />
        {orderPanel}
      </div>
    )
  }

  const isRecording = savingLineIds.has(line.id)
  const isPicked = line.pickOutcome === 'picked'
  const [number, setSize] = (line.collectorNumber ?? 'No number').split('/')
  const name = cardName(line)

  return (
    <div className="focused-pick">
      {topLine}
      <div
        className="focused-pick__screen"
        onTouchStart={(event) => setTouchStartX(event.touches[0]?.clientX ?? null)}
        onTouchEnd={(event) => {
          if (touchStartX === null) return
          const travel = (event.changedTouches[0]?.clientX ?? touchStartX) - touchStartX
          setTouchStartX(null)
          // Swipe moves between cards and nothing else — it can never record an outcome.
          if (travel <= -SWIPE_THRESHOLD_PX) goNext()
          else if (travel >= SWIPE_THRESHOLD_PX && currentIndex > 0) goPrevious()
        }}
      >
        {/* Where the picker is standing, answered before anything else. */}
        <div className={`focused-pick__set${isNewSet ? ' focused-pick__set--new' : ''}`}>
          <h1>{set?.setName}</h1>
          <span>{`${isNewSet ? 'New set · ' : ''}${countOf(set?.cardCount ?? 0, 'card')}`}</span>
        </div>

        <article
          // A new element for each card, so it arrives as one and starts at its top.
          key={line.id}
          className="focused-pick__card"
          aria-label={`Product ${line.productName}`}
        >
          <div className="focused-pick__identity">
            <div className="focused-pick__picture">
              {line.imageUrl !== null ? (
                <LineCardImage
                  className="focused-pick__image"
                  imageUrl={line.imageUrl}
                  sizes="45vw"
                  alt={line.productName}
                  placeholder={noImage}
                  hasMark
                  onOpen={(shownSrc) => onOpenImage(line.id, shownSrc)}
                />
              ) : (
                noImage
              )}
            </div>
            {/* The number is how you find it in the box. The variant is the one thing the picture
                cannot tell you — holofoil and non-holo are different cards that look identical. */}
            <div className="focused-pick__facts">
              <p
                className="focused-pick__number"
                style={{ '--length': number.length } as CSSProperties}
              >
                {number}
                {setSize && <small>{`of ${setSize}`}</small>}
              </p>
              {line.variant !== null && <p className="focused-pick__variant">{line.variant}</p>}
              <p>
                {[line.condition, nonEnglishLanguage(line.language)].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>
          <h2
            className={`focused-pick__name${name.length > LONG_NAME ? ' focused-pick__name--long' : ''}`}
          >
            {name}
          </h2>
        </article>

        <div className="focused-pick__callouts">
          {/* A reported product names its issue here, always by type: the counts belong in the
              detail, and a number on the card beside the quantity would be read as the quantity
              (018 FR-001, FR-002). */}
          {currentIssue && (
            <button
              type="button"
              className="btn focused-pick__issue"
              disabled={undoingLineId !== null}
              onClick={() => setIsShowingIssue(true)}
            >
              <span aria-hidden="true">!</span>
              {pickingIssueTypeLabel(currentIssue.issueType)}
              <span aria-hidden="true">›</span>
            </button>
          )}
          {/* The costliest picking error in the shop (PRD §5.3, §15, and the §2 example). */}
          {line.quantity > 1 && (
            <p className="qty-pull focused-pick__pull" data-emphasis="high">
              {`Pull ${line.quantity} copies`}
            </p>
          )}
        </div>

        {message ?? <NextUp advance={ahead} />}

        {/* Pinned in thumb reach: the record action is never scrolled past. */}
        <div className="dock focused-pick__dock">
          {currentIssue ? (
            // A reported product offers only moving on. The Picked button used to stay, reading
            // "Pulled all 4" on a product reported as 3 of 4, and one tap on it replaced the report
            // (018 FR-005, FR-006). Corrections live behind the issue, not in the dock.
            <button
              type="button"
              className="btn btn--primary btn--large btn--block focused-pick__main"
              onClick={() => {
                if (!hasJustMovedOn()) moveOn(ahead)
              }}
            >
              Next card
            </button>
          ) : (
            <button
              type="button"
              className="btn btn--primary btn--large btn--block focused-pick__main"
              aria-pressed={isPicked}
              disabled={isRecording}
              onClick={pick}
            >
              {isRecording ? 'Saving…' : isPicked ? 'Picked ✓' : pullLabel(line.quantity)}
            </button>
          )}

          <nav className="focused-pick__navigation" aria-label="Move between cards">
            <button
              type="button"
              className="btn btn--quiet"
              onClick={goPrevious}
              disabled={currentIndex <= 0}
            >
              Back
            </button>
            {!currentIssue && (
              <button
                type="button"
                className="btn btn--quiet"
                // An undo moves the picker away, and would take a half-written report along.
                disabled={isRecording || undoingLineId !== null}
                onClick={openReport}
              >
                Report issue
              </button>
            )}
            <button type="button" className="btn btn--quiet" onClick={goNext}>
              {currentIndex === orderedLines.length - 1
                ? 'Review'
                : line.pickOutcome !== null
                  ? 'Next'
                  : 'Skip'}
            </button>
          </nav>
        </div>
      </div>

      {issue && (
        <ReportedIssueSheet
          issue={issue}
          isSaving={isRecording}
          error={failedSaveMessage}
          onResolved={pick}
          onEdit={() => {
            closeIssue()
            setIsReportingIssue(true)
          }}
          onClose={closeIssue}
        />
      )}
      {isReportingIssue && (
        // No tap beside it: that would throw away what was typed.
        <Sheet title="Report issue" error={failedSave === 'report' ? failedSaveMessage : null}>
          <p className="secondary">{name}</p>
          <fieldset className="focused-pick__report" disabled={isRecording}>
            <ReportIssueForm
              lineId={line.id}
              isSubmitting={isRecording}
              // On a reported product the form is only reachable from Edit report, so it starts
              // from the report being changed (018 FR-016).
              initial={currentIssue}
              onCancel={closeReport}
              onSubmit={async (request) => {
                if (await onReportIssue(line.id, request)) setIsReportingIssue(false)
              }}
            />
          </fieldset>
        </Sheet>
      )}
      {orderPanel}
    </div>
  )
}

/** Where the main button leads, so a change of set is known before it is pressed (027). */
function NextUp({ advance }: { advance: Advance }) {
  return (
    <PickStrip>
      <b>Next</b>
      <span>
        {advance.kind === 'order-end'
          ? 'Review the order'
          : `${advance.enteringSet ? `New set: ${advance.enteringSet.setName}` : 'Same set'} · ${cardName(advance.line)}`}
      </span>
    </PickStrip>
  )
}

/**
 * What was reported on the current product (018 US2), and the two corrections (US3). The details
 * follow the rules shared with the desktop's issue panel (`ReportedIssueDetails`).
 */
function ReportedIssueSheet({
  issue,
  isSaving,
  error,
  onResolved,
  onEdit,
  onClose,
}: {
  issue: PickingIssueDetail
  isSaving: boolean
  error: string | null
  onResolved: () => void
  onEdit: () => void
  onClose: () => void
}) {
  return (
    <Sheet title="Reported issue" error={error} onTapBeside={isSaving ? undefined : onClose}>
      <ReportedIssueDetails issue={issue} className="order-facts-list" />
      {/* Records the product as picked, replacing the report as any later outcome does (015),
          whatever the issue was (018 FR-015). The sheet stays up until that lands, so a failed
          save changes nothing. */}
      <button type="button" className="btn btn--large" disabled={isSaving} onClick={onResolved}>
        Resolved
      </button>
      <button type="button" className="btn btn--large" disabled={isSaving} onClick={onEdit}>
        Edit report
      </button>
      <button type="button" className="btn btn--quiet" disabled={isSaving} onClick={onClose}>
        Close
      </button>
    </Sheet>
  )
}
