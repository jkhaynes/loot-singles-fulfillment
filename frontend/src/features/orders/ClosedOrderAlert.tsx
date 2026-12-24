import type { CloseReason } from './ordersApi'

const messages: Record<CloseReason, { title: string; advice: string }> = {
  cancelled: {
    title: 'This order was cancelled on TCGplayer.',
    advice: 'Stop picking and put back any cards you pulled.',
  },
  finished: {
    title: 'This order is already finished on TCGplayer.',
    advice:
      'Someone marked it shipped or ready for pickup. Check with them before you pull anything else.',
  },
}

/** Tells the person picking an order that it was closed on TCGplayer, and what to do now. */
export function ClosedOrderAlert({ reason }: { reason: CloseReason }) {
  const { title, advice } = messages[reason]
  return (
    <div role="alert" className="alert alert--warning">
      <p>{title}</p>
      <p>{advice} Then release it, and it leaves the list.</p>
    </div>
  )
}
