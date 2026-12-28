import { useEffect, useMemo, useRef, useState } from 'react'
import {
  advanceFrom,
  computeProgress,
  groupOrderLines,
  nextUnresolvedAfter,
  setGroupOf,
} from './orderGrouping'
import type { Advance, SetGroup } from './orderGrouping'
import { OrderFinish } from './OrderFinish'
import { ReportIssueForm } from './ReportIssueForm'
import { ReportedIssueDetails } from './ReportedIssueDetails'
import { nonEnglishLanguage, pickingIssueTypeLabel, pullLabel } from './ordersApi'
import type { OrderDetail, PickingIssueDetail, ReportIssueRequest } from './ordersApi'
import { LineCardImage } from './LineCardImage'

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
 * One card, one action, one way out. A box change is a band on the card rather than a screen of
 * its own, because most boxes hold a single card and an interstitial between every card is all
 * ceremony and no content.
 */

export interface FocusedPickViewProps {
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
  onReportIssue: (lineId: number, request: ReportIssueRequest) => Promise<OrderDetail | null>
  /** The picker has completed the order from the final review. */
  onCompleted: () => void
  onOpenImage: (lineId: number, shownSrc: string) => void
}

/** Minimum horizontal travel before a drag counts as a swipe rather than a tap. */
const SWIPE_THRESHOLD_PX = 50

/**
 * How long the record and finish buttons ignore taps after a pick moves the picker on. They sit
 * where the first tap landed, so the second half of a double tap would record a card nobody has
 * seen, or finish the order (025).
 */
const DOUBLE_TAP_MS = 500

/* Shown when a line has no image, or none of its sources loads (PRD §17). */
const noImage = (
  <div className="focused-pick__placeholder small muted">
    <span>No image</span>
  </div>
)

const newSetLabel = (set: SetGroup) =>
  `New set · ${set.cardCount} ${set.cardCount === 1 ? 'card' : 'cards'}`

export function FocusedPickView({
  groups,
  initialLineId,
  onLineChange,
  savingLineIds,
  isFinishing,
  onPicked,
  onReportIssue,
  onCompleted,
  onOpenImage,
}: FocusedPickViewProps) {
  const orderedLines = useMemo(() => groups.flatMap((group) => group.lines), [groups])

  const [currentLineId, setCurrentLineId] = useState<number | null>(
    () => initialLineId ?? orderedLines[0]?.id ?? null,
  )
  const [isReviewing, setIsReviewing] = useState(false)
  const [isReportingIssue, setIsReportingIssue] = useState(false)
  /** The reported-issue sheet, opened only from the chip (018 FR-009). */
  const [isShowingIssue, setIsShowingIssue] = useState(false)
  const [enteredSet, setEnteredSet] = useState<SetGroup | null>(null)
  const [touchStartX, setTouchStartX] = useState<number | null>(null)
  /** Counts moves, so a pick that saves late can tell the picker has moved since. */
  const moves = useRef(0)
  /** When a pick last moved the picker on; long ago once they move by hand. */
  const movedOnAt = useRef(-Infinity)

  // Turning the phone takes this view away. A pick still saving then has no one to move.
  useEffect(
    () => () => {
      moves.current += 1
    },
    [],
  )

  const currentIndex = orderedLines.findIndex((line) => line.id === currentLineId)
  const line = orderedLines[currentIndex] ?? orderedLines[0]

  if (!line) return null

  const progress = computeProgress(groups, line.id)
  const box = setGroupOf(groups, line.id)

  function leaveCard() {
    moves.current += 1
    movedOnAt.current = -Infinity
    setIsReportingIssue(false)
    setIsShowingIssue(false)
  }

  function goTo(lineId: number, entering: SetGroup | null = null) {
    leaveCard()
    setCurrentLineId(lineId)
    onLineChange(lineId)
    setEnteredSet(entering)
    setIsReviewing(false)
  }

  function follow(advance: Advance) {
    // Past the last card: the review, which is the only screen that interrupts.
    if (advance.kind === 'order-end') {
      leaveCard()
      setIsReviewing(true)
      return
    }

    goTo(advance.line.id, advance.enteringSet)
  }

  function goNext() {
    follow(advanceFrom(groups, line.id))
  }

  function moveOn(from: SetGroup[]) {
    follow(nextUnresolvedAfter(from, line.id))
    movedOnAt.current = performance.now()
  }

  const hasJustMovedOn = () => performance.now() - movedOnAt.current < DOUBLE_TAP_MS

  /** Records the pick, then moves on. A card already picked has nothing to save. */
  async function pick() {
    if (hasJustMovedOn()) return
    if (line.pickOutcome === 'picked') {
      moveOn(groups)
      return
    }

    const movesBefore = moves.current
    const saved = await onPicked(line.id)
    // Not saved, and the page says so; or the picker has gone elsewhere, and stays there.
    if (!saved || moves.current !== movesBefore) return
    moveOn(groupOrderLines(saved.lines))
  }

  function goPrevious() {
    const previous = orderedLines[currentIndex - 1]
    if (previous) goTo(previous.id)
  }

  if (isReviewing) {
    return (
      <OrderFinish
        isFinishing={isFinishing}
        groups={groups}
        onReturnToLine={(lineId) => goTo(lineId)}
        onComplete={() => {
          if (!hasJustMovedOn()) onCompleted()
        }}
        onBackToCards={() => setIsReviewing(false)}
      />
    )
  }

  const isRecording = savingLineIds.has(line.id)
  const isPicked = line.pickOutcome === 'picked'
  const isReported = line.pickOutcome === 'hasIssue'
  // Shown only while the product is still reported (018 research §2): a correction that saves
  // takes the sheet away with the report, and one that fails leaves both where they were.
  const issue = isShowingIssue && isReported ? line.currentIssue : null
  // Mirrors the "2 of 3" beside it, so the bar and the number never disagree. It shows where
  // the picker is, not what has been pulled — the review screen is where that gets checked.
  const boxFill = progress.currentSetSize
    ? Math.round((progress.currentSetPosition / progress.currentSetSize) * 100)
    : 0

  return (
    <div
      className="focused-pick"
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
      <div className="focused-pick__box">
        <div className="focused-pick__boxRow">
          <h1 className="focused-pick__boxName">{box?.setName}</h1>
          {/* "Product", not "Card": this walks order lines, and a line of three is one product
              but three cards to pull. Calling it a card count understated the pile in exactly
              the orders where quantity matters most (FR-021, PRD §5.3). */}
          <span className="focused-pick__counter secondary">
            {`Product ${currentIndex + 1} of ${orderedLines.length}`}
          </span>
        </div>
        <div className="progress">
          <div className="progress__fill" style={{ width: `${boxFill}%` }} />
        </div>
        <p className="focused-pick__boxFacts small secondary">
          <span>{enteredSet ? newSetLabel(enteredSet) : 'In this set'}</span>
          <span>{`${progress.currentSetPosition} of ${progress.currentSetSize}`}</span>
        </p>
      </div>

      <article
        className={`card focused-pick__card${isPicked ? ' focused-pick__card--picked' : ''}`}
        aria-label={`Product ${line.productName}`}
      >
        {line.imageUrl !== null ? (
          <LineCardImage
            className="focused-pick__image"
            imageUrl={line.imageUrl}
            sizes="31vh"
            alt={line.productName}
            placeholder={noImage}
            hasMark
            onOpen={(shownSrc) => onOpenImage(line.id, shownSrc)}
          />
        ) : (
          noImage
        )}

        <h2 className="focused-pick__name">{line.productName}</h2>

        {/* The number is how you find it in the box. The variant is the one thing the picture
            cannot tell you — holofoil and non-holo are different cards that look identical. */}
        <p className="focused-pick__chips">
          <span className="focused-pick__number">{line.collectorNumber ?? 'No number'}</span>
          {line.variant !== null && (
            <span className="focused-pick__variant">{line.variant.toUpperCase()}</span>
          )}
        </p>
        <p className="small secondary">
          {[line.rarity, line.condition, nonEnglishLanguage(line.language)]
            .filter(Boolean)
            .join(' · ')}
        </p>

        {/* The costliest picking error in the shop (PRD §5.3, §15, and the §2 example). */}
        {line.quantity > 1 && (
          <p className="qty-pull focused-pick__quantity">
            <strong data-emphasis="high">{line.quantity}</strong>
            <span>copies to pull</span>
          </p>
        )}

        {/* A reported product names its issue here, always by type: the counts belong in the
            detail, and a number on the card beside the quantity would be read as the quantity
            (018 FR-001, FR-002). */}
        {isReported && line.currentIssue && (
          <button
            type="button"
            className="focused-pick__issue"
            onClick={() => setIsShowingIssue(true)}
          >
            <span className="focused-pick__issueMark" aria-hidden="true">
              !
            </span>
            {pickingIssueTypeLabel(line.currentIssue.issueType)}
            <span aria-hidden="true">›</span>
          </button>
        )}
      </article>

      {isReportingIssue && (
        <ReportIssueForm
          lineId={line.id}
          isSubmitting={isRecording}
          // On a reported product the form is only reachable from Edit report, so it starts
          // from the report being changed (018 FR-016).
          initial={isReported ? line.currentIssue : null}
          onCancel={() => setIsReportingIssue(false)}
          onSubmit={(request) => {
            setIsReportingIssue(false)
            void onReportIssue(line.id, request)
          }}
        />
      )}

      {/* Pinned in thumb reach: the record action is never scrolled past. */}
      <div className="dock">
        {isReported && line.currentIssue && !isReportingIssue ? (
          // A reported product offers only moving on. The Picked button used to stay, reading
          // "Pulled all 4" on a product reported as 3 of 4, and one tap on it replaced the report
          // (018 FR-005, FR-006). Corrections live behind the chip, not in the dock.
          <button
            type="button"
            className="btn btn--primary btn--large btn--block focused-pick__picked"
            onClick={goNext}
          >
            Next card ›
          </button>
        ) : (
          !isReportingIssue && (
            <button
              type="button"
              className="btn btn--primary btn--large btn--block focused-pick__picked"
              aria-pressed={isPicked}
              disabled={isRecording}
              onClick={pick}
            >
              {isRecording ? 'Recording…' : isPicked ? 'Picked ✓' : pullLabel(line.quantity)}
            </button>
          )
        )}

        <nav className="focused-pick__navigation" aria-label="Move between cards">
          <button
            type="button"
            className="btn btn--quiet"
            aria-label="Previous card"
            onClick={goPrevious}
            disabled={currentIndex <= 0}
          >
            Back
          </button>
          {!(isReported && line.currentIssue) && !isReportingIssue ? (
            <button
              type="button"
              className="btn btn--quiet"
              disabled={isRecording}
              onClick={() => setIsReportingIssue(true)}
            >
              Report issue
            </button>
          ) : (
            <span />
          )}
          <button type="button" className="btn btn--quiet" aria-label="Next card" onClick={goNext}>
            {currentIndex === orderedLines.length - 1 ? 'Review' : isPicked ? 'Next' : 'Skip'}
          </button>
        </nav>
      </div>

      {issue && (
        <ReportedIssueSheet
          issue={issue}
          isSaving={isRecording}
          onResolved={pick}
          onEdit={() => {
            setIsShowingIssue(false)
            setIsReportingIssue(true)
          }}
          onClose={() => setIsShowingIssue(false)}
        />
      )}
    </div>
  )
}

/**
 * What was reported on the current product (018 US2), and the two corrections (US3). The details
 * follow the rules shared with the desktop's issue panel (`ReportedIssueDetails`).
 */
function ReportedIssueSheet({
  issue,
  isSaving,
  onResolved,
  onEdit,
  onClose,
}: {
  issue: PickingIssueDetail
  isSaving: boolean
  onResolved: () => void
  onEdit: () => void
  onClose: () => void
}) {
  return (
    <div className="overlay overlay--sheet">
      <section role="dialog" aria-label="Reported issue" className="dialog focused-pick__sheet">
        <h2>Reported issue</h2>
        <ReportedIssueDetails issue={issue} className="focused-pick__sheetFacts" />
        <div className="focused-pick__sheetActions">
          {/* Records the product as picked, replacing the report as any later outcome does
                  (015), whatever the issue was (018 FR-015). The sheet stays up until that lands,
                  so a failed save changes nothing. */}
          <button type="button" className="btn btn--large" disabled={isSaving} onClick={onResolved}>
            Resolved
          </button>
          <button type="button" className="btn btn--large" disabled={isSaving} onClick={onEdit}>
            Edit report
          </button>
          <button type="button" className="btn btn--quiet" onClick={onClose}>
            Close
          </button>
        </div>
      </section>
    </div>
  )
}
