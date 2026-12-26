import { useIsPhone } from '../../components/useIsPhone'
import { fulfillmentTypeNames } from './ordersApi'
import type { FulfillmentType } from './ordersApi'
import { orderTypeTabs } from './orderFilters'
import type { OrderTypeTab } from './orderFilters'

const names: Record<OrderTypeTab, string> = { all: 'All', ...fulfillmentTypeNames }
const phoneNames = { ...names, inStorePickup: 'Pickup' }

interface OrderTypeTabsProps {
  /** How many orders of each type there are, whichever tab is open. */
  counts: Record<FulfillmentType, number>
  value: OrderTypeTab
  onChange: (tab: OrderTypeTab) => void
}

/** All, In-store pickup and Shipping, each with how many orders it holds. */
export function OrderTypeTabs({ counts, value, onChange }: OrderTypeTabsProps) {
  const isPhone = useIsPhone()
  const countOfTab = { ...counts, all: counts.inStorePickup + counts.shipping }
  return (
    <div className="tabs" role="tablist" aria-label="Order type">
      {orderTypeTabs.map((tab) => (
        <button
          key={tab}
          type="button"
          className="tab"
          role="tab"
          aria-selected={tab === value}
          onClick={() => onChange(tab)}
        >
          {(isPhone ? phoneNames : names)[tab]} <span className="count">{countOfTab[tab]}</span>
        </button>
      ))}
    </div>
  )
}
