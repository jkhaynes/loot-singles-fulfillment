import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import { countOf } from '../../components/countOf'
import { useAuth } from '../auth/AuthContext'
import type { DeletionCheck } from './deletionApi'
import { orderNameAndNumber } from './orderName'
import type { NamedOrder } from './orderName'
import { fulfillmentTypeNouns, fulfillmentTypes } from './ordersApi'

interface DeletionDialogProps {
  /** Set when one order is being deleted, which is then named. */
  onlyOrder: NamedOrder | null
  check: DeletionCheck
  isDeleting: boolean
  onKeep: () => void
  onConfirm: () => void
}

const have = (count: number) => `${countOf(count, 'order')} ${count === 1 ? 'has' : 'have'}`

function oneOrderWarnings(check: DeletionCheck, myId?: number): (string | false)[] {
  const [picker] = check.pickers
  return [
    picker !== undefined &&
      `${picker.employeeId === myId ? 'You are' : `${picker.displayName} is`} picking this order right now.`,
    check.withUnresolvedIssueCount > 0 && 'This order has an unresolved picking issue.',
    check.finishedCount > 0 && 'This order has already been picked.',
    check.startedCount > 0 && 'Picking has started on this order.',
  ]
}

function severalOrdersWarnings(check: DeletionCheck, myId?: number): (string | false)[] {
  const names = check.pickers.map((picker) =>
    picker.employeeId === myId ? 'you' : picker.displayName,
  )
  return [
    check.claimedCount > 0 &&
      `${countOf(check.claimedCount, 'order')} ${check.claimedCount === 1 ? 'is' : 'are'} being picked right now by ${names.join(', ')}.`,
    check.withUnresolvedIssueCount > 0 &&
      `${have(check.withUnresolvedIssueCount)} an unresolved picking issue.`,
    check.startedCount > 0 && `${have(check.startedCount)} picking already started.`,
    check.finishedCount > 0 && `${have(check.finishedCount)} already been picked or packed.`,
  ]
}

/** What deleting these orders interrupts, before it happens. */
export function DeletionDialog({
  onlyOrder,
  check,
  isDeleting,
  onKeep,
  onConfirm,
}: DeletionDialogProps) {
  const { employee } = useAuth()
  const isOne = onlyOrder !== null
  const describe = isOne ? oneOrderWarnings : severalOrdersWarnings
  const warnings = describe(check, employee?.employeeId).filter((warning) => warning !== false)
  const isStarted = warnings.length > 0
  const presentTypes = fulfillmentTypes.filter((type) => check.orderCounts[type] > 0)
  const orderCount = presentTypes.reduce((total, type) => total + check.orderCounts[type], 0)

  return (
    <ConfirmationDialog
      title={
        isOne
          ? `Delete order ${orderNameAndNumber(onlyOrder)}?`
          : `Delete ${check.isEveryOrder ? 'all ' : ''}${countOf(orderCount, 'order')}?`
      }
      keepLabel={isOne ? 'Keep order' : 'Keep orders'}
      confirmLabel={isDeleting ? 'Deleting…' : isOne ? 'Delete order' : 'Delete orders'}
      destructive
      // Several orders with work in them, or all of them, is not a slip to make in two clicks.
      confirmWord={!isOne && (check.isEveryOrder || isStarted) ? 'DELETE' : undefined}
      busy={isDeleting}
      onKeep={onKeep}
      onConfirm={onConfirm}
    >
      {!isOne && (
        <p>
          {presentTypes
            .map((type) => {
              const { one, many } = fulfillmentTypeNouns[type]
              return countOf(check.orderCounts[type], one, many)
            })
            .join(' and ')}
          .
        </p>
      )}
      {isStarted && (
        <div className="alert alert--warning">
          {warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
        </div>
      )}
      <p>
        This can't be undone.{' '}
        {isOne ? "If it's still open on TCGplayer, it" : 'Any still open on TCGplayer'} will come
        back on the next update, ready to pick{isStarted && ' again'}.
      </p>
    </ConfirmationDialog>
  )
}
