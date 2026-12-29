import { useState } from 'react'
import { CheckIcon } from '../../components/icons'
import { Sheet } from '../../components/Sheet'
import { orderStatusNames } from './ordersApi'
import type { OrderListItem } from './ordersApi'
import type { StatusChoice } from './orderFilters'
import { ordersWithStatus } from './orderFilters'

const choices = Object.entries({ any: 'Any status', ...orderStatusNames }) as [
  StatusChoice,
  string,
][]

interface StatusFilterProps {
  value: StatusChoice
  onChange: (status: StatusChoice) => void
}

/** A computer has room for every status in a row. */
export function StatusFilterChips({ value, onChange }: StatusFilterProps) {
  return (
    <div className="chips" role="group" aria-label="Status">
      {choices.map(([status, name]) => (
        <button
          key={status}
          type="button"
          className="chip"
          aria-pressed={status === value}
          onClick={() => onChange(status)}
        >
          {name}
        </button>
      ))}
    </div>
  )
}

interface StatusFilterButtonProps extends StatusFilterProps {
  /** What the panel is choosing a status for, such as "Orders". */
  listName: string
  /** The orders each status is counted from. */
  orders: OrderListItem[]
}

/** A phone has one button, which opens a panel with every status and how many orders have it. */
export function StatusFilterButton({ listName, orders, value, onChange }: StatusFilterButtonProps) {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        className="chip"
        aria-haspopup="dialog"
        aria-pressed={value !== 'any'}
        onClick={() => setIsOpen(true)}
      >
        {value === 'any' ? 'Any status' : orderStatusNames[value]} <span aria-hidden="true">▾</span>
      </button>
      {isOpen && (
        <Sheet title={`${listName}: choose a status`} onTapBeside={() => setIsOpen(false)}>
          <div className="choices">
            {choices.map(([status, name]) => (
              <button
                key={status}
                type="button"
                className="choice"
                aria-pressed={status === value}
                onClick={() => {
                  onChange(status)
                  setIsOpen(false)
                }}
              >
                {status === value ? <CheckIcon /> : <span />}
                <span>{name}</span>
                <span className="choice__count">{ordersWithStatus(orders, status).length}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  )
}
