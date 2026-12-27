import { useState } from 'react'
import { countOf } from '../../components/countOf'
import { AlertTriangleIcon } from '../../components/icons'
import { OrderLabel } from '../labels/OrderLabel'
import { PrintableLabel } from '../labels/PrintableLabel'
import { FulfillmentTypeIcon } from './FulfillmentTypeIcon'
import { NextOrder } from './NextOrder'
import { fulfillmentTypeColors, pickingIssueTypeLabel } from './ordersApi'
import type { FulfillmentType, LabelContent } from './ordersApi'
import './PickEnding.css'

/** Where a finished sleeve goes. The two places are at opposite ends of the store. */
const destinations: Record<
  FulfillmentType,
  { action: string; place: string; detail: string; heldWarning: string }
> = {
  inStorePickup: {
    action: 'Put it in the',
    place: 'Pickup bin',
    detail: 'on the front desk',
    heldWarning: 'Not the pickup bin',
  },
  shipping: {
    action: 'Take it to the',
    place: 'Back',
    detail: 'to be packed',
    heldWarning: 'Not with the orders to be packed',
  },
}

export interface PickEndingProps {
  label: LabelContent
  /** Kept apart from the label, which never carries it. Null when it isn't known. */
  customerName: string | null
  /** The next order is this person's and can be opened. */
  onStarted: (orderId: number) => void
}

/**
 * Where every pick ends (PRD §22): how many cards should be in the sleeve, where it goes, its
 * label, and the next order of the same type.
 *
 * The screen states one count — physical cards. A count of product lines cannot be checked against
 * a sleeve of loose cards, and on a screen whose only job is catching a miscount, a number nobody
 * can verify competes for attention with the one they can (FR-004).
 */
export function PickEnding({ label, customerName, onStarted }: PickEndingProps) {
  /**
   * Whether a label has been *requested*, not whether paper came out. The application cannot
   * detect that, so it never records printing as a fact about the order — this only decides which
   * action leads (FR-006).
   */
  const [labelRequested, setLabelRequested] = useState(false)
  const destination = destinations[label.fulfillmentType]

  function handlePrint() {
    setLabelRequested(true)
    window.print()
  }

  return (
    <>
      <div className="stack pick-ending__summary">
        <h1>{label.isHeld ? 'Pick ended: needs a manager' : 'Pick complete'}</h1>
        {customerName && (
          <p className="pick-ending__name">
            <strong>{customerName}</strong>
          </p>
        )}
        <p className="secondary">{label.tcgplayerOrderId}</p>
        <p className="pick-ending__count">{label.cardCount}</p>
        <p>
          {label.cardCount === 1 ? 'card' : 'cards'} {label.isHeld ? 'pulled' : 'in the sleeve'}
        </p>
      </div>

      {label.isHeld && (
        <div className="alert alert--warning">
          <p>Still unresolved</p>
          {label.unresolvedProducts.map(({ productName, issueType }, index) => (
            <p key={index}>
              {productName}: {issueType ? pickingIssueTypeLabel(issueType) : 'Not looked at'}
            </p>
          ))}
          {label.setAsideCount !== null && label.setAsideCount > 0 && (
            <p>{countOf(label.setAsideCount, 'card')} set aside with the order</p>
          )}
        </div>
      )}

      {label.isHeld ? (
        <div className="drop" data-status="needsAttention" data-testid="destination">
          <p>Put it in the</p>
          <p className="drop__place">
            <AlertTriangleIcon />
            Review area
          </p>
          <p className="small secondary">{destination.heldWarning}</p>
        </div>
      ) : (
        <div
          className="drop"
          data-type={fulfillmentTypeColors[label.fulfillmentType]}
          data-testid="destination"
        >
          <p>{destination.action}</p>
          <p className="drop__place">
            <FulfillmentTypeIcon type={label.fulfillmentType} />
            {destination.place}
          </p>
          <p>{destination.detail}</p>
        </div>
      )}

      <div className="stack pick-ending__summary">
        <p className="small secondary">Label preview</p>
        <div className="pick-ending__label" aria-hidden="true">
          <OrderLabel label={label} />
        </div>
      </div>

      <div className="dock">
        <button
          type="button"
          className={`btn btn--large btn--block${labelRequested ? '' : ' btn--primary'}`}
          onClick={handlePrint}
        >
          {labelRequested ? 'Print again' : label.isHeld ? 'Print hold label' : 'Print label'}
        </button>
        <NextOrder type={label.fulfillmentType} isPrimary={labelRequested} onStarted={onStarted} />
      </div>

      {/* Out of view on screen and the only thing on the page when printed. */}
      <PrintableLabel label={label} />
    </>
  )
}
