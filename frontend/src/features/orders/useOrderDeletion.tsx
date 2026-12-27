import { useState } from 'react'
import { DeletionDialog } from './DeletionDialog'
import { checkDeletion, deleteOrders } from './deletionApi'
import type { DeletionCheck, OrderDeletion } from './deletionApi'
import type { NamedOrder } from './orderName'

interface DeletableOrder extends NamedOrder {
  orderId: number
}

type Step =
  | { name: 'checking' }
  | { name: 'confirming' | 'deleting'; orders: DeletableOrder[]; check: DeletionCheck }
  | { name: 'failed' }

/**
 * Deleting orders, from asking the server what it would interrupt to having it done.
 * `onDeleted` gets how many are gone, by whoever's hand, and which were kept.
 */
export function useOrderDeletion(onDeleted: (result: OrderDeletion) => void) {
  const [step, setStep] = useState<Step | null>(null)

  // An answer counts only if nothing replaced or cancelled the step that was waiting for it.
  const finish = (waiting: Step, next: Step | null) =>
    setStep((current) => (current === waiting ? next : current))

  async function ask(orders: DeletableOrder[]) {
    const checking: Step = { name: 'checking' }
    setStep(checking)
    try {
      const check = await checkDeletion(orders.map((order) => order.orderId))
      const remaining = Object.values(check.orderCounts).reduce((total, count) => total + count, 0)
      if (remaining > 0) {
        finish(checking, { name: 'confirming', orders, check })
        return
      }
      // Someone else deleted them first, which is what was wanted.
      finish(checking, null)
      onDeleted({ deletedCount: orders.length, kept: [] })
    } catch {
      finish(checking, { name: 'failed' })
    }
  }

  async function confirm(orders: DeletableOrder[], check: DeletionCheck) {
    const deleting: Step = { name: 'deleting', orders, check }
    setStep(deleting)
    try {
      const { kept } = await deleteOrders(
        orders.map((order) => order.orderId),
        check.asOf,
      )
      finish(deleting, null)
      onDeleted({ deletedCount: orders.length - kept.length, kept })
    } catch {
      finish(deleting, { name: 'failed' })
    }
  }

  return {
    ask,
    /** Drops the question, or the message that it failed. Orders already being deleted still are. */
    cancel: () => setStep(null),
    isChecking: step?.name === 'checking',
    problem: step?.name === 'failed' && (
      <div role="alert" className="alert alert--danger">
        <p>Couldn't delete. Try again.</p>
      </div>
    ),
    dialog: (step?.name === 'confirming' || step?.name === 'deleting') && (
      <DeletionDialog
        onlyOrder={step.orders.length === 1 ? step.orders[0] : null}
        check={step.check}
        isDeleting={step.name === 'deleting'}
        onKeep={() => setStep(null)}
        onConfirm={() => void confirm(step.orders, step.check)}
      />
    ),
  }
}
